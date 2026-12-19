import { Router } from 'express';
import {
  criarPedido,
  criarPagamentoPix,
  consultarPedido,
  acompanharPedido,
  listarPedidos,
  atualizarStatusPedido,
  reenviarConfirmacao,
  webhookMercadoPago,
} from '../controllers/pedidosController.js';
// 🔒 ETAPA 2 SEGURANÇA: rotas de gestão exigem idToken válido.
import { autenticarAdmin, exigirPermissao } from '../middleware/auth.js';
// 🔒 ETAPA 3 SEGURANÇA (M1): limite de escritas públicas por IP
// (ver backend/src/middleware/rateLimit.ts).
import { publicWriteLimiter, acompanharLimiter } from '../middleware/rateLimit.js';

const router = Router();

// 🔔 Webhook do Mercado Pago — o Mercado Pago chama esta URL quando
// o pagamento muda de status. Não exige autenticação: a confirmação
// é feita buscando o pagamento de novo na API do Mercado Pago com
// o token do servidor (ver pedidosController.ts).
// URL pública: https://ark-eucalipto-backend.onrender.com/api/pedidos/webhook/mercado-pago
// 🔒 ETAPA 3 SEGURANÇA (M1): o webhook NÃO é limitado — limitar
// aqui poderia atrasar ou travar a confirmação de pagamentos.
router.post('/webhook/mercado-pago', webhookMercadoPago);

// 🛒 Criar um pedido (preços validados no servidor, nunca no navegador)
// 🔒 ETAPA 3 SEGURANÇA (M1): no máximo 10 criações de pedido por
// hora por IP, para um robô não encher o painel de pedidos falsos.
router.post('/', publicWriteLimiter, criarPedido);

// 💳 Criar o pagamento Pix do pedido (devolve QR code + copia e cola)
// 🔒 ETAPA 3 SEGURANÇA (M1): no máximo 10 criações de Pix por hora
// por IP, para não esgotar chamadas ao Mercado Pago.
router.post('/:id/pagamento-pix', publicWriteLimiter, criarPagamentoPix);

// 📦 Acompanhar pedido pelo número ARK + telefone da compra
// (leitura pura; resposta genérica e limite de tentativas —
// ver acompanharPedido no controller e acompanharLimiter).
router.post('/acompanhar', acompanharLimiter, acompanharPedido);

// 🔍 Consultar um pedido (página de confirmação do cliente)
router.get('/:id', consultarPedido);

// 📋 Listar pedidos (painel) — gestão: exige login de admin.
// 🔒 ETAPA 2 SEGURANÇA: sem token válido, o servidor devolve 401
// (antes qualquer pessoa na internet listava os pedidos com
// nome, telefone e e-mail dos compradores — risco LGPD).
router.get('/', autenticarAdmin, exigirPermissao('pedidos'), listarPedidos);

// 🔄 Atualizar o status de um pedido (painel) — gestão: exige
// login de admin. Antes qualquer pessoa marcava um pedido como
// pago sem pagar, ou cancelava pedidos de clientes.
router.patch('/:id/status', autenticarAdmin, exigirPermissao('pedidos'), atualizarStatusPedido);

// ✉️ Reenviar a confirmação de pagamento por e-mail (painel) —
// gestão: exige login de admin. Só vale para pedido pago.
router.post('/:id/reenviar-confirmacao', autenticarAdmin, exigirPermissao('pedidos'), reenviarConfirmacao);

export default router;
