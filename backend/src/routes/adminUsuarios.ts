// ============================================================
// 👥 Administradores — /api/admin-usuarios (SÓ o dono)
// ============================================================
// Página "Administradores" do painel: meus dados do dono +
// lista, convite por e-mail, editar caixinhas, desativar/
// reativar, remover e redefinir senha de outro admin.
//
// Regras de ouro:
// - Tudo aqui exige dono (autenticarAdmin + exigirDono).
// - Senha de ninguém passa por aqui: convite cria a conta no
//   Firebase com senha aleatória forte que ninguém vê e manda
//   link de definir senha por e-mail (Resend). Redefinir a
//   senha de outro admin é só enviar o link para o e-mail dele.
// - Troca de e-mail/senha do dono exige a senha atual,
//   conferida na API REST do Firebase; depois revoga as
//   sessões antigas. Senha nunca entra em log nem auditoria.
// - Travas anti-trancamento: dono não se desativa, não se
//   remove, não perde o papel de dono, e papel dono não é
//   criado/concedido por aqui (dono é um só). Ver
//   lib/permissoes.ts.
// - Se o e-mail do convite falhar, a conta FICA criada e a
//   resposta traz aviso + conviteEnviado:false; o dono usa
//   POST /:uid/reenviar-convite. O link nunca volta na API.
//
// Ordem das rotas: /me ANTES de /:uid, senão o Express trata
// "me" como UID.

import { Router, Request, Response, NextFunction } from 'express';
import admin from 'firebase-admin';
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { db } from '../lib/firebase.js';
import { autenticarAdmin, exigirDono } from '../middleware/auth.js';
import { registrarAuditoria } from '../lib/auditoria.js';
import { enviarLinkAcessoAdmin } from '../lib/email.js';
import {
  PERMISSOES,
  PERMISSOES_POR_PAPEL,
  Papel,
  emailValido,
  erroAlterarStatusAdmin,
  erroCriarOuPromoverDono,
  erroEditarAdmin,
  erroRemoverAdmin,
  mesmasPermissoes,
  normalizarEmail,
  papelValido,
  permissoesContemInvalidas,
  resolverPermissoes,
} from '../lib/permissoes.js';
import {
  COLECAO_USUARIOS_ADMIN,
  PerfilAdmin,
  gerarLinkConfirmarEmail,
  gerarLinkDefinirSenha,
  invalidarCacheUsuarioAdmin,
  listarUsuariosAdmin,
  obterUsuarioAdmin,
  perfilPublico,
  verificarSenhaAtual,
} from '../lib/usuariosAdmin.js';

const router = Router();

router.use(autenticarAdmin, exigirDono);

// Troca de e-mail/senha do dono: no máximo 5 falhas em 15 min
// por IP (mesmo espírito do loginLimiter; sucesso não conta).
const meusDadosLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Muitas tentativas. Aguarde 15 minutos e tente novamente.' },
});

function agoraIso(): string {
  return new Date().toISOString();
}

