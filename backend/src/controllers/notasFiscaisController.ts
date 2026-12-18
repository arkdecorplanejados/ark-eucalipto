// ============================================================
// 🧾 NOTAS FISCAIS — emissão NF-e via Notaas (Módulo
// Comercial, Etapa 4)
// ------------------------------------------------------------
//  GET  /api/notas-fiscais                  lista + ambiente
//  GET  /api/notas-fiscais/pedido/:id       conferência/teste
//  POST /api/notas-fiscais/testar           { pedidoId }
//  POST /api/notas-fiscais/emitir           { pedidoId }
//  GET  /api/notas-fiscais/:id              detalhe
//  POST /api/notas-fiscais/:id/consultar    status na Notaas
//  GET  /api/notas-fiscais/:id/documento/:tipo  DANFE/XML (Etapa 26)
//  POST /api/notas-fiscais/:id/cancelar     { justificativa }
//  POST /api/notas-fiscais/:id/carta-correcao { texto }
//  POST /api/notas-fiscais/:id/reenviar     { canal }
//  PATCH /api/notas-fiscais/:id/editar      { ajustes } (Etapa 5)
//  GET  /api/notas-fiscais/origens          clientes/orçamentos/pedidos (Etapa 12)
//  POST /api/notas-fiscais/rascunho         cria rascunho avulso (Etapa 12)
//  testar/emitir aceitam { notaId } ou { pedidoId } (Etapa 12)
//  DELETE /api/notas-fiscais/:id            excluir rascunho (Etapa 5)
//  POST /api/notas-fiscais/webhook/notaas   (público, assinado)
//
// Coleção `notas_fiscais`: um documento por TENTATIVA, com id
// determinístico pedido+ambiente (+sufixo nas retentativas
// após rejeição/cancelamento). A `referencia` enviada à
// Notaas é o próprio id do documento — é ela que resolve
// timeout sem duplicar nota: consulta-se pela referência
// antes de qualquer reemissão.
//
// Emissão só de pedido pago ou convertido de orçamento
// aprovado, e só depois de passar no teste pré-transmissão
// (lib/notaFiscal.ts). Sem NOTAAS_API_KEY no Render, testar
// funciona e emitir devolve erro claro sem transmitir nada.
// ============================================================

import { Request, Response } from 'express';
import { db } from '../lib/firebase.js';
import { registrarAuditoria } from '../lib/auditoria.js';
import { enviarNotaFiscalEmail } from '../lib/email.js';
import {
  CONFIG_FISCAL_PADRAO,
  ConfigFiscalEmpresa,
  FiscalProduto,
  fiscalProdutoPadrao,
} from '../lib/fiscal.js';
import {
  aplicarAjustesNota,
  montarNotaAvulsa,
  montarNotaDoPedido,
  payloadNotaas,
  resolverCodigosMunicipioNota,
  testarNotaMontada,
  traduzirMotivoSefaz,
  AjustesNota,
  NotaMontada,
} from '../lib/notaFiscal.js';
import {
  baixarDocumentoNotaas,
  cancelarNfeNotaas,
  cartaCorrecaoNotaas,
  conferirAssinaturaWebhook,
  consultarNfeNotaas,
  cStatAutorizada,
  cStatCancelada,
  emitirNfeNotaas,
  lerEstadoNota,
  notaasConfigurada,
  EstadoNotaNotaas,
} from '../lib/notaas.js';

const COLECAO = 'notas_fiscais';

// Etapa 15 — o Firestore rejeita `undefined` em qualquer
// profundidade ("Cannot use undefined as a Firestore value").
// Remove chaves undefined recursivamente antes de gravar;
// null, 0, '' e false sao preservados.
function semUndefined<T>(valor: T): T {
  if (Array.isArray(valor)) {
    return valor.map((item) => semUndefined(item)) as T;
  }
  if (valor && typeof valor === 'object') {
    const limpo: any = {};
    for (const [chave, v] of Object.entries(valor as any)) {
      if (v !== undefined) limpo[chave] = semUndefined(v);
    }
    return limpo;
  }
  return valor;
}

const paramTexto = (valor: string | string[] | undefined): string =>
  Array.isArray(valor) ? String(valor[0] || '') : String(valor || '');

function usuarioDe(req: Request): { uid?: string; email?: string } {
  const u = (req as any).usuario || {};
  return { uid: u.uid, email: u.email };
}

function agora(): string {
  return new Date().toISOString();
}

async function carregarEmpresa(): Promise<{ empresa: ConfigFiscalEmpresa; configurada: boolean }> {
  const snap = await db.collection('fiscal').doc('empresa').get();
  const salva = snap.exists ? (snap.data() as any) : null;
  const empresa = salva
    ? {
        ...CONFIG_FISCAL_PADRAO,
        ...salva,
        endereco: { ...CONFIG_FISCAL_PADRAO.endereco, ...(salva.endereco || {}) },
      }
    : CONFIG_FISCAL_PADRAO;
  return { empresa, configurada: !!salva };
}

async function carregarFiscais(): Promise<Map<string, FiscalProduto>> {
  const snap = await db.collection('produtos_fiscal').get();
  const mapa = new Map<string, FiscalProduto>();
  snap.docs.forEach((d: any) => {
    mapa.set(d.id, { ...fiscalProdutoPadrao(d.id), ...(d.data() as any), produtoId: d.id });
  });
  return mapa;
}

interface ContextoNota {
  pedido: any | null;
  // Etapa 12: nota avulsa (sem pedido) — documento já criado
  // pelo Cadastrar NF-e; testar/emitir trabalham sobre ele.
  notaId: string | null;
  rotulo: string;
  cliente: any | null;
  empresa: ConfigFiscalEmpresa;
  empresaConfigurada: boolean;
  nota: NotaMontada;
  teste: { erros: string[]; avisos: string[] };
  // Ajustes manuais do rascunho (Etapa 5), reaplicados em
  // toda montagem para a edição não se perder no Testar/Emitir.
  ajustes: AjustesNota | null;
}

async function montarContexto(pedidoId: string): Promise<ContextoNota | null> {
  const pedidoSnap = await db.collection('pedidos').doc(pedidoId).get();
  if (!pedidoSnap.exists) return null;
  const pedido = { id: pedidoSnap.id, ...(pedidoSnap.data() as any) };

  let cliente: any = null;
  if (pedido.clienteId) {
    const clienteSnap = await db.collection('clientes').doc(String(pedido.clienteId)).get();
    if (clienteSnap.exists) cliente = { id: clienteSnap.id, ...(clienteSnap.data() as any) };
  }

  const [{ empresa, configurada }, fiscais] = await Promise.all([
    carregarEmpresa(),
    carregarFiscais(),
  ]);
  const montada = montarNotaDoPedido(pedido, cliente, empresa, fiscais);
  // Etapa 5: se o rascunho (ou a última rejeitada) deste
  // pedido neste ambiente foi editado à mão, reaplica os
  // ajustes sobre a nota montada antes de testar/transmitir.
  const existentes = await notasDoPedido(pedidoId, montada.ambiente);
  const comAjustes = [...existentes]
    .reverse()
    .find(
      (n) =>
        ['rascunho', 'testada', 'rejeitada'].includes(n.status) &&
        n.ajustes &&
        typeof n.ajustes === 'object'
    );
  const ajustes: AjustesNota | null = comAjustes?.ajustes || null;
  const nota = aplicarAjustesNota(montada, ajustes, fiscais);
  // Etapa 20: código IBGE do município (destinatário e
  // local de entrega) resolvido antes do teste — a Notaas
  // exige codigoMunicipio de 7 dígitos.
  await resolverCodigosMunicipioNota(nota);
  const teste = testarNotaMontada(nota, pedido, empresa);
  if (ajustes) {
    teste.avisos.push(
      'Nota com ajustes manuais (botão Editar): confira destinatário, itens e valores — eles diferem do pedido original.'
    );
  }
  if (!configurada) {
    teste.avisos.push('Configuração fiscal da empresa ainda não salva na tela Fiscal — usando o padrão do SG. Salve lá antes de emitir em produção.');
  }
  if (!notaasConfigurada()) {
    teste.avisos.push('Chave da Notaas ainda não configurada no servidor (NOTAAS_API_KEY no Render): o teste funciona, mas transmitir fica bloqueado até configurar.');
  }
  return {
    pedido,
    notaId: null,
    rotulo: `pedido ${pedido.numero || pedidoId}`,
    cliente,
    empresa,
    empresaConfigurada: configurada,
    nota,
    teste,
    ajustes,
  };
}

