import { Request, Response, NextFunction } from 'express';
import admin from 'firebase-admin';
import { Permissao, PerfilAutenticado, temPermissao } from '../lib/permissoes.js';
import { carregarPerfilAdmin, invalidarCacheUsuarioAdmin } from '../lib/usuariosAdmin.js';

// ============================================================
// 🔒 Autenticação + autorização das rotas de gestão
// ============================================================
// Etapa 2 (2026-12-06): a chamada traz o idToken do Firebase
// em `Authorization: Bearer <idToken>`; verifyIdToken confere
// assinatura, expiração, projeto — e, com checkRevoked, se a
// sessão foi revogada (desativar/trocar senha derruba o token
// antigo na hora, sem esperar a 1h de validade).
//
// Administradores (19/12/2026): token válido NÃO basta mais.
// O perfil é carregado de usuarios_admin/{uid} (cache 60s):
// sem documento ou com ativo:false → 403. A única exceção é o
// dono bootstrap (env ADMIN_DONO_UID/ADMIN_DONO_EMAIL, ou o
// fallback conhecido somente sem env), que entra como dono
// mesmo sem documento — anti-trancamento, ver
// lib/permissoes.ts e lib/usuariosAdmin.ts.
//
// Cada rota de gestão declara a área exigida com
// exigirPermissao('fiscal') etc. logo depois do
// autenticarAdmin; backup e administradores usam exigirDono.
// Esconder menu no painel é cosmética: quem chamar a API
// direto sem a caixinha recebe 403.

declare global {
  namespace Express {
    interface Request {
      usuario?: PerfilAutenticado;
    }
  }
}

// Invalida o cache de perfil (60s). As rotas de gestão de
// administradores chamam ao criar/editar/desativar/remover
// para a mudança valer na hora, sem esperar o cache vencer.
export { invalidarCacheUsuarioAdmin };

export async function autenticarAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const cabecalho = req.headers.authorization || '';
    const partes = cabecalho.split(' ');

    if (partes.length !== 2 || partes[0] !== 'Bearer' || !partes[1]) {
      return res.status(401).json({ error: 'Não autenticado. Faça login novamente.' });
    }

    const decodificado = await admin.auth().verifyIdToken(partes[1], true);

    let perfil;
    try {
      perfil = await carregarPerfilAdmin(
        decodificado.uid,
        decodificado.email || null,
        typeof decodificado.name === 'string' ? decodificado.name : null,
      );
    } catch (e: any) {
      // Falha de infraestrutura carregando o perfil de quem
      // não é o dono bootstrap: falha fechado (403 genérico),
      // nunca libera por dúvida.
      console.error('⚠️ Falha ao carregar perfil de administrador:', e?.message || e);
      return res.status(403).json({ error: 'Sem acesso ao painel. Fale com o dono da Ark.' });
    }

    if (!perfil || !perfil.ativo) {
      return res.status(403).json({ error: 'Sem acesso ao painel. Fale com o dono da Ark.' });
    }

    req.usuario = {
      uid: perfil.uid,
      email: perfil.email || decodificado.email,
      nome: perfil.nome,
      papel: perfil.papel,
      permissoes: perfil.permissoes,
      dono: perfil.dono,
    };
    return next();
  } catch (error: any) {
    // Token expirado, inválido, revogado ou de outro projeto:
    // 401 genérico. O painel tenta renovar com o refreshToken;
    // se não conseguir, volta para a tela de login.
    return res.status(401).json({ error: 'Não autenticado. Faça login novamente.' });
  }
}

// Exige ao menos uma das permissões declaradas. Usar SEMPRE
// depois do autenticarAdmin (rotas mistas: só nas de gestão,
// nunca nas públicas do mesmo arquivo).
export function exigirPermissao(...exigidas: Permissao[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.usuario) {
      return res.status(401).json({ error: 'Não autenticado. Faça login novamente.' });
    }
    if (!temPermissao(req.usuario, ...exigidas)) {
      return res.status(403).json({
        error: 'Sem acesso a esta área do painel.',
        permissoesExigidas: exigidas,
      });
    }
    return next();
  };
}

// Só o dono (backup completo, página de administradores).
export function exigirDono(req: Request, res: Response, next: NextFunction) {
  if (!req.usuario) {
    return res.status(401).json({ error: 'Não autenticado. Faça login novamente.' });
  }
  if (!req.usuario.dono) {
    return res.status(403).json({ error: 'Esta área é só do dono da Ark.' });
  }
  return next();
}
