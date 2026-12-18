// ============================================================
// 🧾 NF-e — montagem e teste pré-transmissão (Módulo
// Comercial, Etapa 4)
// ------------------------------------------------------------
// Monta a nota a partir do pedido + configuração fiscal
// (Etapa 3) + cliente cadastrado, e valida TUDO antes de
// transmitir — o botão "Testar" que o dono pediu, no padrão
// da função de teste do SG: erros barram a emissão, avisos
// deixam emitir mas pedem conferência. Testar nunca
// transmite nem gasta nota do plano; a única rede é a
// consulta pública do código IBGE do município (Etapa 20,
// lib/municipioIbge.ts), feita antes do teste.
//
// Regras fiscais aplicadas (replicadas do SG, Etapa 3):
//  - CFOP dentro/fora pela UF do destinatário x UF da empresa.
//  - Natureza pelo cliente: PJ com IE = contribuinte;
//    PJ isento/sem IE e PF = usuário final (consumidor final).
//  - CSOSN/PIS/COFINS do cadastro fiscal do produto; item
//    livre (sem produtoId) usa o padrão de madeira com aviso.
//  - IPI não é enviado: comércio do Simples não destaca IPI
//    e o campo do SG (enquadramento 99) não é CST de saída.
// ============================================================

import { cpfValido, cnpjValido, somenteDigitos } from './documento.js';
import {
  ConfigFiscalEmpresa,
  FiscalProduto,
  fiscalProdutoPadrao,
} from './fiscal.js';
import type { PayloadEmissaoNfe } from './notaas.js';
import { resolverCodigoMunicipio } from './municipioIbge.js';

export interface ItemNotaMontado {
  produtoId: string;
  codigo: string;
  descricao: string;
  ncm: string;
  cfop: string;
  csosn: string;
  origem: string;
  unidade: string;
  quantidade: number;
  precoCentavos: number;
  descontoCentavos: number;
  subtotalCentavos: number;
  pisCst: string;
  cofinsCst: string;
  fiscalConfigurado: boolean;
}

// ------------------------------------------------------------
// Etapa 13 — as 8 etapas do SG no modal da NF-e. Grupos novos
// dos ajustes: dados cadastrais (com transporte/financeiro),
// volume/peso, RTC, agro e autorizados ao XML. Transporte,
// volume, financeiro, autorizados e infos do Fisco vão ao
// payload; RTC e agro ficam salvos aguardando campo confirmado
// na Notaas (não fingimos envio).
// ------------------------------------------------------------
export interface DadosCadastraisNota {
  naturezaOperacao?: string;
  dataSaidaEntrada?: string; // ISO local (datetime-local)
  tipoOperacao?: string; // 0 entrada, 1 saída
  finalidade?: string; // 1 normal, 2 complementar, 3 ajuste, 4 devolução
  tipoImpressaoDanfe?: string; // 1 retrato, 2 paisagem, 4 NFC-e...
  indicadorPresenca?: string; // indPres 0..5,9
  consumidorFinal?: boolean;
  processoEmissao?: string; // procEmi 0..3
  intermediador?: string; // indIntermed 0/1 (indicador da tela)
  intermediadorCnpj?: string; // CNPJ do intermediador (só se houver)
  intermediadorIdCadastro?: string; // idCadIntTran (só se houver)
  contingencia?: string; // tpEmis 1 normal, 4/5/6/7 contingência
  documentoReferenciado?: { tipo?: string; chave?: string; numero?: string };
}
export interface VolumePesoNota {
  quantidade?: number;
  especie?: string;
  marca?: string;
  numeracao?: string;
  pesoBrutoKg?: number;
  pesoLiquidoKg?: number;
}
export interface TransporteNota {
  modalidadeFrete?: string; // modFrete 0,1,2,3,4,9
  transportadoraNome?: string;
  transportadoraDocumento?: string;
  transportadoraIe?: string;
  transportadoraEndereco?: string;
  transportadoraCidade?: string;
  transportadoraUf?: string;
  rntrc?: string;
  placa?: string;
  ufPlaca?: string;
  valorServicoCentavos?: number;
  valorPedagioCentavos?: number;
}
export interface FinanceiroNota {
  formaPagamento?: string; // tPag
  parcelamentoQuantidade?: number;
  faturaNumero?: string;
  faturaValorOriginalCentavos?: number;
  faturaDescontoCentavos?: number;
  parcelas?: { numero?: string; vencimento?: string; valorCentavos?: number }[];
}
export interface RtcNota {
  cst?: string;
  classificacaoTributaria?: string;
  aliquotaIbs?: string;
  aliquotaCbs?: string;
  observacao?: string;
}
export interface AgroNota {
  guiaTransito?: string;
  defensivo?: string;
  pedidoCompra?: string;
  observacao?: string;
}
export interface LocalEntregaNota {
  documento?: string;
  nome?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
  cep?: string;
  codigoIbge?: string;
}

export interface NotaMontada {
  ambiente: 'homologacao' | 'producao';
  serie: number;
  naturezaOperacao: string;
  naturezaTipo: 'VENDA_CONTRIBUINTE' | 'VENDA_USUARIO_FINAL';
  consumidorFinal: boolean;
  destinatario: {
    nome: string;
    documento: string;
    tipo: 'PF' | 'PJ' | null;
    indicadorIe: string;
    inscricaoEstadual: string | null;
    email: string | null;
    telefone: string | null;
    endereco: {
      logradouro: string;
      numero: string;
      complemento: string;
      bairro: string;
      cidade: string;
      uf: string;
      cep: string;
      codigoIbge: string;
    };
  };
  itens: ItemNotaMontado[];
  subtotalCentavos: number;
  descontoCentavos: number;
  freteCentavos: number;
  totalCentavos: number;
  meioPagamento: string; // tPag: 17 Pix, 99 outros/combinado
  informacoesAdicionais: string;
  // Etapa 13 (8 etapas do SG) — opcionais, notas antigas sem eles.
  dadosCadastrais?: DadosCadastraisNota;
  volumePeso?: VolumePesoNota;
  transporte?: TransporteNota;
  financeiro?: FinanceiroNota;
  informacoesFisco?: string;
  rtc?: RtcNota;
  agro?: AgroNota;
  autorizadosXml?: string[];
  localEntrega?: LocalEntregaNota;
}

export interface ResultadoTesteNota {
  erros: string[];
  avisos: string[];
}

const STATUS_PAGO = [
  'PAGAMENTO_CONFIRMADO',
  'EM_PREPARO',
  'PRONTO_RETIRADA',
  'EM_ENTREGA',
  'ENTREGUE',
];

export function pedidoPodeEmitirNfe(pedido: any): { pode: boolean; motivo?: string } {
  if (!pedido) return { pode: false, motivo: 'Pedido não encontrado.' };
  if (pedido.status === 'CANCELADO') {
    return { pode: false, motivo: 'Pedido cancelado não emite NF-e.' };
  }
  if (STATUS_PAGO.includes(pedido.status)) return { pode: true };
  // Convertido de orçamento aprovado: o dono já aprovou a
  // venda; a nota pode sair mesmo com pagamento combinado.
  if (pedido.orcamentoId) return { pode: true };
  return {
    pode: false,
    motivo: 'Só emite NF-e de pedido pago ou convertido de orçamento aprovado. Confirme o pagamento antes.',
  };
}

function normalizarEndereco(bruto: any) {
  const e = bruto && typeof bruto === 'object' ? bruto : {};
  return {
    logradouro: String(e.logradouro || '').trim(),
    numero: String(e.numero || '').trim(),
    complemento: String(e.complemento || '').trim(),
    bairro: String(e.bairro || '').trim(),
    cidade: String(e.cidade || '').trim(),
    uf: String(e.uf || '').trim().toUpperCase(),
    cep: somenteDigitos(e.cep),
    codigoIbge: somenteDigitos(e.codigoIbge),
  };
}