function nomeLimpo(valor: unknown): string {
  return String(valor ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
}

// Senha aleatória forte e invisível para a conta recém-criada:
// 36 bytes de crypto em base64url + símbolos. Ninguém vê,
// ninguém guarda; a pessoa define a própria pelo link.
function gerarSenhaAleatoriaInvisivel(): string {
  return `${crypto.randomBytes(36).toString('base64url')}!A9#`;
}

function ator(req: Request) {
  return { uid: req.usuario?.uid, email: req.usuario?.email };
}

// Gera o link de definir senha e envia por e-mail. Nunca
// lança: devolve se enviou + motivo (para o aviso na tela).
async function enviarLinkSenha(
  alvo: { nome: string | null; email: string },
  tipo: 'convite' | 'redefinicao-senha',
): Promise<{ enviado: boolean; motivo?: string }> {
  try {
    const link = await gerarLinkDefinirSenha(alvo.email);
    const resultado = await enviarLinkAcessoAdmin({
      para: alvo.email,
      nome: alvo.nome || alvo.email,
      link,
      tipo,
    });
    return { enviado: resultado.enviado, motivo: resultado.motivo };
  } catch (e: any) {
    console.error(`👥 Falha ao gerar/enviar link (${tipo}) para ${alvo.email}:`, e?.message || e);
    return {
      enviado: false,
      motivo:
        'Não foi possível gerar/enviar o link agora. Confira os domínios autorizados do Firebase e tente reenviar.',
    };
  }
}

// ============================================================
// MEUS DADOS (dono) — /me antes de /:uid
// ============================================================

// GET /api/admin-usuarios/me
router.get('/me', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const perfil = await obterUsuarioAdmin(req.usuario!.uid);
    const usuario = perfil
      ? perfilPublico({
          ...perfil,
          // Token manda em nome/e-mail atuais do dono.
          nome: req.usuario!.nome || perfil.nome,
          email: req.usuario!.email || perfil.email,
          papel: 'dono',
          permissoes: [...PERMISSOES],
          dono: true,
          ativo: true,
        })
      : {
          uid: req.usuario!.uid,
          nome: req.usuario!.nome || null,
          email: req.usuario!.email || null,
          papel: 'dono' as Papel,
          permissoes: [...PERMISSOES],
          dono: true,
          ativo: true,
          criadoEm: null,
          criadoPor: 'bootstrap',
          ultimoLoginEm: null,
          atualizadoEm: null,
          conviteEnviadoEm: null,
        };
    return res.status(200).json({ usuario, ...usuario });
  } catch (error) {
    return next(error);
  }
});

// PUT /api/admin-usuarios/me { nome }
router.put('/me', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nome = nomeLimpo(req.body?.nome);
    if (nome.length < 2) {
      return res.status(400).json({ error: 'Informe o nome (mínimo 2 letras).' });
    }
    const uid = req.usuario!.uid;
    await admin.auth().updateUser(uid, { displayName: nome });
    await db
      .collection(COLECAO_USUARIOS_ADMIN)
      .doc(uid)
      .set(
        {
          nome,
          email: req.usuario!.email || null,
          papel: 'dono',
          permissoes: [...PERMISSOES],
          ativo: true,
          atualizadoEm: agoraIso(),
        },
        { merge: true },
      );
    invalidarCacheUsuarioAdmin(uid);
    await registrarAuditoria('EDICAO_MEUS_DADOS_ADMIN', 'Dono alterou o próprio nome', nome, ator(req));
    return res.status(200).json({
      ok: true,
      message: 'Nome atualizado.',
      usuario: {
        uid,
        nome,
        email: req.usuario!.email || null,
        papel: 'dono',
        permissoes: [...PERMISSOES],
        dono: true,
        ativo: true,
      },
    });
  } catch (error) {
    return next(error);
  }
});

// Confere a senha atual do dono. Devolve true ou já responde
// o erro (401 genérico / 500 de configuração) e devolve false.
async function senhaAtualConfere(
  req: Request,
  res: Response,
  senhaAtual: unknown,
): Promise<boolean> {
  if (!senhaAtual || typeof senhaAtual !== 'string') {
    res.status(400).json({ error: 'Informe a senha atual para confirmar.' });
    return false;
  }
  const emailAtual = req.usuario?.email;
  if (!emailAtual) {
    res.status(400).json({ error: 'Não foi possível identificar o e-mail atual da conta.' });
    return false;
  }
  try {
    const confere = await verificarSenhaAtual(emailAtual, senhaAtual);
    if (!confere) {
      res.status(401).json({ error: 'Senha atual incorreta.' });
      return false;
    }
    return true;
  } catch (e: any) {
    if (e?.code === 'auth/nao-configurado') {
      console.error('❌ FIREBASE_WEB_API_KEY não configurada no servidor.');
      res.status(500).json({ error: 'Troca indisponível no momento. Tente novamente mais tarde.' });
      return false;
    }
    console.error('⚠️ Falha ao conferir a senha atual:', e?.message || e);
    res.status(401).json({ error: 'Senha atual incorreta.' });
    return false;
  }
}

