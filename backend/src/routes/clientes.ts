import { Router } from 'express';
import { autenticarAdmin, exigirPermissao } from '../middleware/auth.js';
import {
  getFichaCliente,
  listarClientes,
  criarCliente,
  obterCliente,
  atualizarCliente,
  alterarStatusCliente,
  vincularCliente,
  getFichaClienteCadastro,
  consultarCnpjEmpresa,
} from '../controllers/clientesController.js';

// 👤 Clientes (somente admin: a resposta junta dados pessoais
// do cliente — LGPD, só o painel logado vê).
//  - Ficha por telefone (Pacote Admin 6 — E1): GET /:telefone
//  - Cadastro de clientes (Módulo Comercial — Etapa 1):
//    listar/buscar, criar, editar, inativar/reativar, ficha
//    do cadastro e vínculo com pedido/cotação/lead.
// As rotas do cadastro vêm ANTES de /:telefone para o Express
// não confundir "cadastro" com um número de telefone.
const router = Router();

router.use(autenticarAdmin, exigirPermissao('comercial'));

router.get('/', listarClientes);
router.post('/', criarCliente);
router.get('/cadastro/:id', obterCliente);
router.put('/cadastro/:id', atualizarCliente);
router.patch('/cadastro/:id/status', alterarStatusCliente);
router.post('/cadastro/:id/vincular', vincularCliente);
router.get('/cadastro/:id/ficha', getFichaClienteCadastro);
// Consulta de empresa pelo CNPJ (BrasilAPI) para pré-preencher
// o cadastro PJ. Antes de /:telefone pelo mesmo motivo acima.
router.get('/consulta-cnpj/:cnpj', consultarCnpjEmpresa);

// Ficha antiga por telefone (Pedidos e Leads já usam).
router.get('/:telefone', getFichaCliente);

export default router;