// Monta a nota. `cliente` é o cadastro (Etapa 1) quando o
// pedido tem clienteId; sem cadastro, vale o comprador do
// pedido + endereço de entrega. `fiscais` é o mapa
// produtoId -> fiscal salvo (Etapa 3).
export function montarNotaDoPedido(
  pedido: any,
  cliente: any | null,
  empresa: ConfigFiscalEmpresa,
  fiscais: Map<string, FiscalProduto>
): NotaMontada {
  const comprador = pedido?.comprador || {};
  const documento = somenteDigitos(cliente?.documento || comprador.documento || comprador.cpf);
  const tipo: 'PF' | 'PJ' | null =
    documento.length === 14 ? 'PJ' : documento.length === 11 ? 'PF' : null;
  const ieBruta = cliente?.inscricaoEstadual
    ? String(cliente.inscricaoEstadual).trim().toUpperCase()
    : null;
  const ieNumerica = ieBruta && ieBruta !== 'ISENTO' ? ieBruta.replace(/[^0-9A-Za-z]/g, '') : null;

  const contribuinte = tipo === 'PJ' && Boolean(ieNumerica);
  const indicadorIe = contribuinte ? '1' : tipo === 'PJ' && ieBruta === 'ISENTO' ? '2' : '9';
  const naturezaTipo = contribuinte ? 'VENDA_CONTRIBUINTE' : 'VENDA_USUARIO_FINAL';

  // Endereço do destinatário: cadastro do cliente primeiro;
  // senão o endereço de entrega do pedido. Retirada sem
  // cadastro completo cai no teste como erro (NF-e exige
  // endereço do destinatário).
  const enderecoCliente = normalizarEndereco(cliente?.endereco);
  const enderecoPedido = normalizarEndereco(pedido?.endereco);
  const endereco = enderecoCliente.logradouro ? enderecoCliente : enderecoPedido;

  const ufEmpresa = empresa.endereco.uf.toUpperCase();
  const dentroUf = !endereco.uf || endereco.uf === ufEmpresa;

  const itensPedido: any[] = Array.isArray(pedido?.itens) ? pedido.itens : [];
  const descontoTotal = Math.max(0, Number(pedido?.descontoCentavos) || 0);
  const subtotalBruto = itensPedido.reduce(
    (s, i) => s + (Number(i.subtotalCentavos) || 0),
    0
  );

  // Desconto do pedido rateado por item (proporcional, com o
  // resto no último item) para o total da nota fechar.
  let descontoRestante = descontoTotal;
  const itens: ItemNotaMontado[] = itensPedido.map((item, indice) => {
    const produtoId = String(item.produtoId || '');
    const fiscalSalvo = produtoId ? fiscais.get(produtoId) : undefined;
    const fiscal = fiscalSalvo || fiscalProdutoPadrao(produtoId || 'item-livre');
    const subtotal = Number(item.subtotalCentavos) || 0;
    let descontoItem = 0;
    if (descontoTotal > 0 && subtotalBruto > 0) {
      descontoItem =
        indice === itensPedido.length - 1
          ? descontoRestante
          : Math.round((descontoTotal * subtotal) / subtotalBruto);
      descontoItem = Math.min(descontoItem, subtotal, descontoRestante);
      descontoRestante -= descontoItem;
    }
    return {
      produtoId,
      codigo: produtoId || `ITEM-${indice + 1}`,
      descricao: String(item.titulo || 'Produto').trim().slice(0, 120),
      ncm: fiscal.ncm,
      cfop: dentroUf ? fiscal.cfopDentroUf : fiscal.cfopForaUf,
      csosn: fiscal.csosn,
      origem: fiscal.origem,
      unidade: fiscal.unidade,
      quantidade: Number(item.quantidade) || 0,
      precoCentavos: Number(item.precoCentavos) || 0,
      descontoCentavos: descontoItem,
      subtotalCentavos: subtotal,
      pisCst: fiscal.pisCst,
      cofinsCst: fiscal.cofinsCst,
      fiscalConfigurado: Boolean(fiscalSalvo),
    };
  });

  const subtotalCentavos = Number(pedido?.subtotalCentavos) || subtotalBruto;
  const freteCentavos = Math.max(0, Number(pedido?.freteCentavos) || 0);
  const totalCentavos =
    Number(pedido?.totalCentavos) || subtotalCentavos - descontoTotal + freteCentavos;

  const combinado = String(pedido?.formaPagamentoOrcamento || '').toUpperCase() === 'COMBINADO';

  return {
    ambiente: empresa.ambienteNfe === 'producao' ? 'producao' : 'homologacao',
    serie: empresa.serieNfe,
    naturezaOperacao: 'VENDA DE MERCADORIA ADQUIRIDA OU RECEBIDA DE TERCEIROS',
    naturezaTipo,
    consumidorFinal: !contribuinte,
    destinatario: {
      nome: String(cliente?.nome || comprador.nome || '').trim(),
      documento,
      tipo,
      indicadorIe,
      inscricaoEstadual: ieNumerica,
      email: cliente?.email || comprador.email || null,
      telefone: somenteDigitos(cliente?.telefone || comprador.telefone) || null,
      endereco,
    },
    itens,
    subtotalCentavos,
    descontoCentavos: descontoTotal,
    freteCentavos,
    totalCentavos,
    meioPagamento: combinado ? '99' : '17',
    informacoesAdicionais: [
      empresa.informacoesAdicionaisPadrao || '',
      pedido?.numero ? `Pedido ${pedido.numero}` : '',
      pedido?.orcamentoNumero ? `Orcamento ${pedido.orcamentoNumero}` : '',
    ]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 500),
  };
}

// Etapa 20 — resolve o código IBGE do município do
// destinatário (e do local de entrega) antes de testar/
// transmitir: a Notaas exige codigoMunicipio de 7 dígitos e
// não resolve pelo CEP/cidade (recusa em homologação,
// 18/12/2026). Código já salvo nos ajustes/cliente é
// respeitado; sem ele, consulta ViaCEP pelo CEP e, se
// falhar, a API de localidades do IBGE por município/UF
// (cache em memória em lib/municipioIbge.ts). Se não
// resolver, o campo fica vazio e o Testar barra com erro
// claro — a nota não chega a ser recusada pela Notaas.
export async function resolverCodigosMunicipioNota(
  nota: NotaMontada,
  resolver: typeof resolverCodigoMunicipio = resolverCodigoMunicipio
): Promise<NotaMontada> {
  const end = nota.destinatario.endereco;
  if (somenteDigitos(end.codigoIbge).length !== 7) {
    const codigo = await resolver(end).catch(() => null);
    if (codigo) end.codigoIbge = codigo;
  }
  const le = nota.localEntrega;
  if (le && somenteDigitos(le.codigoIbge).length !== 7) {
    const codigo = await resolver({
      cep: le.cep,
      cidade: le.cidade,
      uf: le.uf,
      codigoIbge: le.codigoIbge,
    }).catch(() => null);
    if (codigo) le.codigoIbge = codigo;
  }
  return nota;
}

