import { Router } from "express";
import multer from "multer";
// ⚙️ Adicionamos 'inscreverNewsletter' na linha de importação abaixo:
import { getConfig, updateConfig, uploadImagem, inscreverNewsletter } from "../controllers/siteController.js";
// 🔒 ETAPA 2 SEGURANÇA: rotas de gestão exigem idToken válido.
import { autenticarAdmin, exigirPermissao } from "../middleware/auth.js";
// 🔒 ETAPA 3 SEGURANÇA (M1): limite de escritas públicas por IP
// (ver backend/src/middleware/rateLimit.ts).
import { publicWriteLimiter } from "../middleware/rateLimit.js";

const router = Router();

// Configura o multer para segurar o arquivo temporariamente na memória RAM
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // Limite de segurança de 5MB por foto
});

// 🌐 GET: Retorna as configurações completas do site
router.get("/config", getConfig);

// 💾 POST: Salva ou mescla novos dados enviados pelo Painel Administrativo
// 🔒 ETAPA 2 SEGURANÇA: gestão — exige login de admin. Antes
// qualquer pessoa mudava preços, fotos e o WhatsApp do site.
router.post("/config/atualizar", autenticarAdmin, exigirPermissao('site'), updateConfig);

// 📷 POST: Rota de upload que estava dando 404
// 🔒 ETAPA 2 SEGURANÇA: gestão — exige login de admin. Antes
// qualquer pessoa enviava imagens para o Cloudinary da Ark.
router.post("/upload", autenticarAdmin, exigirPermissao('site'), upload.single("file"), uploadImagem);

// ✉️ O QUE ADICIONAMOS: Rota que o Footer.tsx e o Popup vão chamar para capturar e-mails
// 🔒 ETAPA 3 SEGURANÇA (M1): no máximo 10 inscrições por hora por IP.
// A inscrição continua pública; o formato do e-mail é validado no
// controller (M3) e a lista de inscritos continua exigindo login.
router.post("/site/newsletter", publicWriteLimiter, inscreverNewsletter);

export default router;
