// ============================================================
// 👥 Administradores — perfil em usuarios_admin (Firestore)
// ============================================================
// Coleção `usuarios_admin`, documento = UID do Firebase Auth:
//   nome, email, papel, permissoes[], ativo, criadoEm,
//   criadoPor, ultimoLoginEm, atualizadoEm (+ conviteEnviadoEm)
// O Firebase Auth continua dono da senha; aqui nunca entra
// senha nenhuma.
//
// Anti-trancamento (crítico): o dono bootstrap (env
// ADMIN_DONO_UID/ADMIN_DONO_EMAIL, ou o fallback conhecido
// somente sem env — ver lib/permissoes.ts) é autenticado e
// autorizado como dono MESMO sem documento, com documento
// inativo/divergente ou até com o Firestore fora do ar. O
// documento dele é criado/reparado best-effort: falha de
// escrita nunca bloqueia o dono. Qualquer outra pessoa sem
// documento ou com ativo:false não entra (403 nas rotas,
// recusa genérica no login).
//
// Cache de perfil: 60s por UID (desativar/editar vale em até
// 1 min; as rotas de gestão invalidam na hora ao gravar).

import admin from 'firebase-admin';
import { db } from './firebase.js';
import { registrarAuditoria } from './auditoria.js';
import {
  PERMISSOES,
  Papel,
  Permissao,
  ehDonoBootstrap,
  normalizarEmail,
  normalizarPermissoes,
  papelValido,
  resolverPermissoes,
} from './permissoes.js';

export const COLECAO_USUARIOS_ADMIN = 'usuarios_admin';

export interface PerfilAdmin {
  uid: string;
  nome: string | null;
  email: string | null;
  papel: Papel;
  permissoes: Permissao[];
  dono: boolean;
  ativo: boolean;
  criadoEm: string | null;
  criadoPor: string | null;
  ultimoLoginEm: string | null;
  atualizadoEm: string | null;
  conviteEnviadoEm: string | null;
}

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { perfil: PerfilAdmin | null; expiraEm: number }>();

export function invalidarCacheUsuarioAdmin(uid?: string): void {
  if (uid) cache.delete(uid);
  else cache.clear();
}

