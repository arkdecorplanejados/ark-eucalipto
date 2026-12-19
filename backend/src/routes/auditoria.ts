import { Router, Request, Response, NextFunction } from 'express';
import { db } from '../lib/firebase.js';
// 🛡️ J2: auditoria é gestão — exige login de admin, como as
// outras rotas do painel. Somente leitura: ninguém edita nem
// apaga registro de auditoria por aqui.
import { autenticarAdmin, exigirPermissao } from '../middleware/auth.js';

const router = Router();
router.use(autenticarAdmin, exigirPermissao('relatorios'));

// GET /api/auditoria — últimos 100 eventos, mais recentes primeiro.
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const snap = await db
      .collection('auditoria_admin')
      .orderBy('em', 'desc')
      .limit(100)
      .get();
    res.status(200).json(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
  } catch (error) {
    next(error);
  }
});

export default router;
