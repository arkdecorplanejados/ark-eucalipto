// ============================================================
// 📦 Estoque — controle de entrada e saída do pátio
// ============================================================
// O estoque NÃO mora em produtosVitrine (ver plano §1.1):
// GET /api/site/config é público e o save do painel remontaria
// o array de produtos. O livro-razão é a coleção
// `movimentacoes_estoque` e o saldo por produto vive em cache
// na coleção `estoque` (um doc por produtoId), atualizado na
// mesma transação que insere a movimentação. Se divergir, a
// soma dos deltas vence — POST /api/estoque/recalcular
// reconstrói os saldos a partir do livro-razão.
//
// Rotas de gestão: todas passam por autenticarAdmin (ver
// routes/estoque.ts). O painel chama tudo por apiFetch.
// Sem bloqueio de venda por falta de estoque na v1.

import { Request, Response, NextFunction } from 'express';
import admin from 'firebase-admin';
import { db } from '../lib/firebase.js';
import {
  registrarMovimentacao,
  abaterEstoqueDoPedido,
  STATUS_PAGO,
  MOTIVOS_ENTRADA,
  MOTIVOS_SAIDA,
  MOTIVOS_AJUSTE,
} from '../lib/estoque.js';
// 🕐 B4 (Pacote Admin 8): reparo manual de abate entra na linha do tempo.
import { registrarEventoPedido } from '../lib/eventosPedido.js';

// Express 5 tipa req.params como string | string[]; normaliza para string.
// (Mesmo helper de pedidosController.ts — copiado, não importado.)
const paramTexto = (valor: string | string[] | undefined): string =>
  Array.isArray(valor) ? valor[0] ?? '' : valor ?? '';

// Lê a vitrine do servidor, como carregarProdutosVitrine() faz
// em pedidosController.ts (mesmo trecho — copiado, não importado).
async function carregarProdutosVitrine(): Promise<any[]> {
  const docSnap = await db.collection('site').doc('config').get();
  const config = docSnap.exists ? docSnap.data() : null;
  return (config?.produtosVitrine || []) as any[];
}

// Converte os carimbos de data da movimentação para string ISO,
// no mesmo estilo de publicarPedido() em pedidosController.ts.
function publicarMovimentacao(id: string, dados: any) {
  return {
    id,
    ...dados,
    data: dados?.data?.toDate ? dados.data.toDate().toISOString() : dados?.data || null,
    criadoEm: dados?.criadoEm?.toDate ? dados.criadoEm.toDate().toISOString() : dados?.criadoEm || null,
  };
}

// Converte Timestamp/Date/string para millis (ordenação em memória).
function paraMillis(valor: any): number {
  if (!valor) return 0;
  if (typeof valor.toMillis === 'function') return valor.toMillis();
  if (valor instanceof Date) return valor.getTime();
  const n = new Date(valor).getTime();
  return Number.isFinite(n) ? n : 0;
}

const TIPOS_VALIDOS = ['ENTRADA', 'SAIDA', 'AJUSTE'] as const;
type TipoMovimentacao = (typeof TIPOS_VALIDOS)[number];

function motivosDoTipo(tipo: TipoMovimentacao): string[] {
  if (tipo === 'ENTRADA') return MOTIVOS_ENTRADA;
  if (tipo === 'SAIDA') return MOTIVOS_SAIDA;
  return MOTIVOS_AJUSTE;
}

