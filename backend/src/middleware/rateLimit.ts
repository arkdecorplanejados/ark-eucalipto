// ============================================================
// 🔒 ETAPA 3 SEGURANÇA (M1): limite de tentativas por IP
// ============================================================
// Sem isto, um robô podia tentar senhas sem parar, encher o
// painel de pedidos falsos e a base de e-mails falsos, e
// esgotar chamadas ao Mercado Pago (auditoria, achado M1).
//
// Regras:
// - loginLimiter: 5 tentativas por 15 minutos por IP. Só as
//   tentativas FALHADAS contam (skipSuccessfulRequests): um
//   login com a senha certa nunca consome o limite.
// - publicWriteLimiter: 10 escritas públicas por hora por IP
//   (criar pedido, criar Pix, inscrição na newsletter).
// - acompanharLimiter: 10 consultas de pedido falhadas por hora
//   por IP (busca pelo número ARK + telefone). Só as falhadas
//   contam; quem acerta os dados nunca consome o limite.
// - validacaoFreteLimiter: 20 validações de código de frete
//   falhadas por 10 minutos por IP (checkout). Só as tentativas
//   FALHADAS contam (skipSuccessfulRequests): um código certo
//   nunca consome o limite; um robô tentando adivinhar códigos
//   esbarra no limite.
//
// O QUE NÃO É LIMITADO (de propósito):
// - o webhook do Mercado Pago (o Mercado Pago precisa chamar
//   a rota quando o pagamento muda; limitar aqui poderia
//   atrasar ou travar a confirmação de pagamentos);
// - GETs públicos (config do site, saúde do servidor e
//   consulta de pedido por ID) — o site e a página de
//   acompanhamento do cliente dependem deles;
// - rotas de gestão autenticadas (o painel já exige login).
//
// COMO O IP É DESCOBERTO: o backend roda no Render, atrás de
// um proxy. O server.ts define `app.set('trust proxy', 1)`
// para que o Express leia o IP real do cliente no header
// X-Forwarded-For. Sem isto, o limite usaria o IP do proxy
// (todos os visitantes contariam como um só) e o
// express-rate-limit devolveria erro de configuração.
//
// O armazenamento é em memória (padrão do express-rate-limit):
// se o backend um dia rodar em várias instâncias, o limite
// passa a valer por instância. Para um único servidor no
// Render, isto basta.
//
// Resposta ao atingir o limite: HTTP 429 com JSON
// { error: 'Muitas tentativas...' } — o mesmo formato de erro
// das outras rotas. Nenhuma resposta 400/401 existente muda.

import rateLimit from 'express-rate-limit';

// Login: 5 tentativas falhadas por 15 minutos, por IP.
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  // Só conta quando a resposta é erro (401 de senha errada).
  // Um login com sucesso não gasta o limite.
  skipSuccessfulRequests: true,
  message: {
    error: 'Muitas tentativas de login. Aguarde 15 minutos e tente novamente.',
  },
});

// Escritas públicas: 10 por hora, por IP.
export const publicWriteLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  },
});

// Validação pública do código de frete: 20 tentativas falhadas
// por 10 minutos, por IP. O código tem ~1 bilhão de combinações
// possíveis (32^6), mas sem limite este endpoint seria um oráculo
// para adivinhar códigos. O publicWriteLimiter não serve aqui:
// ele é para escritas e é compartilhado com criar pedido/Pix —
// um cliente que errasse o código algumas vezes ficaria sem
// conseguir criar o pedido.
export const validacaoFreteLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  // Só conta quando a validação falha (404/400 de código
  // inválido). Um código certo nunca gasta o limite.
  skipSuccessfulRequests: true,
  message: {
    error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  },
});

// Acompanhar pedido pelo número ARK: 10 tentativas falhadas por
// hora, por IP. O número é previsível (data + sequência), então
// sem limite este endpoint viraria oráculo para testar números
// até achar um pedido — a conferência do telefone e a resposta
// genérica fazem o resto da proteção.
export const acompanharLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  // Só conta quando a consulta falha (404 genérico).
  skipSuccessfulRequests: true,
  message: {
    error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  },
});
