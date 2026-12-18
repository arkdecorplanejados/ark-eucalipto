// ============================================================
// 🧾 FISCAL (NF-e) — padrões e validação (Módulo Comercial,
// Etapa 3: preparação fiscal)
// ------------------------------------------------------------
// Os valores padrão abaixo foram LIDOS do SG Master Web em
// 17/12/2026 (configuração que já emite NF-e da sociedade) e
// replicados para a operação do pátio, com série própria (4)
// para nunca colidir com a série 3 do SG. Nada aqui foi
// inventado: divergência é decisão do contador, registrada
// antes da Etapa 4 (emissão).
//
// Onde mora cada dado (caminho menos invasivo):
//  - Empresa: documento `fiscal/empresa` no Firestore.
//  - Produto: coleção `produtos_fiscal`, um documento por
//    produtoId. NÃO entra na vitrine (site/config), porque a
//    vitrine é regravada inteira a cada publicação do painel
//    e um campo fiscal lá dentro correria risco de sumir.
// ============================================================

import { cnpjValido, somenteDigitos } from './documento.js';

export type NaturezaPadrao = 'VENDA_CONTRIBUINTE' | 'VENDA_USUARIO_FINAL';

export interface ConfigFiscalEmpresa {
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string; // só dígitos
  inscricaoEstadual: string; // dígitos ou 'ISENTO'
  regime: string; // texto exibido (ex.: 'Simples Nacional')
  crt: number; // 1 = Simples Nacional
  endereco: {
    logradouro: string;
    numero: string;
    complemento: string;
    bairro: string;
    cidade: string;
    uf: string;
    cep: string; // só dígitos
    codigoIbge: string; // 7 dígitos ou ''
  };
  serieNfe: number;
  // Etapa 4: ambiente de emissão. Nasce em homologação; só
  // vira produção depois da nota de teste aprovada e da
  // conferência do contador (e de promover o projeto na
  // Notaas para ambiente 1 com a mesma série).
  ambienteNfe: 'homologacao' | 'producao';
  naturezaPadrao: NaturezaPadrao;
  informacoesAdicionaisPadrao: string;
  atualizadoEm: string | null;
}

export interface FiscalProduto {
  produtoId: string;
  ncm: string; // 8 dígitos
  cfopDentroUf: string; // 4 dígitos (venda dentro da BA)
  cfopForaUf: string; // 4 dígitos (venda fora da BA)
  csosn: string; // 3 dígitos
  origem: string; // 1 dígito (0 = nacional)
  unidade: string; // ex.: UN
  cest: string; // 7 dígitos ou ''
  gtin: string; // 8/12/13/14 dígitos ou ''
  // Campos que o SG usa hoje nos itens de madeira; ficam
  // gravados para a Etapa 4 montar o XML sem redigitar.
  pisCst: string;
  cofinsCst: string;
  ipiEnquadramento: string;
  atualizadoEm: string | null;
}

// Padrão inicial da empresa — só é usado enquanto o documento
// `fiscal/empresa` ainda não existe. Depois que o dono salva
// uma vez, vale o que está gravado (nunca sobrescreve edição).
export const CONFIG_FISCAL_PADRAO: ConfigFiscalEmpresa = {
  razaoSocial: 'FABIANO SOUZA ROCHA',
  nomeFantasia: 'ARK EUCALIPTO',
  cnpj: '41959345000154',
  inscricaoEstadual: '179919521',
  regime: 'Simples Nacional',
  crt: 1,
  endereco: {
    logradouro: 'Avenida Guanambi',
    numero: '3583',
    complemento: '',
    bairro: 'Ibirapuera',
    cidade: 'Vitória da Conquista',
    uf: 'BA',
    cep: '45075210',
    codigoIbge: '2933307',
  },
  serieNfe: 4,
  ambienteNfe: 'homologacao',
  naturezaPadrao: 'VENDA_USUARIO_FINAL',
  informacoesAdicionaisPadrao: '',
  atualizadoEm: null,
};

// Padrão fiscal de produto de madeira, igual ao SG. Produto
// sem documento em `produtos_fiscal` aparece com estes
// valores e a marca `configurado: false` na API.
export function fiscalProdutoPadrao(produtoId: string): FiscalProduto {
  return {
    produtoId,
    ncm: '44170090',
    cfopDentroUf: '5102',
    cfopForaUf: '6102',
    csosn: '102',
    origem: '0',
    unidade: 'UN',
    cest: '',
    gtin: '',
    pisCst: '99',
    cofinsCst: '99',
    ipiEnquadramento: '99',
    atualizadoEm: null,
  };
}

const texto = (v: unknown, max: number): string =>
  String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// Valida e normaliza a configuração da empresa vinda do