// Teste pré-transmissão (botão Testar): valida a nota montada
// sem chamar a Notaas. Erro = não transmite. Aviso = pode,
// mas confira. Pressupõe resolverCodigosMunicipioNota já
// executado (o controller chama antes de testar/emitir).
export function testarNotaMontada(
  nota: NotaMontada,
  pedido: any,
  empresa: ConfigFiscalEmpresa
): ResultadoTesteNota {
  const erros: string[] = [];
  const avisos: string[] = [];
  const dest = nota.destinatario;

  // Etapa 12: nota avulsa (sem pedido) não passa pela
  // elegibilidade do pedido — vale o preenchimento manual.
  if (pedido) {
    const elegibilidade = pedidoPodeEmitirNfe(pedido);
    if (!elegibilidade.pode) erros.push(elegibilidade.motivo || 'Pedido não pode emitir NF-e.');
  }

  if (!dest.nome || dest.nome.length < 2) erros.push('Destinatário sem nome. Complete o cadastro do cliente.');
  if (dest.tipo === 'PF' && !cpfValido(dest.documento)) {
    erros.push('CPF do cliente inválido. Corrija no cadastro antes de emitir.');
  } else if (dest.tipo === 'PJ' && !cnpjValido(dest.documento)) {
    erros.push('CNPJ do cliente inválido. Corrija no cadastro antes de emitir.');
  } else if (!dest.tipo) {
    erros.push('Cliente sem CPF/CNPJ válido. Cadastre o documento antes de emitir.');
  }
  if (dest.indicadorIe === '1' && !dest.inscricaoEstadual) {
    erros.push('Cliente contribuinte sem inscrição estadual no cadastro.');
  }
  if (dest.tipo === 'PJ' && dest.indicadorIe === '9') {
    avisos.push('Cliente PJ sem inscrição estadual: a nota sai como não contribuinte (usuário final). Se ele tem IE, cadastre antes.');
  }

  const end = dest.endereco;
  if (!end.logradouro || !end.numero || !end.bairro || !end.cidade) {
    erros.push('Endereço do cliente incompleto (rua, número, bairro e cidade). Complete o cadastro — a NF-e exige endereço do destinatário, mesmo na retirada.');
  }
  if (!/^[A-Z]{2}$/.test(end.uf)) erros.push('UF do cliente inválida ou vazia.');
  if (end.cep.length !== 8) erros.push('CEP do cliente deve ter 8 dígitos.');
  // Etapa 20: sem código IBGE a Notaas recusa a emissão
  // ("codigoMunicipio deve ser um código IBGE de 7
  // dígitos"). A resolução automática (CEP/município) roda
  // antes do teste; se mesmo assim faltar, é erro — não
  // aviso — para corrigir aqui e não na transmissão.
  if (!end.codigoIbge) {
    erros.push('Não foi possível identificar o código IBGE do município do destinatário. Confira o CEP, a cidade e a UF do cliente e teste de novo.');
  } else if (end.codigoIbge.length !== 7) {
    erros.push('Código IBGE do município do cliente deve ter 7 dígitos. Confira o CEP, a cidade e a UF e teste de novo.');
  }

  if (!nota.itens.length) erros.push('Nota sem itens. Adicione pelo menos um produto.');
  nota.itens.forEach((item, i) => {
    const rotulo = `Item ${i + 1} (${item.descricao})`;
    if (item.ncm.length !== 8) erros.push(`${rotulo}: NCM deve ter 8 dígitos (tela Fiscal).`);
    if (item.cfop.length !== 4) erros.push(`${rotulo}: CFOP deve ter 4 dígitos (tela Fiscal).`);
    if (item.csosn.length !== 3) erros.push(`${rotulo}: CSOSN deve ter 3 dígitos (tela Fiscal).`);
    if (!/^[0-8]$/.test(item.origem)) erros.push(`${rotulo}: origem deve ser um dígito de 0 a 8.`);
    if (!item.unidade) erros.push(`${rotulo}: unidade vazia (tela Fiscal).`);
    if (!(item.quantidade > 0)) erros.push(`${rotulo}: quantidade inválida.`);
    if (!(item.precoCentavos > 0)) erros.push(`${rotulo}: preço zerado — confira o pedido.`);
    if (Math.abs(item.precoCentavos * item.quantidade - item.subtotalCentavos) > 1) {
      avisos.push(`${rotulo}: quantidade x preço não bate com o subtotal do item (diferença de centavos pode ser arredondamento).`);
    }
    if (!item.produtoId) {
      avisos.push(`${rotulo}: item livre usando o fiscal padrão de madeira (NCM ${item.ncm}). Confira se o enquadramento serve para este item.`);
    } else if (!item.fiscalConfigurado) {
      avisos.push(`${rotulo}: fiscal ainda não salvo na tela Fiscal — usando o padrão do SG (NCM ${item.ncm}, CFOP ${item.cfop}, CSOSN ${item.csosn}).`);
    }
  });

  const somaItens = nota.itens.reduce((s, i) => s + i.subtotalCentavos, 0);
  if (somaItens !== nota.subtotalCentavos) {
    erros.push('Subtotal dos itens não bate com o subtotal da nota.');
  }
  const totalCalculado = nota.subtotalCentavos - nota.descontoCentavos + nota.freteCentavos;
  if (totalCalculado !== nota.totalCentavos) {
    erros.push('Total da nota (itens - desconto + frete) não fecha.');
  }
  if (!(nota.totalCentavos > 0)) erros.push('Total da nota zerado ou negativo.');
  if (pedido?.freteACombinar) {
    avisos.push('Pedido com frete a combinar: a nota sai sem valor de frete. Se o frete foi cobrado, ele precisa estar no pedido.');
  }

  if (!Number.isInteger(nota.serie) || nota.serie < 1 || nota.serie > 889) {
    erros.push('Série da NF-e inválida na configuração fiscal (1 a 889).');
  }
  if (nota.serie === 3) {
    avisos.push('Série 3 é a série do SG (sociedade). O painel deveria usar série própria (4) para não colidir a numeração.');
  }
  if (nota.naturezaTipo !== empresa.naturezaPadrao) {
    avisos.push(
      `Natureza pelo cliente (${nota.naturezaTipo === 'VENDA_CONTRIBUINTE' ? 'contribuinte' : 'usuário final'}) difere da natureza padrão da tela Fiscal. Vale a do cliente.`
    );
  }
  if (nota.ambiente === 'homologacao') {
    avisos.push('Ambiente de HOMOLOGAÇÃO: a nota de teste não vale fiscalmente. Produção só depois da conferência do contador.');
  }
  if (!dest.email) {
    avisos.push('Cliente sem e-mail: a nota não poderá ser enviada por e-mail (o link do DANFE pode ir pelo WhatsApp).');
  }

  // Etapa 13 — validações das 8 etapas do SG.
  const dc = nota.dadosCadastrais;
  if (dc?.finalidade && !['1', '2', '3', '4'].includes(dc.finalidade)) {
    erros.push('Dados cadastrais: finalidade inválida (1 normal, 2 complementar, 3 ajuste, 4 devolução).');
  }
  // Etapa 21: intermediador só vai ao payload como objeto
  // {cnpj, idCadIntTran} (HTTP 400 com o indicador '0'/'1'
  // em texto). Marcou "com intermediador" sem os dados =
  // erro no Testar, antes de transmitir.
  if (dc?.intermediador === '1') {
    if (!dc.intermediadorCnpj || !cnpjValido(dc.intermediadorCnpj)) {
      erros.push('Dados cadastrais: intermediador marcado, mas o CNPJ do intermediador está vazio ou inválido. Informe o CNPJ ou troque para "sem intermediador".');
    }
    if (!dc.intermediadorIdCadastro) {
      erros.push('Dados cadastrais: intermediador marcado, mas falta o identificador de cadastro no intermediador (idCadIntTran).');
    }
  }
  if (dc?.indicadorPresenca && !['0','1','2','3','4','5','9'].includes(dc.indicadorPresenca)) {
    erros.push('Dados cadastrais: indicador de presença inválido (0 a 5 ou 9).');
  }
  if (dc?.documentoReferenciado?.chave && dc.documentoReferenciado.chave.length !== 44) {
    erros.push('Documento referenciado: a chave de acesso deve ter 44 dígitos.');
  }
  if (dc?.dataSaidaEntrada) {
    const saida = new Date(dc.dataSaidaEntrada);
    if (Number.isNaN(saida.getTime())) erros.push('Dados cadastrais: data/hora de saída/entrada inválida.');
    else if (saida.getTime() < Date.now() - 24 * 60 * 60 * 1000) {
      avisos.push('Data de saída/entrada no passado: confira antes de transmitir (a SEFAZ pode rejeitar).');
    }
  }
  const vp = nota.volumePeso;
  if (vp && (vp.pesoLiquidoKg || 0) > (vp.pesoBrutoKg || 0) && (vp.pesoBrutoKg || 0) > 0) {
    avisos.push('Volume/Peso: peso líquido maior que o peso bruto. Confira.');
  }
  const tr = nota.transporte;
  if (tr?.modalidadeFrete && !['0', '1', '2', '3', '4', '9'].includes(tr.modalidadeFrete)) {
    erros.push('Transporte: modalidade do frete inválida.');
  }
  if (tr?.modalidadeFrete === '9' && nota.freteCentavos > 0) {
    erros.push('Transporte: modalidade 9 (sem frete) com valor de frete na nota. Zere o frete ou troque a modalidade.');
  }
  if (tr?.transportadoraDocumento) {
    const doc = tr.transportadoraDocumento;
    if ((doc.length === 11 && !cpfValido(doc)) || (doc.length === 14 && !cnpjValido(doc)) || (doc.length !== 11 && doc.length !== 14)) {
      erros.push('Transporte: CPF/CNPJ da transportadora inválido.');
    }
  }
  if (tr?.placa && !/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(tr.placa)) {
    avisos.push('Transporte: placa fora do padrão (ABC1234 ou ABC1D23). Confira.');
  }
  if (tr?.rntrc && !/^[0-9]+$/.test(tr.rntrc)) {
    avisos.push('Transporte: RNTRC deve ter só números.');
  }
  const fin = nota.financeiro;
  // Etapa 21: pagamentos[] é obrigatório na Notaas (HTTP 400
  // sem ele); a forma precisa ser um tPag conhecido.
  const tPagValidos = ['01','02','03','04','05','10','11','12','13','14','15','16','17','18','19','20','21','22','23','24','90','91','99'];
  if (fin?.formaPagamento && !tPagValidos.includes(fin.formaPagamento.padStart(2, '0'))) {
    erros.push('Financeiro: forma de pagamento inválida. Escolha uma das formas da lista (Pix, dinheiro, cartão, boleto...).');
  }
  if (fin?.parcelas?.length) {
    const somaParcelas = fin.parcelas.reduce((soma, parcela) => soma + (parcela.valorCentavos || 0), 0);
    if (somaParcelas !== nota.totalCentavos) {
      avisos.push('Financeiro: a soma das parcelas não bate com o total da NF-e. Confira a fatura/parcelamento.');
    }
    if (fin.parcelas.some((parcela) => !parcela.vencimento)) {
      avisos.push('Financeiro: parcela sem vencimento — a duplicata sai sem data.');
    }
  }
  for (const doc of nota.autorizadosXml || []) {
    if ((doc.length === 11 && !cpfValido(doc)) || (doc.length === 14 && !cnpjValido(doc)) || (doc.length !== 11 && doc.length !== 14)) {
      erros.push(`Autorizados a baixar o XML: documento inválido (${doc}).`);
    }
  }
  const le = nota.localEntrega;
  if (le) {
    if (!le.logradouro || !le.cidade || !/^[A-Z]{2}$/.test(le.uf || '')) {
      erros.push('Local de entrega incompleto (logradouro, cidade e UF). Complete ou apague o local de entrega.');
    }
    if (le.cep && le.cep.length !== 8) erros.push('Local de entrega: CEP deve ter 8 dígitos.');
    if (somenteDigitos(le.codigoIbge).length !== 7) {
      erros.push('Não foi possível identificar o código IBGE do município do local de entrega. Confira o CEP, a cidade e a UF do local de entrega e teste de novo.');
    }
  }
  const rtcPreenchido = nota.rtc && Object.values(nota.rtc).some(Boolean);
  const agroPreenchido = nota.agro && Object.values(nota.agro).some(Boolean);
  if (rtcPreenchido || agroPreenchido) {
    avisos.push('RTC/Agro preenchidos ficam salvos no rascunho, mas ainda não são enviados à Notaas/SEFAZ (sem campo confirmado na API).');
  }

  return { erros, avisos };
}