// Etapa 12 — contexto da nota avulsa: monta dos ajustes
// gravados no rascunho (preenchimento manual no modal de
// cadastro), sem pedido por trás.
async function montarContextoAvulso(
  notaDoc: any,
  ajustesOverride?: AjustesNota | null
): Promise<ContextoNota> {
  const [{ empresa, configurada }, fiscais] = await Promise.all([
    carregarEmpresa(),
    carregarFiscais(),
  ]);
  const ajustes: AjustesNota | null =
    ajustesOverride !== undefined ? ajustesOverride : notaDoc.ajustes || null;
  const nota = montarNotaAvulsa(empresa, fiscais, ajustes);
  // Etapa 20: código IBGE do município resolvido antes do
  // teste/transmissão (ver montarContexto).
  await resolverCodigosMunicipioNota(nota);
  const teste = testarNotaMontada(nota, null, empresa);
  if (notaDoc.pedidoOrigemId) {
    const irmas = await notasDoPedido(String(notaDoc.pedidoOrigemId), nota.ambiente);
    if (irmas.some((n) => ['autorizada', 'transmitindo'].includes(n.status))) {
      teste.avisos.push(
        'O pedido de origem já tem NF-e autorizada ou transmitindo neste ambiente. Transmitir esta nota duplicaria a venda — confira antes.'
      );
    }
  }
  if (!configurada) {
    teste.avisos.push('Configuração fiscal da empresa ainda não salva — usando o padrão do SG. Salve na aba Configuração fiscal antes de emitir em produção.');
  }
  if (!notaasConfigurada()) {
    teste.avisos.push('Chave da Notaas ainda não configurada no servidor (NOTAAS_API_KEY no Render): o teste funciona, mas transmitir fica bloqueado até configurar.');
  }
  return {
    pedido: null,
    notaId: notaDoc.id,
    rotulo: notaDoc.orcamentoNumero
      ? `orçamento ${notaDoc.orcamentoNumero}`
      : notaDoc.pedidoNumero
        ? `pedido ${notaDoc.pedidoNumero}`
        : 'nota avulsa',
    cliente: null,
    empresa,
    empresaConfigurada: configurada,
    nota,
    teste,
    ajustes,
  };
}

// Resolve o contexto pelo corpo da requisição: { notaId }
// (rascunho já criado, avulso ou de pedido) ou { pedidoId }
// (fluxo clássico vindo de Pedidos).
async function contextoDaRequisicao(req: Request): Promise<ContextoNota | null> {
  const notaId = String(req.body?.notaId || '').trim();
  if (notaId) {
    const snap = await db.collection(COLECAO).doc(notaId).get();
    if (!snap.exists) return null;
    const doc: any = { id: snap.id, ...(snap.data() as any) };
    if (doc.pedidoId) {
      const ctx = await montarContexto(String(doc.pedidoId));
      if (ctx) ctx.notaId = doc.id;
      return ctx;
    }
    return montarContextoAvulso(doc);
  }
  const pedidoId = String(req.body?.pedidoId || '').trim();
  if (!pedidoId) return null;
  return montarContexto(pedidoId);
}

async function notasDoPedido(pedidoId: string, ambiente: string): Promise<any[]> {
  const snap = await db.collection(COLECAO).where('pedidoId', '==', pedidoId).get();
  return snap.docs
    .map((d: any) => ({ id: d.id, ...(d.data() as any) }))
    .filter((n: any) => n.ambiente === ambiente)
    .sort((a: any, b: any) => String(a.criadoEm || '').localeCompare(String(b.criadoEm || '')));
}

function resumoNota(doc: any): any {
  const { xml, ...resto } = doc || {};
  return { ...resto, temXml: Boolean(xml) };
}

function entradaHistorico(tipo: string, descricao: string, req?: Request): any {
  return {
    em: agora(),
    tipo,
    descricao,
    usuario: req ? usuarioDe(req).email || null : null,
  };
}

// Grava/atualiza o rascunho da tentativa atual com a nota
// montada e o resultado do teste. Nunca toca em nota
// autorizada/transmitindo/cancelada.
async function gravarRascunho(
  ctx: ContextoNota,
  req: Request,
  status: 'rascunho' | 'testada'
): Promise<any> {
  // Etapa 12: nota avulsa grava no próprio documento criado
  // pelo Cadastrar NF-e (id único, sem pedido por trás).
  if (!ctx.pedido && ctx.notaId) {
    const ref = db.collection(COLECAO).doc(ctx.notaId);
    const snap = await ref.get();
    const base: any = snap.exists ? snap.data() : {};
    if (['autorizada', 'transmitindo'].includes(base.status)) {
      return { id: ctx.notaId, ...base };
    }
    const doc = {
      ...base,
      pedidoId: null,
      ambiente: ctx.nota.ambiente,
      serie: ctx.nota.serie,
      numero: base.numero ?? null,
      chaveAcesso: base.chaveAcesso ?? null,
      protocolo: base.protocolo ?? null,
      status,
      naturezaTipo: ctx.nota.naturezaTipo,
      ajustes: ctx.ajustes ?? base.ajustes ?? null,
      editadoManualmente: true,
      destinatario: ctx.nota.destinatario,
      itens: ctx.nota.itens,
      subtotalCentavos: ctx.nota.subtotalCentavos,
      descontoCentavos: ctx.nota.descontoCentavos,
      freteCentavos: ctx.nota.freteCentavos,
      totalCentavos: ctx.nota.totalCentavos,
      teste: { ...ctx.teste, testadoEm: agora() },
      criadoEm: base.criadoEm || agora(),
      atualizadoEm: agora(),
      historico: [
        ...(Array.isArray(base.historico) ? base.historico : []),
        entradaHistorico(
          'TESTE',
          ctx.teste.erros.length
            ? `Teste com ${ctx.teste.erros.length} erro(s) e ${ctx.teste.avisos.length} aviso(s).`
            : `Teste aprovado (${ctx.teste.avisos.length} aviso(s)).`,
          req
        ),
      ],
    };
    await ref.set(semUndefined(doc), { merge: true });
    return { id: ctx.notaId, ...doc };
  }
  const existentes = await notasDoPedido(ctx.pedido!.id, ctx.nota.ambiente);
  const ativa = existentes.find((n) => ['autorizada', 'transmitindo'].includes(n.status));
  if (ativa) return ativa;
  const reutilizavel = existentes.find((n) => ['rascunho', 'testada'].includes(n.status));
  const id =
    reutilizavel?.id ||
    (existentes.length === 0
      ? `${ctx.pedido!.id}_${ctx.nota.ambiente}`
      : `${ctx.pedido!.id}_${ctx.nota.ambiente}_${existentes.length + 1}`);
  const ref = db.collection(COLECAO).doc(id);
  const base = reutilizavel || {};
  const doc = {
    ...base,
    pedidoId: ctx.pedido!.id,
    pedidoNumero: ctx.pedido!.numero || null,
    orcamentoId: ctx.pedido!.orcamentoId || null,
    orcamentoNumero: ctx.pedido!.orcamentoNumero || null,
    clienteId: ctx.pedido!.clienteId || null,
    ambiente: ctx.nota.ambiente,
    serie: ctx.nota.serie,
    numero: base.numero ?? null,
    chaveAcesso: base.chaveAcesso ?? null,
    protocolo: base.protocolo ?? null,
    status,
    naturezaTipo: ctx.nota.naturezaTipo,
    ajustes: ctx.ajustes ?? base.ajustes ?? null,
    editadoManualmente: Boolean(ctx.ajustes ?? base.ajustes),
    destinatario: ctx.nota.destinatario,
    itens: ctx.nota.itens,
    subtotalCentavos: ctx.nota.subtotalCentavos,
    descontoCentavos: ctx.nota.descontoCentavos,
    freteCentavos: ctx.nota.freteCentavos,
    totalCentavos: ctx.nota.totalCentavos,
    teste: { ...ctx.teste, testadoEm: agora() },
    criadoEm: base.criadoEm || agora(),
    atualizadoEm: agora(),
    historico: [
      ...(Array.isArray(base.historico) ? base.historico : []),
      entradaHistorico(
        'TESTE',
        ctx.teste.erros.length
          ? `Teste com ${ctx.teste.erros.length} erro(s) e ${ctx.teste.avisos.length} aviso(s).`
          : `Teste aprovado (${ctx.teste.avisos.length} aviso(s)).`,
        req
      ),
    ],
  };
  await ref.set(semUndefined(doc), { merge: true });
  return { id, ...doc };
}