// POST /api/admin-usuarios/me/email { novoEmail, senhaAtual }
router.post('/me/email', meusDadosLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const novoEmail = normalizarEmail(req.body?.novoEmail ?? req.body?.email);
    if (!emailValido(novoEmail)) {
      return res.status(400).json({ error: 'Informe um e-mail válido.' });
    }
    if (novoEmail === normalizarEmail(req.usuario!.email)) {
      return res.status(400).json({ error: 'Este já é o e-mail atual.' });
    }
    if (!(await senhaAtualConfere(req, res, req.body?.senhaAtual))) return;

    // E-mail já usado por outra conta do Firebase?
    try {
      const existente = await admin.auth().getUserByEmail(novoEmail);
      if (existente.uid !== req.usuario!.uid) {
        return res.status(409).json({ error: 'Este e-mail já está em uso por outra conta.' });
      }
    } catch (e: any) {
      if (e?.code !== 'auth/user-not-found') throw e;
    }

    const emailAnterior = req.usuario!.email || null;
    const uid = req.usuario!.uid;
    await admin.auth().updateUser(uid, { email: novoEmail, emailVerified: false });
    await db
      .collection(COLECAO_USUARIOS_ADMIN)
      .doc(uid)
      .set(
        {
          email: novoEmail,
          papel: 'dono',
          permissoes: [...PERMISSOES],
          ativo: true,
          atualizadoEm: agoraIso(),
        },
        { merge: true },
      );
    // Sessões antigas caem: próximo acesso é com o e-mail novo.
    await admin.auth().revokeRefreshTokens(uid).catch(() => undefined);
    invalidarCacheUsuarioAdmin(uid);
    await registrarAuditoria(
      'TROCA_EMAIL_DONO',
      'Dono trocou o e-mail de acesso',
      `${emailAnterior || '(sem e-mail)'} -> ${novoEmail}`,
      { uid, email: novoEmail },
    );

    // Confirmação para o e-mail novo (best-effort: a troca já
    // valeu; se o envio falhar, avisa sem desfazer nada).
    let confirmacaoEnviada = false;
    let aviso: string | undefined;
    try {
      const link = await gerarLinkConfirmarEmail(novoEmail);
      const envio = await enviarLinkAcessoAdmin({
        para: novoEmail,
        nome: req.usuario!.nome || novoEmail,
        link,
        tipo: 'confirmacao-email',
      });
      confirmacaoEnviada = envio.enviado;
      if (!envio.enviado) aviso = envio.motivo;
    } catch (e: any) {
      console.error('⚠️ Falha ao enviar confirmação do novo e-mail:', e?.message || e);
      aviso = 'E-mail trocado, mas a confirmação não saiu agora.';
    }

    return res.status(200).json({
      ok: true,
      email: novoEmail,
      confirmacaoEnviada,
      ...(aviso ? { aviso } : {}),
      requerNovoLogin: true,
      message: 'E-mail atualizado. Entre novamente com o novo e-mail.',
    });
  } catch (error: any) {
    if (error?.code === 'auth/email-already-exists') {
      return res.status(409).json({ error: 'Este e-mail já está em uso por outra conta.' });
    }
    if (error?.code === 'auth/invalid-email') {
      return res.status(400).json({ error: 'Informe um e-mail válido.' });
    }
    return next(error);
  }
});

