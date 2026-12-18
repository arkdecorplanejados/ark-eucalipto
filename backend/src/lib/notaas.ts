// Etapa 26 (18/12/2026): sincronização pós-autorização/
// cancelamento. Prova em produção: NF-e nº 2 série 4
// AUTORIZADA (SEFAZ 100) e cancelamento registrado na Notaas
// (2ª tentativa: HTTP 422 "Status atual: cancelled"), mas o
// painel seguia "Autorizada" e sem botões DANFE/XML. Causas:
// (1) aplicarEstado testava cStatAutorizada ANTES do
// cancelamento — o consolidado mantém fiscal.cStat=100 (a
// autorização) mesmo com status="cancelled"/evento 110111, e
// o 100 vencia; (2) lerEstadoNota só lia links na raiz com
// poucos apelidos — a resposta real pode aninhar em
// data/nota/documentos/links. Agora: leitura profunda
// (wrappers, fiscal, eventos[], links/documentos) e
// download autenticado de DANFE/XML como reserva.
// Etapa 25 (18/12/2026): cancelamento de NF-e autorizada
// confirmado/completado para a prova gerar-e-cancelar em
// produção. Rota: POST /emitidas/nfe/invoices/{id}/eventos
// {tpEvento:'110111', detEvento:{xJust,nProt}} (AJUSTE-4 —
// a doc pública confirma o contrato de eventos e a CC-e
// 110110; o webhook nfe.cancelled traz cancelProt/cStat/
// xMotivo, lidos em lerEstadoNota). Justificativa 15-255.
// CORREÇÃO Etapa 22 (18/12/2026): retransmissão em
// homologação retornou HTTP 400 "Validação de regras
// fiscais: Total da nota (vNF) inválido para cálculo de
// troco: NaN" — o payload não enviava total nenhum e a
// Notaas calcula o troco de vNF x pagamentos. Agora os
// totais vão na raiz (vNF/vProd/vFrete/vDesc/vTroco +
// amigáveis) e no bloco `totais` (ICMSTot), sempre number;
// nenhum valor monetário sai NaN/undefined/string.
// CORREÇÃO Etapa 21 (18/12/2026): retransmissão em
// homologação retornou HTTP 400 "Validação de regras
// fiscais: intermediador (ou infIntermed) deve ser um objeto
// contendo cnpj e idCadIntTran; pagamentos: deve conter pelo
// menos 1 forma de pagamento". Ou seja: `intermediador` não
// aceita o indicador indIntermed em texto ('0'/'1' da tela)
// — sem intermediador, omitir; com, objeto {cnpj só dígitos,
// idCadIntTran}. E o pagamento é `pagamentos: [...]` na raiz
// (o antigo `pagamento.formas` era ignorado). A doc pública
// (docs.notaas.com.br/endpoints) não detalha o schema da
// NF-e; os nomes dentro de pagamentos seguem o padrão
// amigável + canônico SEFAZ (tPag/vPag/indPag/xPag) das
// Etapas 18/19. Os vizinhos presencaComprador ('2'),
// consumidorFinal (boolean), finalidade ('1'),
// naturezaOperacao (texto) e frete{modalidade,valor} NÃO
// foram apontados nesse 400 — mantidos como estão.
// CORREÇÃO Etapa 18 (18/12/2026): o schema real de
// POST /nfe/emitir espera `dest` e `items` na raiz — a
// retransmissão em homologação respondeu HTTP 400 "Campos
// inválidos ou ausentes: dest, items: deve conter pelo menos
// 1 ite..." ao payload com `destinatario`/`itens`. Os demais
// campos da raiz (ambiente, referencia, serie,
// naturezaOperacao, finalidade, consumidorFinal,
// presencaComprador, frete, pagamento) NÃO foram apontados
// pelo validador e foram mantidos. Dentro de dest/items
// mantemos os nomes amigáveis em português e acrescentamos
// os aliases canônicos do layout SEFAZ (xNome, enderDest,
// cProd, xProd, vUnCom...) com os mesmos valores: o contrato
// público da Notaas aceita propriedades descritivas em
// português e compatibilidade com os nomes canônicos da
// SEFAZ (blog oficial, guia de ICMS do CT-e). RTC e agro
// continuam fora (sem campo confirmado).
// CORREÇÃO Etapa 17 (18/12/2026): a BASE URL oficial é
// https://platform.notaas.com.br/api/v1 (docs.notaas.com.br).
// O host api.notaas.com.br usado até a Etapa 16 não responde
// (falha de rede em emissão e consulta — a nota de homologação
// ficou "transmitindo" sem nunca chegar à Notaas). Auth é só
// x-api-key (a doc diz que não usa Bearer).
// Etapa 4: emissão de NF-e modelo 55, plano grátis)
// ------------------------------------------------------------
// TODA a conversa com a Notaas mora neste arquivo. Se algum
// campo/endpoint divergir da documentação na primeira chamada
// real (homologação), o ajuste é aqui — o resto do sistema
// trabalha com os tipos próprios abaixo.
//
// O que a documentação pública confirma (17/12/2026):
//  - Emissão NF-e: POST /api/v1/nfe/emitir (dryRun unificado
//    confirmado em docs.notaas.com.br/endpoints). Raiz com
//    `dest` e `items` confirmados pela resposta HTTP 400 da
//    própria API em 18/12/2026 (ver Etapa 18 acima); o
//    exemplo antigo do blog com destinatario/itens estava
//    desatualizado.
//  - Consulta consolidada: GET /api/v1/emitidas/nfe/invoices/{id}
//    aceita invoiceId (UUID) OU a referencia externa; devolve
//    invoiceId, referencia, ambiente, serie, numero,
//    chaveAcesso, protocolo, dhAutorizacao,
//    fiscal{cStat, xMotivo} e eventos[].
//  - Eventos: POST /api/v1/emitidas/nfe/invoices/{id}/eventos
//    { tpEvento, detEvento } — CC-e 110110 com
//    detEvento{xCorrecao} (15–1000 chars) confirmado.
//  - Projeto (empresa) na Notaas tem ambiente 1=Produção /
//    2=Homologação e serieNfe própria; numeração isolada por
//    (projeto, série, ambiente). Certificado A1 próprio do
//    emitente é obrigatório para NF-e. Plano Free: 1 CNPJ em
//    produção, 5 em homologação, 20 notas/mês em produção.
//    Fonte: docs.notaas.com.br/org-api.
//  - Webhooks assinados com HMAC-SHA256; em nota emitida o
//    webhook é um "ping" (invoiceId, referencia, chaveAcesso)
//    para consultar o estado consolidado.
//
// O que a doc pública NÃO confirma (pontos AJUSTE abaixo,
// conferir na primeira chamada de homologação):
//  AJUSTE-1: nome do campo CSOSN dentro de icms (o exemplo
//    público usa icms.cst do regime normal). Enviamos
//    icms.csosn — se a Notaas recusar, trocar aqui.
//  AJUSTE-2: campo `serie` no payload de emissão (a série
//    também é configurada no projeto Notaas; enviamos as
//    duas iguais — série 4 — para não divergir).
//  AJUSTE-3: blocos `frete` e desconto por item
//    (`desconto` no item) não aparecem no exemplo público.
//  AJUSTE-4: cancelamento via eventos com tpEvento 110111 e
//    detEvento{xJust, nProt} (a tabela pública de eventos
//    lista a CC-e; o cancelamento segue o mesmo contrato).
//  AJUSTE-5: nomes dos campos de link XML/DANFE na resposta
//    da emissão/consulta — lemos vários apelidos conhecidos.
//  AJUSTE-6: header da assinatura do webhook — aceitamos os
//    nomes mais comuns; sem NOTAAS_WEBHOOK_SECRET o webhook
//    é tratado só como ping e o estado é reconsultado aqui
//    (payload nunca é fonte de verdade).
//  AJUSTE-8 (Etapa 13): blocos das 8 etapas do SG —
//    tipoOperacao/dataSaidaEntrada/tipoImpressaoDanfe/
//    processoEmissao/intermediador/contingencia/
//    documentoReferenciado, transporte{transportadora,rntrc,
//    placa,ufPlaca,valores}, volumes[], cobranca{fatura,
//    duplicatas}, localEntrega, autorizadosXml e
//    informacoesFisco seguem os nomes do layout NF-e/SEFAZ;
//    a doc pública da Notaas não os confirma. Só são enviados
//    quando preenchidos. RTC e agro não são enviados (sem
//    campo correspondente confirmado).
//  AJUSTE-7: header de autenticação — a doc cita tanto
//    `Authorization: Bearer` quanto `x-api-key`; enviamos os
//    dois com a mesma chave de projeto (ntaas_...).
//
// Segredo: a chave vive SÓ em NOTAAS_API_KEY (Render). Sem a
// variável, toda chamada devolve erro claro e nada é emitido
// (o botão Testar continua funcionando, pois é validação
// local, sem rede).
// ============================================================

