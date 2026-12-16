// ============================================================
// 🚚 Frete — cotações "frete primeiro"
// ============================================================
// O cliente combina o frete no WhatsApp ANTES de comprar; a Ark
// cria a cotação no painel e o painel gera um código de uso
// único (FRETE-XXXXXX, válido por 7 dias). O cliente digita o
// código no checkout e o Pix já sai com produtos + frete juntos
// (o consumo do código, na criação do pedido, entra em C2).
//
// Endpoints (ver plano §4.1–4.4 e §4.7):
// - POST   /api/frete/cotacoes                  (admin)
// - GET    /api/frete/cotacoes                  (admin)
// - GET    /api/frete/cotacoes/:codigo          (público, só leitura)
// - PATCH  /api/frete/cotacoes/:codigo/cancelar (admin)
// - PATCH  /api/frete/cotacoes/:codigo/liberar  (admin)
//
// O peso estimado da carga (pesoToneladas) é registrado na
// cotação porque o frete é cobrado por tonelada e a carga é
// pesada: serve só para a Ark lembrar a base do valor cotado.
// Não entra em nenhum cálculo de preço ou de Pix.

import { Request, Response, NextFunction } from 'express';
import admin from 'firebase-admin';
import { db } from '../lib/firebase.js';
import { precoTextoParaCentavos, somenteDigitos } from '../controllers/pedidosController.js';
import { normalizarOrigemVenda } from '../lib/origem.js';
import {
  VALIDADE_DIAS,
  TETO_VALOR_CENTAVOS,
  PESO_MAX_TONELADAS,
  gerarCodigoFrete,
  normalizarCodigo,
  codigoExpirado,
  statusCalculadoCotacao,
} from '../lib/frete.js';

// Express 5 tipa req.params como string | string[]; normaliza para string.
// (Mesmo helper de pedidosController.ts e estoqueController.ts — copiado,
// não importado: o paramTexto não é exportado por nenhum dos dois.)
const paramTexto = (valor: string | string[] | undefined): string =>
  Array.isArray(valor) ? valor[0] ?? '' : valor ?? '';

// Mensagem genérica da validação pública: a mesma para código
// inexistente, cancelado, já usado ou expirado — não distinguir
// os motivos na resposta pública.
const MENSAGEM_CODIGO_INVALIDO = 'Código de frete inválido ou expirado.';

// Converte os carimbos de data da cotação para string ISO e
// inclui o status calculado (com EXPIRADA derivada), no mesmo
// estilo de publicarPedido() em pedidosController.ts.
function publicarCotacao(id: string, dados: any) {
  const paraISO = (v: any) => (v?.toDate ? v.toDate().toISOString() : v || null);
  return {
    id,
    codigo: id,
    ...dados,
    criadoEm: paraISO(dados?.criadoEm),
    expiraEm: paraISO(dados?.expiraEm),
    usadoEm: paraISO(dados?.usadoEm),
    canceladoEm: paraISO(dados?.canceladoEm),
    statusCalculado: statusCalculadoCotacao(dados),
  };
}

// Converte o valor digitado pelo admin para centavos.
// Aceita string ("180", "180,00", "R$ 180,00") ou number.
// Devolve null quando não há preço válido.
// (precoTextoParaCentavos só aceita string — devolve null para
// number. Por isso o number é convertido direto aqui: passar
// 180.5 por String() daria "180.5" e o helper removeria o ponto,
// virando R$ 1.805,00. Ver APLICAR.md.)
function valorFreteParaCentavos(valor: unknown): number | null {
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor) || valor <= 0) return null;
    return Math.round(valor * 100);
  }
  return precoTextoParaCentavos(valor);
}

