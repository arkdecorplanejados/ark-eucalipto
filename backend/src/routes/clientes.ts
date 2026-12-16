import { Router } from 'express';
import { autenticarAdmin } from '../middleware/auth.js';
import { getFichaCliente } from '../controllers/clientesController.js';

// 👤 Ficha do cliente por telefone (Pacote Admin 6 — E1).
// Somente admin: a resposta junta dados pessoais do cliente
// (nome, e-mail, pedidos, cotações e simulações).
const router = Router();

router.get('/:telefone', autenticarAdmin, getFichaCliente);

export default router;