// POST /api/admin-usuarios/me/senha { senhaAtual, novaSenha }
router.post('/me/senha', meusDadosLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const novaSenha = typeof req.body?.novaSenha === 'string' ? req.body.novaSenha : '';
    if (novaSenha.length < 10) {
      return res.status(400).json({ error: 'A nova senha precisa ter pelo menos 10 caracteres.' });
    }
    if (novaSenha === req.body?.senhaAtual) {
      return res.status(400).json({ error: 'A nova senha precisa ser diferente da atual.' });
    }
    if (!(await senhaAtualConfere(req, res, req.body?.senhaAtual))) return;

    const uid = req.usuario!.uid;
    await admin.auth().updateUser(uid, { password: novaSenha });
    await admin.auth().revokeRefreshTokens(uid).catch(() => undefined);
    invalidarCacheUsuarioAdmin(uid);
    await registrarAuditoria('TROCA_SENHA_DONO', 'Dono trocou a própria senha', null, ator(req));
    return res.status(200).json({
      ok: true,
      requerNovoLogin: true,
      message: 'Senha atualizada. Entre novamente com a nova senha.',
    });
  } catch (error: any) {
    if (error?.code === 'auth/weak-password') {
      return res.status(400).json({ error: 'Senha fraca demais. Escolha uma senha mais forte.' });
    }
    return next(error);
  }
});

// ============================================================
// LISTA + CONVITE
// ============================================================