// Aplica o estado vindo da Notaas no documento da nota.
async function aplicarEstado(
  notaId: string,
  estado: EstadoNotaNotaas,
  req?: Request
): Promise<any> {
  const ref = db.collection(COLECAO).doc(notaId);
  const snap = await ref.get();
  if (!snap.exists) return null;
  const atual: any = snap.data();
  let status = atual.status;
  // Etapa 26: cancelamento VENCE a autorização. O
  // consolidado mantém fiscal.cStat=100 mesmo com
  // status="cancelled"/evento 110111 — testar o 100 antes
  // fazia a nota cancelada voltar para "autorizada" a cada
  // consulta (prova em produção, NF-e nº 2 série 4). Nota
  // já cancelada nunca rebaixa para autorizada.
  if (estado.cancelada || atual.status === 'cancelada') status = 'cancelada';
  else if (cStatAutorizada(estado.cStat)) status = 'autorizada';
  else if (estado.cStat && atual.status === 'transmitindo') status = 'rejeitada';

  const motivo =
    status === 'cancelada'
      ? traduzirMotivoSefaz(estado.cStatCancelamento, estado.xMotivo) ||
        'Cancelamento registrado na SEFAZ.'
      : traduzirMotivoSefaz(estado.cStat, estado.xMotivo);
  const doc = {
    ...atual,
    status,
    notaasInvoiceId: estado.invoiceId || atual.notaasInvoiceId || null,
    numero: estado.numero ?? atual.numero ?? null,
    serie: estado.serie ?? atual.serie ?? null,
    chaveAcesso: estado.chaveAcesso || atual.chaveAcesso || null,
    protocolo: estado.protocolo || atual.protocolo || null,
    // Na cancelada, o cStat gravado é o do cancelamento
    // (101/135/151/155) quando houver — não o 100 antigo.
    cStat:
      (status === 'cancelada' ? estado.cStatCancelamento : null) ||
      estado.cStat ||
      atual.cStat ||
      null,
    xMotivo: estado.xMotivo || atual.xMotivo || null,
    motivoSefaz: motivo || atual.motivoSefaz || null,
    autorizadaEm: atual.autorizadaEm || (status === 'autorizada' ? agora() : null),
    // Etapa 25: registro do cancelamento; DANFE/XML preservados
    canceladaEm: atual.canceladaEm || (status === 'cancelada' ? estado.canceladaEm || agora() : null),
    protocoloCancelamento:
      estado.protocoloCancelamento || atual.protocoloCancelamento || null,
    justificativaCancelamento:
      estado.justificativaCancelamento || atual.justificativaCancelamento || null,
    linkXml: estado.xmlUrl || atual.linkXml || null,
    linkDanfe: estado.danfeUrl || atual.linkDanfe || null,
    xml: estado.xml || atual.xml || null,
    atualizadoEm: agora(),
    historico: [
      ...(Array.isArray(atual.historico) ? atual.historico : []),
      entradaHistorico(
        'STATUS',
        `Status ${status}${estado.cStat ? ` (SEFAZ ${estado.cStat})` : ''}${motivo ? `: ${motivo}` : ''}`,
        req
      ),
    ],
  };
  await ref.set(semUndefined(doc), { merge: true });
  return { id: notaId, ...doc };
}

// ------------------------------------------------------------
// GET /api/notas-fiscais — lista (busca/status no servidor)
// ------------------------------------------------------------
export const listarNotas = async (req: Request, res: Response): Promise<void> => {
  try {
    const { empresa } = await carregarEmpresa();
    const snap = await db.collection(COLECAO).orderBy('criadoEm', 'desc').limit(200).get();
    let notas = snap.docs.map((d: any) => resumoNota({ id: d.id, ...(d.data() as any) }));
    const status = String(req.query.status || '').trim();
    const busca = String(req.query.q || '').trim().toLowerCase();
    if (status) notas = notas.filter((n: any) => n.status === status);
    if (busca) {
      notas = notas.filter((n: any) =>
        [n.pedidoNumero, n.destinatario?.nome, n.destinatario?.documento, n.chaveAcesso, n.numero]
          .filter(Boolean)
          .some((v: any) => String(v).toLowerCase().includes(busca))
      );
    }
    res.status(200).json({
      notas,
      ambiente: empresa.ambienteNfe,
      serie: empresa.serieNfe,
      notaasConfigurada: notaasConfigurada(),
    });
  } catch (error) {
    console.error('Erro ao listar notas fiscais:', error);
    res.status(500).json({ error: 'Erro interno ao listar as notas fiscais.' });
  }
};

// ------------------------------------------------------------
// GET /api/notas-fiscais/pedido/:pedidoId — tela de conferência
// (monta + testa sem gravar nem transmitir)
// ------------------------------------------------------------
export const conferirPedido = async (req: Request, res: Response): Promise<void> => {
  try {
    const pedidoId = paramTexto(req.params.pedidoId);
    const ctx = await montarContexto(pedidoId);
    if (!ctx) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    const existentes = await notasDoPedido(pedidoId, ctx.nota.ambiente);
    res.status(200).json({
      pedido: {
        id: ctx.pedido!.id,
        numero: ctx.pedido!.numero || null,
        status: ctx.pedido!.status || null,
        totalCentavos: ctx.pedido!.totalCentavos || null,
        orcamentoNumero: ctx.pedido!.orcamentoNumero || null,
      },
      nota: ctx.nota,
      teste: ctx.teste,
      notasExistentes: existentes.map(resumoNota),
      notaasConfigurada: notaasConfigurada(),
    });
  } catch (error) {
    console.error('Erro ao conferir pedido para NF-e:', error);
    res.status(500).json({ error: 'Erro interno ao montar a conferência da nota.' });
  }
};

// ------------------------------------------------------------
// POST /api/notas-fiscais/testar — botão Testar (grava o
// rascunho testado; nunca transmite)
// ------------------------------------------------------------
export const testarNota = async (req: Request, res: Response): Promise<void> => {
  try {
    const ctx = await contextoDaRequisicao(req);
    if (!ctx) {
      res.status(404).json({ error: 'Nota ou pedido não encontrado para testar.' });
      return;
    }
    const nota = await gravarRascunho(ctx, req, ctx.teste.erros.length ? 'rascunho' : 'testada');
    await registrarAuditoria(
      'TESTE_NFE',
      `Teste de NF-e (${ctx.rotulo}, ${ctx.nota.ambiente}): ${ctx.teste.erros.length} erro(s), ${ctx.teste.avisos.length} aviso(s).`,
      `Nota ${nota.id} · ambiente ${ctx.nota.ambiente}`,
      usuarioDe(req)
    );
    res.status(200).json({ nota: resumoNota(nota), montada: ctx.nota, teste: ctx.teste });
  } catch (error) {
    console.error('Erro ao testar NF-e:', error);
    res.status(500).json({ error: 'Erro interno ao testar a nota.' });
  }
};