// ------------------------------------------------------------
// Etapa 5 — ajustes manuais do rascunho (botão Editar, no
// padrão do SG). O dono pode corrigir destinatário, natureza,
// itens e valores ANTES de transmitir; os ajustes ficam
// gravados na nota (`ajustes`) e são reaplicados sobre a nota
// montada do pedido em toda montagem (testar/emitir), para a
// edição não se perder. Nota autorizada nunca é editada.
// ------------------------------------------------------------
export interface AjustesNota {
  naturezaTipo?: 'VENDA_CONTRIBUINTE' | 'VENDA_USUARIO_FINAL';
  destinatario?: {
    nome?: string;
    documento?: string;
    inscricaoEstadual?: string | null;
    email?: string | null;
    telefone?: string | null;
    endereco?: Partial<NotaMontada['destinatario']['endereco']>;
    localEntrega?: LocalEntregaNota;
  };
  itens?: {
    // Etapa 6: produtoId presente = item escolhido no modal de
    // seleção; a lista enviada é a lista FINAL da nota (dá para
    // adicionar e remover itens antes de transmitir).
    produtoId?: string;
    descricao?: string;
    cfop?: string;
    quantidade?: number;
    precoCentavos?: number;
  }[];
  descontoCentavos?: number;
  freteCentavos?: number;
  informacoesAdicionais?: string;
  // Etapa 13 — grupos das 8 etapas do SG.
  dadosCadastrais?: DadosCadastraisNota;
  volumePeso?: VolumePesoNota;
  transporte?: TransporteNota;
  financeiro?: FinanceiroNota;
  informacoesFisco?: string;
  rtc?: RtcNota;
  agro?: AgroNota;
  autorizadosXml?: string[];
}

const textoLimpo = (v: unknown, max: number): string =>
  String(v ?? '').trim().slice(0, max);
const centavosLimpos = (v: unknown): number =>
  Math.max(0, Math.round(Number(v) || 0));