// GET /api/admin-usuarios
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const usuarios = await listarUsuariosAdmin();
    // O dono sempre aparece na própria lista, mesmo se o
    // documento bootstrap ainda estiver sendo gravado.
    if (!usuarios.some((u) => u.uid === req.usuario!.uid)) {
      usuarios.unshift({
        uid: req.usuario!.uid,
        nome: req.usuario!.nome || null,
        email: req.usuario!.email || null,
        papel: 'dono',
        permissoes: [...PERMISSOES],
        dono: true,
        ativo: true,
        criadoEm: null,
        criadoPor: 'bootstrap',
        ultimoLoginEm: null,
        atualizadoEm: null,
        conviteEnviadoEm: null,
      });
    } else {
      // Nome/e-mail do dono na lista = os atuais do token.
      const eu = usuarios.find((u) => u.uid === req.usuario!.uid)!;
      eu.nome = req.usuario!.nome || eu.nome;
      eu.email = req.usuario!.email || eu.email;
      eu.papel = 'dono';
      eu.permissoes = [...PERMISSOES];
      eu.dono = true;
      eu.ativo = true;
    }
    return res.status(200).json({
      usuarios: usuarios.map(perfilPublico),
      permissoesDisponiveis: [...PERMISSOES],
      papeis: {
        gerente: [...PERMISSOES_POR_PAPEL.gerente],
        vendedor: [...PERMISSOES_POR_PAPEL.vendedor],
        patio: [...PERMISSOES_POR_PAPEL.patio],
        personalizado: [],
      },
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/admin-usuarios { nome, email, papel, permissoes }
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nome = nomeLimpo(req.body?.nome);
    const email = normalizarEmail(req.body?.email);
    const papelBruto = req.body?.papel ?? 'personalizado';

    if (nome.length < 2) {
      return res.status(400).json({ error: 'Informe o nome do administrador.' });
    }
    if (!emailValido(email)) {
      return res.status(400).json({ error: 'Informe um e-mail válido.' });
    }
    if (!papelValido(papelBruto)) {
      return res.status(400).json({ error: 'Papel inválido.' });
    }
    const papel: Papel = papelBruto;
    const erroDono = erroCriarOuPromoverDono(papel);
    if (erroDono) return res.status(400).json({ error: erroDono });

    if (req.body?.permissoes !== undefined && permissoesContemInvalidas(req.body.permissoes)) {
      return res.status(400).json({ error: 'Permissões inválidas.' });
    }
    const permissoes = resolverPermissoes(papel, req.body?.permissoes);
    if (permissoes.length === 0) {
      return res.status(400).json({ error: 'Marque pelo menos uma área de acesso.' });
    }

    // Já existe conta/cadastro com este e-mail? Não reaproveita
    // em silêncio: se já é admin (mesmo desativado), o caminho
    // é editar/reativar na lista.
    try {
      await admin.auth().getUserByEmail(email);
      return res.status(409).json({
        error: 'Já existe uma conta com este e-mail. Se ela já é administradora, edite ou reative na lista.',
      });
    } catch (e: any) {
      if (e?.code !== 'auth/user-not-found') throw e;
    }
    const docExistente = await db
      .collection(COLECAO_USUARIOS_ADMIN)
      .where('email', '==', email)
      .limit(1)
      .get();
    if (!docExistente.empty) {
      return res.status(409).json({
        error: 'Já existe um administrador cadastrado com este e-mail. Edite ou reative na lista.',
      });
    }

    const criado = await admin.auth().createUser({
      email,
      password: gerarSenhaAleatoriaInvisivel(),
      displayName: nome,
      emailVerified: false,
      disabled: false,
    });

    const agora = agoraIso();
    const perfil: PerfilAdmin = {
      uid: criado.uid,
      nome,
      email,
      papel,
      permissoes,
      dono: false,
      ativo: true,
      criadoEm: agora,
      criadoPor: req.usuario!.uid,
      ultimoLoginEm: null,
      atualizadoEm: agora,
      conviteEnviadoEm: null,
    };

    try {
      await db.collection(COLECAO_USUARIOS_ADMIN).doc(criado.uid).set({
        nome,
        email,
        papel,
        permissoes,
        ativo: true,
        criadoEm: agora,
        criadoPor: req.usuario!.uid,
        ultimoLoginEm: null,
        atualizadoEm: agora,
        conviteEnviadoEm: null,
      });
    } catch (e) {
      // Sem documento a conta não entra (403) — desfaz a conta
      // para não deixar órfã no Firebase.
      await admin.auth().deleteUser(criado.uid).catch(() => undefined);
      throw e;
    }
    invalidarCacheUsuarioAdmin(criado.uid);

    await registrarAuditoria(
      'CRIACAO_ADMIN',
      `Administrador criado: ${nome} (${email})`,
      `papel=${papel}; permissoes=${permissoes.join(',')}`,
      ator(req),
    );

    const envio = await enviarLinkSenha({ nome, email }, 'convite');
    if (envio.enviado) {
      perfil.conviteEnviadoEm = agoraIso();
      await db
        .collection(COLECAO_USUARIOS_ADMIN)
        .doc(criado.uid)
        .update({ conviteEnviadoEm: perfil.conviteEnviadoEm })
        .catch(() => undefined);
      await registrarAuditoria('CONVITE_ADMIN_ENVIADO', `Convite enviado para ${email}`, null, ator(req));
    } else {
      await registrarAuditoria(
        'FALHA_CONVITE_ADMIN',
        `Convite NÃO enviado para ${email} (conta criada; reenviar pela lista)`,
        envio.motivo || null,
        ator(req),
      );
    }

    return res.status(201).json({
      ok: true,
      usuario: perfilPublico(perfil),
      conviteEnviado: envio.enviado,
      ...(envio.enviado
        ? { message: `Convite enviado para ${email}. A pessoa define a própria senha pelo link.` }
        : {
            aviso:
              envio.motivo ||
              'A conta foi criada, mas o e-mail de convite não saiu. Use "Reenviar convite" na lista.',
            message: 'Administrador criado, mas o convite não saiu. Reenvie pela lista.',
          }),
    });
  } catch (error: any) {
    if (error?.code === 'auth/email-already-exists') {
      return res.status(409).json({ error: 'Já existe uma conta com este e-mail.' });
    }
    if (error?.code === 'auth/invalid-email') {
      return res.status(400).json({ error: 'Informe um e-mail válido.' });
    }
    return next(error);
  }
});

// ============================================================
// AÇÕES POR ADMINISTRADOR — /:uid/...
// ============================================================

