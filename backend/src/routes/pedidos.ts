import { Router } from 'express';
import {
  criarPedido,
  criarPagamentoPix,
  consultarPedido,
  listarPedidos,
  atualizarStatusPedido,
  webhookMercadoPago,
} from '../controllers/pedidosController.js';

const router = Router();

// 🔔 Webhook do Mercado Pago — o Mercado Pago chama esta URL quando
// o pagamento muda de status. Não exige autenticação: a confirmação
// é feita buscando o pagamento de novo na API do Mercado Pago com
// o token do servidor (ver pedidosController.ts).
// URL pública: https://ark-eucalipto-backend.onrender.com/api/pedidos/webhook/mercado-pago
router.post('/webhook/mercado-pago', webhookMercadoPago);

// 🛒 Criar um pedido (preços validados no servidor, nunca no navegador)
router.post('/', criarPedido);

// 💳 Criar o pagamento Pix do pedido (devolve QR code + copia e cola)
router.post('/:id/pagamento-pix', criarPagamentoPix);

// 🔍 Consultar um pedido (página de confirmação do cliente)
router.get('/:id', consultarPedido);

// 📋 Listar pedidos (painel)
router.get('/', listarPedidos);

// 🔄 Atualizar o status de um pedido (painel)
router.patch('/:id/status', atualizarStatusPedido);

export default router;