// ------------------------------------------------------------
// POST /api/notas-fiscais/emitir — transmite via Notaas.
// Idempotente: nota autorizada/transmitindo do mesmo pedido
// no mesmo ambiente bloqueia nova emissão (409 com a nota).
// ------------------------------------------------------------
export const emitirNota = async (req: Request, res: Response): Promise<void> => {
  try {
    const ctx = await contextoDaRequisicao(req);
    if (!ctx) {
      res.status(404).json({ error: 'Nota ou pedido não encontrado para emitir.' });
      return;
    }
    const pedidoId = ctx.pedido?.id || '';
    if (ctx.teste.erros.length) {
      const nota = await gravarRascunho(ctx, req, 'rascunho');
      res.status(422).json({
        error: 'A nota não passou no teste. Corrija os erros antes de transmitir.',
        teste: ctx.teste,
        nota: resumoNota(nota),
      });
      return;
    }
    if (!notaasConfigurada()) {
      res.status(503).json({
        error:
          'Chave da Notaas não configurada no servidor. Crie a conta grátis, cadastre o CNPJ com o certificado e coloque a chave em NOTAAS_API_KEY no Render.',
        teste: ctx.teste,
      });
      return;
    }

    // Trava de idempotência dentro de transação sobre o
    // documento da tentativa. Nota avulsa não tem irmãs por
    // pedido: a trava é o status do próprio documento.
    const existentes = pedidoId ? await notasDoPedido(pedidoId, ctx.nota.ambiente) : [];
    const ativa = existentes.find((n) => ['autorizada', 'transmitindo'].includes(n.status));
    if (ativa) {
      res.status(409).json({
        error:
          ativa.status === 'autorizada'
            ? 'Este pedido já tem NF-e autorizada neste ambiente. Não emita de novo.'
            : 'Já existe uma transmissão em andamento para este pedido. Consulte o status antes de tentar de novo.',
        nota: resumoNota(ativa),
      });
      return;
    }
    const rascunho = await gravarRascunho(ctx, req, 'testada');
    const ref = db.collection(COLECAO).doc(rascunho.id);
    const travou = await db.runTransaction(async (tx: any) => {
      const snap = await tx.get(ref);
      const atual: any = snap.exists ? snap.data() : null;
      if (!atual || ['autorizada', 'transmitindo'].includes(atual.status)) return false;
      tx.set(
        ref,
        {
          status: 'transmitindo',
          atualizadoEm: agora(),
          historico: [
            ...(Array.isArray(atual.historico) ? atual.historico : []),
            entradaHistorico('EMISSAO', `Transmitindo para a Notaas (${ctx.nota.ambiente}, série ${ctx.nota.serie}).`, req),
          ],
        },
        { merge: true }
      );
      return true;
    });
    if (!travou) {
      const snap = await ref.get();
      res.status(409).json({
        error: 'Esta nota já está transmitindo ou autorizada. Consulte o status.',
        nota: resumoNota({ id: ref.id, ...(snap.data() as any) }),
      });
      return;
    }

    const resultado = await emitirNfeNotaas(payloadNotaas(ctx.nota, rascunho.id));
    if (!resultado.ok) {
      if (resultado.httpStatus === 0) {
        // Timeout/rede: a nota pode ter ido. NÃO reemite;
        // resolve consultando pela referência.
        const consulta = await consultarNfeNotaas(rascunho.id);
        if (consulta.ok) {
          const nota = await aplicarEstado(rascunho.id, lerEstadoNota(consulta.dados), req);
          res.status(200).json({ nota: resumoNota(nota), aviso: 'A transmissão demorou e o status foi confirmado por consulta.' });
          return;
        }
        res.status(202).json({
          error:
            'A transmissão demorou e não deu para confirmar. A nota ficou como "transmitindo": use Consultar status em instantes — não emita de novo.',
          nota: resumoNota({ ...rascunho, status: 'transmitindo' }),
        });
        return;
      }
      // Recusa clara da Notaas antes da SEFAZ: volta a
      // rejeitada com o motivo, liberando nova tentativa.
      const refSnap = await ref.get();
      const atual: any = refSnap.data() || {};
      const doc = {
        ...atual,
        status: 'rejeitada',
        motivoSefaz: resultado.erro || 'A Notaas recusou a operação.',
        atualizadoEm: agora(),
        historico: [
          ...(Array.isArray(atual.historico) ? atual.historico : []),
          entradaHistorico('REJEICAO', resultado.erro || 'A Notaas recusou a operação.', req),
        ],
      };
      await ref.set(semUndefined(doc), { merge: true });
      res.status(502).json({ error: resultado.erro || 'A Notaas recusou a operação.', nota: resumoNota({ id: ref.id, ...doc }) });
      return;
    }

    const estado = lerEstadoNota(resultado.dados);
    const nota = await aplicarEstado(rascunho.id, estado, req);
    // Resposta sem cStat conclusivo: consulta o consolidado
    // uma vez para fechar número/chave/links.
    let notaFinal = nota;
    if (nota && nota.status === 'transmitindo') {
      const consulta = await consultarNfeNotaas(estado.invoiceId || rascunho.id);
      if (consulta.ok) notaFinal = await aplicarEstado(rascunho.id, lerEstadoNota(consulta.dados), req);
    }
    await registrarAuditoria(
      'EMISSAO_NFE',
      `NF-e (${ctx.rotulo}, ${ctx.nota.ambiente}, série ${ctx.nota.serie}) -> ${notaFinal?.status || 'transmitindo'}${notaFinal?.numero ? ` nº ${notaFinal.numero}` : ''}.`,
      `Nota ${rascunho.id} · ambiente ${ctx.nota.ambiente} · status ${notaFinal?.status || 'transmitindo'}`,
      usuarioDe(req)
    );
    res.status(200).json({ nota: resumoNota(notaFinal) });
  } catch (error) {
    console.error('Erro ao emitir NF-e:', error);
    res.status(500).json({ error: 'Erro interno ao emitir a nota. Consulte o status antes de tentar de novo.' });
  }
};

// ------------------------------------------------------------
// GET /api/notas-fiscais/:id — detalhe (com XML)
// ------------------------------------------------------------
export const detalheNota = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = paramTexto(req.params.id);
    const snap = await db.collection(COLECAO).doc(id).get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Nota não encontrada.' });
      return;
    }
    res.status(200).json({ nota: { id: snap.id, ...(snap.data() as any) } });
  } catch (error) {
    console.error('Erro ao abrir nota fiscal:', error);
    res.status(500).json({ error: 'Erro interno ao abrir a nota.' });
  }
};

// ------------------------------------------------------------
// POST /api/notas-fiscais/:id/consultar — status consolidado
// ------------------------------------------------------------
export const consultarNota = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = paramTexto(req.params.id);
    const snap = await db.collection(COLECAO).doc(id).get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Nota não encontrada.' });
      return;
    }
    const atual: any = snap.data();
    const consulta = await consultarNfeNotaas(atual.notaasInvoiceId || id);
    if (!consulta.ok) {
      // Etapa 17: nota "transmitindo" que a Notaas não conhece
      // (404 pela referência, sem invoiceId/chave) nunca chegou
      // lá — foi o caso do host errado. Devolve para rascunho
      // para poder testar/transmitir de novo, com histórico.
      if (
        consulta.httpStatus === 404 &&
        atual.status === 'transmitindo' &&
        !atual.notaasInvoiceId &&
        !atual.chaveAcesso
      ) {
        const historico = [
          ...(atual.historico || []),
          entradaHistorico(
            'CONSULTA',
            'Nota não localizada na Notaas (HTTP 404): a transmissão anterior não chegou ao provedor. Voltou para rascunho.',
            req
          ),
        ];
        await db.collection(COLECAO).doc(id).set(
          { status: 'rascunho', historico, atualizadoEm: agora() },
          { merge: true }
        );
        res.status(200).json({
          nota: resumoNota({ id, ...atual, status: 'rascunho', historico }),
          aviso:
            'A Notaas não tem esta nota (HTTP 404): a transmissão anterior não chegou lá. Ela voltou para rascunho — pode testar e transmitir de novo.',
        });
        return;
      }
      res.status(502).json({ error: consulta.erro || 'A Notaas recusou a operação.', nota: resumoNota({ id, ...atual }) });
      return;
    }
    const nota = await aplicarEstado(id, lerEstadoNota(consulta.dados), req);
    // Etapa 26: aviso reflete o status real sincronizado
    // (antes a tela dizia "Autorizada" em nota já cancelada).
    const rotulos: Record<string, string> = {
      autorizada: 'Autorizada',
      cancelada: 'Cancelada',
      rejeitada: 'Rejeitada',
      transmitindo: 'Transmitindo',
    };
    res.status(200).json({
      nota: resumoNota(nota),
      aviso: `Status atualizado: ${rotulos[nota.status] || nota.status}${
        nota.status === 'cancelada' && nota.protocoloCancelamento
          ? ` (protocolo de cancelamento ${nota.protocoloCancelamento})`
          : ''
      }.`,
    });
  } catch (error) {
    console.error('Erro ao consultar NF-e:', error);
    res.status(500).json({ error: 'Erro interno ao consultar a nota.' });
  }
};