// ---------- 1. Resumo do estoque (painel + dashboard) ----------
// GET /api/estoque/resumo
// Junta produtosVitrine com os docs de `estoque`. Um item por
// produto, na ordem da vitrine. estoqueAtual é null quando o
// produto nunca teve movimentação (o painel mostra "—" e o botão
// "Cadastrar estoque"). Um doc de `estoque` só ganha estoqueAtual
// pela transação de movimentação — o PATCH de mínimo nunca o
// cria — então "tem doc com estoqueAtual" == "tem movimentação".
export const getResumoEstoque = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const produtos = await carregarProdutosVitrine();
    // 📉 C2 (Pacote Admin 7): saídas dos últimos 30 dias por
    // produto, para a previsão de ruptura. Só tipo SAIDA conta
    // (venda no site + saída manual); ajuste/estorno não são
    // ritmo de venda. Janela pela data de negócio.
    const corte30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const saidasSnap = await db
      .collection('movimentacoes_estoque')
      .where('data', '>=', admin.firestore.Timestamp.fromDate(corte30d))
      .get();
    const saidas30d = new Map<string, number>();
    saidasSnap.forEach((doc) => {
      const d: any = doc.data();
      if (d.tipo !== 'SAIDA') return;
      const pid = String(d.produtoId || '');
      if (!pid) return;
      saidas30d.set(pid, (saidas30d.get(pid) || 0) + Math.abs(Number(d.quantidade) || 0));
    });

    const saldosSnap = await db.collection('estoque').get();
    const saldos = new Map<string, any>();
    saldosSnap.forEach((doc) => saldos.set(doc.id, doc.data()));

    const resumo = produtos.map((p: any) => {
      const saldo = saldos.get(String(p.id));
      const estoqueAtual =
        saldo && typeof saldo.estoqueAtual === 'number' ? Number(saldo.estoqueAtual) : null;
      const estoqueMinimo =
        saldo && typeof saldo.estoqueMinimo === 'number' ? Number(saldo.estoqueMinimo) : 0;
      return {
        produtoId: String(p.id),
        titulo: p.nome || p.titulo || 'Produto Ark Eucalipto',
        categoria: p.categoria || '',
        preco: p.preco || '',
        visivel: p.visivel !== false,
        estoqueAtual,
        estoqueMinimo,
        abaixoDoMinimo: estoqueAtual !== null && estoqueAtual < estoqueMinimo,
        temMovimentacao: estoqueAtual !== null,
        // 📉 C2: previsão só com saldo positivo E saída no
        // período — sem ritmo, sem previsão inventada (null).
        saidasUltimos30Dias: saidas30d.get(String(p.id)) || 0,
        previsaoRupturaDias:
          estoqueAtual !== null && estoqueAtual > 0 && (saidas30d.get(String(p.id)) || 0) > 0
            ? Math.floor(estoqueAtual / ((saidas30d.get(String(p.id)) || 0) / 30))
            : null,
      };
    });

    res.status(200).json(resumo);
  } catch (error) {
    next(error);
  }
};

// ---------- 2. Listar movimentações ----------
// GET /api/estoque/movimentacoes?produtoId=<id>&limite=50
// Ordenada por data desc (desempate: criadoEm desc). Sem índice
// composto no Firestore para where(produtoId) + orderBy(data),
// por isso o filtro por produto é feito em memória: a consulta
// traz as movimentações do produto (sem orderBy) e ordena aqui.
// Sem filtro, usa orderBy('data', 'desc') direto (índice simples).
export const listarMovimentacoes = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const produtoId =
      typeof req.query.produtoId === 'string' ? req.query.produtoId.trim() : '';
    const limiteRaw = Number(req.query.limite);
    const limite = Number.isFinite(limiteRaw)
      ? Math.min(Math.max(Math.floor(limiteRaw), 1), 200)
      : 50;

    if (produtoId) {
      const produtos = await carregarProdutosVitrine();
      if (!produtos.some((p: any) => String(p.id) === produtoId)) {
        res.status(400).json({ error: 'Produto não encontrado na vitrine.' });
        return;
      }
    }

    let docs: FirebaseFirestore.QueryDocumentSnapshot[];
    if (produtoId) {
      const snap = await db
        .collection('movimentacoes_estoque')
        .where('produtoId', '==', produtoId)
        .get();
      docs = snap.docs
        .sort((a, b) => {
          const da = paraMillis((a.data() as any).data);
          const db2 = paraMillis((b.data() as any).data);
          if (db2 !== da) return db2 - da;
          return paraMillis((b.data() as any).criadoEm) - paraMillis((a.data() as any).criadoEm);
        })
        .slice(0, limite);
    } else {
      const snap = await db
        .collection('movimentacoes_estoque')
        .orderBy('data', 'desc')
        .limit(limite)
        .get();
      docs = snap.docs;
    }

    res.status(200).json(docs.map((d) => publicarMovimentacao(d.id, d.data())));
  } catch (error) {
    next(error);
  }
};

