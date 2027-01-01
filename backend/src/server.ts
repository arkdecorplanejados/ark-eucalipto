import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import helmet from 'helmet';
import compression from 'compression';
import admin from 'firebase-admin'; 
import { readFileSync } from 'fs'; 
import { join } from 'path';        

// 1. Carrega as variáveis de ambiente primeiro
dotenv.config();

// ========================================================
// 🔥 INICIALIZAÇÃO ADAPTADA: VARIÁVEIS (RENDER) OU ARQUIVO LOCAL
// ========================================================
if (!admin.apps.length) {
  try {
    if (process.env.FIREBASE_PRIVATE_KEY) {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId: process.env.FIREBASE_PROJECT_ID,
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
          privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        }),
      });
      console.log(`🔥 Firebase Admin autenticado com SUCESSO via Variáveis de Ambiente!`);
    } else {
      const credentialsPath = process.env.FIREBASE_CREDENTIALS_PATH || './firebase-keys.json';
      const serviceAccount = JSON.parse(
        readFileSync(join(process.cwd(), credentialsPath), 'utf8')
      );

      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: serviceAccount.project_id
      });
      console.log(`🔥 Firebase Admin autenticado via arquivo local! Projeto: ${serviceAccount.project_id}`);
    }
  } catch (error: any) {
    console.error('❌ Erro crítico ao inicializar o Firebase Admin:', error.message);
    process.exit(1);
  }
}

// 2. IMPORTAÇÕES DAS ROTAS
import leadRoutes from './routes/leads.js';
import siteRoutes from './routes/site.js'; 
import financeRoutes from './routes/finance.js';
// 🟢 ETAPA 4: Rotas de pedidos e checkout Pix (Mercado Pago)
import pedidosRoutes from './routes/pedidos.js';
import estoqueRoutes from './routes/estoque.js';
// 🚚 Frete primeiro: cotações de frete (código FRETE-XXXXXX)
import freteRoutes from './routes/frete.js';
// 🌅 Pacote Admin 5: resumo diário de pendências (Telegram)
import resumoRoutes from './routes/resumo.js';
// 👤 Pacote Admin 6: ficha do cliente por telefone (só admin)
import clientesRoutes from './routes/clientes.js';
// 🧾 Módulo Comercial — Etapa 2: orçamentos do pátio
import orcamentosRoutes from './routes/orcamentos.js';
// 🧾 Módulo Comercial — Etapa 3: preparação fiscal da NF-e
import fiscalRoutes from './routes/fiscal.js';
import notasFiscaisRoutes from './routes/notasFiscais.js';
// 🛡️ Pacote Admin 11: auditoria de alterações (só admin, leitura)
import auditoriaRoutes from './routes/auditoria.js';
// 💾 Pacote 05 (varredura 18/12): backup completo sem teto (só admin)
import backupRoutes from './routes/backup.js';
// ✉️ E-mail marketing: captura, campanhas, descadastro e
// webhook do Resend (ver routes/emailMarketing.ts).
import emailMarketingRoutes from './routes/emailMarketing.js';
// 📄 Páginas Guias + B2B editáveis no painel (19/12/2026):
// leitura pública por slug; listar/publicar/restaurar só admin.
import paginasRoutes from './routes/paginas.js';
// 👥 Administradores (19/12/2026): gestão de admins só do dono
// (ver routes/adminUsuarios.ts e lib/permissoes.ts).
import adminUsuariosRoutes from './routes/adminUsuarios.js';
import {
  carregarPerfilAdmin,
  perfilPublico,
  registrarUltimoLogin,
} from './lib/usuariosAdmin.js';
import { registrarErroMercadoPago } from './lib/mercadopago.js';
// 🔒 ETAPA 2 SEGURANÇA: middleware que valida o idToken do Firebase
// em todas as rotas de gestão (ver backend/src/middleware/auth.ts).
import { autenticarAdmin } from './middleware/auth.js';
// 🔒 ETAPA 3 SEGURANÇA (M1): limite de tentativas de login por IP
// (ver backend/src/middleware/rateLimit.ts).
import { loginLimiter } from './middleware/rateLimit.js';

const app = express();
const PORT = process.env.PORT || 3001;

// 🔒 ETAPA 3 SEGURANÇA (M1): o backend roda no Render, atrás de um
// proxy. Sem esta linha o Express usaria o IP do proxy como se fosse
// o IP de todos os visitantes (e o express-rate-limit devolveria
// erro de configuração). Com 'trust proxy' = 1, o req.ip passa a ser
// o IP real do cliente, lido do X-Forwarded-For.
app.set('trust proxy', 1);