// ------------------------------------------------------------
// POST /api/notas-fiscais/:id/cancelar — evento 110111.
// Prazo legal curto (em geral 24h): a SEFAZ decide.
// ------------------------------------------------------------
export const cancelarNota = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = paramTexto(req.params.id);
    const justificativa = String(req.body?.justificativa || '').trim();
    if (justificativa.length < 15 || justificativa.length > 255) {
      res.status(400).json({ error: 'A justificativa do cancelamento deve ter de 15 a 255 caracteres.' });
      return;
    }
    const snap = await db.collection(COLECAO).doc(id).get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Nota não encontrada.' });
      return;
    }
    const atual: any = snap.data();
    // Etapa 25: idempotente — já cancelada devolve a nota
    // como está, sem novo evento na SEFAZ.
    if (atual.status === 'cancelada') {
      res.status(200).json({ nota: resumoNota({ id, ...atual }), jaCancelada: true });
      return;
    }
    if (atual.status !== 'autorizada') {
      res.status(422).json({
        error:
          'Só cancela NF-e autorizada. Rascunho/testada se exclui; rejeitada se corrige e retransmite.',
      });
      return;
    }
    const resultado = await cancelarNfeNotaas(
      atual.notaasInvoiceId || id,
      justificativa,
      atual.protocolo || null
    );
    if (!resultado.ok) {
      // Etapa 26: a Notaas já tem a nota como cancelada
      // (HTTP 422 "Status atual: cancelled" na 2ª tentativa
      // da prova em produção) — sincroniza pelo consolidado
      // e responde como já cancelada, sem tratar como erro.
      if (/cancelled|cancelada/i.test(resultado.erro || '')) {
        const consulta = await consultarNfeNotaas(atual.notaasInvoiceId || id);
        if (consulta.ok) {
          const nota = await aplicarEstado(id, lerEstadoNota(consulta.dados), req);
          if (nota.status === 'cancelada') {
            res.status(200).json({ nota: resumoNota(nota), jaCancelada: true });
            return;
          }
        }
      }
      // Erro com status HTTP real da Notaas/SEFAZ (Etapa 17/18).
      res.status(502).json({
        error: resultado.erro || 'A Notaas recusou o cancelamento.',
        httpStatus: resultado.httpStatus || null,
      });
      return;
    }
    // Confirma pelo consolidado; se a consulta falhar, marca
    // pelo retorno do evento.
    const consulta = await consultarNfeNotaas(atual.notaasInvoiceId || id);
    let nota: any;
    if (consulta.ok) {
      nota = await aplicarEstado(id, lerEstadoNota(consulta.dados), req);
      if (nota.status !== 'cancelada') {
        // Evento aceito mas consolidado ainda não refletiu:
        // registra a solicitação sem fingir cancelamento.
        nota = {
          ...nota,
          historico: [
            ...(nota.historico || []),
            entradaHistorico('CANCELAMENTO', `Cancelamento solicitado: ${justificativa}`, req),
          ],
        };
        await db.collection(COLECAO).doc(id).set({ historico: nota.historico, atualizadoEm: agora() }, { merge: true });
      }
    } else {
      nota = await aplicarEstado(
        id,
        { ...lerEstadoNota(resultado.dados), cStat: lerEstadoNota(resultado.dados).cStat || '101' },
        req
      );
    }
    // Etapa 25: justificativa e protocolo do evento gravados
    // na nota (histórico + campos próprios), links preservados.
    const estadoEvento = lerEstadoNota(resultado.dados);
    const registroCancelamento = {
      justificativaCancelamento: justificativa,
      protocoloCancelamento:
        nota.protocoloCancelamento || estadoEvento.protocoloCancelamento || null,
      canceladaEm: nota.status === 'cancelada' ? nota.canceladaEm || agora() : nota.canceladaEm || null,
      atualizadoEm: agora(),
    };
    await db.collection(COLECAO).doc(id).set(semUndefined(registroCancelamento), { merge: true });
    nota = { ...nota, ...registroCancelamento };
    await registrarAuditoria(
      'CANCELAMENTO_NFE',
      `Cancelamento da NF-e ${atual.numero || id} (série ${atual.serie || '-'}): ${justificativa}`,
      `Nota ${id} · pedido ${atual.pedidoId}`,
      usuarioDe(req)
    );
    res.status(200).json({ nota: resumoNota(nota) });
  } catch (error) {
    console.error('Erro ao cancelar NF-e:', error);
    res.status(500).json({ error: 'Erro interno ao cancelar a nota.' });
  }
};

// ------------------------------------------------------------
// GET /api/notas-fiscais/:id/documento/:tipo — DANFE/XML
// (Etapa 26). A resposta da Notaas nem sempre traz link
// público; sem link salvo, busca o documento autenticado
// no provedor, guarda a URL descoberta (redirect CDN) e
// devolve { url } ou { conteudoBase64 } para a tela abrir.
// ------------------------------------------------------------
export const documentoNota = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = paramTexto(req.params.id);
    const tipo = paramTexto(req.params.tipo) === 'xml' ? 'xml' : 'danfe';
    const snap = await db.collection(COLECAO).doc(id).get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Nota não encontrada.' });
      return;
    }
    const atual: any = snap.data();
    if (!['autorizada', 'cancelada'].includes(atual.status)) {
      res.status(422).json({
        error: 'DANFE/XML só existem em NF-e autorizada ou cancelada.',
      });
      return;
    }
    const nomeArquivo = `NFe-${atual.chaveAcesso || atual.numero || id}.${tipo === 'danfe' ? 'pdf' : 'xml'}`;
    // Etapa 28: link salvo no host morto cdn.notaas.com.br
    // (ENOTFOUND ao vivo) é ignorado e o documento é
    // buscado de novo pelas rotas documentadas.
    const linkBruto = tipo === 'danfe' ? atual.linkDanfe : atual.linkXml;
    const linkSalvo =
      linkBruto && !/^https?:\/\/cdn\.notaas\.com\.br\//i.test(String(linkBruto))
        ? linkBruto
        : null;
    if (linkSalvo) {
      res.status(200).json({ url: linkSalvo, nomeArquivo });
      return;
    }
    if (tipo === 'xml' && atual.xml) {
      res.status(200).json({
        conteudoBase64: Buffer.from(atual.xml, 'utf8').toString('base64'),
        contentType: 'application/xml',
        nomeArquivo,
      });
      return;
    }
    const documento = await baixarDocumentoNotaas(atual.notaasInvoiceId || id, tipo, atual.chaveAcesso || null);
    if (!documento.ok) {
      res.status(502).json({ error: documento.erro || 'Documento indisponível na Notaas.' });
      return;
    }
    if (documento.url) {
      // Guarda o link descoberto: próximos cliques e o
      // reenviar por e-mail/WhatsApp usam direto.
      await db.collection(COLECAO).doc(id).set(
        {
          [tipo === 'danfe' ? 'linkDanfe' : 'linkXml']: documento.url,
          atualizadoEm: agora(),
        },
        { merge: true }
      );
      res.status(200).json({ url: documento.url, nomeArquivo });
      return;
    }
    res.status(200).json({
      conteudoBase64: documento.conteudoBase64,
      contentType: documento.contentType,
      nomeArquivo,
    });
  } catch (error) {
    console.error('Erro ao baixar documento da NF-e:', error);
    res.status(500).json({ error: 'Erro interno ao baixar o documento da nota.' });
  }
};

// ------------------------------------------------------------
// POST /api/notas-fiscais/:id/carta-correcao — evento 110110
// ------------------------------------------------------------
export const cartaCorrecaoNota = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = paramTexto(req.params.id);
    const texto = String(req.body?.texto || '').trim();
    if (texto.length < 15 || texto.length > 1000) {
      res.status(400).json({ error: 'O texto da carta de correção deve ter de 15 a 1000 caracteres.' });
      return;
    }
    const snap = await db.collection(COLECAO).doc(id).get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Nota não encontrada.' });
      return;
    }
    const atual: any = snap.data();
    if (atual.status !== 'autorizada') {
      res.status(422).json({ error: 'Carta de correção só para NF-e autorizada.' });
      return;
    }
    const resultado = await cartaCorrecaoNotaas(atual.notaasInvoiceId || id, texto);
    if (!resultado.ok) {
      // Etapa 26: a Notaas já tem a nota como cancelada
      // (HTTP 422 "Status atual: cancelled" na 2ª tentativa
      // da prova em produção) — sincroniza pelo consolidado
      // e responde como já cancelada, sem tratar como erro.
      if (/cancelled|cancelada/i.test(resultado.erro || '')) {
        const consulta = await consultarNfeNotaas(atual.notaasInvoiceId || id);
        if (consulta.ok) {
          const nota = await aplicarEstado(id, lerEstadoNota(consulta.dados), req);
          if (nota.status === 'cancelada') {
            res.status(200).json({ nota: resumoNota(nota), jaCancelada: true });
            return;
          }
        }
      }
      // Erro com status HTTP real da Notaas/SEFAZ (Etapa 17/18).
      res.status(502).json({
        error: resultado.erro || 'A Notaas recusou o cancelamento.',
        httpStatus: resultado.httpStatus || null,
      });
      return;
    }
    const historico = [
      ...(Array.isArray(atual.historico) ? atual.historico : []),
      entradaHistorico('CARTA_CORRECAO', `Carta de correção registrada: ${texto}`, req),
    ];
    await db.collection(COLECAO).doc(id).set({ historico, atualizadoEm: agora() }, { merge: true });
    await registrarAuditoria(
      'CARTA_CORRECAO_NFE',
      `Carta de correção da NF-e ${atual.numero || id}: ${texto}`,
      `Nota ${id} · pedido ${atual.pedidoId}`,
      usuarioDe(req)
    );
    res.status(200).json({ nota: resumoNota({ id, ...atual, historico }) });
  } catch (error) {
    console.error('Erro ao registrar carta de correção:', error);
    res.status(500).json({ error: 'Erro interno ao registrar a carta de correção.' });
  }
};