// ---------- 3. Criar movimentação (Entrada / Saída / Ajuste) ----------
// POST /api/estoque/movimentacoes
// Body: { produtoId, tipo, quantidade, motivo, observacao?, data? }
// Rota de gestão com idToken — sem rate limit de escrita pública.
export const criarMovimentacao = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { produtoId, tipo, quantidade, motivo, observacao, data } = req.body || {};

    // --- Produto existe na vitrine? ---
    if (typeof produtoId !== 'string' || !produtoId.trim()) {
      res.status(400).json({ error: 'Informe o produto da movimentação.' });
      return;
    }
    const produtos = await carregarProdutosVitrine();
    const produto = produtos.find((p: any) => String(p.id) === produtoId.trim());
    if (!produto) {
      res.status(400).json({ error: 'Produto não encontrado na vitrine.' });
      return;
    }

    // --- Tipo válido? ---
    if (!TIPOS_VALIDOS.includes(tipo)) {
      res.status(400).json({ error: 'Tipo inválido. Use ENTRADA, SAIDA ou AJUSTE.' });
      return;
    }
    const tipoValido = tipo as TipoMovimentacao;

    // --- Quantidade inteira dentro da faixa do tipo? ---
    // Campo vazio não vira zero: Number('') === 0 aceitaria um
    // "estoque inicial 0" sem o dono ter digitado nada.
    if (quantidade === undefined || quantidade === null || quantidade === '' || typeof quantidade === 'boolean') {
      res.status(400).json({ error: 'Informe a quantidade da movimentação.' });
      return;
    }
    const qtd = Number(quantidade);
    if (!Number.isInteger(qtd)) {
      res.status(400).json({ error: 'A quantidade deve ser um número inteiro.' });
      return;
    }
    if (tipoValido === 'AJUSTE') {
      if (qtd < -9999 || qtd > 9999 || qtd === 0) {
        res.status(400).json({
          error: 'O ajuste deve ser um número inteiro entre -9999 e 9999, diferente de zero.',
        });
        return;
      }
    } else if (qtd === 0 && tipoValido === 'ENTRADA' && motivo === 'Estoque inicial') {
      // 📦 Cadastro inicial zerado: produto sem estoque entra
      // com saldo 0 cadastrado, sem gambiarra de +1/−1. Zero
      // continua proibido em qualquer outra movimentação.
    } else if (qtd < 1 || qtd > 9999) {
      res.status(400).json({ error: 'A quantidade deve ser um número inteiro entre 1 e 9999 (zero só no estoque inicial).' });
      return;
    }

    // --- Motivo na lista do tipo? ---
    if (typeof motivo !== 'string' || !motivosDoTipo(tipoValido).includes(motivo)) {
      res.status(400).json({ error: 'Motivo inválido para este tipo de movimentação.' });
      return;
    }

    // --- Observação: texto, no máximo 200 caracteres ---
    let observacaoFinal: string | undefined;
    if (observacao !== undefined && observacao !== null && observacao !== '') {
      if (typeof observacao !== 'string') {
        res.status(400).json({ error: 'A observação deve ser um texto de no máximo 200 caracteres.' });
        return;
      }
      observacaoFinal = observacao.trim();
      if (observacaoFinal.length > 200) {
        res.status(400).json({ error: 'A observação deve ter no máximo 200 caracteres.' });
        return;
      }
      if (!observacaoFinal) observacaoFinal = undefined;
    }

    // --- Data de negócio: ISO válida, no máximo 1 dia no futuro ---
    let dataFinal: Date | undefined;
    if (data !== undefined && data !== null && data !== '') {
      const parsed = new Date(data);
      if (Number.isNaN(parsed.getTime())) {
        res.status(400).json({ error: 'Data inválida. Use o formato AAAA-MM-DD.' });
        return;
      }
      if (parsed.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
        res.status(400).json({ error: 'A data da movimentação não pode ser mais de 1 dia no futuro.' });
        return;
      }
      dataFinal = parsed;
    }

    const resultado = await registrarMovimentacao({
      produtoId: produtoId.trim(),
      produtoTitulo: produto.nome || produto.titulo || 'Produto Ark Eucalipto',
      tipo: tipoValido,
      quantidade: qtd,
      motivo,
      observacao: observacaoFinal,
      origem: 'MANUAL',
      data: dataFinal,
      criadoPorUid: req.usuario?.uid,
      criadoPorEmail: req.usuario?.email,
    });

    const movSnap = await db.collection('movimentacoes_estoque').doc(resultado.movimentoId).get();
    res.status(201).json(publicarMovimentacao(movSnap.id, movSnap.data()));
  } catch (error) {
    next(error);
  }
};

