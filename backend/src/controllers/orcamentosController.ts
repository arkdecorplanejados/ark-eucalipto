// ============================================================
// 🧾 Orçamentos (Módulo Comercial — Etapa 2)
// ============================================================
// Orçamento do pátio: cliente cadastrado ou avulso, itens do
// catálogo (preço efetivo CONGELADO na criação) ou item livre
// (preço digitado pelo dono), frete retirada/valor/código
// FRETE, desconto, validade de 7 dias e link público com token.
//
// Regras:
// - Preço de item do catálogo nunca vem do navegador: o painel
//   manda produtoId + quantidade e o servidor congela o preço
//   efetivo (promoção vigente) da vitrine, igual ao checkout.
// - Número ORC-AAAA-XXXX sequencial por transação em
//   contadores/orcamentos-AAAA (sem colisão entre criações).
// - Expiração é aplicada na leitura: rascunho/enviado vencido
//   vira 'expirado' gravado, com histórico.
// - Conversão cria o pedido no MESMO formato do checkout
//   (AGUARDANDO_PAGAMENTO), sem tocar em Pix/estoque: o Pix é
//   gerado depois pela rota existente e o estoque abate no
//   pagamento, como hoje. Item livre entra com produtoId ''
//   (o abate de estoque ignora item sem produtoId).
// - Link público: token aleatório de 32 bytes; no banco fica o
//   hash (busca) e o token (só a API admin devolve o link).

import { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import admin from 'firebase-admin';
import { db } from '../lib/firebase.js';
import { infoPrecoProduto } from '../lib/promocao.js';
import { normalizarOrigemVenda } from '../lib/origem.js';
import { normalizarCodigo, codigoExpirado } from '../lib/frete.js';
import { registrarAuditoria } from '../lib/auditoria.js';
import { montarEventoPedido } from '../lib/eventosPedido.js';
import { gerarPdfOrcamento } from '../lib/orcamentoPdf.js';
import { enviarOrcamentoEmail } from '../lib/email.js';

const COLECAO = 'orcamentos';
const SITE_URL = 'https://www.arkeucalipto.com.br';

type StatusOrcamento = 'rascunho' | 'enviado' | 'aprovado' | 'recusado' | 'expirado';
const STATUS_VALIDOS: StatusOrcamento[] = ['rascunho', 'enviado', 'aprovado', 'recusado', 'expirado'];

// Transições permitidas pelo painel (expirado é automático).
const TRANSICOES: Record<string, StatusOrcamento[]> = {
  rascunho: ['enviado', 'aprovado', 'recusado'],
  enviado: ['aprovado', 'recusado', 'rascunho'],
  aprovado: ['recusado'],
  recusado: ['rascunho'],
  expirado: ['rascunho'],
};

const paramTexto = (valor: string | string[] | undefined): string =>
  Array.isArray(valor) ? valor[0] ?? '' : valor ?? '';

function somenteDigitos(valor: unknown): string {
  return String(valor || '').replace(/\D/g, '');
}

function texto(valor: unknown, max: number): string {
  return String(valor ?? '').trim().slice(0, max);
}

function paraISO(valor: any): string | null {
  if (!valor) return null;
  if (typeof valor.toDate === 'function') return valor.toDate().toISOString();
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function paraMillis(valor: any): number {
  const iso = paraISO(valor);
  return iso ? new Date(iso).getTime() : 0;
}

// O que o painel vê (com token/link) x o que o link público vê
// (sem documento, sem origem, sem histórico interno).
function publicarOrcamento(id: string, dados: any, publico = false) {
  const base: any = {
    id,
    numero: dados.numero || null,
    status: dados.status,
    cliente: publico
      ? {
          nome: dados.cliente?.nome || null,
          telefone: dados.cliente?.telefone || null,
          cidadeUf: dados.cliente?.cidadeUf || null,
        }
      : dados.cliente || null,
    clienteId: publico ? undefined : dados.clienteId || null,
    leadId: publico ? undefined : dados.leadId || null,
    itens: Array.isArray(dados.itens) ? dados.itens : [],
    subtotalCentavos: Number(dados.subtotalCentavos) || 0,
    descontoCentavos: Number(dados.descontoCentavos) || 0,
    frete: dados.frete || { tipo: 'RETIRADA', valorCentavos: 0, codigoFrete: null },
    totalCentavos: Number(dados.totalCentavos) || 0,
    validadeDias: Number(dados.validadeDias) || 7,
    validoAte: paraISO(dados.validoAte),
    condicoesPagamento: dados.condicoesPagamento || '',
    observacoes: dados.observacoes || '',
    criadoEm: paraISO(dados.criadoEm),
    atualizadoEm: paraISO(dados.atualizadoEm),
  };
  if (!publico) {
    base.origemVenda = dados.origemVenda || null;
    base.historico = Array.isArray(dados.historico) ? dados.historico : [];
    base.visualizacoes = Number(dados.visualizacoes) || 0;
    base.ultimaVisualizacaoEm = paraISO(dados.ultimaVisualizacaoEm);
    base.pedidoId = dados.pedidoId || null;
    base.pedidoNumero = dados.pedidoNumero || null;
    base.linkPublico = dados.token ? `${SITE_URL}/orcamento/${dados.token}` : null;
  }
  return base;
}

// Aplica a expiração automática e devolve os dados atualizados.
async function aplicarExpiracao(id: string, dados: any): Promise<any> {
  if (!['rascunho', 'enviado'].includes(dados.status)) return dados;
  if (!dados.validoAte || paraMillis(dados.validoAte) >= Date.now()) return dados;
  const historico = [
    ...(Array.isArray(dados.historico) ? dados.historico : []),
    { status: 'expirado', em: new Date().toISOString(), por: 'sistema' },
  ];
  await db.collection(COLECAO).doc(id).update({
    status: 'expirado',
    historico,
    atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
  });
  return { ...dados, status: 'expirado', historico };
}

async function carregarProdutosVitrine(): Promise<any[]> {
  const docSnap = await db.collection('site').doc('config').get();
  const config = docSnap.exists ? docSnap.data() : null;
  return (config?.produtosVitrine || []) as any[];
}

class ErroValidacao extends Error {}

// Valida e monta os campos do orçamento a partir do corpo da
// requisição (criação e edição usam a mesma regra).
async function montarCamposOrcamento(corpo: any): Promise<any> {
  // --- Cliente: cadastrado ou avulso ---
  let clienteId: string | null = null;
  let cliente: any;
  if (corpo?.clienteId) {
    const snap = await db.collection('clientes').doc(String(corpo.clienteId)).get();
    if (!snap.exists) throw new ErroValidacao('Cliente cadastrado não encontrado.');
    const c: any = snap.data();
    clienteId = snap.id;
    cliente = {
      nome: c.nome || '',
      documento: c.documento || '',
      tipoDocumento: c.tipo === 'PJ' ? 'CNPJ' : 'CPF',
      telefone: c.telefone || '',
      email: c.email || '',
      cidadeUf: [c.endereco?.cidade, c.endereco?.uf].filter(Boolean).join('/') || '',
      endereco: c.endereco || null,
    };
  } else {
    const nome = texto(corpo?.clienteAvulso?.nome, 120);
    if (nome.length < 2) throw new ErroValidacao('Informe o nome do cliente (ou escolha um cliente cadastrado).');
    cliente = {
      nome,
      documento: somenteDigitos(corpo?.clienteAvulso?.documento),
      tipoDocumento: somenteDigitos(corpo?.clienteAvulso?.documento).length === 14 ? 'CNPJ' : 'CPF',
      telefone: somenteDigitos(corpo?.clienteAvulso?.telefone),
      email: texto(corpo?.clienteAvulso?.email, 120).toLowerCase(),
      cidadeUf: texto(corpo?.clienteAvulso?.cidadeUf, 80),
      endereco: null,
    };
  }

  // --- Itens ---
  const itensEntrada = corpo?.itens;
  if (!Array.isArray(itensEntrada) || itensEntrada.length === 0 || itensEntrada.length > 50) {
    throw new ErroValidacao('O orçamento precisa de ao menos 1 item.');
  }
  const produtos = await carregarProdutosVitrine();
  const itens: any[] = [];
  for (const item of itensEntrada) {
    const quantidade = Number(item?.quantidade);
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 9999) {
      throw new ErroValidacao('Quantidade de item inválida (1 a 9999).');
    }
    if (item?.produtoId) {
      const produto = produtos.find((p: any) => String(p.id) === String(item.produtoId));
      if (!produto) throw new ErroValidacao(`Produto não encontrado no catálogo: ${item.produtoId}.`);
      const info = infoPrecoProduto(produto);
      if (info.efetivoCentavos === null) {
        throw new ErroValidacao(
          `O produto "${produto.nome || produto.titulo}" está sem preço no catálogo. Use item livre com o preço combinado.`
        );
      }
      itens.push({
        tipo: 'catalogo',
        produtoId: String(produto.id),
        titulo: produto.nome || produto.titulo || 'Produto Ark Eucalipto',
        quantidade,
        precoCentavos: info.efetivoCentavos,
        precoOriginalCentavos: info.originalCentavos ?? info.efetivoCentavos,
        promocaoAplicada: info.emPromocao,
        subtotalCentavos: info.efetivoCentavos * quantidade,
      });
    } else {
      const titulo = texto(item?.titulo, 160);
      const precoCentavos = Number(item?.precoCentavos);
      if (titulo.length < 2) throw new ErroValidacao('Item livre precisa de descrição.');
      if (!Number.isInteger(precoCentavos) || precoCentavos <= 0 || precoCentavos > 100_000_000) {
        throw new ErroValidacao(`Item "${titulo}": preço inválido.`);
      }
      itens.push({
        tipo: 'livre',
        produtoId: null,
        titulo,
        quantidade,
        precoCentavos,
        precoOriginalCentavos: precoCentavos,
        promocaoAplicada: false,
        subtotalCentavos: precoCentavos * quantidade,
      });
    }
  }
  const subtotalCentavos = itens.reduce((s, i) => s + i.subtotalCentavos, 0);

  // --- Frete ---
  const tipoFrete = String(corpo?.frete?.tipo || 'RETIRADA').toUpperCase();
  let frete: any;
  if (tipoFrete === 'RETIRADA') {
    frete = { tipo: 'RETIRADA', valorCentavos: 0, codigoFrete: null, destino: null };
  } else if (tipoFrete === 'VALOR') {
    const valorCentavos = Number(corpo?.frete?.valorCentavos);
    if (!Number.isInteger(valorCentavos) || valorCentavos <= 0 || valorCentavos > 10_000_000) {
      throw new ErroValidacao('Valor do frete inválido.');
    }
    frete = { tipo: 'VALOR', valorCentavos, codigoFrete: null, destino: null };
  } else if (tipoFrete === 'CODIGO') {
    const codigo = normalizarCodigo(corpo?.frete?.codigoFrete);
    if (!codigo) throw new ErroValidacao('Informe o código da cotação de frete (FRETE-XXXXXX).');
    const snap = await db.collection('cotacoes_frete').doc(codigo).get();
    if (!snap.exists) throw new ErroValidacao('Cotação de frete não encontrada. Confira o código.');
    const cotacao: any = snap.data();
    if (cotacao.status !== 'ATIVA' || codigoExpirado(cotacao.expiraEm)) {
      throw new ErroValidacao('Esta cotação de frete não está mais ativa (usada, cancelada ou expirada).');
    }
    frete = {
      tipo: 'CODIGO',
      valorCentavos: Number(cotacao.valorCentavos) || 0,
      codigoFrete: codigo,
      destino: cotacao.destino || null,
    };
  } else {
    throw new ErroValidacao('Tipo de frete inválido (retirada, valor ou código).');
  }

  // --- Desconto, validade, condições ---
  const descontoCentavos = Number(corpo?.descontoCentavos || 0);
  if (!Number.isInteger(descontoCentavos) || descontoCentavos < 0 || descontoCentavos > subtotalCentavos) {
    throw new ErroValidacao('Desconto inválido (não pode passar do subtotal).');
  }
  const validadeDias = Number(corpo?.validadeDias || 7);
  if (!Number.isInteger(validadeDias) || validadeDias < 1 || validadeDias > 30) {
    throw new ErroValidacao('Validade inválida (1 a 30 dias).');
  }
  const validoAte = new Date(Date.now() + validadeDias * 24 * 60 * 60 * 1000);

  return {
    clienteId,
    leadId: corpo?.leadId ? String(corpo.leadId) : null,
    cliente,
    itens,
    subtotalCentavos,
    descontoCentavos,
    frete,
    totalCentavos: subtotalCentavos - descontoCentavos + frete.valorCentavos,
    validadeDias,
    validoAte: admin.firestore.Timestamp.fromDate(validoAte),
    condicoesPagamento:
      texto(corpo?.condicoesPagamento, 500) ||
      'Pagamento via Pix ou combinado na aprovação do orçamento. Frete pago antecipadamente, quando houver entrega.',
    observacoes: texto(corpo?.observacoes, 1000),
    origemVenda: normalizarOrigemVenda(corpo?.origemVenda),
  };
}

async function proximoNumeroOrcamento(): Promise<string> {
  const ano = new Date().getFullYear();
  const ref = db.collection('contadores').doc(`orcamentos-${ano}`);
  const sequencia = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const atual = snap.exists ? Number((snap.data() as any).ultimo || 0) : 0;
    const proximo = atual + 1;
    tx.set(ref, { ultimo: proximo, atualizadoEm: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
    return proximo;
  });
  return `ORC-${ano}-${String(sequencia).padStart(4, '0')}`;
}

function novoToken(): { token: string; tokenHash: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  return { token, tokenHash };
}

// ---------- CRUD admin ----------

export async function listarOrcamentos(req: Request, res: Response, next: NextFunction) {
  try {
    const snap = await db.collection(COLECAO).orderBy('criadoEm', 'desc').limit(500).get();
    const statusFiltro = String(req.query.status || '').trim();
    const busca = String(req.query.busca || '').trim().toLowerCase();
    const lista: any[] = [];
    for (const doc of snap.docs) {
      const dados = await aplicarExpiracao(doc.id, doc.data() as any);
      const publicado = publicarOrcamento(doc.id, dados);
      if (statusFiltro && publicado.status !== statusFiltro) continue;
      if (
        busca &&
        !`${publicado.numero} ${publicado.cliente?.nome || ''} ${publicado.cliente?.telefone || ''}`
          .toLowerCase()
          .includes(busca)
      ) {
        continue;
      }
      lista.push(publicado);
    }
    res.status(200).json(lista);
  } catch (error) {
    next(error);
  }
}

export async function criarOrcamento(req: Request, res: Response, next: NextFunction) {
  try {
    const campos = await montarCamposOrcamento(req.body || {});
    const numero = await proximoNumeroOrcamento();
    const { token, tokenHash } = novoToken();
    const doc = {
      ...campos,
      numero,
      status: 'rascunho' as StatusOrcamento,
      token,
      tokenHash,
      historico: [{ status: 'rascunho', em: new Date().toISOString(), por: req.usuario?.email || null }],
      visualizacoes: 0,
      ultimaVisualizacaoEm: null,
      pedidoId: null,
      pedidoNumero: null,
      criadoEm: admin.firestore.FieldValue.serverTimestamp(),
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    };
    const ref = await db.collection(COLECAO).add(doc);
    const salvo = await ref.get();
    await registrarAuditoria(
      'CRIACAO_ORCAMENTO',
      `Orçamento ${numero} criado para ${campos.cliente.nome}`,
      `Total ${campos.totalCentavos} centavos`,
      req.usuario
    );
    res.status(201).json(publicarOrcamento(ref.id, salvo.data()));
  } catch (error: any) {
    if (error instanceof ErroValidacao) {
      res.status(400).json({ error: error.message });
      return;
    }
    next(error);
  }
}

export async function obterOrcamento(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramTexto(req.params.id);
    const snap = await db.collection(COLECAO).doc(id).get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Orçamento não encontrado.' });
      return;
    }
    const dados = await aplicarExpiracao(id, snap.data() as any);
    res.status(200).json(publicarOrcamento(id, dados));
  } catch (error) {
    next(error);
  }
}

