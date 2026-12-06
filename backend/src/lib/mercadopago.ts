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