// ---------- 4. Definir estoque mínimo do produto ----------
// PATCH /api/estoque/produtos/:produtoId/minimo  { estoqueMinimo }
export const atualizarMinimo = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const produtoId = paramTexto(req.params.produtoId);
    const estoqueMinimo = Number(req.body?.estoqueMinimo);
    if (!Number.isInteger(estoqueMinimo) || estoqueMinimo < 0 || estoqueMinimo > 99999) {
      res.status(400).json({ error: 'O estoque mínimo deve ser um número inteiro entre 0 e 99999.' });
      return;
    }
    const produtos = await carregarProdutosVitrine();
    if (!produtos.some((p: any) => String(p.id) === produtoId)) {
      res.status(404).json({ error: 'Produto não encontrado na vitrine.' });
      return;
    }
    await db
      .collection('estoque')
      .doc(produtoId)
      .set(
        { estoqueMinimo, atualizadoEm: admin.firestore.FieldValue.serverTimestamp() },
        { merge: true }
      );
    res.status(200).json({ produtoId, estoqueMinimo });
  } catch (error) {
    next(error);
  }
};

// ---------- 5. Recalcular saldos a partir do livro-razão ----------
// POST /api/estoque/recalcular
// Soma os deltas de todas as movimentações por produto e regrava
// o saldo. Só reescreve produtos COM movimentação — um doc que
// existe só por causa do mínimo (sem estoqueAtual) não ganha
// estoqueAtual: 0, para preservar o "sem movimentação → null"
// do resumo.
export const recalcularEstoque = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const movSnap = await db.collection('movimentacoes_estoque').get();
    const somas = new Map<string, number>();
    for (const doc of movSnap.docs) {
      const d: any = doc.data();
      const pid = String(d.produtoId || '');
      if (!pid) continue;
      somas.set(pid, (somas.get(pid) || 0) + (Number(d.delta) || 0));
    }

    const ids = [...somas.keys()];
    let recalculados = 0;
    for (let i = 0; i < ids.length; i += 500) {
      const lote = db.batch();
      for (const pid of ids.slice(i, i + 500)) {
        lote.set(
          db.collection('estoque').doc(pid),
          { estoqueAtual: somas.get(pid) || 0, atualizadoEm: admin.firestore.FieldValue.serverTimestamp() },
          { merge: true }
        );
        recalculados++;
      }
      await lote.commit();
    }

    res.status(200).json({ recalculados });
  } catch (error) {
    next(error);
  }
};

// ---------- 6. Reparo manual: abater pedido pago ----------
// POST /api/estoque/abater-pedido/:pedidoId
// Se o abate automático falhou no webhook, este endpoint resolve
// sem mexer no banco: busca o pedido e, se o status estiver no
// conjunto "pago" e ainda não tiver sido abatido, abate.
export const abaterPedido = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const pedidoId = paramTexto(req.params.pedidoId);
    const docSnap = await db.collection('pedidos').doc(pedidoId).get();
    if (!docSnap.exists) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    const pedido: any = docSnap.data();
    if (!STATUS_PAGO.includes(pedido.status)) {
      res.status(200).json({ abatido: false });
      return;
    }
    const abatido = await abaterEstoqueDoPedido(pedidoId, pedido);
    if (abatido) {
      await registrarEventoPedido(pedidoId, 'ESTOQUE_ABATIDO', 'Estoque abatido (reparo manual no painel)');
    }
    res.status(200).json({ abatido });
  } catch (error) {
    next(error);
  }
};
