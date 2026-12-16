import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { autenticarAdmin } from '../middleware/auth.js';
import { getResumoDiario, postTesteTelegram } from '../controllers/resumoController.js';

// 🌅 Resumo diário (Pacote Admin 5). Duas formas de acesso:
// 1. Painel: idToken de admin (Authorization: Bearer ...).
// 2. Agendador externo: header `x-resumo-secret` igual à
//    variável RESUMO_DIARIO_SECRET do Render. Sem a variável,
//    esse caminho fica desligado (só admin).
// O teste de Telegram é só admin, sem exceção.

const router = Router();

function segredoConfere(req: Request): boolean {
  const esperado = process.env.RESUMO_DIARIO_SECRET;
  const recebido = req.headers['x-resumo-secret'];
  if (!esperado || typeof recebido !== 'string' || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function autenticarResumo(req: Request, res: Response, next: NextFunction) {
  if (segredoConfere(req)) return next();
  return autenticarAdmin(req, res, next);
}

router.get('/diario', autenticarResumo, getResumoDiario);
router.post('/teste-telegram', autenticarAdmin, postTesteTelegram);

export default router;
