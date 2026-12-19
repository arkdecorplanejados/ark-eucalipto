import { Router } from 'express';
import { autenticarAdmin, exigirPermissao } from '../middleware/auth.js';
import {
  cancelarNota,
  criarRascunhoNota,
  editarNota,
  excluirNota,
  cartaCorrecaoNota,
  conferirPedido,
  consultarNota,
  detalheNota,
  documentoNota,
  emitirNota,
  listarNotas,
  origensNota,
  reenviarNota,
  testarNota,
  webhookNotaas,
} from '../controllers/notasFiscaisController.js';

// 🧾 Notas Fiscais — emissão NF-e via Notaas (Etapas 4 e 5).
// Tudo somente admin, exceto o webhook da Notaas (assinado
// por HMAC quando NOTAAS_WEBHOOK_SECRET existe; sem segredo,
// ele só dispara a reconsulta do estado na Notaas).
const router = Router();

router.post('/webhook/notaas', webhookNotaas);

router.use(autenticarAdmin, exigirPermissao('fiscal'));

router.get('/', listarNotas);
router.get('/origens', origensNota);
router.post('/rascunho', criarRascunhoNota);
router.get('/pedido/:pedidoId', conferirPedido);
router.post('/testar', testarNota);
router.post('/emitir', emitirNota);
router.get('/:id', detalheNota);
router.post('/:id/consultar', consultarNota);
router.get('/:id/documento/:tipo', documentoNota); // Etapa 26: DANFE/XML
router.post('/:id/cancelar', cancelarNota);
router.post('/:id/carta-correcao', cartaCorrecaoNota);
router.post('/:id/reenviar', reenviarNota);
router.patch('/:id/editar', editarNota);
router.delete('/:id', excluirNota);

export default router;