// Valida um texto opcional com limite de tamanho: devolve o texto
// com trim, null quando vazio/ausente, e responde 400 quando o
// tipo ou o tamanho é inválido. Devolve undefined quando a
// resposta já foi enviada (o handler deve parar).
function textoOpcional(
  res: Response,
  valor: unknown,
  limite: number,
  rotulo: string
): string | null | undefined {
  if (valor === undefined || valor === null || valor === '') return null;
  if (typeof valor !== 'string') {
    res.status(400).json({ error: `${rotulo} deve ser um texto de no máximo ${limite} caracteres.` });
    return undefined;
  }
  const texto = valor.trim();
  if (texto.length > limite) {
    res.status(400).json({ error: `${rotulo} deve ter no máximo ${limite} caracteres.` });
    return undefined;
  }
  return texto || null;
}

// Valida o peso estimado da carga, em toneladas: opcional. Se
// ausente (undefined/null/''), devolve null e o documento grava
// null. Se presente, tem que ser número válido, > 0 e ≤ 100 t
// (teto de sanidade — confirmar com o Fabiano, ver APLICAR.md).
// Aceita number ou string numérica ("12" ou "12,5").
function pesoToneladasValido(
  res: Response,
  valor: unknown
): number | null | undefined {
  if (valor === undefined || valor === null || valor === '') return null;
  const numero =
    typeof valor === 'number' ? valor : Number(String(valor).trim().replace(',', '.'));
  if (!Number.isFinite(numero) || numero <= 0 || numero > PESO_MAX_TONELADAS) {
    res.status(400).json({
      error: `O peso estimado da carga deve ser um número maior que 0 e de no máximo ${PESO_MAX_TONELADAS} toneladas.`,
    });
    return undefined;
  }
  return numero;
}