async function baixarBase64(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const resposta = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!resposta.ok) return null;
    const buffer = Buffer.from(await resposta.arrayBuffer());
    if (buffer.length > 2 * 1024 * 1024) return null;
    return buffer.toString('base64');
  } catch {
    return null;
  }
}

// ------------------------------------------------------------
// POST /api/notas-fiscais/:id/reenviar — { canal: email |
// whatsapp }. WhatsApp devolve o link pronto (o dono envia).
// ------------------------------------------------------------
export const reenviarNota = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = paramTexto(req.params.id);
    const canal = String(req.body?.canal || 'email').toLowerCase();
    const snap = await db.collection(COLECAO).doc(id).get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Nota não encontrada.' });
      return;
    }
    const nota: any = snap.data();
    if (nota.status !== 'autorizada') {
      res.status(422).json({ error: 'Só reenvia NF-e autorizada.' });
      return;
    }
    const dest = nota.destinatario || {};

    if (canal === 'whatsapp') {
      const telefone = String(dest.telefone || '').replace(/\D/g, '');
      if (telefone.length < 10) {
        res.status(422).json({ error: 'Cliente sem telefone/WhatsApp no cadastro da nota.' });
        return;
      }
      const numero = telefone.startsWith('55') ? telefone : `55${telefone}`;
      const mensagem = [
        `Olá, ${String(dest.nome || '').split(/\s+/)[0] || 'cliente'}! Segue a NF-e ${nota.numero || ''} da Ark Eucalipto${nota.pedidoNumero ? ` (pedido ${nota.pedidoNumero})` : ''}.`,
        nota.linkDanfe ? `DANFE (PDF): ${nota.linkDanfe}` : '',
        nota.linkXml ? `XML: ${nota.linkXml}` : '',
        nota.chaveAcesso ? `Chave de acesso: ${nota.chaveAcesso}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      const link = `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`;
      await registrarAuditoria(
        'ENVIO_NFE_CLIENTE',
        `Link de WhatsApp da NF-e ${nota.numero || id} gerado para o cliente.`,
        `Nota ${id} · canal whatsapp`,
        usuarioDe(req)
      );
      res.status(200).json({ link });
      return;
    }

    const para = String(dest.email || '').trim();
    if (!para.includes('@')) {
      res.status(422).json({ error: 'Cliente sem e-mail no cadastro da nota. Use o WhatsApp ou complete o cadastro.' });
      return;
    }
    const [xmlBase64, danfeBase64] = await Promise.all([
      nota.xml
        ? Promise.resolve(Buffer.from(String(nota.xml), 'utf8').toString('base64'))
        : baixarBase64(nota.linkXml || null),
      baixarBase64(nota.linkDanfe || null),
    ]);
    const envio = await enviarNotaFiscalEmail({
      para,
      nomeCliente: dest.nome || 'Cliente',
      numero: nota.numero ?? null,
      serie: nota.serie ?? null,
      chaveAcesso: nota.chaveAcesso || null,
      totalCentavos: Number(nota.totalCentavos) || 0,
      pedidoNumero: nota.pedidoNumero || null,
      linkDanfe: nota.linkDanfe || null,
      linkXml: nota.linkXml || null,
      xmlBase64,
      danfeBase64,
    });
    if (!envio.enviado) {
      res.status(502).json({ error: envio.motivo || 'Falha ao enviar o e-mail da nota.' });
      return;
    }
    const historico = [
      ...(Array.isArray(nota.historico) ? nota.historico : []),
      entradaHistorico('ENVIO', `NF-e enviada por e-mail para ${para}.`, req),
    ];
    await db.collection(COLECAO).doc(id).set({ historico, atualizadoEm: agora() }, { merge: true });
    await registrarAuditoria(
      'ENVIO_NFE_CLIENTE',
      `NF-e ${nota.numero || id} enviada por e-mail ao cliente.`,
      `Nota ${id} · canal email`,
      usuarioDe(req)
    );
    res.status(200).json({ enviado: true });
  } catch (error) {
    console.error('Erro ao reenviar NF-e:', error);
    res.status(500).json({ error: 'Erro interno ao reenviar a nota.' });
  }
};


// ------------------------------------------------------------
// Etapa 5 — ações da nota no painel, padrão SG:
// editar e excluir só rascunho/testada/rejeitada nunca
// autorizada. Nota autorizada nunca edita nem exclui
// (só cancela ou carta de correção, dentro das regras).
// ------------------------------------------------------------
const STATUS_EDITAVEL = ['rascunho', 'testada', 'rejeitada'];

// Aceita só os campos editáveis, com tetos de tamanho; o
// resto do corpo é ignorado (nada de status/chave/numero
// vindos do cliente).
function sanitizarAjustes(bruto: any): AjustesNota {
  const fonte = bruto && typeof bruto === 'object' ? bruto : {};
  const ajustes: AjustesNota = {};
  if (
    fonte.naturezaTipo === 'VENDA_CONTRIBUINTE' ||
    fonte.naturezaTipo === 'VENDA_USUARIO_FINAL'
  ) {
    ajustes.naturezaTipo = fonte.naturezaTipo;
  }
  const dest = fonte.destinatario;
  if (dest && typeof dest === 'object') {
    const limpo: NonNullable<AjustesNota['destinatario']> = {};
    if (dest.nome !== undefined) limpo.nome = String(dest.nome || '').slice(0, 120);
    if (dest.documento !== undefined) limpo.documento = String(dest.documento || '').slice(0, 20);
    if (dest.inscricaoEstadual !== undefined) {
      limpo.inscricaoEstadual = dest.inscricaoEstadual
        ? String(dest.inscricaoEstadual).slice(0, 20)
        : null;
    }
    if (dest.email !== undefined) limpo.email = dest.email ? String(dest.email).slice(0, 120) : null;
    if (dest.telefone !== undefined) {
      limpo.telefone = dest.telefone ? String(dest.telefone).slice(0, 20) : null;
    }
    const end = dest.endereco;
    if (end && typeof end === 'object') {
      limpo.endereco = {
        logradouro: String(end.logradouro || '').slice(0, 120),
        numero: String(end.numero || '').slice(0, 20),
        complemento: String(end.complemento || '').slice(0, 60),
        bairro: String(end.bairro || '').slice(0, 60),
        cidade: String(end.cidade || '').slice(0, 60),
        uf: String(end.uf || '').slice(0, 2),
        cep: String(end.cep || '').slice(0, 12),
        codigoIbge: String(end.codigoIbge || '').slice(0, 10),
      };
    }
    ajustes.destinatario = limpo;
  }
  if (Array.isArray(fonte.itens)) {
    ajustes.itens = fonte.itens.slice(0, 100).map((item: any) =>
      semUndefined({
        produtoId: item?.produtoId ? String(item.produtoId).slice(0, 80) : undefined,
        descricao: item?.descricao !== undefined ? String(item.descricao || '').slice(0, 120) : undefined,
        cfop: item?.cfop !== undefined ? String(item.cfop || '').slice(0, 4) : undefined,
        quantidade: item?.quantidade !== undefined ? Number(item.quantidade) || 0 : undefined,
        precoCentavos:
          item?.precoCentavos !== undefined
            ? Math.max(0, Math.round(Number(item.precoCentavos) || 0))
            : undefined,
      })
    );
  }
  if (fonte.descontoCentavos !== undefined) {
    ajustes.descontoCentavos = Math.max(0, Math.round(Number(fonte.descontoCentavos) || 0));
  }
  if (fonte.freteCentavos !== undefined) {
    ajustes.freteCentavos = Math.max(0, Math.round(Number(fonte.freteCentavos) || 0));
  }
  if (fonte.informacoesAdicionais !== undefined) {
    ajustes.informacoesAdicionais = String(fonte.informacoesAdicionais || '').slice(0, 500);
  }
  // Etapa 13 — grupos das 8 etapas do SG: só campos conhecidos,
  // com tetos; a limpeza fina/validação é de aplicarAjustesNota
  // + testarNotaMontada (lib/notaFiscal.ts).
  const texto = (v: any, max: number) => String(v ?? '').slice(0, max);
  const grupo = (bruto: any, campos: [string, number][]) => {
    if (!bruto || typeof bruto !== 'object') return undefined;
    const limpo: any = {};
    for (const [campo, max] of campos) {
      if (bruto[campo] !== undefined) limpo[campo] = texto(bruto[campo], max);
    }
    return Object.keys(limpo).length ? limpo : undefined;
  };
  const dc = grupo(fonte.dadosCadastrais, [
    ['naturezaOperacao', 60], ['dataSaidaEntrada', 30], ['tipoOperacao', 1],
    ['finalidade', 1], ['tipoImpressaoDanfe', 1], ['indicadorPresenca', 1],
    ['processoEmissao', 1], ['intermediador', 1], ['intermediadorCnpj', 18],
    ['intermediadorIdCadastro', 60], ['contingencia', 1],
  ]);
  if (dc || fonte.dadosCadastrais?.consumidorFinal !== undefined || fonte.dadosCadastrais?.documentoReferenciado) {
    ajustes.dadosCadastrais = {
      ...(dc || {}),
      ...(typeof fonte.dadosCadastrais?.consumidorFinal === 'boolean'
        ? { consumidorFinal: fonte.dadosCadastrais.consumidorFinal }
        : {}),
      ...(grupo(fonte.dadosCadastrais?.documentoReferenciado, [['tipo', 30], ['chave', 60], ['numero', 30]])
        ? { documentoReferenciado: grupo(fonte.dadosCadastrais.documentoReferenciado, [['tipo', 30], ['chave', 60], ['numero', 30]]) }
        : {}),
    };
  }
  const vp = grupo(fonte.volumePeso, [['especie', 60], ['marca', 60], ['numeracao', 60]]);
  if (vp || fonte.volumePeso?.quantidade !== undefined || fonte.volumePeso?.pesoBrutoKg !== undefined) {
    ajustes.volumePeso = {
      ...(vp || {}),
      quantidade: Number(fonte.volumePeso?.quantidade) || 0,
      pesoBrutoKg: Number(String(fonte.volumePeso?.pesoBrutoKg ?? '').replace(',', '.')) || 0,
      pesoLiquidoKg: Number(String(fonte.volumePeso?.pesoLiquidoKg ?? '').replace(',', '.')) || 0,
    };
  }
  const tr = grupo(fonte.transporte, [
    ['modalidadeFrete', 1], ['transportadoraNome', 120], ['transportadoraDocumento', 20],
    ['transportadoraIe', 20], ['transportadoraEndereco', 120], ['transportadoraCidade', 60],
    ['transportadoraUf', 2], ['rntrc', 20], ['placa', 10], ['ufPlaca', 2],
  ]);
  if (tr || fonte.transporte?.valorServicoCentavos !== undefined) {
    ajustes.transporte = {
      ...(tr || {}),
      valorServicoCentavos: Math.max(0, Math.round(Number(fonte.transporte?.valorServicoCentavos) || 0)),
      valorPedagioCentavos: Math.max(0, Math.round(Number(fonte.transporte?.valorPedagioCentavos) || 0)),
    };
  }
  const fin = grupo(fonte.financeiro, [['formaPagamento', 2], ['faturaNumero', 60]]);
  if (fin || Array.isArray(fonte.financeiro?.parcelas)) {
    ajustes.financeiro = {
      ...(fin || {}),
      parcelamentoQuantidade: Math.min(60, Math.max(0, Math.round(Number(fonte.financeiro?.parcelamentoQuantidade) || 0))),
      faturaValorOriginalCentavos: Math.max(0, Math.round(Number(fonte.financeiro?.faturaValorOriginalCentavos) || 0)),
      faturaDescontoCentavos: Math.max(0, Math.round(Number(fonte.financeiro?.faturaDescontoCentavos) || 0)),
      parcelas: Array.isArray(fonte.financeiro?.parcelas)
        ? fonte.financeiro.parcelas.slice(0, 60).map((parcela: any) => ({
            numero: texto(parcela?.numero, 60),
            vencimento: texto(parcela?.vencimento, 10),
            valorCentavos: Math.max(0, Math.round(Number(parcela?.valorCentavos) || 0)),
          }))
        : [],
    };
  }
  if (fonte.informacoesFisco !== undefined) {
    ajustes.informacoesFisco = texto(fonte.informacoesFisco, 500);
  }
  // Etapa 15: grupo() devolve undefined quando vazio; atribuir
  // undefined fazia o Firestore recusar a gravacao inteira
  // (bug do Cadastrar NF-e na Etapa 13). So entra com conteudo.
  const rtc = grupo(fonte.rtc, [
    ['cst', 10], ['classificacaoTributaria', 10], ['aliquotaIbs', 10],
    ['aliquotaCbs', 10], ['observacao', 500],
  ]);
  if (rtc) ajustes.rtc = rtc;
  const agro = grupo(fonte.agro, [
    ['guiaTransito', 60], ['defensivo', 120], ['pedidoCompra', 60], ['observacao', 500],
  ]);
  if (agro) ajustes.agro = agro;
  if (Array.isArray(fonte.autorizadosXml)) {
    ajustes.autorizadosXml = fonte.autorizadosXml.slice(0, 10).map((doc: any) => texto(doc, 20));
  }
  const le = grupo(fonte.destinatario?.localEntrega, [
    ['documento', 20], ['nome', 120], ['logradouro', 120], ['numero', 20],
    ['complemento', 60], ['bairro', 60], ['cidade', 60], ['uf', 2],
    ['cep', 12], ['codigoIbge', 10],
  ]);
  if (le && ajustes.destinatario) ajustes.destinatario.localEntrega = le;
  return ajustes;
}

// PATCH /api/notas-fiscais/:id/editar — grava os ajustes,
// volta para rascunho e revalida com o mesmo teste do botão
// Testar. Transmitir depois usa a nota editada.
export const editarNota = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = paramTexto(req.params.id);
    const ref = db.collection(COLECAO).doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Nota não encontrada.' });
      return;
    }
    const atual: any = snap.data();
    if (!STATUS_EDITAVEL.includes(atual.status)) {
      res.status(422).json({
        error:
          atual.status === 'autorizada'
            ? 'NF-e autorizada não se edita. Para corrigir, use carta de correção ou cancele dentro do prazo.'
            : 'Esta nota não pode ser editada neste status.',
      });
      return;
    }
    const irmas = atual.pedidoId
      ? await notasDoPedido(String(atual.pedidoId), String(atual.ambiente || ''))
      : [];
    if (irmas.some((n) => ['autorizada', 'transmitindo'].includes(n.status))) {
      res.status(409).json({
        error: 'Este pedido já tem NF-e autorizada ou transmitindo neste ambiente. O rascunho não precisa mais de edição.',
      });
      return;
    }
    const ajustes = sanitizarAjustes(req.body?.ajustes);
    const historico = [
      ...(Array.isArray(atual.historico) ? atual.historico : []),
      entradaHistorico('EDICAO', 'Rascunho editado manualmente no painel.', req),
    ];
    await ref.set(
      semUndefined({ ajustes, editadoManualmente: true, status: 'rascunho', historico, atualizadoEm: agora() }),
      { merge: true }
    );
    // Revalida já: monta com os ajustes e grava o resultado
    // do teste (testada se passar, rascunho se tiver erro).
    const ctx = atual.pedidoId
      ? await montarContexto(String(atual.pedidoId))
      : await montarContextoAvulso({ id, ...atual }, ajustes);
    let nota: any = { id, ...atual, ajustes, status: 'rascunho', historico };
    let teste: any = null;
    if (ctx) {
      teste = ctx.teste;
      nota = await gravarRascunho(ctx, req, ctx.teste.erros.length ? 'rascunho' : 'testada');
    }
    await registrarAuditoria(
      'EDICAO_NFE',
      `Rascunho de NF-e (${atual.pedidoNumero ? `pedido ${atual.pedidoNumero}` : atual.orcamentoNumero ? `orçamento ${atual.orcamentoNumero}` : 'nota avulsa'}) editado (${atual.ambiente}).`,
      `Nota ${id} · ambiente ${atual.ambiente}`,
      usuarioDe(req)
    );
    res.status(200).json({ nota: resumoNota(nota), teste, montada: ctx?.nota || null });
  } catch (error) {
    console.error('Erro ao editar NF-e:', error);
    res.status(500).json({ error: 'Erro interno ao editar a nota.' });
  }
};

// DELETE /api/notas-fiscais/:id — exclui só rascunho/testada
// e rejeitada NUNCA transmitida (sem invoice/chave/protocolo
// e sem tentativa de emissão no histórico). Autorizada,
// transmitindo e cancelada ficam como registro fiscal.
export const excluirNota = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = paramTexto(req.params.id);
    const ref = db.collection(COLECAO).doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Nota não encontrada.' });
      return;
    }
    const atual: any = snap.data();
    const jaTransmitiu =
      Boolean(atual.notaasInvoiceId || atual.chaveAcesso || atual.protocolo || atual.numero) ||
      (Array.isArray(atual.historico) &&
        atual.historico.some((h: any) => h?.tipo === 'EMISSAO'));
    if (!STATUS_EDITAVEL.includes(atual.status) || jaTransmitiu) {
      res.status(422).json({
        error:
          atual.status === 'autorizada'
            ? 'NF-e autorizada não se exclui. Se foi emitida errada, cancele dentro do prazo legal.'
            : 'Esta nota já foi transmitida ou está em andamento e fica como registro. Só exclui rascunho nunca transmitido.',
      });
      return;
    }
    await registrarAuditoria(
      'EXCLUSAO_NFE',
      `Rascunho de NF-e (${atual.pedidoNumero ? `pedido ${atual.pedidoNumero}` : 'nota avulsa'}) excluído (${atual.ambiente}, status ${atual.status}).`,
      `Nota ${id} · ambiente ${atual.ambiente} · total ${atual.totalCentavos ?? '-'} centavos`,
      usuarioDe(req)
    );
    await ref.delete();
    res.status(200).json({ excluida: true, id });
  } catch (error) {
    console.error('Erro ao excluir NF-e:', error);
    res.status(500).json({ error: 'Erro interno ao excluir a nota.' });
  }
};


// ------------------------------------------------------------
// Etapa 12 — Cadastrar NF-e direto no formulário (modelo
// SG): origens para preencher sem sair do modal + criação do
// rascunho avulso.
// ------------------------------------------------------------

// GET /api/notas-fiscais/origens — clientes cadastrados,
// orçamentos aprovados e pedidos pagos, para os seletores
// dentro do modal de cadastro (preenchem os campos sem sair
// da tela).
export const origensNota = async (req: Request, res: Response): Promise<void> => {
  try {
    const [clientesSnap, orcamentosSnap, pedidosSnap] = await Promise.all([
      db.collection('clientes').limit(300).get(),
      db.collection('orcamentos').orderBy('criadoEm', 'desc').limit(100).get(),
      db.collection('pedidos').orderBy('criadoEm', 'desc').limit(100).get(),
    ]);
    const clientes = clientesSnap.docs
      .map((d: any) => ({ id: d.id, ...(d.data() as any) }))
      .filter((c: any) => c.ativo !== false)
      .map((c: any) => ({
        id: c.id,
        nome: c.nome || '',
        documento: c.documento || '',
        inscricaoEstadual: c.inscricaoEstadual || null,
        email: c.email || null,
        telefone: c.telefone || null,
        endereco: c.endereco || null,
      }))
      .sort((a: any, b: any) => String(a.nome).localeCompare(String(b.nome)));
    const orcamentos = orcamentosSnap.docs
      .map((d: any) => ({ id: d.id, ...(d.data() as any) }))
      .filter((o: any) => o.status === 'aprovado')
      .map((o: any) => ({
        id: o.id,
        numero: o.numero || null,
        clienteId: o.clienteId || null,
        cliente: o.cliente || null,
        itens: Array.isArray(o.itens) ? o.itens : [],
        descontoCentavos: o.descontoCentavos || 0,
        freteCentavos: o.frete?.valorCentavos || 0,
        totalCentavos: o.totalCentavos || 0,
      }));
    const STATUS_PAGO_ORIGEM = [
      'PAGAMENTO_CONFIRMADO',
      'EM_PREPARO',
      'PRONTO_RETIRADA',
      'EM_ENTREGA',
      'ENTREGUE',
    ];
    const pedidos = pedidosSnap.docs
      .map((d: any) => ({ id: d.id, ...(d.data() as any) }))
      .filter((p: any) => STATUS_PAGO_ORIGEM.includes(p.status) || p.orcamentoId)
      .map((p: any) => ({
        id: p.id,
        numero: p.numero || null,
        clienteId: p.clienteId || null,
        comprador: p.comprador || null,
        endereco: p.endereco || null,
        itens: Array.isArray(p.itens) ? p.itens : [],
        descontoCentavos: p.descontoCentavos || 0,
        freteCentavos: p.freteCentavos || 0,
        totalCentavos: p.totalCentavos || 0,
      }));
    res.status(200).json({ clientes, orcamentos, pedidos });
  } catch (error) {
    console.error('Erro ao listar origens da NF-e:', error);
    res.status(500).json({ error: 'Erro interno ao listar clientes, orçamentos e pedidos.' });
  }
};

// POST /api/notas-fiscais/rascunho — cria o rascunho avulso
// que o modal de cadastro preenche. Id único por criação
// (a referencia da Notaas é o id: nunca colide nem duplica
// transmissão do mesmo documento; a trava é o status).
export const criarRascunhoNota = async (req: Request, res: Response): Promise<void> => {
  try {
    const ajustes = sanitizarAjustes(req.body?.ajustes);
    const clienteId = String(req.body?.clienteId || '').trim() || null;
    const orcamentoId = String(req.body?.orcamentoId || '').trim() || null;
    const orcamentoNumero = String(req.body?.orcamentoNumero || '').trim() || null;
    const pedidoOrigemId = String(req.body?.pedidoOrigemId || '').trim() || null;
    const pedidoNumero = String(req.body?.pedidoNumero || '').trim() || null;
    const id = `avulsa_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const docBase: any = {
      id,
      pedidoId: null,
      pedidoOrigemId,
      pedidoNumero,
      orcamentoId,
      orcamentoNumero,
      clienteId,
      ajustes,
      status: 'rascunho',
      numero: null,
      chaveAcesso: null,
      protocolo: null,
      criadoEm: agora(),
      atualizadoEm: agora(),
      historico: [
        entradaHistorico('CRIACAO', 'Rascunho criado pelo Cadastrar NF-e (preenchimento manual).', req),
      ],
    };
    await db.collection(COLECAO).doc(id).set(semUndefined(docBase));
    const ctx = await montarContextoAvulso(docBase, ajustes);
    const nota = await gravarRascunho(ctx, req, ctx.teste.erros.length ? 'rascunho' : 'testada');
    await registrarAuditoria(
      'CRIACAO_NFE',
      `Rascunho de NF-e criado (${ctx.rotulo}, ${ctx.nota.ambiente}).`,
      `Nota ${id} · ambiente ${ctx.nota.ambiente}`,
      usuarioDe(req)
    );
    res.status(201).json({ nota: resumoNota(nota), montada: ctx.nota, teste: ctx.teste });
  } catch (error) {
    console.error('Erro ao criar rascunho de NF-e:', error);
    res.status(500).json({ error: 'Erro interno ao criar o rascunho da nota.' });
  }
};