async function carregarAlvo(
  req: Request,
  res: Response,
): Promise<PerfilAdmin | null> {
  const uid = String(req.params.uid || '');
  const alvo = await obterUsuarioAdmin(uid);
  if (!alvo) {
    res.status(404).json({ error: 'Administrador não encontrado.' });
    return null;
  }
  return alvo;
}

// POST /api/admin-usuarios/:uid/reenviar-convite
router.post('/:uid/reenviar-convite', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const alvo = await carregarAlvo(req, res);
    if (!alvo) return;
    if (alvo.dono) {
      return res.status(400).json({ error: 'O dono troca a senha em "Meus dados".' });
    }
    if (!alvo.ativo) {
      return res.status(400).json({ error: 'Administrador desativado. Reative antes de reenviar o convite.' });
    }
    if (!alvo.email) {
      return res.status(400).json({ error: 'Administrador sem e-mail cadastrado.' });
    }
    const envio = await enviarLinkSenha({ nome: alvo.nome, email: alvo.email }, 'convite');
    if (envio.enviado) {
      alvo.conviteEnviadoEm = agoraIso();
      await db
        .collection(COLECAO_USUARIOS_ADMIN)
        .doc(alvo.uid)
        .update({ conviteEnviadoEm: alvo.conviteEnviadoEm, atualizadoEm: agoraIso() })
        .catch(() => undefined);
      await registrarAuditoria('REENVIO_CONVITE_ADMIN', `Convite reenviado para ${alvo.email}`, null, ator(req));
    } else {
      await registrarAuditoria(
        'FALHA_CONVITE_ADMIN',
        `Reenvio de convite NÃO saiu para ${alvo.email}`,
        envio.motivo || null,
        ator(req),
      );
    }
    return res.status(200).json({
      ok: envio.enviado,
      usuario: perfilPublico(alvo),
      conviteEnviado: envio.enviado,
      ...(envio.enviado
        ? { message: `Convite reenviado para ${alvo.email}.` }
        : { aviso: envio.motivo || 'O e-mail de convite não saiu. Tente novamente em instantes.' }),
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/admin-usuarios/:uid/redefinir-senha
// Só envia o link para o e-mail da pessoa; o dono nunca define
// nem fica sabendo a senha de outro administrador.
router.post('/:uid/redefinir-senha', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const alvo = await carregarAlvo(req, res);
    if (!alvo) return;
    if (alvo.dono) {
      return res.status(400).json({ error: 'O dono troca a senha em "Meus dados".' });
    }
    if (!alvo.ativo) {
      return res.status(400).json({ error: 'Administrador desativado. Reative antes de redefinir a senha.' });
    }
    if (!alvo.email) {
      return res.status(400).json({ error: 'Administrador sem e-mail cadastrado.' });
    }
    const envio = await enviarLinkSenha({ nome: alvo.nome, email: alvo.email }, 'redefinicao-senha');
    if (envio.enviado) {
      await registrarAuditoria(
        'REDEFINICAO_SENHA_ADMIN',
        `Link de redefinição de senha enviado para ${alvo.email}`,
        null,
        ator(req),
      );
    } else {
      await registrarAuditoria(
        'FALHA_CONVITE_ADMIN',
        `Link de redefinição NÃO saiu para ${alvo.email}`,
        envio.motivo || null,
        ator(req),
      );
    }
    return res.status(200).json({
      ok: envio.enviado,
      usuario: perfilPublico(alvo),
      emailEnviado: envio.enviado,
      ...(envio.enviado
        ? { message: `Link de redefinição enviado para ${alvo.email}.` }
        : { aviso: envio.motivo || 'O e-mail não saiu. Tente novamente em instantes.' }),
    });
  } catch (error) {
    return next(error);
  }
});

// PUT /api/admin-usuarios/:uid { nome?, papel?, permissoes? }
router.put('/:uid', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const alvo = await carregarAlvo(req, res);
    if (!alvo) return;

    const nome = req.body?.nome !== undefined ? nomeLimpo(req.body.nome) : alvo.nome;
    if (!nome || nome.length < 2) {
      return res.status(400).json({ error: 'Informe o nome do administrador.' });
    }
    const papelBruto = req.body?.papel ?? alvo.papel;
    if (!papelValido(papelBruto)) {
      return res.status(400).json({ error: 'Papel inválido.' });
    }
    const novoPapel: Papel = papelBruto;

    const erroTrava = erroEditarAdmin(req.usuario!.uid, alvo, novoPapel);
    if (erroTrava) return res.status(403).json({ error: erroTrava });

    if (req.body?.permissoes !== undefined && permissoesContemInvalidas(req.body.permissoes)) {
      return res.status(400).json({ error: 'Permissões inválidas.' });
    }

    // Dono editando a si mesmo por aqui: só o nome. Papel e
    // caixinhas do dono não mudam (nome também vai por /me).
    if (alvo.dono) {
      if (
        req.body?.permissoes !== undefined &&
        !mesmasPermissoes(resolverPermissoes('dono', req.body.permissoes), [...PERMISSOES])
      ) {
        return res.status(403).json({ error: 'As permissões do dono não podem ser reduzidas.' });
      }
      await admin.auth().updateUser(alvo.uid, { displayName: nome });
      await db
        .collection(COLECAO_USUARIOS_ADMIN)
        .doc(alvo.uid)
        .set(
          { nome, papel: 'dono', permissoes: [...PERMISSOES], ativo: true, atualizadoEm: agoraIso() },
          { merge: true },
        );
      invalidarCacheUsuarioAdmin(alvo.uid);
      await registrarAuditoria('EDICAO_MEUS_DADOS_ADMIN', 'Dono alterou o próprio nome', nome, ator(req));
      return res.status(200).json({
        ok: true,
        message: 'Nome atualizado.',
        usuario: perfilPublico({ ...alvo, nome, papel: 'dono', permissoes: [...PERMISSOES], dono: true, ativo: true }),
      });
    }

    // Permissões novas: caixinhas informadas mandam; trocou de
    // papel sem mandar caixinhas, vale o atalho do novo papel
    // (personalizado sem caixinhas mantém as atuais).
    let permissoes;
    if (req.body?.permissoes !== undefined) {
      permissoes = resolverPermissoes(novoPapel, req.body.permissoes);
    } else if (novoPapel !== alvo.papel && novoPapel !== 'personalizado') {
      permissoes = resolverPermissoes(novoPapel);
    } else {
      permissoes = alvo.permissoes;
    }
    if (permissoes.length === 0) {
      return res.status(400).json({ error: 'Marque pelo menos uma área de acesso.' });
    }

    if (nome !== alvo.nome) {
      await admin.auth().updateUser(alvo.uid, { displayName: nome }).catch((e: any) => {
        if (e?.code !== 'auth/user-not-found') throw e;
      });
    }
    const atualizado: PerfilAdmin = {
      ...alvo,
      nome,
      papel: novoPapel,
      permissoes,
      atualizadoEm: agoraIso(),
    };
    await db.collection(COLECAO_USUARIOS_ADMIN).doc(alvo.uid).update({
      nome,
      papel: novoPapel,
      permissoes,
      atualizadoEm: atualizado.atualizadoEm,
    });
    invalidarCacheUsuarioAdmin(alvo.uid);
    await registrarAuditoria(
      'EDICAO_ADMIN',
      `Administrador editado: ${nome} (${alvo.email || alvo.uid})`,
      `papel ${alvo.papel} -> ${novoPapel}; permissoes ${alvo.permissoes.join(',')} -> ${permissoes.join(',')}`,
      ator(req),
    );
    return res.status(200).json({
      ok: true,
      message: 'Administrador atualizado. Vale em até 1 minuto para quem já está logado.',
      usuario: perfilPublico(atualizado),
    });
  } catch (error) {
    return next(error);
  }
});