// painel. Devolve { config } ou { erro } em linguagem simples.
export function validarConfigFiscalEmpresa(
  entrada: any
): { config: ConfigFiscalEmpresa } | { erro: string } {
  const e = entrada && typeof entrada === 'object' ? entrada : {};
  const end = e.endereco && typeof e.endereco === 'object' ? e.endereco : {};

  const razaoSocial = texto(e.razaoSocial, 120);
  if (!razaoSocial) return { erro: 'Informe a razão social da empresa.' };

  const cnpj = somenteDigitos(e.cnpj);
  if (!cnpjValido(cnpj)) return { erro: 'CNPJ inválido. Confira os dígitos.' };

  const ieBruta = texto(e.inscricaoEstadual, 20).toUpperCase();
  const inscricaoEstadual = ieBruta === 'ISENTO' ? 'ISENTO' : somenteDigitos(ieBruta);
  if (inscricaoEstadual !== 'ISENTO' && (inscricaoEstadual.length < 2 || inscricaoEstadual.length > 14)) {
    return { erro: 'Inscrição estadual inválida (ou marque isento).' };
  }

  const crt = Number(e.crt);
  if (![1, 2, 3, 4].includes(crt)) return { erro: 'CRT inválido (1 = Simples Nacional).' };

  const serieNfe = Number(e.serieNfe);
  if (!Number.isInteger(serieNfe) || serieNfe < 1 || serieNfe > 999) {
    return { erro: 'Série da NF-e inválida (número de 1 a 999).' };
  }

  const ambienteNfe: 'homologacao' | 'producao' =
    e.ambienteNfe === 'producao' ? 'producao' : 'homologacao';

  const naturezaPadrao: NaturezaPadrao =
    e.naturezaPadrao === 'VENDA_CONTRIBUINTE' ? 'VENDA_CONTRIBUINTE' : 'VENDA_USUARIO_FINAL';

  const uf = texto(end.uf, 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(uf)) return { erro: 'UF do endereço fiscal inválida.' };

  const cep = somenteDigitos(end.cep);
  if (cep.length !== 8) return { erro: 'CEP do endereço fiscal deve ter 8 dígitos.' };

  const codigoIbge = somenteDigitos(end.codigoIbge);
  if (codigoIbge && codigoIbge.length !== 7) {
    return { erro: 'Código IBGE do município deve ter 7 dígitos (ou deixe vazio).' };
  }

  const logradouro = texto(end.logradouro, 120);
  const cidade = texto(end.cidade, 80);
  if (!logradouro || !cidade) return { erro: 'Informe logradouro e cidade do endereço fiscal.' };

  return {
    config: {
      razaoSocial,
      nomeFantasia: texto(e.nomeFantasia, 80),
      cnpj,
      inscricaoEstadual,
      regime: texto(e.regime, 60) || 'Simples Nacional',
      crt,
      endereco: {
        logradouro,
        numero: texto(end.numero, 20),
        complemento: texto(end.complemento, 60),
        bairro: texto(end.bairro, 80),
        cidade,
        uf,
        cep,
        codigoIbge,
      },
      serieNfe,
      ambienteNfe,
      naturezaPadrao,
      informacoesAdicionaisPadrao: String(e.informacoesAdicionaisPadrao ?? '').trim().slice(0, 500),
      atualizadoEm: new Date().toISOString(),
    },
  };
}

// Valida e normaliza o fiscal de um produto. Formato apenas —
// se o enquadramento está certo é decisão do contador.
export function validarFiscalProduto(
  produtoId: string,
  entrada: any
): { fiscal: FiscalProduto } | { erro: string } {
  const e = entrada && typeof entrada === 'object' ? entrada : {};
  const padrao = fiscalProdutoPadrao(produtoId);

  const ncm = somenteDigitos(e.ncm);
  if (ncm.length !== 8) return { erro: 'NCM deve ter 8 dígitos.' };

  const cfopDentroUf = somenteDigitos(e.cfopDentroUf);
  if (cfopDentroUf.length !== 4) return { erro: 'CFOP dentro da BA deve ter 4 dígitos.' };

  const cfopForaUf = somenteDigitos(e.cfopForaUf);
  if (cfopForaUf.length !== 4) return { erro: 'CFOP fora da BA deve ter 4 dígitos.' };

  const csosn = somenteDigitos(e.csosn);
  if (csosn.length !== 3) return { erro: 'CSOSN deve ter 3 dígitos.' };

  const origem = somenteDigitos(e.origem);
  if (!/^[0-8]$/.test(origem)) return { erro: 'Origem deve ser um dígito de 0 a 8.' };

  const unidade = texto(e.unidade, 6).toUpperCase();
  if (!unidade) return { erro: 'Informe a unidade (ex.: UN).' };

  const cest = somenteDigitos(e.cest);
  if (cest && cest.length !== 7) return { erro: 'CEST deve ter 7 dígitos (ou deixe vazio).' };

  const gtin = somenteDigitos(e.gtin);
  if (gtin && ![8, 12, 13, 14].includes(gtin.length)) {
    return { erro: 'GTIN/código de barras deve ter 8, 12, 13 ou 14 dígitos (ou deixe vazio).' };
  }

  const cst2 = (v: unknown, nome: string): string | null => {
    const d = somenteDigitos(v);
    if (!d) return null;
    return d.length === 2 ? d : `__ERRO__${nome}`;
  };
  const pisCst = cst2(e.pisCst, 'CST do PIS');
  const cofinsCst = cst2(e.cofinsCst, 'CST da COFINS');
  const ipiEnquadramento = cst2(e.ipiEnquadramento, 'Enquadramento do IPI');
  for (const v of [pisCst, cofinsCst, ipiEnquadramento]) {
    if (v && v.startsWith('__ERRO__')) return { erro: `${v.replace('__ERRO__', '')} deve ter 2 dígitos.` };
  }

  return {
    fiscal: {
      produtoId,
      ncm,
      cfopDentroUf,
      cfopForaUf,
      csosn,
      origem,
      unidade,
      cest,
      gtin,
      pisCst: pisCst || padrao.pisCst,
      cofinsCst: cofinsCst || padrao.cofinsCst,
      ipiEnquadramento: ipiEnquadramento || padrao.ipiEnquadramento,
      atualizadoEm: new Date().toISOString(),
    },
  };
}