export async function atualizarOrcamento(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramTexto(req.params.id);
    const ref = db.collection(COLECAO).doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Orçamento não encontrado.' });
      return;
    }
    const atual = await aplicarExpiracao(id, snap.data() as any);
    if (!['rascunho', 'enviado'].includes(atual.status)) {
      res.status(409).json({
        error: `Orçamento ${atual.status} não pode ser editado. Duplique para criar um novo a partir dele.`,
      });
      return;
    }
    const campos = await montarCamposOrcamento(req.body || {});
    await ref.update({ ...campos, atualizadoEm: admin.firestore.FieldValue.serverTimestamp() });
    const salvo = await ref.get();
    await registrarAuditoria('EDICAO_ORCAMENTO', `Orçamento ${atual.numero} editado`, null, req.usuario);
    res.status(200).json(publicarOrcamento(id, salvo.data()));
  } catch (error: any) {
    if (error instanceof ErroValidacao) {
      res.status(400).json({ error: error.message });
      return;
    }
    next(error);
  }
}

export async function alterarStatusOrcamento(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramTexto(req.params.id);
    const novoStatus = String(req.body?.status || '') as StatusOrcamento;
    if (!STATUS_VALIDOS.includes(novoStatus) || novoStatus === 'expirado') {
      res.status(400).json({ error: 'Status inválido.' });
      return;
    }
    const ref = db.collection(COLECAO).doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Orçamento não encontrado.' });
      return;
    }
    const atual = await aplicarExpiracao(id, snap.data() as any);
    if (atual.pedidoId && novoStatus !== 'aprovado') {
      res.status(409).json({ error: 'Este orçamento já virou pedido e não muda mais de status.' });
      return;
    }
    if (!(TRANSICOES[atual.status] || []).includes(novoStatus)) {
      res.status(409).json({ error: `Não é possível mudar de "${atual.status}" para "${novoStatus}".` });
      return;
    }
    const historico = [
      ...(Array.isArray(atual.historico) ? atual.historico : []),
      { status: novoStatus, em: new Date().toISOString(), por: req.usuario?.email || null },
    ];
    const mudanca: any = {
      status: novoStatus,
      historico,
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    };
    // Reabrir um expirado/recusado renova a validade.
    if (novoStatus === 'rascunho' && ['expirado', 'recusado'].includes(atual.status)) {
      const dias = Number(atual.validadeDias) || 7;
      mudanca.validoAte = admin.firestore.Timestamp.fromDate(
        new Date(Date.now() + dias * 24 * 60 * 60 * 1000)
      );
    }
    await ref.update(mudanca);
    const salvo = await ref.get();
    await registrarAuditoria(
      'STATUS_ORCAMENTO',
      `Orçamento ${atual.numero}: ${atual.status} → ${novoStatus}`,
      null,
      req.usuario
    );
    res.status(200).json(publicarOrcamento(id, salvo.data()));
  } catch (error) {
    next(error);
  }
}

