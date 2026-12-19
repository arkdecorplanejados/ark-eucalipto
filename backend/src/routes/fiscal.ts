import { Router } from 'express';
import { autenticarAdmin, exigirPermissao } from '../middleware/auth.js';
import {
  obterFiscal,
  salvarEmpresaFiscal,
  salvarFiscalProduto,
} from '../controllers/fiscalController.js';

// 🧾 Fiscal (NF-e) — preparação (Módulo Comercial, Etapa 3).
// Somente admin: CNPJ/IE e enquadramento dos produtos são
// dados da empresa, nunca públicos. Nenhuma rota emite nota.
const router = Router();

router.use(autenticarAdmin, exigirPermissao('fiscal'));

router.get('/', obterFiscal);
router.put('/empresa', salvarEmpresaFiscal);
router.put('/produtos/:id', salvarFiscalProduto);

export default router;
