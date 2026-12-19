import { Router } from 'express';
import { autenticarAdmin } from '../middleware/auth.js';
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

router.get('/', autenticarAdmin, listarPaginasAdmin);
router.get('/admin/:slug', autenticarAdmin, obterPaginaAdmin);
router.get('/:slug', obterPaginaPublica);
router.put('/:slug', autenticarAdmin, publicarPagina);
router.delete('/:slug', autenticarAdmin, restaurarPagina);

export default router;