// PATCH /api/admin-usuarios/:uid/status { ativo: boolean }
// (aceita também { status: 'ativo' | 'inativo' })
router.patch('/:uid/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const alvo = await carregarAlvo(req, res);
    if (!alvo) return;

    let novoAtivo: boolean | null = null;
    if (typeof req.body?.ativo === 'boolean') novoAtivo = req.body.ativo;
    else if (req.body?.status === 'ativo') novoAtivo = true;
    else if (req.body?.status === 'inativo' || req.body?.status === 'desativado') novoAtivo = false;
    if (novoAtivo === null) {
      return res.status(400).json({ error: 'Informe ativo: true ou false.' });
    }

    const erroTrava = erroAlterarStatusAdmin(req.usuario!.uid, alvo, novoAtivo);
    if (erroTrava) return res.status(403).json({ error: erroTrava });

    // Firebase primeiro (corta login), documento depois; ao
    // desativar, revoga as sessões para cair na hora.
    await admin.auth().updateUser(alvo.uid, { disabled: !novoAtivo });
    if (!novoAtivo) {
      await admin.auth().revokeRefreshTokens(alvo.uid).catch(() => undefined);
    }
    const atualizado: PerfilAdmin = { ...alvo, ativo: novoAtivo, atualizadoEm: agoraIso() };
    await db.collection(COLECAO_USUARIOS_ADMIN).doc(alvo.uid).update({
      ativo: novoAtivo,
      atualizadoEm: atualizado.atualizadoEm,
    });
    invalidarCacheUsuarioAdmin(alvo.uid);
    await registrarAuditoria(
      novoAtivo ? 'REATIVACAO_ADMIN' : 'DESATIVACAO_ADMIN',
      `Administrador ${novoAtivo ? 'reativado' : 'desativado'}: ${alvo.nome || ''} (${alvo.email || alvo.uid})`,
      null,
      ator(req),
    );
    return res.status(200).json({
      ok: true,
      message: novoAtivo
        ? 'Administrador reativado.'
        : 'Administrador desativado. Login e sessões cortados.',
      usuario: perfilPublico(atualizado),
    });
  } catch (error: any) {
    if (error?.code === 'auth/user-not-found') {
      return res.status(409).json({
        error: 'A conta deste administrador não existe mais no Firebase. Remova o cadastro da lista.',
      });
    }
    return next(error);
  }
});

