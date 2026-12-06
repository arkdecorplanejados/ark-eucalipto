// ============================================================
// 💳 Cliente do Mercado Pago (SDK v2) — checkout Pix
// ============================================================
// O token de acesso NUNCA fica no código nem no repositório.
// Ele vem da variável de ambiente MERCADO_PAGO_ACCESS_TOKEN,
// configurada no Render (ver README-ETAPA4.md).
// Sem o token, o servidor continua no ar; só a criação do
// pagamento Pix devolve erro 503 com mensagem clara.

import { MercadoPagoConfig, Payment } from 'mercadopago';

let clientePagamento: Payment | null = null;

export function mercadoPagoConfigurado(): boolean {
  return Boolean(process.env.MERCADO_PAGO_ACCESS_TOKEN);
}

export function getPagamentoMercadoPago(): Payment {
  const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;
  if (!accessToken) {
    throw new Error('MERCADO_PAGO_ACCESS_TOKEN não configurado no servidor.');
  }
  if (!clientePagamento) {
    const config = new MercadoPagoConfig({ accessToken });
    clientePagamento = new Payment(config);
  }
  return clientePagamento;
}

// URL pública do webhook (o Mercado Pago chama esta URL quando o
// pagamento muda de status). Pode ser sobrescrita por variável
// de ambiente; o padrão é o backend de produção no Render.
export function getUrlWebhookMercadoPago(): string {
  return (
    process.env.MERCADO_PAGO_NOTIFICATION_URL ||
    'https://ark-eucalipto-backend.onrender.com/api/pedidos/webhook/mercado-pago'
  );
}

// Prazo do Pix em minutos (padrão 30). O Mercado Pago expira o
// QR code após esse prazo; o cliente pode gerar um novo Pix
// para o mesmo pedido enquanto ele estiver aguardando pagamento.
export function getExpiracaoPixMinutos(): number {
  const v = Number(process.env.PIX_EXPIRACAO_MINUTOS || '30');
  return Number.isFinite(v) && v > 0 ? v : 30;
}

// ---------- Diagnóstico de erros do Mercado Pago ----------
// O SDK v2 devolve erros (ApiException) com `status` HTTP,
// `cause` (lista de { code, description }) e `api_response`.
// Registrar só `error.message` esconde o motivo real: em
// produção o log mostrava apenas "internal_error", sem código
// nem detalhe do Mercado Pago. Este helper extrai os campos
// úteis para o log. Nunca inclui credenciais: só campos de
// erro da resposta da API.
export function detalharErroMercadoPago(erro: any): Record<string, unknown> {
  const detalhe: Record<string, unknown> = {
    nome: erro?.name,
    mensagem: erro?.message,
  };
  if (erro?.status !== undefined) detalhe.statusHttp = erro.status;
  if (erro?.cause !== undefined) detalhe.causa = erro.cause;
  const resposta = erro?.api_response;
  if (resposta) {
    detalhe.respostaApi = {
      status: resposta.status,
      corpo: resposta.response ?? resposta.data ?? undefined,
    };
  }
  if (erro?.stack) {
    detalhe.pilha = String(erro.stack).split('\n').slice(0, 3).join(' | ');
  }
  return detalhe;
}

export function registrarErroMercadoPago(contexto: string, erro: any): void {
  try {
    console.error(`[Mercado Pago] ${contexto}:`, JSON.stringify(detalharErroMercadoPago(erro)));
  } catch {
    console.error(`[Mercado Pago] ${contexto}:`, erro?.message || erro);
  }
}
