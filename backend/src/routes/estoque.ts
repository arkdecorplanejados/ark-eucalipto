import { Router } from 'express';
import { autenticarAdmin } from '../middleware/auth.js';
import { getResumoEstoque, listarMovimentacoes, criarMovimentacao, atualizarMinimo, recalcularEstoque, abaterPedido } from '../controllers/estoqueController.js';

const router = Router();
// 🔒 ETAPA 2 SEGURANÇA: todas as rotas de estoque são de gestão.
router.use(autenticarAdmin);

router.get('/resumo', getResumoEstoque);
router.get('/movimentacoes', listarMovimentacoes);
router.post('/movimentacoes', criarMovimentacao);
router.patch('/produtos/:produtoId/minimo', atualizarMinimo);
router.post('/recalcular', recalcularEstoque);
router.post('/abater-pedido/:pedidoId', abaterPedido);

export default router;
