// ============================================================
// 🧾 NF-e — montagem e teste pré-transmissão (Módulo
// Comercial, Etapa 4)
// ------------------------------------------------------------
// Monta a nota a partir do pedido + configuração fiscal
// (Etapa 3) + cliente cadastrado, e valida TUDO antes de
// transmitir — o botão "Testar" que o dono pediu, no padrão
// da função de teste do SG: erros barram a emissão, avisos
// deixam emitir mas pedem conferência. Nada aqui chama a
// rede: testar nunca transmite nem gasta nota do plano.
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

// Teste pré-transmissão (botão Testar): valida a nota montada
// sem chamar a Notaas. Erro = não transmite. Aviso = pode,
// mas confira.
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
  if (!end.codigoIbge) {
    avisos.push('Endereço sem código IBGE do município: a Notaas pode resolver pelo CEP/cidade, mas o cadastro completo evita rejeição.');
  } else if (end.codigoIbge.length !== 7) {
    erros.push('Código IBGE do município do cliente deve ter 7 dígitos.');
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
    meioPagamento: '99',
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
  const reais = (centavos: number) => Math.round(centavos) / 100;
  const dest = nota.destinatario;
  return {
    ambiente: nota.ambiente,
    referencia,
    serie: nota.serie,
    naturezaOperacao: nota.naturezaOperacao,
    finalidade: '1',
    consumidorFinal: nota.consumidorFinal,
    // 2 = operação não presencial (internet/telefone/WhatsApp),
    // que é como a Ark vende; venda presencial no pátio também
    // é aceita com 2, sem mudar imposto.
    presencaComprador: '2',
    destinatario: {
      cpfCnpj: dest.documento,
      // Em homologação a SEFAZ exige esse texto exato no nome do
      // destinatário (rejeição 598 sem ele). Em produção vai o
      // nome real do cliente.
      razaoSocial:
        nota.ambiente === 'homologacao'
          ? 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL'
          : dest.nome,
      indicadorIe: dest.indicadorIe,
      ...(dest.inscricaoEstadual ? { inscricaoEstadual: dest.inscricaoEstadual } : {}),
      ...(dest.email ? { email: dest.email } : {}),
      endereco: {
        logradouro: dest.endereco.logradouro,
        numero: dest.endereco.numero,
        ...(dest.endereco.complemento ? { complemento: dest.endereco.complemento } : {}),
        bairro: dest.endereco.bairro,
        ...(dest.endereco.codigoIbge ? { codigoMunicipio: dest.endereco.codigoIbge } : {}),
        cidade: dest.endereco.cidade,
        uf: dest.endereco.uf,
        cep: dest.endereco.cep,
      },
    },
    itens: nota.itens.map((item) => ({
      codigo: item.codigo,
      descricao: item.descricao,
      ncm: item.ncm,
      cfop: item.cfop,
      unidade: item.unidade,
      quantidade: item.quantidade,
      valorUnitario: reais(item.precoCentavos),
      valorTotal: reais(item.subtotalCentavos),
      ...(item.descontoCentavos > 0 ? { desconto: reais(item.descontoCentavos) } : {}),
      icms: { origem: item.origem, csosn: item.csosn },
      pis: { cst: item.pisCst },
      cofins: { cst: item.cofinsCst },
    })),
    ...(nota.freteCentavos > 0
      ? { frete: { modalidade: '0', valor: reais(nota.freteCentavos) } }
      : { frete: { modalidade: '9', valor: 0 } }),
    pagamento: { formas: [{ meio: nota.meioPagamento, valor: reais(nota.totalCentavos) }] },
    ...(nota.informacoesAdicionais
      ? { informacoesAdicionais: nota.informacoesAdicionais }
      : {}),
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
