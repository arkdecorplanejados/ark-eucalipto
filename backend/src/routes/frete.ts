import { Router } from 'express';
import { autenticarAdmin, exigirPermissao } from '../middleware/auth.js';
import { validacaoFreteLimiter } from '../middleware/rateLimit.js';
import {
  criarCotacao,
  listarCotacoes,
  validarCodigoFrete,
  cancelarCotacao,
  liberarCotacao,
} from '../controllers/freteController.js';

const router = Router();

// 🔓 Rota pública (checkout): validar o código NÃO consome a
// cotação — só a criação do pedido consome (ver C2). Declarada
// ANTES do autenticarAdmin, com limiter próprio contra
// adivinhação de códigos (ver rateLimit.ts).
router.get('/cotacoes/:codigo', validacaoFreteLimiter, validarCodigoFrete);

// 🔒 ETAPA 2 SEGURANÇA: as rotas de gestão passam por aqui.
router.use(autenticarAdmin, exigirPermissao('pedidos'));

router.post('/cotacoes', criarCotacao);
router.get('/cotacoes', listarCotacoes);
router.patch('/cotacoes/:codigo/cancelar', cancelarCotacao);
router.patch('/cotacoes/:codigo/liberar', liberarCotacao);

export default router;