export async function duplicarOrcamento(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramTexto(req.params.id);
    const snap = await db.collection(COLECAO).doc(id).get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Orçamento não encontrado.' });
      return;
    }
    const origem: any = snap.data();
    const numero = await proximoNumeroOrcamento();
    const { token, tokenHash } = novoToken();
    const dias = Number(origem.validadeDias) || 7;
    const doc = {
      clienteId: origem.clienteId || null,
      leadId: origem.leadId || null,
      cliente: origem.cliente,
      itens: origem.itens,
      subtotalCentavos: origem.subtotalCentavos,
      descontoCentavos: origem.descontoCentavos || 0,
      frete: origem.frete,
      totalCentavos: origem.totalCentavos,
      validadeDias: dias,
      validoAte: admin.firestore.Timestamp.fromDate(new Date(Date.now() + dias * 24 * 60 * 60 * 1000)),
      condicoesPagamento: origem.condicoesPagamento || '',
      observacoes: origem.observacoes || '',
      origemVenda: origem.origemVenda || null,
      numero,
      status: 'rascunho' as StatusOrcamento,
      token,
      tokenHash,
      historico: [{ status: 'rascunho', em: new Date().toISOString(), por: req.usuario?.email || null }],
      visualizacoes: 0,
      ultimaVisualizacaoEm: null,
      pedidoId: null,
      pedidoNumero: null,
      criadoEm: admin.firestore.FieldValue.serverTimestamp(),
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    };
    const ref = await db.collection(COLECAO).add(doc);
    const salvo = await ref.get();
    await registrarAuditoria(
      'CRIACAO_ORCAMENTO',
      `Orçamento ${numero} criado por duplicação de ${origem.numero}`,
      null,
      req.usuario
    );
    res.status(201).json(publicarOrcamento(ref.id, salvo.data()));
  } catch (error) {
    next(error);
  }
}