// Aplica os ajustes sobre a nota montada e recalcula os
// totais (subtotal dos itens, desconto rateado, total).
// Não valida: quem valida é testarNotaMontada, logo depois.
export function aplicarAjustesNota(
  nota: NotaMontada,
  ajustes: AjustesNota | null | undefined,
  fiscais?: Map<string, FiscalProduto>
): NotaMontada {
  if (!ajustes || typeof ajustes !== 'object') return nota;
  const resultado: NotaMontada = {
    ...nota,
    destinatario: { ...nota.destinatario, endereco: { ...nota.destinatario.endereco } },
    itens: nota.itens.map((i) => ({ ...i })),
  };

  const dest = ajustes.destinatario;
  if (dest && typeof dest === 'object') {
    if (dest.nome !== undefined) resultado.destinatario.nome = textoLimpo(dest.nome, 120);
    if (dest.documento !== undefined) {
      const documento = somenteDigitos(dest.documento);
      resultado.destinatario.documento = documento;
      resultado.destinatario.tipo =
        documento.length === 14 ? 'PJ' : documento.length === 11 ? 'PF' : null;
    }
    if (dest.inscricaoEstadual !== undefined) {
      const ie = textoLimpo(dest.inscricaoEstadual, 20).toUpperCase();
      resultado.destinatario.inscricaoEstadual =
        ie && ie !== 'ISENTO' ? ie.replace(/[^0-9A-Za-z]/g, '') : null;
      resultado.destinatario.indicadorIe = resultado.destinatario.inscricaoEstadual
        ? '1'
        : resultado.destinatario.tipo === 'PJ' && ie === 'ISENTO'
          ? '2'
          : '9';
    }
    if (dest.email !== undefined) {
      resultado.destinatario.email = textoLimpo(dest.email, 120) || null;
    }
    if (dest.telefone !== undefined) {
      resultado.destinatario.telefone = somenteDigitos(dest.telefone) || null;
    }
    if (dest.endereco && typeof dest.endereco === 'object') {
      resultado.destinatario.endereco = normalizarEndereco({
        ...resultado.destinatario.endereco,
        ...dest.endereco,
      });
    }
  }

  if (
    ajustes.naturezaTipo === 'VENDA_CONTRIBUINTE' ||
    ajustes.naturezaTipo === 'VENDA_USUARIO_FINAL'
  ) {
    resultado.naturezaTipo = ajustes.naturezaTipo;
    resultado.consumidorFinal = ajustes.naturezaTipo !== 'VENDA_CONTRIBUINTE';
  }

  if (Array.isArray(ajustes.itens)) {
    // Etapa 6: a lista de ajustes é a lista FINAL de itens —
    // permite adicionar (modal de seleção) e remover itens.
    // Item com produtoId usa o fiscal salvo do produto; sem
    // produtoId na mesma posição, mantém o fiscal do item
    // original; item novo livre usa o padrão de madeira.
    const ufDest = (resultado.destinatario.endereco.uf || '').toUpperCase();
    resultado.itens = ajustes.itens
      .filter((ajuste) => ajuste && typeof ajuste === 'object')
      .map((ajuste, indice) => {
        const original = nota.itens[indice];
        const produtoId = textoLimpo(ajuste.produtoId, 80);
        const fiscalSalvo = produtoId ? fiscais?.get(produtoId) : undefined;
        const fiscal = fiscalSalvo || fiscalProdutoPadrao(produtoId || 'item-livre');
        const manterOriginal = !produtoId && original;
        const quantidade =
          ajuste.quantidade !== undefined
            ? Math.max(0, Number(ajuste.quantidade) || 0)
            : original?.quantidade || 0;
        const precoCentavos =
          ajuste.precoCentavos !== undefined
            ? centavosLimpos(ajuste.precoCentavos)
            : original?.precoCentavos || 0;
        return {
          produtoId: produtoId || original?.produtoId || '',
          codigo: produtoId || original?.codigo || `ITEM-${indice + 1}`,
          descricao:
            textoLimpo(ajuste.descricao, 120) || original?.descricao || 'Produto',
          ncm: manterOriginal ? original.ncm : fiscal.ncm,
          cfop:
            somenteDigitos(ajuste.cfop).slice(0, 4) ||
            (manterOriginal
              ? original.cfop
              : ufDest && ufDest !== 'BA'
                ? fiscal.cfopForaUf
                : fiscal.cfopDentroUf),
          csosn: manterOriginal ? original.csosn : fiscal.csosn,
          origem: manterOriginal ? original.origem : fiscal.origem,
          unidade: manterOriginal ? original.unidade : fiscal.unidade,
          quantidade,
          precoCentavos,
          descontoCentavos: 0,
          subtotalCentavos: Math.round(quantidade * precoCentavos),
          pisCst: manterOriginal ? original.pisCst : fiscal.pisCst,
          cofinsCst: manterOriginal ? original.cofinsCst : fiscal.cofinsCst,
          fiscalConfigurado: manterOriginal
            ? original.fiscalConfigurado
            : Boolean(fiscalSalvo),
        };
      });
  }

  if (ajustes.descontoCentavos !== undefined) {
    resultado.descontoCentavos = centavosLimpos(ajustes.descontoCentavos);
  }
  if (ajustes.freteCentavos !== undefined) {
    resultado.freteCentavos = centavosLimpos(ajustes.freteCentavos);
  }
  if (ajustes.informacoesAdicionais !== undefined) {
    resultado.informacoesAdicionais = textoLimpo(ajustes.informacoesAdicionais, 500);
  }

  // Etapa 13 — grupos das 8 etapas do SG (limpos e com teto).
  const numeroLimpo = (v: unknown, max: number): number =>
    Math.min(max, Math.max(0, Number(String(v ?? '').replace(',', '.')) || 0));
  const grupoTexto = <T extends object>(bruto: any, campos: [string, number][]): T | undefined => {
    if (!bruto || typeof bruto !== 'object') return undefined;
    const limpo: any = {};
    for (const [campo, max] of campos) {
      if (bruto[campo] !== undefined) limpo[campo] = textoLimpo(bruto[campo], max);
    }
    return Object.keys(limpo).length ? (limpo as T) : undefined;
  };
  if (ajustes.dadosCadastrais) {
    const dc = grupoTexto<DadosCadastraisNota>(ajustes.dadosCadastrais, [
      ['naturezaOperacao', 60], ['dataSaidaEntrada', 30], ['tipoOperacao', 1],
      ['finalidade', 1], ['tipoImpressaoDanfe', 1], ['indicadorPresenca', 1],
      ['processoEmissao', 1], ['intermediador', 1], ['intermediadorCnpj', 18],
      ['intermediadorIdCadastro', 60], ['contingencia', 1],
    ]) || {};
    if (typeof ajustes.dadosCadastrais.consumidorFinal === 'boolean') {
      dc.consumidorFinal = ajustes.dadosCadastrais.consumidorFinal;
      resultado.consumidorFinal = dc.consumidorFinal;
    }
    const docRef = grupoTexto<NonNullable<DadosCadastraisNota['documentoReferenciado']>>(
      ajustes.dadosCadastrais.documentoReferenciado,
      [['tipo', 30], ['chave', 60], ['numero', 30]]
    );
    if (docRef) dc.documentoReferenciado = { ...docRef, chave: somenteDigitos(docRef.chave) };
    if (dc.intermediadorCnpj) dc.intermediadorCnpj = somenteDigitos(dc.intermediadorCnpj);
    if (dc.naturezaOperacao) resultado.naturezaOperacao = dc.naturezaOperacao.toUpperCase();
    resultado.dadosCadastrais = dc;
  }
  if (ajustes.volumePeso) {
    const vp = grupoTexto<VolumePesoNota>(ajustes.volumePeso, [
      ['especie', 60], ['marca', 60], ['numeracao', 60],
    ]) || {};
    if (ajustes.volumePeso.quantidade !== undefined) vp.quantidade = Math.round(numeroLimpo(ajustes.volumePeso.quantidade, 100000));
    if (ajustes.volumePeso.pesoBrutoKg !== undefined) vp.pesoBrutoKg = numeroLimpo(ajustes.volumePeso.pesoBrutoKg, 1000000);
    if (ajustes.volumePeso.pesoLiquidoKg !== undefined) vp.pesoLiquidoKg = numeroLimpo(ajustes.volumePeso.pesoLiquidoKg, 1000000);
    resultado.volumePeso = vp;
  }
  if (ajustes.transporte) {
    const tr = grupoTexto<TransporteNota>(ajustes.transporte, [
      ['modalidadeFrete', 1], ['transportadoraNome', 120], ['transportadoraIe', 20],
      ['transportadoraEndereco', 120], ['transportadoraCidade', 60],
      ['transportadoraUf', 2], ['rntrc', 20], ['placa', 10], ['ufPlaca', 2],
    ]) || {};
    tr.transportadoraDocumento = somenteDigitos(ajustes.transporte.transportadoraDocumento);
    tr.placa = (tr.placa || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    tr.transportadoraUf = (tr.transportadoraUf || '').toUpperCase();
    tr.ufPlaca = (tr.ufPlaca || '').toUpperCase();
    if (ajustes.transporte.valorServicoCentavos !== undefined) tr.valorServicoCentavos = centavosLimpos(ajustes.transporte.valorServicoCentavos);
    if (ajustes.transporte.valorPedagioCentavos !== undefined) tr.valorPedagioCentavos = centavosLimpos(ajustes.transporte.valorPedagioCentavos);
    resultado.transporte = tr;
  }
  if (ajustes.financeiro) {
    const fin = grupoTexto<FinanceiroNota>(ajustes.financeiro, [
      ['formaPagamento', 2], ['faturaNumero', 60],
    ]) || {};
    if (ajustes.financeiro.parcelamentoQuantidade !== undefined) {
      fin.parcelamentoQuantidade = Math.min(60, Math.round(numeroLimpo(ajustes.financeiro.parcelamentoQuantidade, 60)));
    }
    if (ajustes.financeiro.faturaValorOriginalCentavos !== undefined) fin.faturaValorOriginalCentavos = centavosLimpos(ajustes.financeiro.faturaValorOriginalCentavos);
    if (ajustes.financeiro.faturaDescontoCentavos !== undefined) fin.faturaDescontoCentavos = centavosLimpos(ajustes.financeiro.faturaDescontoCentavos);
    if (Array.isArray(ajustes.financeiro.parcelas)) {
      fin.parcelas = ajustes.financeiro.parcelas.slice(0, 60).map((parcela, i) => ({
        numero: textoLimpo(parcela?.numero, 60) || String(i + 1).padStart(3, '0'),
        vencimento: textoLimpo(parcela?.vencimento, 10),
        valorCentavos: centavosLimpos(parcela?.valorCentavos),
      })).filter((parcela) => parcela.valorCentavos > 0);
    }
    if (fin.formaPagamento) resultado.meioPagamento = fin.formaPagamento;
    resultado.financeiro = fin;
  }
  if (ajustes.informacoesFisco !== undefined) {
    resultado.informacoesFisco = textoLimpo(ajustes.informacoesFisco, 500);
  }
  // RTC e agro: salvos nos ajustes; sem campo confirmado na
  // Notaas, NÃO entram no payload (ver payloadNotaas).
  // Etapa 15: sem atribuir undefined (o Firestore rejeita);
  // grupo vazio simplesmente nao entra na nota montada.
  const rtc = grupoTexto<RtcNota>(ajustes.rtc, [
    ['cst', 10], ['classificacaoTributaria', 10], ['aliquotaIbs', 10],
    ['aliquotaCbs', 10], ['observacao', 500],
  ]);
  if (rtc) resultado.rtc = rtc;
  const agro = grupoTexto<AgroNota>(ajustes.agro, [
    ['guiaTransito', 60], ['defensivo', 120], ['pedidoCompra', 60], ['observacao', 500],
  ]);
  if (agro) resultado.agro = agro;
  if (Array.isArray(ajustes.autorizadosXml)) {
    resultado.autorizadosXml = ajustes.autorizadosXml
      .map((doc) => somenteDigitos(doc))
      .filter(Boolean)
      .slice(0, 10);
  }
  if (ajustes.destinatario?.localEntrega) {
    const le = grupoTexto<LocalEntregaNota>(ajustes.destinatario.localEntrega, [
      ['nome', 120], ['logradouro', 120], ['numero', 20], ['complemento', 60],
      ['bairro', 60], ['cidade', 60], ['uf', 2], ['cep', 12], ['codigoIbge', 10],
    ]) || {};
    le.documento = somenteDigitos(ajustes.destinatario.localEntrega.documento);
    le.uf = (le.uf || '').toUpperCase();
    le.cep = somenteDigitos(le.cep);
    le.codigoIbge = somenteDigitos(le.codigoIbge);
    if (le.logradouro || le.cidade || le.documento) resultado.localEntrega = le;
  }

  // Recalcula subtotal, rateio do desconto e total para a
  // nota editada fechar (o teste confere essas somas).
  resultado.subtotalCentavos = resultado.itens.reduce((soma, i) => soma + i.subtotalCentavos, 0);
  resultado.descontoCentavos = Math.min(resultado.descontoCentavos, resultado.subtotalCentavos);
  let descontoRestante = resultado.descontoCentavos;
  resultado.itens.forEach((item, indice) => {
    let descontoItem = 0;
    if (resultado.descontoCentavos > 0 && resultado.subtotalCentavos > 0) {
      descontoItem =
        indice === resultado.itens.length - 1
          ? descontoRestante
          : Math.round((resultado.descontoCentavos * item.subtotalCentavos) / resultado.subtotalCentavos);
      descontoItem = Math.min(descontoItem, item.subtotalCentavos, descontoRestante);
      descontoRestante -= descontoItem;
    }
    item.descontoCentavos = descontoItem;
  });
  resultado.totalCentavos =
    resultado.subtotalCentavos - resultado.descontoCentavos + resultado.freteCentavos;
  return resultado;
}


// ------------------------------------------------------------
// Etapa 12 — nota avulsa (Cadastrar NF-e direto no
// formulário, modelo SG): monta a nota do zero a partir dos
// ajustes preenchidos na tela (destinatário manual ou cliente
// cadastrado, itens do modal de seleção, desconto/frete).
// Reaproveita aplicarAjustesNota sobre uma base vazia, então
// fiscal por produto, rateio e totais seguem as mesmas regras.
// ------------------------------------------------------------
export function montarNotaAvulsa(
  empresa: ConfigFiscalEmpresa,
  fiscais: Map<string, FiscalProduto>,
  ajustes: AjustesNota | null | undefined
): NotaMontada {
  const base: NotaMontada = {
    ambiente: empresa.ambienteNfe === 'producao' ? 'producao' : 'homologacao',
    serie: empresa.serieNfe,
    naturezaOperacao: 'VENDA DE MERCADORIA ADQUIRIDA OU RECEBIDA DE TERCEIROS',
    naturezaTipo: 'VENDA_USUARIO_FINAL',
    consumidorFinal: true,
    destinatario: {
      nome: '',
      documento: '',
      tipo: null,
      indicadorIe: '9',
      inscricaoEstadual: null,
      email: null,
      telefone: null,
      endereco: {
        logradouro: '',
        numero: '',
        complemento: '',
        bairro: '',
        cidade: '',
        uf: '',
        cep: '',
        codigoIbge: '',
      },
    },
    itens: [],
    subtotalCentavos: 0,
    descontoCentavos: 0,
    freteCentavos: 0,
    totalCentavos: 0,
    // Etapa 21: sem forma escolhida, padrão seguro à vista
    // no Pix (tPag 17), como a Ark vende; o Financeiro da
    // nota pode trocar. ('99' exigiria descrição xPag.)
    meioPagamento: '17',
    informacoesAdicionais: empresa.informacoesAdicionaisPadrao || '',
  };
  const nota = aplicarAjustesNota(base, ajustes, fiscais);
  // Natureza pelo destinatário quando o formulário não força:
  // PJ com IE = contribuinte; resto = usuário final.
  if (!ajustes?.naturezaTipo) {
    const contribuinte =
      nota.destinatario.tipo === 'PJ' && Boolean(nota.destinatario.inscricaoEstadual);
    nota.naturezaTipo = contribuinte ? 'VENDA_CONTRIBUINTE' : 'VENDA_USUARIO_FINAL';
    nota.consumidorFinal = !contribuinte;
  }
  return nota;
}

// Converte a nota montada no payload da Notaas (centavos ->
// reais com 2 casas). Campos AJUSTE estão em lib/notaas.ts.
export function payloadNotaas(nota: NotaMontada, referencia: string): PayloadEmissaoNfe {
  // Etapa 22: nenhum valor monetário pode sair como NaN/
  // undefined/string — centavos inválidos viram 0 e o
  // resultado é sempre number com 2 casas.
  const reais = (centavos: number) => {
    const n = Number(centavos);
    return Number.isFinite(n) ? Math.round(n) / 100 : 0;
  };
  const numero = (valor: number) => {
    const n = Number(valor);
    return Number.isFinite(n) ? n : 0;
  };
  const dest = nota.destinatario;
  // Etapa 22: a Notaas calcula o troco a partir do total da
  // nota (vNF) e dos pagamentos; sem vNF no payload ela
  // respondeu HTTP 400 "...Total da nota (vNF) inválido para
  // cálculo de troco: NaN" (18/12/2026). Totais vão na raiz
  // (canônico SEFAZ + amigáveis) e no bloco `totais`
  // (ICMSTot), todos number.
  const totalProdutos = reais(nota.subtotalCentavos);
  const valorFrete = reais(nota.freteCentavos);
  const valorDesconto = reais(nota.descontoCentavos);
  const totalNota = reais(nota.totalCentavos);
  return {
    ambiente: nota.ambiente,
    referencia,
    serie: nota.serie,
    naturezaOperacao: nota.naturezaOperacao,
    finalidade: nota.dadosCadastrais?.finalidade || '1',
    consumidorFinal: nota.consumidorFinal,
    // 2 = operação não presencial (internet/telefone/WhatsApp),
    // que é como a Ark vende; venda presencial no pátio também
    // é aceita com 2, sem mudar imposto.
    presencaComprador: nota.dadosCadastrais?.indicadorPresenca || '2',
    // Etapa 13 — dados cadastrais/transporte/volume/financeiro/
    // autorizados/infos do Fisco (AJUSTE-8 em lib/notaas.ts).
    ...(nota.dadosCadastrais?.tipoOperacao ? { tipoOperacao: nota.dadosCadastrais.tipoOperacao } : {}),
    ...(nota.dadosCadastrais?.dataSaidaEntrada ? { dataSaidaEntrada: nota.dadosCadastrais.dataSaidaEntrada } : {}),
    ...(nota.dadosCadastrais?.tipoImpressaoDanfe ? { tipoImpressaoDanfe: nota.dadosCadastrais.tipoImpressaoDanfe } : {}),
    ...(nota.dadosCadastrais?.processoEmissao ? { processoEmissao: nota.dadosCadastrais.processoEmissao } : {}),
    // Etapa 21: intermediador (infIntermed) só como objeto
    // {cnpj, idCadIntTran} e só quando há intermediador de
    // verdade; sem intermediador o campo é OMITIDO (enviar o
    // indicador '0' em texto gerou HTTP 400 em 18/12/2026).
    ...(nota.dadosCadastrais?.intermediador === '1' &&
    somenteDigitos(nota.dadosCadastrais?.intermediadorCnpj).length === 14 &&
    nota.dadosCadastrais?.intermediadorIdCadastro
      ? {
          intermediador: {
            cnpj: somenteDigitos(nota.dadosCadastrais.intermediadorCnpj),
            idCadIntTran: nota.dadosCadastrais.intermediadorIdCadastro,
          },
        }
      : {}),
    ...(nota.dadosCadastrais?.contingencia ? { contingencia: nota.dadosCadastrais.contingencia } : {}),
    ...(nota.dadosCadastrais?.documentoReferenciado?.chave
      ? { documentoReferenciado: nota.dadosCadastrais.documentoReferenciado }
      : {}),
    // Etapa 18: a Notaas exige `dest` e `items` na raiz
    // (HTTP 400 em 18/12/2026 com destinatario/itens).
    // Dentro, só nomes amigáveis minúsculos (Etapa 19:
    // aliases canônicos maiúsculos não são lidos e o
    // documento precisa ser dest.cpf/dest.cnpj).
    dest: (() => {
      const nomeDest =
        nota.ambiente === 'homologacao'
          ? 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL'
          : dest.nome;
      // Etapa 19: a Notaas valida `dest.cpf`/`dest.cnpj`
      // minúsculos, só dígitos (HTTP 400 em 18/12/2026 com
      // cpfCnpj/CNPJ/CPF). Mesmo padrão do tomador na doc
      // oficial (docs.notaas.com.br/endpoints): cpf/cnpj,
      // nome (alias razaoSocial), endereco{logradouro,numero,
      // complemento,bairro,cidade,uf,cep só dígitos}.
      const documento = somenteDigitos(dest.documento);
      return {
        ...(documento.length === 14
          ? { cnpj: documento }
          : documento.length === 11
            ? { cpf: documento }
            : {}),
        // Em homologação a SEFAZ exige esse texto exato no
        // nome do destinatário (rejeição 598 sem ele). Em
        // produção vai o nome real do cliente.
        nome: nomeDest,
        razaoSocial: nomeDest,
        indicadorIe: dest.indicadorIe,
        ...(dest.inscricaoEstadual ? { ie: somenteDigitos(dest.inscricaoEstadual) } : {}),
        ...(dest.email ? { email: dest.email } : {}),
        endereco: {
          logradouro: dest.endereco.logradouro,
          numero: dest.endereco.numero,
          ...(dest.endereco.complemento ? { complemento: dest.endereco.complemento } : {}),
          bairro: dest.endereco.bairro,
          ...(dest.endereco.codigoIbge
            ? { codigoMunicipio: somenteDigitos(dest.endereco.codigoIbge) }
            : {}),
          municipio: dest.endereco.cidade,
          cidade: dest.endereco.cidade,
          uf: dest.endereco.uf,
          cep: somenteDigitos(dest.endereco.cep),
        },
      };
    })(),
    items: nota.itens.map((item) => ({
      codigo: item.codigo,
      descricao: item.descricao,
      ncm: somenteDigitos(item.ncm),
      cfop: somenteDigitos(item.cfop),
      unidade: item.unidade,
      quantidade: numero(item.quantidade),
      valorUnitario: reais(item.precoCentavos),
      vUnCom: reais(item.precoCentavos),
      valorTotal: reais(item.subtotalCentavos),
      vProd: reais(item.subtotalCentavos),
      ...(item.descontoCentavos > 0 ? { desconto: reais(item.descontoCentavos) } : {}),
      icms: { origem: item.origem, csosn: item.csosn },
      pis: { cst: item.pisCst },
      cofins: { cst: item.cofinsCst },
    })),
    frete: {
      modalidade:
        nota.transporte?.modalidadeFrete || (nota.freteCentavos > 0 ? '0' : '9'),
      valor: reais(nota.freteCentavos),
    },
    ...(nota.transporte &&
    (nota.transporte.transportadoraNome || nota.transporte.placa || nota.transporte.rntrc)
      ? {
          transporte: {
            ...(nota.transporte.transportadoraNome
              ? {
                  transportadora: {
                    nome: nota.transporte.transportadoraNome,
                    ...(nota.transporte.transportadoraDocumento
                      ? somenteDigitos(nota.transporte.transportadoraDocumento).length === 14
                        ? { cnpj: somenteDigitos(nota.transporte.transportadoraDocumento) }
                        : { cpf: somenteDigitos(nota.transporte.transportadoraDocumento) }
                      : {}),
                    ...(nota.transporte.transportadoraIe
                      ? { ie: somenteDigitos(nota.transporte.transportadoraIe) }
                      : {}),
                    ...(nota.transporte.transportadoraEndereco
                      ? { endereco: nota.transporte.transportadoraEndereco }
                      : {}),
                    ...(nota.transporte.transportadoraCidade
                      ? { cidade: nota.transporte.transportadoraCidade }
                      : {}),
                    ...(nota.transporte.transportadoraUf
                      ? { uf: nota.transporte.transportadoraUf }
                      : {}),
                  },
                }
              : {}),
            ...(nota.transporte.rntrc ? { rntrc: nota.transporte.rntrc } : {}),
            ...(nota.transporte.placa ? { placa: nota.transporte.placa } : {}),
            ...(nota.transporte.ufPlaca ? { ufPlaca: nota.transporte.ufPlaca } : {}),
            ...((nota.transporte.valorServicoCentavos || 0) > 0
              ? { valorServico: reais(nota.transporte.valorServicoCentavos || 0) }
              : {}),
            ...((nota.transporte.valorPedagioCentavos || 0) > 0
              ? { valorPedagio: reais(nota.transporte.valorPedagioCentavos || 0) }
              : {}),
          },
        }
      : {}),
    ...(nota.volumePeso &&
    ((nota.volumePeso.quantidade || 0) > 0 || (nota.volumePeso.pesoBrutoKg || 0) > 0)
      ? {
          volumes: [
            {
              ...(nota.volumePeso.quantidade ? { quantidade: nota.volumePeso.quantidade } : {}),
              ...(nota.volumePeso.especie ? { especie: nota.volumePeso.especie } : {}),
              ...(nota.volumePeso.marca ? { marca: nota.volumePeso.marca } : {}),
              ...(nota.volumePeso.numeracao ? { numeracao: nota.volumePeso.numeracao } : {}),
              ...(nota.volumePeso.pesoBrutoKg ? { pesoBruto: nota.volumePeso.pesoBrutoKg } : {}),
              ...(nota.volumePeso.pesoLiquidoKg ? { pesoLiquido: nota.volumePeso.pesoLiquidoKg } : {}),
            },
          ],
        }
      : {}),
    // Etapa 22: totais da nota (ver comentário no início da
    // função). Simples Nacional CSOSN 102: sem destaque de
    // ICMS/PIS/COFINS/IPI, bases e impostos zerados.
    vProd: totalProdutos,
    totalProdutos,
    valorTotalProdutos: totalProdutos,
    vFrete: valorFrete,
    valorFrete,
    vDesc: valorDesconto,
    valorDesconto,
    desconto: valorDesconto,
    vNF: totalNota,
    valorTotalNota: totalNota,
    totalNota,
    valorTotal: totalNota,
    vTroco: 0,
    troco: 0,
    totais: {
      vBC: 0,
      vICMS: 0,
      vICMSDeson: 0,
      vFCP: 0,
      vBCST: 0,
      vST: 0,
      vFCPST: 0,
      vFCPSTRet: 0,
      vProd: totalProdutos,
      totalProdutos,
      vFrete: valorFrete,
      valorFrete,
      vSeg: 0,
      vDesc: valorDesconto,
      valorDesconto,
      vII: 0,
      vIPI: 0,
      vIPIDevol: 0,
      vPIS: 0,
      vCOFINS: 0,
      vOutro: 0,
      vNF: totalNota,
      valorTotalNota: totalNota,
      totalNota,
      vTotTrib: 0,
      vTroco: 0,
    },
    // Etapa 21: a Notaas exige `pagamentos` (array com pelo
    // menos 1 forma) — o antigo `pagamento.formas` era
    // ignorado e gerou HTTP 400 em 18/12/2026. Uma entrada
    // por meio de pagamento (detPag da SEFAZ), valor = total
    // da NF-e; parcelado muda só o indPag (1 = a prazo), as
    // parcelas em si vão em cobranca.duplicatas. Nomes
    // amigáveis + canônicos (tPag/vPag/indPag/xPag), padrão
    // das Etapas 18/19 — campo extra é ignorado pelo
    // validador, campo que falta é 400.
    pagamentos: (() => {
      const meioBruto = somenteDigitos(
        nota.financeiro?.formaPagamento || nota.meioPagamento || '17'
      );
      const meio = (meioBruto || '17').padStart(2, '0');
      const aPrazo =
        (nota.financeiro?.parcelas?.length || 0) > 1 ||
        (nota.financeiro?.parcelamentoQuantidade || 0) > 1;
      const valor = reais(nota.totalCentavos);
      return [
        {
          indPag: aPrazo ? '1' : '0',
          indicadorPagamento: aPrazo ? '1' : '0',
          tPag: meio,
          meioPagamento: meio,
          formaPagamento: meio,
          valor,
          vPag: valor,
          // tPag 99 (outros/combinado) exige a descrição xPag.
          ...(meio === '99'
            ? { xPag: 'Combinado', descricao: 'Combinado' }
            : {}),
        },
      ];
    })(),
    ...(nota.financeiro?.parcelas?.length
      ? {
          cobranca: {
            ...(nota.financeiro.faturaNumero ||
            (nota.financeiro.faturaValorOriginalCentavos || 0) > 0
              ? {
                  fatura: {
                    ...(nota.financeiro.faturaNumero ? { numero: nota.financeiro.faturaNumero } : {}),
                    valorOriginal: reais(
                      nota.financeiro.faturaValorOriginalCentavos || nota.totalCentavos
                    ),
                    ...((nota.financeiro.faturaDescontoCentavos || 0) > 0
                      ? { desconto: reais(nota.financeiro.faturaDescontoCentavos || 0) }
                      : {}),
                    valorLiquido: reais(
                      (nota.financeiro.faturaValorOriginalCentavos || nota.totalCentavos) -
                        (nota.financeiro.faturaDescontoCentavos || 0)
                    ),
                  },
                }
              : {}),
            duplicatas: nota.financeiro.parcelas.map((parcela) => ({
              numero: parcela.numero || '',
              ...(parcela.vencimento ? { vencimento: parcela.vencimento } : {}),
              valor: reais(parcela.valorCentavos || 0),
            })),
          },
        }
      : {}),
    ...(nota.localEntrega
      ? {
          localEntrega: {
            ...(nota.localEntrega.documento
              ? somenteDigitos(nota.localEntrega.documento).length === 14
                ? { cnpj: somenteDigitos(nota.localEntrega.documento) }
                : { cpf: somenteDigitos(nota.localEntrega.documento) }
              : {}),
            ...(nota.localEntrega.nome ? { nome: nota.localEntrega.nome } : {}),
            logradouro: nota.localEntrega.logradouro || '',
            numero: nota.localEntrega.numero || '',
            ...(nota.localEntrega.complemento ? { complemento: nota.localEntrega.complemento } : {}),
            bairro: nota.localEntrega.bairro || '',
            ...(nota.localEntrega.codigoIbge ? { codigoMunicipio: somenteDigitos(nota.localEntrega.codigoIbge) } : {}),
            municipio: nota.localEntrega.cidade || '',
            cidade: nota.localEntrega.cidade || '',
            uf: nota.localEntrega.uf || '',
            cep: somenteDigitos(nota.localEntrega.cep),
          },
        }
      : {}),
    ...(nota.autorizadosXml?.length ? { autorizadosXml: nota.autorizadosXml } : {}),
    ...(nota.informacoesAdicionais
      ? { informacoesAdicionais: nota.informacoesAdicionais }
      : {}),
    ...(nota.informacoesFisco ? { informacoesFisco: nota.informacoesFisco } : {}),
    // RTC e agro NÃO entram: sem campo confirmado na Notaas,
    // ficam salvos nos ajustes do rascunho (aviso no Testar).
  };
}

// Tradução simples dos cStat/rejeições mais comuns, para o
// painel não mostrar só o código da SEFAZ.
export function traduzirMotivoSefaz(cStat: string | null, xMotivo: string | null): string | null {
  if (!cStat && !xMotivo) return null;
  const conhecidos: Record<string, string> = {
    '100': 'Autorizado o uso da NF-e.',
    '101': 'Cancelamento homologado.',
    '150': 'Autorizado o uso da NF-e fora de prazo.',
    '151': 'Cancelamento homologado fora de prazo.',
    '155': 'Cancelamento homologado fora de prazo.',
    '204': 'Duplicidade: já existe NF-e com essa numeração. Consulte o status antes de reemitir.',
    '215': 'Falha no schema do XML: algum campo fora do formato. Confira o cadastro fiscal e o do cliente.',
    '225': 'Falha no schema do XML: algum campo fora do formato. Confira o cadastro fiscal e o do cliente.',
    '228': 'Data de emissão muito atrasada ou no futuro.',
    '236': 'Chave de acesso com dígito verificador inválido.',
    '237': 'CPF do destinatário inválido.',
    '238': 'CNPJ do destinatário inválido.',
    '272': 'Código do município do emitente inválido (IBGE).',
    '273': 'Código do município do destinatário inválido (IBGE).',
    '280': 'Certificado digital inválido ou vencido.',
    '281': 'Certificado digital vencido.',
    '282': 'Certificado digital sem CNPJ/CPF.',
    '283': 'Certificado digital revogado.',
    '284': 'Certificado digital inválido.',
    '285': 'Certificado digital difere do ICP-Brasil.',
    '286': 'Certificado digital não atende ao requisito de confiança.',
    '386': 'CFOP não permitido para o CSOSN informado.',
    '402': 'XML com caracteres inválidos.',
    '407': 'CPF do destinatário inválido.',
    '408': 'CNPJ do destinatário inválido.',
    '410': 'UF do emitente difere da UF autorizadora.',
    '411': 'Ambiente da nota difere do ambiente do serviço (homologação x produção). Confira o ambiente do projeto na Notaas e o da tela Fiscal.',
    '420': 'Cancelamento para NF-e já cancelada.',
    '421': 'NF-e denegada.',
    '422': 'NF-e não encontrada na base da SEFAZ (pode ainda estar processando).',
    '423': 'Certificado digital difere do emitente.',
    '539': 'Duplicidade de NF-e com diferença na chave de acesso.',
    '598': 'Nota de homologação sem o texto obrigatório no nome do destinatário. Confira se o ambiente está em homologação dos dois lados (painel e Notaas).',
    '656': 'Consumo indevido: consultas demais à SEFAZ. Aguarde e consulte o status depois.',
  };
  const traducao = cStat ? conhecidos[cStat] : null;
  if (traducao && xMotivo) return `${traducao} (SEFAZ ${cStat}: ${xMotivo})`;
  if (traducao) return traducao;
  if (xMotivo) return cStat ? `SEFAZ ${cStat}: ${xMotivo}` : xMotivo;
  return cStat ? `SEFAZ cStat ${cStat}.` : null;
}