// DELETE /api/admin-usuarios/:uid { confirmacaoEmail }
router.delete('/:uid', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const alvo = await carregarAlvo(req, res);
    if (!alvo) return;

    const erroTrava = erroRemoverAdmin(req.usuario!.uid, alvo);
    if (erroTrava) return res.status(403).json({ error: erroTrava });

    const confirmacao = normalizarEmail(req.body?.confirmacaoEmail);
    if (!alvo.email || confirmacao !== normalizarEmail(alvo.email)) {
      return res.status(400).json({
        error: 'Para remover, confirme digitando o e-mail do administrador.',
      });
    }

    // Apaga a conta do Firebase e o cadastro. Se a conta já
    // não existir, o cadastro sai do mesmo jeito.
    await admin
      .auth()
      .deleteUser(alvo.uid)
      .catch((e: any) => {
        if (e?.code !== 'auth/user-not-found') throw e;
      });
    await db.collection(COLECAO_USUARIOS_ADMIN).doc(alvo.uid).delete();
    invalidarCacheUsuarioAdmin(alvo.uid);
    await registrarAuditoria(
      'REMOCAO_ADMIN',
      `Administrador removido: ${alvo.nome || ''} (${alvo.email})`,
      `papel=${alvo.papel}; permissoes=${alvo.permissoes.join(',')}`,
      ator(req),
    );
    return res.status(200).json({ ok: true, message: 'Administrador removido.' });
  } catch (error) {
    return next(error);
  }
});

export default router;