function paraIso(valor: any): string | null {
  if (!valor) return null;
  if (typeof valor === 'string') return valor;
  if (typeof valor.toDate === 'function') {
    try {
      return valor.toDate().toISOString();
    } catch {
      return null;
    }
  }
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// Documento bruto -> perfil normalizado. Papel desconhecido
// vira 'personalizado' (sem atalho) e permissões são filtradas
// pelo contrato — dado torto no banco nunca amplia acesso.
export function perfilDoDocumento(uid: string, dados: any): PerfilAdmin {
  const papel: Papel = papelValido(dados?.papel) ? dados.papel : 'personalizado';
  const dono = papel === 'dono';
  return {
    uid,
    nome: typeof dados?.nome === 'string' && dados.nome.trim() ? dados.nome.trim() : null,
    email: normalizarEmail(dados?.email) || null,
    papel,
    permissoes: dono ? [...PERMISSOES] : resolverPermissoes(papel, dados?.permissoes),
    dono,
    ativo: dados?.ativo === true,
    criadoEm: paraIso(dados?.criadoEm),
    criadoPor: typeof dados?.criadoPor === 'string' ? dados.criadoPor : null,
    ultimoLoginEm: paraIso(dados?.ultimoLoginEm),
    atualizadoEm: paraIso(dados?.atualizadoEm),
    conviteEnviadoEm: paraIso(dados?.conviteEnviadoEm),
  };
}

function perfilDonoBootstrap(
  uid: string,
  email: string | null | undefined,
  nome: string | null | undefined,
  base?: PerfilAdmin | null,
): PerfilAdmin {
  return {
    uid,
    nome: base?.nome || (nome ? String(nome).trim() : null),
    email: normalizarEmail(email) || base?.email || null,
    papel: 'dono',
    permissoes: [...PERMISSOES],
    dono: true,
    ativo: true,
    criadoEm: base?.criadoEm || null,
    criadoPor: base?.criadoPor || 'bootstrap',
    ultimoLoginEm: base?.ultimoLoginEm || null,
    atualizadoEm: base?.atualizadoEm || null,
    conviteEnviadoEm: base?.conviteEnviadoEm || null,
  };
}

// Cria/repara o documento do dono bootstrap. Best-effort de
// verdade: qualquer falha só vai para o log. Não é aguardado
// por quem chama (o dono não espera o Firestore para entrar),
// mas a escrita é disparada na hora.
function garantirDocumentoDono(perfil: PerfilAdmin, documentoExistia: boolean): void {
  const agora = new Date().toISOString();
  const dados: Record<string, any> = {
    nome: perfil.nome,
    email: perfil.email,
    papel: 'dono',
    permissoes: [...PERMISSOES],
    ativo: true,
    atualizadoEm: agora,
  };
  if (!documentoExistia) {
    dados.criadoEm = agora;
    dados.criadoPor = 'bootstrap';
    dados.ultimoLoginEm = null;
  }
  db.collection(COLECAO_USUARIOS_ADMIN)
    .doc(perfil.uid)
    .set(dados, { merge: true })
    .then(() => {
      if (!documentoExistia) {
        return registrarAuditoria(
          'BOOTSTRAP_DONO',
          'Documento do dono criado automaticamente (bootstrap anti-trancamento)',
          perfil.email,
          { uid: perfil.uid, email: perfil.email || undefined },
        );
      }
      return undefined;
    })
    .catch((e) => {
      console.error('⚠️ Não foi possível gravar o documento do dono (bootstrap):', e?.message || e);
    });
}

// Carrega o perfil de quem apresentou um idToken válido (ou
// acabou de logar). Devolve null para quem não tem cadastro;
// perfil com ativo:false para quem foi desativado. Lança só
// em falha de infraestrutura para NÃO-dono (quem chama falha
// fechado); para o dono bootstrap, nem isso bloqueia.
export async function carregarPerfilAdmin(
  uid: string,
  emailToken?: string | null,
  nomeToken?: string | null,
): Promise<PerfilAdmin | null> {
  const bootstrap = ehDonoBootstrap(uid, emailToken);

  const emCache = cache.get(uid);
  if (emCache && emCache.expiraEm > Date.now()) {
    // Mesmo em cache, o dono bootstrap continua dono (ex.: env
    // configurada depois, ou documento reparado por fora).
    if (bootstrap && (!emCache.perfil || !emCache.perfil.dono || !emCache.perfil.ativo)) {
      const perfil = perfilDonoBootstrap(uid, emailToken, nomeToken, emCache.perfil);
      cache.set(uid, { perfil, expiraEm: Date.now() + CACHE_TTL_MS });
      return perfil;
    }
    return emCache.perfil;
  }

  let perfil: PerfilAdmin | null = null;
  try {
    const snap = await db.collection(COLECAO_USUARIOS_ADMIN).doc(uid).get();
    if (snap.exists) {
      perfil = perfilDoDocumento(uid, snap.data());
      if (bootstrap && (!perfil.dono || !perfil.ativo)) {
        // Documento divergente/inativo do dono bootstrap:
        // autoriza como dono e repara o documento.
        perfil = perfilDonoBootstrap(uid, emailToken, nomeToken, perfil);
        garantirDocumentoDono(perfil, true);
      } else if (bootstrap) {
        // Dono já íntegro: só completa nome/e-mail se faltarem.
        perfil = perfilDonoBootstrap(uid, emailToken, nomeToken, perfil);
      }
    } else if (bootstrap) {
      perfil = perfilDonoBootstrap(uid, emailToken, nomeToken, null);
      garantirDocumentoDono(perfil, false);
    }
  } catch (e: any) {
    if (bootstrap) {
      console.error(
        '⚠️ Firestore indisponível ao carregar o perfil do dono; liberando pelo bootstrap:',
        e?.message || e,
      );
      perfil = perfilDonoBootstrap(uid, emailToken, nomeToken, null);
      // Não cacheia: na próxima chamada tenta o Firestore de novo.
      return perfil;
    }
    throw e;
  }

  cache.set(uid, { perfil, expiraEm: Date.now() + CACHE_TTL_MS });
  return perfil;
}

// Leitura fresca (sem cache) para as rotas de gestão do dono.
export async function obterUsuarioAdmin(uid: string): Promise<PerfilAdmin | null> {
  const snap = await db.collection(COLECAO_USUARIOS_ADMIN).doc(uid).get();
  if (!snap.exists) return null;
  return perfilDoDocumento(uid, snap.data());
}

export async function listarUsuariosAdmin(): Promise<PerfilAdmin[]> {
  const snap = await db.collection(COLECAO_USUARIOS_ADMIN).get();
  const usuarios = snap.docs.map((doc) => perfilDoDocumento(doc.id, doc.data()));
  usuarios.sort((a, b) => {
    if (a.dono !== b.dono) return a.dono ? -1 : 1;
    return String(a.nome || a.email || '').localeCompare(String(b.nome || b.email || ''), 'pt-BR');
  });
  return usuarios;
}

// ultimoLoginEm é informativo: grava best-effort, sem travar
// nem derrubar o login. Merge para não apagar nada (e para o
// documento do dono nascer completo mesmo se o bootstrap
// ainda estiver gravando).
export function registrarUltimoLogin(perfil: PerfilAdmin): void {
  const agora = new Date().toISOString();
  const dados: Record<string, any> = { ultimoLoginEm: agora };
  if (perfil.dono) {
    dados.nome = perfil.nome;
    dados.email = perfil.email;
    dados.papel = 'dono';
    dados.permissoes = [...PERMISSOES];
    dados.ativo = true;
  }
  db.collection(COLECAO_USUARIOS_ADMIN)
    .doc(perfil.uid)
    .set(dados, { merge: true })
    .catch((e) => {
      console.error('⚠️ Não foi possível registrar ultimoLoginEm:', e?.message || e);
    });
}

// Confere a senha atual na API REST do Firebase (o Admin SDK
// não verifica senha) — mesmo caminho do login. Usado em
// "Meus dados" antes de trocar e-mail/senha. A senha nunca é
// gravada nem vai para log/auditoria.
// Lança erro com code 'auth/nao-configurado' se a chave web
// não estiver no servidor (a rota traduz para 500).
export async function verificarSenhaAtual(email: string, senhaAtual: string): Promise<boolean> {
  const webApiKey = process.env.FIREBASE_WEB_API_KEY;
  if (!webApiKey) {
    const erro: any = new Error('FIREBASE_WEB_API_KEY não configurada no servidor.');
    erro.code = 'auth/nao-configurado';
    throw erro;
  }
  const resposta = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${webApiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: senhaAtual, returnSecureToken: false }),
      signal: AbortSignal.timeout(15000),
    },
  );
  return resposta.ok;
}