// ------------------------------------------------------------
// POST /api/notas-fiscais/webhook/notaas — público. A Notaas
// manda um ping enxuto (invoiceId/referencia/chave); a fonte
// da verdade é a consulta consolidada, refeita aqui. Com
// NOTAAS_WEBHOOK_SECRET, a assinatura HMAC é exigida; sem
// segredo, o ping só dispara a consulta (nada do corpo é
// aceito como estado).
// ------------------------------------------------------------
export const webhookNotaas = async (req: Request, res: Response): Promise<void> => {
  try {
    const assinatura = conferirAssinaturaWebhook(
      (req as any).rawBody as Buffer | undefined,
      req.headers as Record<string, unknown>
    );
    if (assinatura === 'invalida') {
      res.status(401).json({ error: 'Assinatura inválida.' });
      return;
    }
    const corpo: any = req.body || {};
    const referencia = String(corpo.referencia || corpo.reference || '').trim();
    const invoiceId = String(corpo.invoiceId || corpo.id || '').trim();
    let notaId = referencia;
    if (!notaId && invoiceId) {
      const snap = await db
        .collection(COLECAO)
        .where('notaasInvoiceId', '==', invoiceId)
        .limit(1)
        .get();
      notaId = snap.docs[0]?.id || '';
    }
    if (notaId) {
      const snap = await db.collection(COLECAO).doc(notaId).get();
      if (snap.exists) {
        const atual: any = snap.data();
        const consulta = await consultarNfeNotaas(atual.notaasInvoiceId || invoiceId || notaId);
        if (consulta.ok) await aplicarEstado(notaId, lerEstadoNota(consulta.dados));
      }
    }
    res.status(200).json({ ok: true });
  } catch (error) {
    // 200 mesmo com erro interno: a consulta manual no painel
    // resolve, e retry em massa da Notaas não ajuda.
    console.error('Erro no webhook da Notaas:', error);
    res.status(200).json({ ok: true });
  }
};