// ---------- 1. Criar cotação (painel) ----------
// POST /api/frete/cotacoes
// Body: { valorFrete, clienteNome, clienteTelefone, destino: { cep,
//         logradouro, numero, complemento?, bairro, cidade, uf },
//         itensResumo?, observacao?, pesoToneladas? }
// O ID do documento É o código: a criação usa .create(), que
// falha se o código já existir; em colisão, gera outro código e
// tenta de novo (máx. 5 tentativas).
export const criarCotacao = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { valorFrete, clienteNome, clienteTelefone, destino, itensResumo, observacao, pesoToneladas, origemVenda } =
      req.body || {};
    // 📍 A3: origem da venda opcional (campo manual do painel).
    // Desconhecida vira 'outro', ausente vira null — nunca barra
    // a cotação. O pedido com este código herda a origem.
    const origemCotacao = normalizarOrigemVenda(origemVenda);

    // --- Valor do frete ---
    const valorCentavos = valorFreteParaCentavos(valorFrete);
    if (valorCentavos === null) {
      res.status(400).json({ error: 'Informe o valor do frete da cotação.' });
      return;
    }
    if (valorCentavos > TETO_VALOR_CENTAVOS) {
      res.status(400).json({ error: 'O valor do frete deve ser de no máximo R$ 100.000,00.' });
      return;
    }

    // --- Cliente que pediu a cotação no WhatsApp ---
    if (typeof clienteNome !== 'string' || clienteNome.trim().length < 2) {
      res.status(400).json({ error: 'Informe o nome do cliente da cotação.' });
      return;
    }
    if (somenteDigitos(clienteTelefone || '').length < 10) {
      res.status(400).json({ error: 'Informe o telefone/WhatsApp do cliente com DDD.' });
      return;
    }

    // --- Destino para o qual o frete foi cotado ---
    const destinoFinal = {
      cep: somenteDigitos(destino?.cep),
      logradouro: String(destino?.logradouro || '').trim(),
      numero: String(destino?.numero || '').trim(),
      complemento: String(destino?.complemento || '').trim(),
      bairro: String(destino?.bairro || '').trim(),
      cidade: String(destino?.cidade || '').trim(),
      uf: String(destino?.uf || '').trim().toUpperCase(),
    };
    if (destinoFinal.cep.length !== 8) {
      res.status(400).json({ error: 'CEP do destino inválido. Use 8 dígitos.' });
      return;
    }
    const camposDestino = ['logradouro', 'numero', 'bairro', 'cidade'] as const;
    const faltandoDestino = camposDestino.filter((c) => !destinoFinal[c]);
    if (faltandoDestino.length > 0) {
      res.status(400).json({
        error: `Destino incompleto para a cotação. Falta: ${faltandoDestino.join(', ')}.`,
      });
      return;
    }
    if (!/^[A-Z]{2}$/.test(destinoFinal.uf)) {
      res.status(400).json({ error: 'UF do destino inválida. Use 2 letras.' });
      return;
    }

    // --- Campos opcionais ---
    const itensResumoFinal = textoOpcional(res, itensResumo, 300, 'O resumo dos produtos');
    if (itensResumoFinal === undefined) return;
    const observacaoFinal = textoOpcional(res, observacao, 200, 'A observação');
    if (observacaoFinal === undefined) return;
    const pesoFinal = pesoToneladasValido(res, pesoToneladas);
    if (pesoFinal === undefined) return;

    const agora = new Date();
    const expiraEm = new Date(agora.getTime() + VALIDADE_DIAS * 24 * 60 * 60 * 1000);

    // Firestore rejeita campos undefined: os opcionais entram
    // com null quando ausentes (mesmo cuidado do módulo de estoque).
    const documento = {
      valorCentavos,
      status: 'ATIVA',
      clienteNome: String(clienteNome).trim(),
      clienteTelefone: somenteDigitos(clienteTelefone),
      destino: destinoFinal,
      itensResumo: itensResumoFinal,
      observacao: observacaoFinal,
      origemVenda: origemCotacao,
      pesoToneladas: pesoFinal,
      pedidoId: null as string | null,
      pedidoNumero: null as string | null,
      criadoEm: admin.firestore.FieldValue.serverTimestamp(),
      expiraEm,
      criadoPorUid: req.usuario?.uid || null,
      criadoPorEmail: req.usuario?.email || null,
      usadoEm: null,
      canceladoEm: null,
    };

    let salvo: FirebaseFirestore.DocumentSnapshot | null = null;
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const codigo = gerarCodigoFrete();
      const ref = db.collection('cotacoes_frete').doc(codigo);
      try {
        await ref.create({ ...documento, codigo });
        salvo = await ref.get();
        break;
      } catch (e: any) {
        // Código já existe (ALREADY_EXISTS, code 6): gera outro.
        if (e?.code === 6 || /already exists/i.test(String(e?.message || ''))) continue;
        throw e;
      }
    }
    if (!salvo) {
      res.status(500).json({ error: 'Não foi possível gerar o código da cotação. Tente novamente.' });
      return;
    }

    res.status(201).json(publicarCotacao(salvo.id, salvo.data()));
  } catch (error) {
    next(error);
  }
};

// ---------- 2. Listar cotações (painel) ----------
// GET /api/frete/cotacoes?limite=50
// Últimas por criadoEm desc. Sem filtro de status no servidor:
// o painel filtra por statusCalculado no cliente (mesmo padrão
// do filtro client-side de Pedidos.tsx).
export const listarCotacoes = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const limiteRaw = Number(req.query.limite);
    const limite = Number.isFinite(limiteRaw)
      ? Math.min(Math.max(Math.floor(limiteRaw), 1), 200)
      : 50;
    const snap = await db
      .collection('cotacoes_frete')
      .orderBy('criadoEm', 'desc')
      .limit(limite)
      .get();
    res.status(200).json(snap.docs.map((d) => publicarCotacao(d.id, d.data())));
  } catch (error) {
    next(error);
  }
};

