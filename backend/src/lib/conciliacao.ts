// ============================================================
// 🧾 F1 — Conciliação Pix (Pacote Admin 9)
// Ao confirmar um pagamento, guarda no pedido quanto entrou,
// quanto o provedor cobrou de taxa e quanto sobrou líquido.
// Desenho pronto para dois provedores: Mercado Pago hoje e
// C6 depois (taxa zero só é gravada quando o provedor de fato
// confirmar zero — nunca presumida).
//
// Regras:
// - Nunca lança exceção: conciliação é registro, não pode
//   travar confirmação de pagamento, estoque nem e-mail.
// - Valor que o provedor não informou fica null e a tela
//   mostra "não registrada" — nenhum número inventado.
// - Tudo em centavos (inteiro), como o resto do pedido.
// ============================================================

export type ProvedorPagamento = 'mercado_pago' | 'c6' | 'manual';

export interface ConciliacaoPagamento {
  provedor: ProvedorPagamento;
  /** Valor bruto pago pelo cliente, em centavos. */
  valorCentavos: number | null;
  /** Taxa cobrada pelo provedor, em centavos. null = não informada. */
  taxaCentavos: number | null;
  /** Valor líquido recebido, em centavos. null = não informado. */
  liquidoCentavos: number | null;
  registradoEm: string;
}

function paraCentavos(valor: unknown): number | null {
  const n = Number(valor);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

/**
 * Extrai a conciliação da resposta de `payment.get` do Mercado Pago:
 * - bruto: transaction_amount
 * - taxa: soma de fee_details[].amount (ex.: mercadopago_fee)
 * - líquido: transaction_details.net_received_amount
 * Se o líquido não vier mas bruto e taxa vierem, calcula bruto − taxa.
 */
export function extrairConciliacaoMercadoPago(resultado: any): ConciliacaoPagamento {
  try {
    const valorCentavos = paraCentavos(resultado?.transaction_amount);

    let taxaCentavos: number | null = null;
    const fees = Array.isArray(resultado?.fee_details) ? resultado.fee_details : [];
    if (fees.length > 0) {
      let soma = 0;
      let alguma = false;
      for (const fee of fees) {
        const c = paraCentavos(fee?.amount);
        if (c !== null) {
          soma += c;
          alguma = true;
        }
      }
      if (alguma) taxaCentavos = soma;
    }

    let liquidoCentavos = paraCentavos(resultado?.transaction_details?.net_received_amount);
    if (liquidoCentavos === null && valorCentavos !== null && taxaCentavos !== null) {
      liquidoCentavos = valorCentavos - taxaCentavos;
    }

    return {
      provedor: 'mercado_pago',
      valorCentavos,
      taxaCentavos,
      liquidoCentavos,
      registradoEm: new Date().toISOString(),
    };
  } catch {
    return {
      provedor: 'mercado_pago',
      valorCentavos: null,
      taxaCentavos: null,
      liquidoCentavos: null,
      registradoEm: new Date().toISOString(),
    };
  }
}

/**
 * Confirmação manual no painel (ex.: Pix recebido fora do fluxo):
 * registra o valor do pedido, taxa/líquido ficam "não registrada"
 * porque nenhum provedor informou.
 */
export function montarConciliacaoManual(totalCentavos: unknown): ConciliacaoPagamento {
  const n = Number(totalCentavos);
  return {
    provedor: 'manual',
    valorCentavos: Number.isFinite(n) && n >= 0 ? Math.round(n) : null,
    taxaCentavos: null,
    liquidoCentavos: null,
    registradoEm: new Date().toISOString(),
  };
}

/**
 * Pronto para o C6: quando a integração entrar, chamar com os
 * valores que o C6 devolver na consulta da cobrança. Se a tarifa
 * for zero de verdade, taxaCentavos = 0 e líquido = bruto — a
 * tela então prova a economia contra o Mercado Pago.
 */
export function montarConciliacaoC6(dados: {
  valorCentavos: number | null;
  taxaCentavos: number | null;
  liquidoCentavos?: number | null;
}): ConciliacaoPagamento {
  const valor = dados.valorCentavos ?? null;
  const taxa = dados.taxaCentavos ?? null;
  let liquido = dados.liquidoCentavos ?? null;
  if (liquido === null && valor !== null && taxa !== null) liquido = valor - taxa;
  return {
    provedor: 'c6',
    valorCentavos: valor,
    taxaCentavos: taxa,
    liquidoCentavos: liquido,
    registradoEm: new Date().toISOString(),
  };
}