// 🟢 FIX 1: Desativa a restrição de recursos cruzados do Helmet para permitir acessos de fora
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
); 

app.use(compression()); 

// 🟢 FIX 2: Configuração detalhada do CORS compatível com Express 5
const allowedOrigins = [
  'https://www.arkeucalipto.com.br',
  // Painel em subdomínio próprio (plano admin-subdominio): o
  // navegador manda esta origem nas chamadas do dashboard.
  'https://admin.arkeucalipto.com.br',
  'https://arkeucalipto.com.br',
  'http://localhost:3000',
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        // 🔒 ETAPA 2 SEGURANÇA (2026-12-06): antes este else também
        // aceitava qualquer origem (callback(null, true)), o que
        // liberava o backend para qualquer site, com credenciais.
        // Agora origens fora da lista são negadas. Chamadas sem
        // Origin (curl, Postman, servidor para servidor) continuam
        // permitidas — o CORS só existe no navegador.
        callback(new Error('Origem não permitida pelo CORS'));
      }
    },
    // PATCH incluído: o painel muda o status do pedido com PATCH
    // e a lista anterior não o continha.
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  })
);

// ✉️ O webhook do Resend valida a assinatura Svix sobre o
// corpo BRUTO recebido; o verify guarda esse corpo só nessa
// rota, sem mudar o JSON global das demais.
app.use(
  express.json({
    limit: '10mb',
    verify: (req: any, _res: any, buf: Buffer) => {
      if (
        String(req.url || '').startsWith('/api/email-marketing/webhook/resend') ||
        String(req.url || '').startsWith('/api/notas-fiscais/webhook/notaas')
      ) {
        req.rawBody = buf;
      }
    },
  })
);
app.use(express.urlencoded({ limit: '10mb', extended: true })); 