// ---------- 3. Validar código (checkout — público) ----------
// GET /api/frete/cotacoes/:codigo
// Somente leitura — validar NÃO consome o código; só a criação
// do pedido consome (C2). Devolve só o necessário ao checkout:
// sem nome, telefone, resumo dos itens nem observação do cliente
// que cotou (o código pode ser digitado por qualquer pessoa).
export const validarCodigoFrete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const codigo = normalizarCodigo(paramTexto(req.params.codigo));
    if (!codigo) {
      res.status(400).json({ error: MENSAGEM_CODIGO_INVALIDO });
      return;
    }
    const snap = await db.collection('cotacoes_frete').doc(codigo).get();
    if (!snap.exists) {
      res.status(404).json({ error: MENSAGEM_CODIGO_INVALIDO });
      return;
    }
    const dados: any = snap.data();
    if (dados.status !== 'ATIVA' || codigoExpirado(dados.expiraEm)) {
      res.status(404).json({ error: MENSAGEM_CODIGO_INVALIDO });
      return;
    }
    res.status(200).json({
      codigo: snap.id,
      freteCentavos: dados.valorCentavos,
      destino: {
        cep: dados.destino?.cep || '',
        cidade: dados.destino?.cidade || '',
        uf: dados.destino?.uf || '',
      },
      expiraEm: dados.expiraEm?.toDate ? dados.expiraEm.toDate().toISOString() : dados.expiraEm || null,
    });
  } catch (error) {
    next(error);
  }
};

// ---------- 4. Cancelar cotação (painel) ----------
// PATCH /api/frete/cotacoes/:codigo/cancelar
// Só cancela se ATIVA. Um código USADA ou CANCELADA não pode
// ser cancelado (409).
export const cancelarCotacao = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const codigo = normalizarCodigo(paramTexto(req.params.codigo));
    const ref = db.collection('cotacoes_frete').doc(codigo);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Cotação de frete não encontrada.' });
      return;
    }
    const dados: any = snap.data();
    if (dados.status !== 'ATIVA') {
      res.status(409).json({ error: 'Esta cotação não pode ser cancelada.' });
      return;
    }
    await ref.update({
      status: 'CANCELADA',
      canceladoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
    const atualizado = await ref.get();
    res.status(200).json(publicarCotacao(ref.id, atualizado.data()));
  } catch (error) {
    next(error);
  }
};

// ---------- 5. Liberar cotação usada (painel) ----------
// PATCH /api/frete/cotacoes/:codigo/liberar
// Para o cliente que desistiu do pedido sem cancelar (pedido
// parado em AGUARDANDO_PAGAMENTO com o código USADA): sem este
// endpoint, um pedido abandonado queimaria o código para sempre.
// Só libera se USADA, não expirada, e o pedido vinculado existir
// e estiver em AGUARDANDO_PAGAMENTO ou CANCELADO.
export const liberarCotacao = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const codigo = normalizarCodigo(paramTexto(req.params.codigo));
    const ref = db.collection('cotacoes_frete').doc(codigo);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Cotação de frete não encontrada.' });
      return;
    }
    const dados: any = snap.data();
    if (dados.status !== 'USADA') {
      res.status(409).json({ error: 'Só é possível liberar uma cotação usada.' });
      return;
    }
    if (codigoExpirado(dados.expiraEm)) {
      res.status(409).json({ error: 'Esta cotação já expirou e não pode ser liberada.' });
      return;
    }
    const pedidoId = String(dados.pedidoId || '');
    if (!pedidoId) {
      res.status(409).json({ error: 'Esta cotação não está vinculada a nenhum pedido.' });
      return;
    }
    const pedidoSnap = await db.collection('pedidos').doc(pedidoId).get();
    if (!pedidoSnap.exists) {
      res.status(409).json({ error: 'O pedido vinculado a esta cotação não foi encontrado.' });
      return;
    }
    const statusPedido = (pedidoSnap.data() as any)?.status;
    if (statusPedido !== 'AGUARDANDO_PAGAMENTO' && statusPedido !== 'CANCELADO') {
      res.status(409).json({ error: 'O pedido vinculado já foi pago — a cotação não pode ser liberada.' });
      return;
    }
    await ref.update({
      status: 'ATIVA',
      pedidoId: null,
      pedidoNumero: null,
      usadoEm: null,
    });
    const atualizado = await ref.get();
    res.status(200).json(publicarCotacao(ref.id, atualizado.data()));
  } catch (error) {
    next(error);
  }
};
