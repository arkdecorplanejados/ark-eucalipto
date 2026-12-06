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
import { registrarErroMercadoPago } from './lib/mercadopago.js';

const app = express();
const PORT = process.env.PORT || 3001;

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
  'https://arkeucalipto.com.br',
  'http://localhost:3000',
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, true);
      }
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  })
);

app.use(express.json({ limit: '10mb' })); 
app.use(express.urlencoded({ limit: '10mb', extended: true })); 

// Vincula as rotas de gerenciamento
app.use('/api/leads', leadRoutes);
app.use('/api/site', siteRoutes); 
app.use('/api/finance', financeRoutes);
// 🟢 ETAPA 4: Pedidos e checkout Pix
app.use('/api/pedidos', pedidosRoutes);

// ========================================================
// 🔐 ENDPOINTS DE AUTENTICAÇÃO INTERNOS
// ========================================================

app.post('/api/auth/register', async (req: Request, res: Response) => {
  const { nome, email, senha } = req.body;

  try {
    if (!senha || senha.length < 6) {
      return res.status(400).json({ message: 'A senha é obrigatória e deve conter no mínimo 6 caracteres.' });
    }

    const usuarioFirebase = await admin.auth().createUser({
      email,
      password: senha,
      displayName: nome,
    });

    console.log(`✅ Administrador cadastrado com sucesso: ${email}`);

    return res.status(201).json({
      message: 'Administrador criado com sucesso!',
      uid: usuarioFirebase.uid,
    });
  } catch (error: any) {
    console.error('❌ Erro ao criar usuário:', error.message);
    return res.status(400).json({ message: error.message || 'Erro ao registrar usuário.' });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const { email, senha } = req.body;

  try {
    const userRecord = await admin.auth().getUserByEmail(email);
    const customToken = await admin.auth().createCustomToken(userRecord.uid);

    console.log(`🔑 Login efetuado pelo administrador: ${email}`);

    return res.status(200).json({
      message: 'Login realizado com sucesso!',
      token: customToken,
      usuario: {
        uid: userRecord.uid,
        nome: userRecord.displayName,
        email: userRecord.email,
      }
    });
  } catch (error: any) {
    console.error('❌ Erro ao fazer login:', error.message);
    return res.status(401).json({ message: 'Credenciais inválidas ou administrador não encontrado.' });
  }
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
