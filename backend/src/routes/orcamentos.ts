import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { autenticarAdmin, exigirPermissao } from '../middleware/auth.js';
import {
  listarOrcamentos,
  criarOrcamento,
  obterOrcamento,
  atualizarOrcamento,
  alterarStatusOrcamento,
  duplicarOrcamento,
  pdfOrcamentoAdmin,
  enviarEmailOrcamento,
  converterOrcamentoEmPedido,
  obterOrcamentoPublico,
  pdfOrcamentoPublico,
} from '../controllers/orcamentosController.js';

// 🧾 Orçamentos (Módulo Comercial — Etapa 2).
// Gestão somente admin; o link público /publico/:token é a
// única rota aberta (token aleatório de 32 bytes, somente
// leitura, com limite de tentativas por IP).
const router = Router();

const publicoLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Muitas consultas. Aguarde alguns minutos e tente novamente.' },
});

router.get('/publico/:token', publicoLimiter, obterOrcamentoPublico);
router.get('/publico/:token/pdf', publicoLimiter, pdfOrcamentoPublico);

router.use(autenticarAdmin, exigirPermissao('comercial'));

router.get('/', listarOrcamentos);
router.post('/', criarOrcamento);
router.get('/:id', obterOrcamento);
router.put('/:id', atualizarOrcamento);
router.patch('/:id/status', alterarStatusOrcamento);
router.post('/:id/duplicar', duplicarOrcamento);
router.get('/:id/pdf', pdfOrcamentoAdmin);
router.post('/:id/enviar-email', enviarEmailOrcamento);
router.post('/:id/converter', converterOrcamentoEmPedido);

export default router;