// ---------- PDF e e-mail ----------

async function responderPdf(res: Response, dados: any) {
  const pdf = await gerarPdfOrcamento(publicarOrcamento('', dados, true));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="orcamento-${dados.numero || 'ark'}.pdf"`);
  res.status(200).send(pdf);
}

export async function pdfOrcamentoAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramTexto(req.params.id);
    const snap = await db.collection(COLECAO).doc(id).get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Orçamento não encontrado.' });
      return;
    }
    const dados = await aplicarExpiracao(id, snap.data() as any);
    await responderPdf(res, dados);
  } catch (error) {
    next(error);
  }
}

export async function enviarEmailOrcamento(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramTexto(req.params.id);
    const snap = await db.collection(COLECAO).doc(id).get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Orçamento não encontrado.' });
      return;
    }
    const dados = await aplicarExpiracao(id, snap.data() as any);
    const email = texto(req.body?.email, 120).toLowerCase() || String(dados.cliente?.email || '');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      res.status(400).json({ error: 'Informe um e-mail válido do cliente para enviar o orçamento.' });
      return;
    }
    const publicado = publicarOrcamento(id, dados);
    const pdf = await gerarPdfOrcamento(publicarOrcamento(id, dados, true));
    const resultado = await enviarOrcamentoEmail({
      para: email,
      nomeCliente: dados.cliente?.nome || 'Cliente',
      numero: dados.numero,
      totalCentavos: dados.totalCentavos,
      validoAte: publicado.validoAte,
      linkPublico: publicado.linkPublico,
      pdfBase64: pdf.toString('base64'),
    });
    if (!resultado.enviado) {
      res.status(502).json({ error: resultado.motivo || 'Não foi possível enviar o e-mail.' });
      return;
    }
    if (dados.status === 'rascunho') {
      await db.collection(COLECAO).doc(id).update({
        status: 'enviado',
        historico: [
          ...(Array.isArray(dados.historico) ? dados.historico : []),
          { status: 'enviado', em: new Date().toISOString(), por: req.usuario?.email || null },
        ],
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    await registrarAuditoria(
      'ENVIO_ORCAMENTO_EMAIL',
      `Orçamento ${dados.numero} enviado por e-mail`,
      email,
      req.usuario
    );
    res.status(200).json({ enviado: true, email });
  } catch (error) {
    next(error);
  }
}

// ---------- Conversão em pedido ----------

function gerarNumeroPedido(): string {
  const agora = new Date();
  const data = `${agora.getFullYear()}${String(agora.getMonth() + 1).padStart(2, '0')}${String(
    agora.getDate()
  ).padStart(2, '0')}`;
  return `ARK-${data}-${String(Math.floor(1000 + Math.random() * 9000))}`;
}

// POST /api/orcamentos/:id/converter { formaPagamento: 'PIX' | 'COMBINADO' }
// Cria o pedido no formato do checkout. PIX exige CPF + e-mail do
// cliente (o Mercado Pago pede os dois); sem isso, o caminho é
// pagamento combinado e o dono confirma na mão no painel.
export async function converterOrcamentoEmPedido(req: Request, res: Response, next: NextFunction) {
  try {
    const id = paramTexto(req.params.id);
    const formaPagamento = String(req.body?.formaPagamento || 'COMBINADO').toUpperCase();
    if (!['PIX', 'COMBINADO'].includes(formaPagamento)) {
      res.status(400).json({ error: 'Forma de pagamento inválida (PIX ou combinado).' });
      return;
    }
    const orcRef = db.collection(COLECAO).doc(id);
    const snap = await orcRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Orçamento não encontrado.' });
      return;
    }
    const orcamento = await aplicarExpiracao(id, snap.data() as any);

    // Idempotente: já convertido devolve o pedido existente.
    if (orcamento.pedidoId) {
      res.status(200).json({
        pedidoId: orcamento.pedidoId,
        pedidoNumero: orcamento.pedidoNumero,
        jaConvertido: true,
      });
      return;
    }
    if (orcamento.status !== 'aprovado') {
      res.status(409).json({ error: 'Só orçamento aprovado vira pedido. Aprove antes de converter.' });
      return;
    }

    const cliente = orcamento.cliente || {};
    const documento = somenteDigitos(cliente.documento);
    if (formaPagamento === 'PIX') {
      if (documento.length !== 11) {
        res.status(400).json({
          error:
            'Para gerar Pix o cliente precisa de CPF cadastrado. Complete o cadastro ou converta como pagamento combinado.',
        });
        return;
      }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(cliente.email || ''))) {
        res.status(400).json({
          error:
            'Para gerar Pix o cliente precisa de e-mail cadastrado. Complete o cadastro ou converta como pagamento combinado.',
        });
        return;
      }
    }

    const entrega = orcamento.frete?.tipo === 'RETIRADA' ? 'RETIRADA' : 'ENTREGA';
    const enderecoCliente = cliente.endereco || orcamento.frete?.destino || null;
    const numeroPedido = gerarNumeroPedido();
    const pedidoRef = db.collection('pedidos').doc();

    const montarPedido = (freteCodigo: string | null) => ({
      numero: numeroPedido,
      status: 'AGUARDANDO_PAGAMENTO',
      itens: (orcamento.itens || []).map((item: any) => ({
        // Item livre: produtoId '' — o abate de estoque ignora.
        produtoId: item.produtoId || '',
        titulo: item.titulo,
        precoCentavos: item.precoCentavos,
        precoOriginalCentavos: item.precoOriginalCentavos ?? item.precoCentavos,
        promocaoAplicada: Boolean(item.promocaoAplicada),
        quantidade: item.quantidade,
        subtotalCentavos: item.subtotalCentavos,
      })),
      subtotalCentavos: orcamento.subtotalCentavos,
      descontoCentavos: orcamento.descontoCentavos || 0,
      freteCentavos: orcamento.frete?.valorCentavos || 0,
      freteACombinar: false,
      freteCodigo,
      freteCotacaoId: freteCodigo,
      totalCentavos: orcamento.totalCentavos,
      entrega,
      comprador: {
        nome: cliente.nome || 'Cliente',
        cpf: documento.length === 11 ? documento : '',
        documento,
        telefone: somenteDigitos(cliente.telefone),
        email: String(cliente.email || '').toLowerCase(),
      },
      endereco: entrega === 'ENTREGA' ? enderecoCliente : null,
      observacoes: `Pedido gerado do orçamento ${orcamento.numero}. ${orcamento.observacoes || ''}`.trim().slice(0, 500),
      origemVenda: orcamento.origemVenda || null,
      clienteId: orcamento.clienteId || null,
      orcamentoId: id,
      orcamentoNumero: orcamento.numero,
      formaPagamentoOrcamento: formaPagamento,
      eventos: [montarEventoPedido('CRIADO', `Pedido criado a partir do orçamento ${orcamento.numero}`)],
      pagamento: null,
      criadoEm: admin.firestore.FieldValue.serverTimestamp(),
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      pagoEm: null,
      emailConfirmacaoEnviadoEm: null,
      emailConfirmacaoId: null,
    });

    const codigoFrete =
      orcamento.frete?.tipo === 'CODIGO' ? normalizarCodigo(orcamento.frete.codigoFrete) : '';

    await db.runTransaction(async (tx) => {
      // Leituras antes das escritas (regra do Firestore).
      const orcSnap = await tx.get(orcRef);
      const orcAtual: any = orcSnap.data();
      if (orcAtual?.pedidoId) throw new ErroValidacao('Este orçamento já virou pedido.');
      let cotacaoRef: any = null;
      if (codigoFrete) {
        cotacaoRef = db.collection('cotacoes_frete').doc(codigoFrete);
        const cotSnap: any = await tx.get(cotacaoRef as any);
        if (!cotSnap.exists) throw new ErroValidacao('A cotação de frete deste orçamento não existe mais.');
        const cotacao: any = cotSnap.data();
        if (cotacao.status !== 'ATIVA' || codigoExpirado(cotacao.expiraEm)) {
          throw new ErroValidacao(
            'A cotação de frete deste orçamento expirou ou já foi usada. Gere uma nova cotação e atualize o orçamento.'
          );
        }
      }
      tx.set(pedidoRef, montarPedido(codigoFrete || null));
      if (cotacaoRef) {
        tx.update(cotacaoRef, {
          status: 'USADA',
          pedidoId: pedidoRef.id,
          pedidoNumero: numeroPedido,
          usadoEm: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
      tx.update(orcRef, {
        pedidoId: pedidoRef.id,
        pedidoNumero: numeroPedido,
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
    });

    await registrarAuditoria(
      'CONVERSAO_ORCAMENTO',
      `Orçamento ${orcamento.numero} convertido no pedido ${numeroPedido}`,
      `Forma: ${formaPagamento}`,
      req.usuario
    );
    res.status(201).json({ pedidoId: pedidoRef.id, pedidoNumero: numeroPedido, jaConvertido: false });
  } catch (error: any) {
    if (error instanceof ErroValidacao) {
      res.status(400).json({ error: error.message });
      return;
    }
    next(error);
  }
}

// ---------- Link público ----------

async function buscarPorToken(token: string): Promise<{ id: string; dados: any } | null> {
  if (!token || token.length < 20 || token.length > 100) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const snap = await db.collection(COLECAO).where('tokenHash', '==', tokenHash).limit(1).get();
  if (snap.empty) return null;
  const doc = snap.docs[0];
  const dados = await aplicarExpiracao(doc.id, doc.data() as any);
  return { id: doc.id, dados };
}

export async function obterOrcamentoPublico(req: Request, res: Response, next: NextFunction) {
  try {
    const achado = await buscarPorToken(paramTexto(req.params.token));
    if (!achado) {
      res.status(404).json({ error: 'Orçamento não encontrado. Confira o link.' });
      return;
    }
    // Registro de visualização (nunca quebra a leitura).
    db.collection(COLECAO)
      .doc(achado.id)
      .update({
        visualizacoes: admin.firestore.FieldValue.increment(1),
        ultimaVisualizacaoEm: admin.firestore.FieldValue.serverTimestamp(),
      })
      .catch(() => undefined);
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.status(200).json(publicarOrcamento(achado.id, achado.dados, true));
  } catch (error) {
    next(error);
  }
}

export async function pdfOrcamentoPublico(req: Request, res: Response, next: NextFunction) {
  try {
    const achado = await buscarPorToken(paramTexto(req.params.token));
    if (!achado) {
      res.status(404).json({ error: 'Orçamento não encontrado. Confira o link.' });
      return;
    }
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    await responderPdf(res, achado.dados);
  } catch (error) {
    next(error);
  }
}
