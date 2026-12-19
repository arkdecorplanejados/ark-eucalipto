import { Router } from 'express';
import { autenticarAdmin, exigirPermissao } from '../middleware/auth.js';
import {
  obterPaginaPublica,
  listarPaginasAdmin,
  obterPaginaAdmin,
  publicarPagina,
  restaurarPagina,
} from '../controllers/paginasController.js';

// 📄 Páginas Guias + B2B editáveis no painel (19/12/2026).
//  - GET /:slug é público: a página do site lê o conteúdo
//    editado e, no 404 limpo, usa o texto padrão do código.
//  - Lista, publicar e restaurar são só do painel logado.
// Upload de imagem reusa POST /api/site/upload (Cloudinary).
const router = Router();

router.get('/', autenticarAdmin, exigirPermissao('site'), listarPaginasAdmin);
router.get('/admin/:slug', autenticarAdmin, exigirPermissao('site'), obterPaginaAdmin);
router.get('/:slug', obterPaginaPublica);
router.put('/:slug', autenticarAdmin, exigirPermissao('site'), publicarPagina);
router.delete('/:slug', autenticarAdmin, exigirPermissao('site'), restaurarPagina);

export default router;