// Vincula as rotas de gerenciamento
app.use('/api/leads', leadRoutes);
app.use('/api/site', siteRoutes); 
app.use('/api/finance', financeRoutes);
// 🟢 ETAPA 4: Pedidos e checkout Pix
app.use('/api/pedidos', pedidosRoutes);
app.use('/api/estoque', estoqueRoutes);
app.use('/api/frete', freteRoutes);
app.use('/api/resumo', resumoRoutes);
app.use('/api/clientes', clientesRoutes);
app.use('/api/orcamentos', orcamentosRoutes);
app.use('/api/fiscal', fiscalRoutes);
app.use('/api/notas-fiscais', notasFiscaisRoutes);
app.use('/api/auditoria', auditoriaRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/email-marketing', emailMarketingRoutes);
app.use('/api/paginas', paginasRoutes);
app.use('/api/admin-usuarios', adminUsuariosRoutes);

// ========================================================
// 🔐 ENDPOINTS DE AUTENTICAÇÃO INTERNOS
// ========================================================

// 🔒 ETAPA 1 SEGURANÇA (2026-12-06): a rota POST /api/auth/register
// foi REMOVIDA. Qualquer pessoa podia criar uma conta de
// administrador pelo site. Administradores passam a ser criados
// somente no console do Firebase (Authentication → Add user).

// 🔒 ETAPA 3 SEGURANÇA (M1): no máximo 5 tentativas de login
// falhadas por 15 minutos por IP. Um login com a senha certa não
// consome o limite. A resposta de erro continua a mesma de antes
// (401 genérico, sem dizer se o e-mail existe).
app.post('/api/auth/login', loginLimiter, async (req: Request, res: Response) => {
  const { email, senha } = req.body;

  try {
    if (!email || !senha) {
      return res.status(401).json({ message: 'Credenciais inválidas ou administrador não encontrado.' });
    }

    // 🔒 ETAPA 1 SEGURANÇA (2026-12-06): a senha agora é verificada
    // de verdade antes de emitir qualquer token. O Admin SDK não
    // verifica senhas, por isso usamos a API REST do Firebase Auth
    // (accounts:signInWithPassword) com a chave web do projeto.
    // A chave vive na variável de ambiente FIREBASE_WEB_API_KEY
    // (Render) — nunca escreva o valor dela no código.
    // O Node 22 já tem fetch nativo; nenhuma dependência nova.
    const webApiKey = process.env.FIREBASE_WEB_API_KEY;
    if (!webApiKey) {
      console.error('❌ FIREBASE_WEB_API_KEY não configurada no servidor.');
      return res.status(500).json({ message: 'Login indisponível no momento. Tente novamente mais tarde.' });
    }

    const authResponse = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${webApiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: senha, returnSecureToken: true }),
      }
    );

    if (!authResponse.ok) {
      // E-mail errado, senha errada ou conta inexistente/desativada:
      // mesma mensagem genérica, sem dizer qual campo falhou.
      return res.status(401).json({ message: 'Credenciais inválidas ou administrador não encontrado.' });
    }

    // 🔒 ETAPA 2 SEGURANÇA (2026-12-06): o login agora devolve o
    // idToken da resposta do signInWithPassword, e não mais um
    // custom token. Motivo: o custom token (createCustomToken) NÃO
    // pode ser verificado por verifyIdToken no servidor — ele só
    // serve para ser trocado por um idToken no SDK cliente do
    // Firebase, que o painel não usa. O idToken é um JWT
    // verificável pelo Admin SDK, com validade de 1 hora. A
    // renovação é feita com o refreshToken (ver /api/auth/refresh
    // abaixo). O campo `token` e o objeto `usuario` mantêm o
    // mesmo formato da Etapa 1.
    const dadosAuth = await authResponse.json();

    // Dados do usuário para a resposta (mesmo formato da Etapa 1).
    const userRecord = dadosAuth.localId
      ? await admin.auth().getUser(dadosAuth.localId)
      : await admin.auth().getUserByEmail(email);

    // 👥 Administradores (19/12/2026): senha certa não basta —
    // precisa ter cadastro ativo em usuarios_admin. Sem
    // cadastro ou desativado: recusa genérica, igual à de
    // senha errada (não revela que a conta existe). Exceção
    // anti-trancamento: o dono bootstrap entra como dono mesmo
    // sem documento, e o documento é criado best-effort
    // (ver lib/usuariosAdmin.ts).
    let perfil;
    try {
      perfil = await carregarPerfilAdmin(
        userRecord.uid,
        userRecord.email || email,
        userRecord.displayName || null,
      );
    } catch (e: any) {
      console.error('⚠️ Falha ao carregar perfil no login:', e?.message || e);
      return res.status(401).json({ message: 'Credenciais inválidas ou administrador não encontrado.' });
    }
    if (!perfil || !perfil.ativo) {
      return res.status(401).json({ message: 'Credenciais inválidas ou administrador não encontrado.' });
    }
    registrarUltimoLogin(perfil);

    console.log(`🔑 Login efetuado pelo administrador: ${email}`);

    return res.status(200).json({
      message: 'Login realizado com sucesso!',
      token: dadosAuth.idToken,
      refreshToken: dadosAuth.refreshToken,
      expiresIn: Number(dadosAuth.expiresIn) || 3600,
      usuario: {
        uid: userRecord.uid,
        nome: perfil.nome || userRecord.displayName,
        email: userRecord.email,
        papel: perfil.papel,
        permissoes: perfil.permissoes,
        dono: perfil.dono,
      }
    });
  } catch (error: any) {
    console.error('❌ Erro ao fazer login:', error.message);
    return res.status(401).json({ message: 'Credenciais inválidas ou administrador não encontrado.' });
  }
});