// URL para onde o link de definir senha devolve a pessoa
// (continue URL do Firebase). Configurável por env; padrão é
// a tela de login do painel. O domínio precisa estar nos
// "Authorized domains" do Firebase Authentication.
// Subdomínio admin (etapa 3 do plano): só depois do DNS/HTTPS
// no ar e do host autorizado no Firebase, definir no Render
// ADMIN_PAINEL_LOGIN_URL=https://admin.arkeucalipto.com.br/login
// Trocar o padrão antes disso quebraria a geração do link.
export function urlLoginPainel(): string {
  const configurada = String(process.env.ADMIN_PAINEL_LOGIN_URL || '').trim();
  return configurada || 'https://www.arkeucalipto.com.br/login';
}

export async function gerarLinkDefinirSenha(email: string): Promise<string> {
  return admin.auth().generatePasswordResetLink(email, {
    url: urlLoginPainel(),
    handleCodeInApp: false,
  });
}

export async function gerarLinkConfirmarEmail(email: string): Promise<string> {
  return admin.auth().generateEmailVerificationLink(email, {
    url: urlLoginPainel(),
    handleCodeInApp: false,
  });
}

// Forma pública do perfil nas respostas da API (login, /me,
// lista de administradores). Sem campo interno nenhum.
export function perfilPublico(perfil: PerfilAdmin) {
  return {
    uid: perfil.uid,
    nome: perfil.nome,
    email: perfil.email,
    papel: perfil.papel,
    permissoes: normalizarPermissoes(perfil.permissoes) || [],
    dono: perfil.dono,
    ativo: perfil.ativo,
    criadoEm: perfil.criadoEm,
    criadoPor: perfil.criadoPor,
    ultimoLoginEm: perfil.ultimoLoginEm,
    atualizadoEm: perfil.atualizadoEm,
    conviteEnviadoEm: perfil.conviteEnviadoEm,
  };
}