import crypto from 'crypto';

const BASE_URL = (process.env.NOTAAS_API_URL || 'https://platform.notaas.com.br/api/v1').replace(/\/+$/, '');

export type AmbienteNfe = 'homologacao' | 'producao';

export interface ResultadoNotaas {
  ok: boolean;
  httpStatus: number;
  dados: any;
  erro?: string;
}

export function notaasConfigurada(): boolean {
  return Boolean(process.env.NOTAAS_API_KEY);
}

async function chamarNotaas(
  metodo: 'GET' | 'POST',
  caminho: string,
  corpo?: unknown,
  idempotencyKey?: string
): Promise<ResultadoNotaas> {
  const chave = process.env.NOTAAS_API_KEY;
  if (!chave) {
    return {
      ok: false,
      httpStatus: 0,
      dados: null,
      erro: 'API fiscal não configurada: falta a variável NOTAAS_API_KEY no servidor (Render).',
    };
  }
  try {
    const resposta = await fetch(`${BASE_URL}${caminho}`, {
      method: metodo,
      headers: {
        // Auth oficial: só x-api-key (docs.notaas.com.br/authentication).
        'x-api-key': chave,
        'Content-Type': 'application/json',
        'User-Agent': 'ark-eucalipto-backend/1.0',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(45000),
    });
    const texto = await resposta.text().catch(() => '');
    let dados: any = null;
    try {
      dados = texto ? JSON.parse(texto) : null;
    } catch {
      dados = { bruto: texto.slice(0, 2000) };
    }
    if (!resposta.ok) {
      const base =
        dados?.message || dados?.erro || dados?.error || dados?.xMotivo ||
        'sem detalhe no corpo da resposta';
      // Etapa 18: o 400 de validação lista os campos em
      // details/errors/campos — sem isso a mensagem truncada
      // ("dest, items: deve conter pelo menos 1 ite...") não
      // diz o que corrigir na próxima tentativa.
      const detalheBruto =
        dados?.details ?? dados?.errors ?? dados?.campos ?? dados?.issues ?? null;
      const detalhe = detalheBruto
        ? ` | ${typeof detalheBruto === 'string' ? detalheBruto : JSON.stringify(detalheBruto)}`
        : '';
      const mensagem = `${base}${detalhe}`;
      return {
        ok: false,
        httpStatus: resposta.status,
        dados,
        erro: `A Notaas respondeu HTTP ${resposta.status}: ${String(mensagem).slice(0, 900)}`,
      };
    }
    return { ok: true, httpStatus: resposta.status, dados };
  } catch (erro: any) {
    // Timeout/rede: a nota PODE ter sido transmitida. Quem
    // chama trata como "transmitindo" e resolve consultando
    // pela referencia — nunca reemite às cegas.
    // Etapa 17: mostra a causa real (ex.: ENOTFOUND,
    // ECONNREFUSED, TimeoutError) e o host chamado, sem
    // vazar a chave — "falha de rede" genérica escondeu o
    // host errado por uma transmissão inteira.
    const causa = erro?.cause?.code || erro?.code || erro?.name || 'desconhecida';
    let host = BASE_URL;
    try { host = new URL(BASE_URL).host; } catch { /* mantém */ }
    return {
      ok: false,
      httpStatus: 0,
      dados: null,
      erro: `Sem resposta da Notaas (${causa} ao chamar ${host}). Consulte o status antes de tentar de novo.`,
    };
  }
}

// ---------- Emissão ----------

export interface PayloadEmissaoNfe {
  ambiente: AmbienteNfe;
  referencia: string;
  serie: number; // AJUSTE-2
  naturezaOperacao: string;
  finalidade: string;
  consumidorFinal: boolean;
  presencaComprador: string;
  // Etapa 18/19: `dest`/`items` são os nomes que o validador
  // da Notaas exige (HTTP 400 em 18/12/2026). Dentro deles,
  // só nomes amigáveis minúsculos (padrão do tomador na doc
  // oficial); aliases canônicos maiúsculos não são lidos.
  dest: {
    // Etapa 19: documento em `cnpj` (14 dígitos) ou `cpf`
    // (11 dígitos), só números — HTTP 400 em 18/12/2026:
    // "dest.cpf ou dest.cnpj inválido" com cpfCnpj/CNPJ/CPF.
    cnpj?: string;
    cpf?: string;
    nome: string;
    razaoSocial: string;
    indicadorIe: string; // '1' contribuinte, '2' isento, '9' não contribuinte
    ie?: string;
    email?: string;
    endereco: {
      logradouro: string;
      numero: string;
      complemento?: string;
      bairro: string;
      codigoMunicipio?: string;
      municipio: string;
      cidade: string;
      uf: string;
      cep: string; // só dígitos
    };
  };
  items: Array<{
    codigo: string;
    descricao: string;
    ncm: string;
    cfop: string;
    unidade: string;
    quantidade: number;
    valorUnitario: number;
    vUnCom: number; // Etapa 22: alias canônico SEFAZ
    valorTotal: number;
    vProd: number; // Etapa 22: alias canônico SEFAZ
    desconto?: number; // AJUSTE-3
    icms: { origem: string; csosn: string }; // AJUSTE-1
    pis: { cst: string };
    cofins: { cst: string };
  }>;
  frete?: { modalidade: string; valor: number }; // AJUSTE-3
  // Etapa 22: totais obrigatórios na prática — sem vNF a
  // Notaas respondeu HTTP 400 "Total da nota (vNF) inválido
  // para cálculo de troco: NaN" (18/12/2026). Canônicos
  // SEFAZ + amigáveis, sempre number com 2 casas; bloco
  // `totais` espelha o ICMSTot.
  vProd: number;
  totalProdutos: number;
  valorTotalProdutos: number;
  vFrete: number;
  valorFrete: number;
  vDesc: number;
  valorDesconto: number;
  desconto: number;
  vNF: number;
  valorTotalNota: number;
  totalNota: number;
  valorTotal: number;
  vTroco: number;
  troco: number;
  totais: {
    vBC: number;
    vICMS: number;
    vICMSDeson: number;
    vFCP: number;
    vBCST: number;
    vST: number;
    vFCPST: number;
    vFCPSTRet: number;
    vProd: number;
    totalProdutos: number;
    vFrete: number;
    valorFrete: number;
    vSeg: number;
    vDesc: number;
    valorDesconto: number;
    vII: number;
    vIPI: number;
    vIPIDevol: number;
    vPIS: number;
    vCOFINS: number;
    vOutro: number;
    vNF: number;
    valorTotalNota: number;
    totalNota: number;
    vTotTrib: number;
    vTroco: number;
  };
  // Etapa 21: array obrigatório, pelo menos 1 forma.
  pagamentos: Array<{
    indPag: string; // 0 à vista, 1 a prazo
    indicadorPagamento: string;
    tPag: string; // meio de pagamento (17 Pix, 01 dinheiro...)
    meioPagamento: string;
    formaPagamento: string;
    valor: number; // total da NF-e
    vPag: number;
    xPag?: string; // descrição, obrigatória se tPag = 99
    descricao?: string;
  }>
  informacoesAdicionais?: string;
  // Etapa 13 — 8 etapas do SG (AJUSTE-8, só quando preenchidos)
  tipoOperacao?: string;
  dataSaidaEntrada?: string;
  tipoImpressaoDanfe?: string;
  processoEmissao?: string;
  intermediador?: { cnpj: string; idCadIntTran: string }; // Etapa 21: objeto ou omitido
  contingencia?: string;
  documentoReferenciado?: { tipo?: string; chave?: string; numero?: string };
  transporte?: {
    transportadora?: {
      nome: string;
      cnpj?: string;
      cpf?: string;
      ie?: string;
      endereco?: string;
      cidade?: string;
      uf?: string;
    };
    rntrc?: string;
    placa?: string;
    ufPlaca?: string;
    valorServico?: number;
    valorPedagio?: number;
  };
  volumes?: Array<{
    quantidade?: number;
    especie?: string;
    marca?: string;
    numeracao?: string;
    pesoBruto?: number;
    pesoLiquido?: number;
  }>;
  cobranca?: {
    fatura?: {
      numero?: string;
      valorOriginal: number;
      desconto?: number;
      valorLiquido: number;
    };
    duplicatas: Array<{ numero: string; vencimento?: string; valor: number }>;
  };
  localEntrega?: {
    cnpj?: string;
    cpf?: string;
    nome?: string;
    logradouro: string;
    numero: string;
    complemento?: string;
    bairro: string;
    codigoMunicipio?: string;
    municipio: string;
    cidade: string;
    uf: string;
    cep: string;
  };
  autorizadosXml?: string[];
  informacoesFisco?: string;
}

export function emitirNfeNotaas(payload: PayloadEmissaoNfe): Promise<ResultadoNotaas> {
  // Idempotency-Key = referencia: a doc diz que a referencia
  // sozinha NÃO desduplica; com a chave, retry da mesma nota
  // devolve o invoiceId original sem emitir de novo.
  return chamarNotaas('POST', '/nfe/emitir', payload, payload.referencia);
}

// ---------- Consulta consolidada ----------

export function consultarNfeNotaas(invoiceIdOuReferencia: string): Promise<ResultadoNotaas> {
  return chamarNotaas(
    'GET',
    `/emitidas/nfe/invoices/${encodeURIComponent(invoiceIdOuReferencia)}`
  );
}

// ---------- Eventos (CC-e confirmada; cancelamento AJUSTE-4) ----------

export function registrarEventoNotaas(
  invoiceIdOuReferencia: string,
  tpEvento: string,
  detEvento: Record<string, unknown>
): Promise<ResultadoNotaas> {
  return chamarNotaas(
    'POST',
    `/emitidas/nfe/invoices/${encodeURIComponent(invoiceIdOuReferencia)}/eventos`,
    { tpEvento, detEvento }
  );
}

export function cancelarNfeNotaas(
  invoiceIdOuReferencia: string,
  justificativa: string,
  protocolo: string | null
): Promise<ResultadoNotaas> {
  // AJUSTE-4: mesmo contrato de eventos da CC-e.
  return registrarEventoNotaas(invoiceIdOuReferencia, '110111', {
    xJust: justificativa,
    ...(protocolo ? { nProt: protocolo } : {}),
  });
}

export function cartaCorrecaoNotaas(
  invoiceIdOuReferencia: string,
  correcao: string
): Promise<ResultadoNotaas> {
  return registrarEventoNotaas(invoiceIdOuReferencia, '110110', { xCorrecao: correcao });
}

// ---------- Leitura defensiva da resposta (AJUSTE-5) ----------

export interface EstadoNotaNotaas {
  invoiceId: string | null;
  serie: string | null;
  numero: string | null;
  chaveAcesso: string | null;
  protocolo: string | null;
  cStat: string | null;
  xMotivo: string | null;
  xmlUrl: string | null;
  danfeUrl: string | null;
  xml: string | null;
  // Etapa 25: cancelamento (webhook nfe.cancelled / consolidado)
  protocoloCancelamento: string | null;
  canceladaEm: string | null;
  statusNotaas: string | null;
  // Etapa 26: cancelamento conclusivo por qualquer sinal
  // (status cancelled, cStat 101/151/155 ou evento 110111
  // registrado) — vence o cStat 100 da autorização, que o
  // consolidado mantém mesmo depois de cancelar.
  cancelada: boolean;
  cStatCancelamento: string | null;
  justificativaCancelamento: string | null;
}

const textoOuNull = (v: unknown): string | null => {
  const t = String(v ?? '').trim();
  return t ? t : null;
};

const ehObjeto = (v: unknown): v is Record<string, any> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// Etapa 26: a resposta real pode vir embrulhada
// ({data:{...}}, {nota:{...}}, {invoice:{...}}) ou com os
// documentos aninhados (links/documentos/arquivos/urls).
// Coleta os objetos candidatos em ordem de preferência.
function objetosCandidatos(dados: any): Record<string, any>[] {
  const lista: Record<string, any>[] = [];
  const visitar = (v: any, profundidade: number) => {
    if (!ehObjeto(v) || profundidade > 3 || lista.includes(v)) return;
    lista.push(v);
    for (const chave of [
      'data', 'nota', 'invoice', 'resultado', 'documentos',
      'documents', 'links', 'arquivos', 'urls', 'downloads',
      'fiscal',
    ]) {
      if (ehObjeto(v[chave])) visitar(v[chave], profundidade + 1);
    }
  };
  visitar(dados, 0);
  return lista;
}

function primeiroTexto(
  objetos: Record<string, any>[],
  chaves: string[]
): string | null {
  for (const obj of objetos) {
    for (const chave of chaves) {
      const valor = textoOuNull(obj[chave]);
      if (valor) return valor;
    }
  }
  return null;
}

// URL de documento: aceita absoluta http(s) ou caminho da
// própria API ("/api/v1/..."), absolutizado na origem da
// Notaas. Qualquer outra coisa (texto, nome de arquivo) não
// vira link quebrado na tela.
function urlDocumento(valor: string | null): string | null {
  if (!valor) return null;
  if (/^https?:\/\//i.test(valor)) return valor;
  if (valor.startsWith('/')) {
    try {
      return `${new URL(BASE_URL).origin}${valor}`;
    } catch {
      return null;
    }
  }
  return null;
}

export function lerEstadoNota(dados: any): EstadoNotaNotaas {
  const objetos = objetosCandidatos(dados);
  const raiz = objetos[0] || {};
  const fiscal = ehObjeto(raiz.fiscal) ? raiz.fiscal : {};

  // Eventos do consolidado (blog oficial Notaas): array
  // eventos[] com tpEvento/cStat/nProt/dhRegEvento/detEvento.
  // Cancelamento = evento 110111 registrado (cStat 135
  // "evento registrado" ou 101/151/155 do cancelamento).
  const eventos: any[] = Array.isArray(raiz.eventos)
    ? raiz.eventos
    : Array.isArray((dados as any)?.eventos)
      ? (dados as any).eventos
      : [];
  const eventoCancelamento = [...eventos]
    .reverse()
    .find(
      (e) =>
        ehObjeto(e) &&
        String(e.tpEvento || '') === '110111' &&
        (e.registered === true ||
          ['101', '135', '151', '155'].includes(String(e.cStat || '')))
    );

  const statusNotaas = primeiroTexto(objetos, [
    'status', 'situacao', 'estado', 'state', 'statusNotaas',
  ])?.toLowerCase() || null;
  const cStat = primeiroTexto(objetos, ['cStat', 'codigoStatus']);
  const cStatCancelamento =
    textoOuNull(eventoCancelamento?.cStat) ||
    (cStatCancelada(cStat) ? cStat : null);
  const cancelada =
    statusNotaas === 'cancelled' ||
    statusNotaas === 'cancelada' ||
    statusNotaas === 'cancelado' ||
    cStatCancelada(cStat) ||
    Boolean(eventoCancelamento);

  const xmlInline = primeiroTexto(objetos, ['xmlAutorizado', 'xml_autorizado', 'xml']);
  return {
    invoiceId: primeiroTexto(objetos, ['invoiceId', 'id']),
    serie: primeiroTexto(objetos, ['serie']),
    numero: primeiroTexto(objetos, ['numero', 'numeroNfe', 'nNF']),
    chaveAcesso: primeiroTexto(objetos, ['chaveAcesso', 'chave', 'chNFe']),
    protocolo: primeiroTexto(objetos, [
      'protocolo', 'nProt', 'protocoloAutorizacao', 'dhRecbtoProtocolo',
    ]),
    cStat,
    xMotivo: primeiroTexto(objetos, ['xMotivo', 'motivo', 'mensagem']),
    xmlUrl: urlDocumento(
      primeiroTexto(objetos, [
        'xmlUrl', 'urlXml', 'linkXml', 'xml_url', 'urlXmlAutorizado',
        'xml', 'cancelXmlUrl',
      ])
    ),
    danfeUrl: urlDocumento(
      primeiroTexto(objetos, [
        'danfeUrl', 'pdfUrl', 'urlPdf', 'linkPdf', 'linkDanfe',
        'danfe_url', 'pdf_url', 'urlDanfe', 'danfe', 'pdf',
      ])
    ),
    xml: xmlInline && xmlInline.includes('<') ? xmlInline : null,
    protocoloCancelamento:
      primeiroTexto(objetos, [
        'cancelProt', 'protocoloCancelamento', 'cancelProtocol',
      ]) || textoOuNull(eventoCancelamento?.nProt),
    canceladaEm:
      primeiroTexto(objetos, ['cancelledAt', 'canceladaEm', 'dhCancelamento']) ||
      textoOuNull(eventoCancelamento?.dhRegEvento),
    statusNotaas,
    cancelada,
    cStatCancelamento,
    justificativaCancelamento:
      primeiroTexto(objetos, ['justificativaCancelamento', 'justificativa']) ||
      textoOuNull(eventoCancelamento?.detEvento?.xJust),
  };
}

// ---------- Download DANFE/XML (Etapa 26) ----------
// A doc pública confirma o padrão de download autenticado
// com redirect 302 para CDN em /invoices/{id}/pdf|xml
// (NFS-e) e /emitidas/{tipo}/invoices/{id}/eventos/{id}/xml
// + /recebidas/{tipo}/{chave}/pdf|xml (blog oficial). Para a
// NF-e emitida tentamos, nesta ordem, as rotas do mesmo
// padrão; a primeira que responder 200/302 entrega o
// documento. Sem chute silencioso: se nenhuma responder,
// o erro lista o HTTP de cada tentativa.
export interface DocumentoNotaas {
  ok: boolean;
  url: string | null; // redirect CDN descoberto (link público)
  conteudoBase64: string | null;
  contentType: string | null;
  erro?: string;
}

export async function baixarDocumentoNotaas(
  invoiceIdOuReferencia: string,
  tipo: 'danfe' | 'xml'
): Promise<DocumentoNotaas> {
  const chave = process.env.NOTAAS_API_KEY;
  if (!chave) {
    return {
      ok: false, url: null, conteudoBase64: null, contentType: null,
      erro: 'API fiscal não configurada: falta a variável NOTAAS_API_KEY no servidor (Render).',
    };
  }
  const id = encodeURIComponent(invoiceIdOuReferencia);
  const extensao = tipo === 'danfe' ? 'pdf' : 'xml';
  const caminhos = [
    `/emitidas/nfe/invoices/${id}/${extensao}`,
    `/invoices/${id}/${extensao}`,
  ];
  const tentativas: string[] = [];
  for (const caminho of caminhos) {
    try {
      const resposta = await fetch(`${BASE_URL}${caminho}`, {
        method: 'GET',
        headers: { 'x-api-key': chave, 'User-Agent': 'ark-eucalipto-backend/1.0' },
        redirect: 'manual',
        signal: AbortSignal.timeout(45000),
      });
      const location = resposta.headers.get('location');
      if ([301, 302, 303, 307, 308].includes(resposta.status) && location) {
        const url = urlDocumento(location) || location;
        return { ok: true, url, conteudoBase64: null, contentType: null };
      }
      if (resposta.ok) {
        const buffer = Buffer.from(await resposta.arrayBuffer());
        // JSON de erro disfarçado de 200 não é documento.
        const tipoConteudo = resposta.headers.get('content-type') || '';
        if (tipoConteudo.includes('application/json')) {
          tentativas.push(`${caminho} -> 200 JSON`);
          continue;
        }
        return {
          ok: true,
          url: null,
          conteudoBase64: buffer.toString('base64'),
          contentType: tipoConteudo || (tipo === 'danfe' ? 'application/pdf' : 'application/xml'),
        };
      }
      tentativas.push(`${caminho} -> HTTP ${resposta.status}`);
    } catch (erro: any) {
      const causa = erro?.cause?.code || erro?.code || erro?.name || 'rede';
      tentativas.push(`${caminho} -> ${causa}`);
    }
  }
  return {
    ok: false, url: null, conteudoBase64: null, contentType: null,
    erro: `A Notaas não entregou o ${tipo === 'danfe' ? 'DANFE' : 'XML'} (${tentativas.join('; ')}).`,
  };
}

// cStat que significam nota autorizada / cancelada na SEFAZ.
export function cStatAutorizada(cStat: string | null): boolean {
  return cStat === '100' || cStat === '150';
}
export function cStatCancelada(cStat: string | null): boolean {
  return cStat === '101' || cStat === '151' || cStat === '155';
}

// ---------- Webhook (AJUSTE-6) ----------

// Confere a assinatura HMAC-SHA256 do corpo bruto quando
// NOTAAS_WEBHOOK_SECRET está configurado. Sem segredo,
// devolve 'sem-segredo': o chamador aceita o ping mas
// reconsulta o estado na Notaas antes de gravar qualquer
// coisa (payload de webhook nunca é fonte de verdade).
export function conferirAssinaturaWebhook(
  corpoBruto: Buffer | undefined,
  headers: Record<string, unknown>
): 'valida' | 'invalida' | 'sem-segredo' {
  const segredo = process.env.NOTAAS_WEBHOOK_SECRET;
  if (!segredo) return 'sem-segredo';
  if (!corpoBruto || corpoBruto.length === 0) return 'invalida';
  const assinatura = String(
    headers['x-notaas-signature'] || headers['x-signature'] || headers['x-webhook-signature'] || ''
  ).replace(/^sha256=/i, '');
  if (!assinatura) return 'invalida';
  const esperado = crypto.createHmac('sha256', segredo).update(corpoBruto).digest('hex');
  const a = Buffer.from(assinatura.toLowerCase());
  const b = Buffer.from(esperado.toLowerCase());
  if (a.length !== b.length) return 'invalida';
  return crypto.timingSafeEqual(a, b) ? 'valida' : 'invalida';
}