// ========================================================
// 🔒 ETAPA 2 SEGURANÇA (2026-12-06): renovação de sessão
// ========================================================
// O idToken devolvido pelo login dura 1 hora. Quando expira,
// o painel renova a sessão com o refreshToken (guardado no
// login) sem pedir a senha de novo. A troca é feita no
// endpoint de token seguro do Google; um refreshToken inválido
// devolve 401 e o painel volta para a tela de login.
app.post('/api/auth/refresh', async (req: Request, res: Response) => {
  const { refreshToken } = req.body || {};

  if (!refreshToken) {
    return res.status(401).json({ message: 'Sessão expirada. Faça login novamente.' });
  }

  const webApiKey = process.env.FIREBASE_WEB_API_KEY;
  if (!webApiKey) {
    console.error('❌ FIREBASE_WEB_API_KEY não configurada no servidor.');
    return res.status(500).json({ message: 'Login indisponível no momento. Tente novamente mais tarde.' });
  }

  try {
    const resposta = await fetch(
      `https://securetoken.googleapis.com/v1/token?key=${webApiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
      }
    );

    if (!resposta.ok) {
      return res.status(401).json({ message: 'Sessão expirada. Faça login novamente.' });
    }

    const dados = await resposta.json();

    // 👥 Administradores (19/12/2026): renovar sessão também
    // confere o cadastro — quem foi desativado/removido não
    // renova (além da revogação de refresh tokens na
    // desativação). O dono bootstrap passa mesmo sem documento.
    // Falha aqui é 401 genérico de sessão, igual a refresh
    // inválido. (/api/auth/me e as rotas de gestão bloqueiam
    // do mesmo jeito, com o perfil em cache de 60s.)
    let usuarioRefresh: any = undefined;
    try {
      const uidRefresh = dados.user_id || dados.localId;
      if (!uidRefresh) throw new Error('refresh sem uid');
      const registro = await admin.auth().getUser(uidRefresh);
      if (registro.disabled) throw new Error('conta desativada');
      const perfilRefresh = await carregarPerfilAdmin(
        registro.uid,
        registro.email || null,
        registro.displayName || null,
      );
      if (!perfilRefresh || !perfilRefresh.ativo) throw new Error('sem cadastro ativo');
      usuarioRefresh = {
        uid: perfilRefresh.uid,
        nome: perfilRefresh.nome || registro.displayName || null,
        email: registro.email || perfilRefresh.email,
        papel: perfilRefresh.papel,
        permissoes: perfilRefresh.permissoes,
        dono: perfilRefresh.dono,
      };
    } catch (e: any) {
      console.error('⚠️ Refresh recusado (perfil):', e?.message || e);
      return res.status(401).json({ message: 'Sessão expirada. Faça login novamente.' });
    }

    return res.status(200).json({
      token: dados.access_token,
      refreshToken: dados.refresh_token || refreshToken,
      expiresIn: Number(dados.expires_in) || 3600,
      usuario: usuarioRefresh,
    });
  } catch (error: any) {
    console.error('❌ Erro ao renovar sessão:', error.message);
    return res.status(401).json({ message: 'Sessão expirada. Faça login novamente.' });
  }
});

// Sessão atual: devolve quem está logado segundo o token.
// O layout do painel chama esta rota ao abrir para validar a
// sessão no servidor (antes só conferia se existia qualquer
// valor guardado no navegador).
app.get('/api/auth/me', autenticarAdmin, async (req: Request, res: Response) => {
  // 👥 Administradores: devolve papel/permissões/dono para o
  // painel montar o menu por área. uid/email no topo mantêm o
  // formato antigo; `usuario` traz o perfil completo.
  const u = req.usuario!;
  let usuario: any = {
    uid: u.uid,
    nome: u.nome || null,
    email: u.email || null,
    papel: u.papel,
    permissoes: u.permissoes,
    dono: u.dono,
    ativo: true,
  };
  try {
    const perfil = await carregarPerfilAdmin(u.uid, u.email || null, u.nome || null);
    if (perfil) usuario = { ...perfilPublico(perfil), nome: perfil.nome || u.nome || null, email: u.email || perfil.email };
  } catch {
    // Perfil já validado pelo middleware; se a releitura falhar,
    // vale o que o middleware carregou.
  }
  return res.status(200).json({
    uid: u.uid,
    email: u.email,
    nome: usuario.nome,
    papel: u.papel,
    permissoes: u.permissoes,
    dono: u.dono,
    usuario,
  });
});

// Health Check
app.get('/api/health', (req: Request, res: Response) => {
  res.status(200).json({
    status: 'online',
    timestamp: new Date().toISOString(),
    message: 'Servidor Ark Eucalipto operando com sucesso!'
  });
});

// Middleware Global de Erros
app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  // 🔒 ETAPA 2: rejeição de CORS não é erro interno nem do
  // Mercado Pago — devolve 403 direto, sem registrar como tal.
  if (err.message === 'Origem não permitida pelo CORS') {
    return res.status(403).json({ error: 'Origem não permitida.' });
  }

  // Registra o erro completo (status, causa e resposta da API),
  // não só err.message — o Mercado Pago devolve "internal_error"
  // sem detalhe quando só a mensagem é registrada.
  registrarErroMercadoPago('erro interno do servidor', err);
  res.status(500).json({
    error: 'Internal Server Error',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Algo deu errado no servidor.'
  });
});

app.listen(PORT, () => {
  console.log(`🚀 Ark Eucalipto Backend rodando na porta ${PORT}`);
});
