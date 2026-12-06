import { Request, Response, NextFunction } from 'express';
import admin from 'firebase-admin';

// ============================================================
// 🔒 ETAPA 2 SEGURANÇA (2026-12-06): autenticação das rotas
// de gestão (middleware)
// ============================================================
// Todas as rotas de gestão do backend passam por aqui antes de
// tocar no Firestore: a chamada precisa trazer o idToken do
// Firebase no header `Authorization: Bearer <idToken>`.
//
// Por que o idToken e não o custom token do login antigo?
// O login da Etapa 1 devolvia um custom token (createCustomToken)
// e ele NÃO pode ser verificado por verifyIdToken — o custom
// token só serve para ser trocado por um idToken no SDK cliente
// do Firebase, que o painel não usa. A Etapa 2 mudou o login
// para devolver o idToken da resposta do signInWithPassword.
// O idToken é um JWT assinado pelo Firebase, com validade de
// 1 hora, verificável aqui com verifyIdToken (assinatura,
// expiração e projeto). A renovação é feita com o refreshToken
// em POST /api/auth/refresh (ver server.ts).
//
// Sem token, com token malformado, expirado ou inválido, a
// resposta é 401 genérica — sem dizer qual foi o problema.

declare global {
  namespace Express {
    interface Request {
      usuario?: { uid: string; email?: string };
    }
  }
}

export async function autenticarAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const cabecalho = req.headers.authorization || '';
    const partes = cabecalho.split(' ');

    if (partes.length !== 2 || partes[0] !== 'Bearer' || !partes[1]) {
      return res.status(401).json({ error: 'Não autenticado. Faça login novamente.' });
    }

    const decodificado = await admin.auth().verifyIdToken(partes[1]);

    req.usuario = { uid: decodificado.uid, email: decodificado.email };
    return next();
  } catch (error: any) {
    // Token expirado, inválido ou de outro projeto: 401 genérico.
    // O painel tenta renovar a sessão com o refreshToken; se não
    // conseguir, volta para a tela de login.
    return res.status(401).json({ error: 'Não autenticado. Faça login novamente.' });
  }
}
