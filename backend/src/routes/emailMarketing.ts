// ============================================================
// ✉️ E-mail marketing da Ark — rotas /api/email-marketing
// ============================================================
// Lista só de quem pediu (opt-in com aceite registrado: data,
// origem e texto — a prova que a LGPD pede). Nada de importar
// lead/comprador antigo sem aceite.
//
// Coleções Firestore novas:
// - email_contatos  (id = sha256 do e-mail normalizado)
// - email_campanhas (rascunho → enviando → enviada | erro)
// - email_eventos   (entregue/aberto/clicado/bounce/reclamação
//                    vindos do webhook do Resend)
//
// A newsletter antiga (coleção `newsletter`) é sincronizada
// para email_contatos de forma automática e idempotente nas
// leituras do painel e antes de um envio: quem já estava
// inscrito entra no público "newsletter" com o aceite da
// inscrição original; e-mail inválido fica fora; quem
// descastrou NUNCA é reativado pela sincronização.
//
// Envio: API transacional do Resend em lotes de 50
// (/emails/batch), um e-mail individual por destinatário, com
// link de descadastro próprio e List-Unsubscribe de 1 clique.
// Remetente de marketing em subdomínio separado
// (noticias.arkeucalipto.com.br) para proteger o pedidos@.
//
// Peças puras (token, HTML, Resend, Svix, seeds) em
// lib/emailMarketing.ts — lá estão as envs documentadas.

import { Router, Request, Response, NextFunction } from 'express';
import admin from 'firebase-admin';
import { db } from '../lib/firebase.js';
import { autenticarAdmin, exigirPermissao } from '../middleware/auth.js';
import { publicWriteLimiter } from '../middleware/rateLimit.js';
import { registrarAuditoria } from '../lib/auditoria.js';
import {
  CAMPANHAS_SEED,
  CONTADOR_POR_EVENTO,
  EmailParaEnviar,
  OrigemCaptura,
  Publico,
  StatusContato,
  TEXTO_ACEITE_PADRAO,
  emailValido,
  enviarLoteResend,
  enviarUmResend,
  idContato,
  mensagemErroResend,
  montarEmailCampanha,
  normalizarEmail,
  origemValida,
  publicoValido,
  publicosDaOrigem,
  segredoDescadastro,
  validarTokenDescadastro,
  verificarAssinaturaSvix,
} from '../lib/emailMarketing.js';

const router = Router();

const COL_CONTATOS = 'email_contatos';
const COL_CAMPANHAS = 'email_campanhas';
const COL_EVENTOS = 'email_eventos';
const TAMANHO_LOTE = 50;
const PAUSA_ENTRE_LOTES_MS = 600;

const NOMES_PUBLICOS: Record<Publico, string> = {
  newsletter: 'Newsletter',
  leads: 'Leads com aceite',
  compradores: 'Compradores com aceite',
  todos: 'Todos',
};

function agoraIso(): string {
  return new Date().toISOString();
}

// Timestamp do Firestore, Date ou texto → ISO (ou null).
function paraIso(valor: any): string | null {
  try {
    if (!valor) return null;
    const data = valor?.toDate ? valor.toDate() : new Date(valor);
    return Number.isNaN(data.getTime()) ? null : data.toISOString();
  } catch {
    return null;
  }
}

function textoLimitado(valor: unknown, maximo: number): string {
  return typeof valor === 'string' ? valor.trim().slice(0, maximo) : '';
}

function dormir(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ------------------------------------------------------------
// Sincronização da newsletter antiga → email_contatos
// ------------------------------------------------------------
// Idempotente e automática (leituras do painel e envio), com
// trava de 60s entre sincronizações para não reler a coleção
// a cada clique. POST /sincronizar força na hora.

let ultimaSincronizacao = 0;
let sincronizando: Promise<void> | null = null;

async function sincronizarNewsletter(forcar = false): Promise<void> {
  if (!forcar && Date.now() - ultimaSincronizacao < 60_000) return;
  if (sincronizando) return sincronizando;

  sincronizando = (async () => {
    const snapshot = await db.collection('newsletter').limit(5000).get();
    for (const doc of snapshot.docs) {
      const dados = doc.data() || {};
      const email = normalizarEmail(dados.email);
      if (!emailValido(email)) continue; // o 'nao-e-email' fica fora
      const origem: OrigemCaptura = origemValida(dados.origem) || 'site';
      const ref = db.collection(COL_CONTATOS).doc(idContato(email));
      const existente = await ref.get();
      if (!existente.exists) {
        const inscricaoEm = paraIso(dados.dataInscricao) || agoraIso();
        await ref.set({
          email,
          nome: null,
          origem,
          status: 'ativo' as StatusContato,
          aceite: {
            em: inscricaoEm,
            origem,
            texto: 'Inscrição na newsletter do site',
          },
          publicos: ['newsletter'],
          importadoDe: 'newsletter',
          criadoEm: inscricaoEm,
          atualizadoEm: agoraIso(),
        });
      } else {
        // Já existe: só garante o público newsletter. Status
        // (descadastrado/bounce/reclamação) nunca é revertido.
        const publicos: string[] = Array.isArray(existente.data()?.publicos)
          ? existente.data()!.publicos
          : [];
        if (!publicos.includes('newsletter')) {
          await ref.update({
            publicos: [...publicos, 'newsletter'],
            atualizadoEm: agoraIso(),
          });
        }
      }
    }
    ultimaSincronizacao = Date.now();
  })();

  try {
    await sincronizando;
  } finally {
    sincronizando = null;
  }
}

// Cria ou atualiza um contato a partir de um aceite novo
// (captura pública ou cadastro manual). Quem estava fora
// (descadastrado/bounce/reclamação) só volta porque pediu de
// novo — o aceite novo substitui o antigo como prova atual.
async function registrarAceite(params: {
  email: string;
  nome: string;
  origem: OrigemCaptura;
  textoAceite: string;
  publicos: Publico[];
}): Promise<'criado' | 'reativado' | 'atualizado'> {
  const ref = db.collection(COL_CONTATOS).doc(idContato(params.email));
  const existente = await ref.get();
  const agora = agoraIso();

  if (!existente.exists) {
    await ref.set({
      email: params.email,
      nome: params.nome || null,
      origem: params.origem,
      status: 'ativo' as StatusContato,
      aceite: { em: agora, origem: params.origem, texto: params.textoAceite },
      publicos: params.publicos,
      criadoEm: agora,
      atualizadoEm: agora,
    });
    return 'criado';
  }

  const dados = existente.data() || {};
  const publicosAtuais: string[] = Array.isArray(dados.publicos) ? dados.publicos : [];
  const publicos = Array.from(new Set([...publicosAtuais, ...params.publicos]));
  const estavaFora = dados.status !== 'ativo';

  await ref.update({
    status: 'ativo' as StatusContato,
    publicos,
    atualizadoEm: agora,
    ...(params.nome ? { nome: params.nome } : {}),
    ...(estavaFora
      ? {
          origem: params.origem,
          aceite: { em: agora, origem: params.origem, texto: params.textoAceite },
        }
      : {}),
  });
  return estavaFora ? 'reativado' : 'atualizado';
}

// Contatos que podem receber campanha: ativos, com aceite, e
// (se for o caso) dentro do público escolhido.
async function destinatariosDoPublico(publico: Publico): Promise<any[]> {
  const snapshot = await db
    .collection(COL_CONTATOS)
    .where('status', '==', 'ativo')
    .limit(5000)
    .get();
  return snapshot.docs
    .map((doc) => ({ id: doc.id, ...(doc.data() as any) }))
    .filter((contato) => contato.aceite?.em)
    .filter(
      (contato) =>
        publico === 'todos' ||
        (Array.isArray(contato.publicos) && contato.publicos.includes(publico)),
    );
}

function formatarContato(id: string, dados: any) {
  return {
    id,
    email: dados.email || '',
    nome: dados.nome || null,
    origem: dados.origem || 'site',
    status: dados.status || 'ativo',
    aceiteEm: paraIso(dados.aceite?.em),
    publicos: Array.isArray(dados.publicos) ? dados.publicos : [],
  };
}

function metricasZeradas() {
  return { entregues: 0, aberturas: 0, cliques: 0, bounces: 0, reclamacoes: 0 };
}

function formatarCampanha(id: string, dados: any) {
  const metricas = dados.metricas || {};
  return {
    id,
    assunto: dados.assunto || '',
    previa: dados.previa || '',
    corpo: dados.corpo || '',
    botaoTexto: dados.botaoTexto || '',
    botaoUrl: dados.botaoUrl || '',
    publico: dados.publico || 'todos',
    status: dados.status || 'rascunho',
    criadaEm: paraIso(dados.criadaEm),
    enviadaEm: paraIso(dados.enviadaEm),
    totalDestinatarios: Number(dados.totalDestinatarios || 0),
    metricas: {
      entregues: Number(metricas.entregues || 0),
      aberturas: Number(metricas.aberturas || 0),
      cliques: Number(metricas.cliques || 0),
      bounces: Number(metricas.bounces || 0),
      reclamacoes: Number(metricas.reclamacoes || 0),
    },
  };
}

// Valida os campos editáveis de uma campanha. Devolve os
// campos limpos ou uma mensagem de erro para o painel.
function validarCamposCampanha(
  corpoReq: any,
  parcial: boolean,
): { campos?: Record<string, any>; erro?: string } {
  const campos: Record<string, any> = {};

  if (!parcial || corpoReq.assunto !== undefined) {
    campos.assunto = textoLimitado(corpoReq.assunto, 200);
    if (!campos.assunto) return { erro: 'Informe o assunto da campanha.' };
  }
  if (!parcial || corpoReq.corpo !== undefined) {
    campos.corpo =
      typeof corpoReq.corpo === 'string' ? corpoReq.corpo.trim().slice(0, 20000) : '';
    if (!campos.corpo) return { erro: 'Escreva o texto da campanha.' };
  }
  if (corpoReq.previa !== undefined) campos.previa = textoLimitado(corpoReq.previa, 200);
  else if (!parcial) campos.previa = '';
  if (corpoReq.botaoTexto !== undefined)
    campos.botaoTexto = textoLimitado(corpoReq.botaoTexto, 80);
  else if (!parcial) campos.botaoTexto = '';
  if (corpoReq.botaoUrl !== undefined) {
    campos.botaoUrl = textoLimitado(corpoReq.botaoUrl, 2000);
    if (campos.botaoUrl) {
      try {
        const url = new URL(campos.botaoUrl);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error();
      } catch {
        return { erro: 'O link do botão precisa ser um endereço válido (https://...).' };
      }
    }
  } else if (!parcial) campos.botaoUrl = '';
  if (corpoReq.publico !== undefined) {
    const publico = publicoValido(corpoReq.publico);
    if (!publico) return { erro: 'Público inválido.' };
    campos.publico = publico;
  } else if (!parcial) campos.publico = 'todos';

  return { campos };
}

// Pré-condições de qualquer envio (teste ou campanha). Erro
// claro para o painel em vez de falha silenciosa.
function problemaParaEnviar(): string | null {
  if (!process.env.RESEND_API_KEY) {
    return 'Envio não configurado: falta a variável RESEND_API_KEY no Render.';
  }
  if (!segredoDescadastro()) {
    return (
      'Envio não configurado: falta a variável EMAIL_UNSUBSCRIBE_SECRET no Render ' +
      '(segredo do link de descadastro, mínimo de 16 caracteres). ' +
      'Sem ela nenhum e-mail de campanha sai — é a garantia do descadastro em 1 clique.'
    );
  }
  return null;
}

// ============================================================
// PÚBLICO — captura (site) e descadastro
// ============================================================

// POST /api/email-marketing/captura
// { email, origem, aceite: true, textoAceite, nome? }
// Sem aceite explícito não entra na lista (400).
router.post(
  '/captura',
  publicWriteLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, origem, aceite, textoAceite, nome } = req.body || {};
      const emailLimpo = normalizarEmail(email);
      if (!emailValido(emailLimpo)) {
        return res.status(400).json({ error: 'Informe um e-mail válido.' });
      }
      if (aceite !== true) {
        return res
          .status(400)
          .json({ error: 'Para entrar na lista é preciso aceitar receber os e-mails.' });
      }
      const origemLimpa = origemValida(origem);
      if (!origemLimpa) {
        return res.status(400).json({ error: 'Origem inválida.' });
      }

      const resultado = await registrarAceite({
        email: emailLimpo,
        nome: textoLimitado(nome, 120),
        origem: origemLimpa,
        textoAceite: textoLimitado(textoAceite, 500) || TEXTO_ACEITE_PADRAO,
        publicos: publicosDaOrigem(origemLimpa),
      });

      if (resultado === 'atualizado') {
        return res
          .status(200)
          .json({ message: 'Este e-mail já está na lista da Ark. Obrigado!' });
      }
      return res.status(201).json({ message: 'Inscrição realizada com sucesso!' });
    } catch (error) {
      next(error);
    }
  },
);

// GET/POST /api/email-marketing/descadastrar?token=...
// GET é o clique no rodapé (responde página simples para o
// navegador, JSON para quem pede JSON). POST é o 1 clique do
// Gmail/Yahoo (List-Unsubscribe-Post) ou { token } no corpo.
// Token inválido: 400 genérico, sem dizer o motivo.
async function descadastrar(req: Request, res: Response) {
  const token =
    (typeof req.query.token === 'string' && req.query.token) ||
    (typeof req.body?.token === 'string' && req.body.token) ||
    '';
  const email = validarTokenDescadastro(token, segredoDescadastro());
  if (!email) {
    if (!segredoDescadastro()) {
      console.error(
        '✉️ Descadastro chamado sem EMAIL_UNSUBSCRIBE_SECRET configurada no Render.',
      );
    }
    return res.status(400).json({ error: 'Link de descadastro inválido.' });
  }

  const ref = db.collection(COL_CONTATOS).doc(idContato(email));
  const existente = await ref.get();
  if (existente.exists && existente.data()?.status !== 'descadastrado') {
    await ref.update({
      status: 'descadastrado' as StatusContato,
      descadastradoEm: agoraIso(),
      atualizadoEm: agoraIso(),
    });
  }
  // Token válido para e-mail fora da lista também responde ok:
  // a pessoa saiu (ou já estava fora) e nada é revelado.

  const querHtml =
    req.method === 'GET' && String(req.headers.accept || '').includes('text/html');
  if (querHtml) {
    return res
      .status(200)
      .type('html')
      .send(
        '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">' +
          '<meta name="viewport" content="width=device-width, initial-scale=1">' +
          '<title>Descadastro — Ark Eucalipto</title></head>' +
          '<body style="margin:0;font-family:Arial,Helvetica,sans-serif;background:#fafaf9;color:#292524;">' +
          '<div style="max-width:480px;margin:48px auto;padding:32px 24px;background:#ffffff;border:1px solid #e7e5e4;border-radius:12px;text-align:center;">' +
          '<div style="font-size:20px;font-weight:bold;color:#14532d;">Ark Eucalipto</div>' +
          '<h1 style="font-size:18px;margin:16px 0 8px;">Você saiu da lista.</h1>' +
          '<p style="font-size:14px;color:#57534e;margin:0;">Não vamos mais enviar e-mails de campanha para este endereço. ' +
          'Se foi engano, é só se inscrever de novo no site.</p>' +
          '<p style="margin:20px 0 0;"><a href="https://www.arkeucalipto.com.br" style="color:#14532d;font-weight:bold;">Voltar para o site</a></p>' +
          '</div></body></html>',
      );
  }
  return res.status(200).json({ ok: true });
}

router.get('/descadastrar', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await descadastrar(req, res);
  } catch (error) {
    next(error);
  }
});

// Sem publicWriteLimiter: o POST de 1 clique vem do provedor
// de e-mail (Gmail/Yahoo), não da pessoa — limitar por IP
// poderia bloquear descadastros legítimos em massa.
router.post('/descadastrar', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await descadastrar(req, res);
  } catch (error) {
    next(error);
  }
});

// ============================================================
// PÚBLICO — webhook do Resend (entregue/aberto/clicado/...)
// ============================================================
// Assinatura Svix validada com RESEND_WEBHOOK_SECRET. Sem o
// segredo configurado, aceita e registra aviso (documentado:
// configurar antes da primeira campanha). Depois de validar,
// responde 200 sempre — erro interno aqui nunca vira retry
// infinito do Resend. O corpo bruto é capturado no server.ts
// (verify do express.json) porque a assinatura é sobre ele.

let avisouWebhookSemSegredo = false;

router.post('/webhook/resend', async (req: Request, res: Response) => {
  try {
    const segredo = process.env.RESEND_WEBHOOK_SECRET;
    const corpoBruto: Buffer =
      (req as any).rawBody && Buffer.isBuffer((req as any).rawBody)
        ? (req as any).rawBody
        : Buffer.from(JSON.stringify(req.body || {}), 'utf8');

    if (segredo) {
      const valida = verificarAssinaturaSvix(
        corpoBruto,
        {
          id: req.headers['svix-id'] as string | undefined,
          timestamp: req.headers['svix-timestamp'] as string | undefined,
          assinatura: req.headers['svix-signature'] as string | undefined,
        },
        segredo,
      );
      if (!valida) {
        console.warn('✉️ Webhook do Resend com assinatura inválida — recusado.');
        return res.status(400).json({ error: 'Assinatura inválida.' });
      }
    } else if (!avisouWebhookSemSegredo) {
      avisouWebhookSemSegredo = true;
      console.warn(
        '⚠️ RESEND_WEBHOOK_SECRET não configurada: webhook do Resend aceito SEM ' +
          'validação de assinatura. Configure a variável no Render.',
      );
    }

    const evento = req.body || {};
    const tipo = String(evento.type || '');
    const dados = evento.data || {};
    const contador = CONTADOR_POR_EVENTO[tipo];
    if (!contador && tipo !== 'email.sent') {
      return res.status(200).json({ ok: true }); // evento que não acompanhamos
    }

    // Tags voltam como objeto { campanhaId: '...' } no webhook;
    // aceita também o formato lista [{name, value}] por segurança.
    let campanhaId: string | null = null;
    if (dados.tags && typeof dados.tags === 'object' && !Array.isArray(dados.tags)) {
      campanhaId = dados.tags.campanhaId ? String(dados.tags.campanhaId) : null;
    } else if (Array.isArray(dados.tags)) {
      const tag = dados.tags.find((t: any) => t?.name === 'campanhaId');
      campanhaId = tag?.value ? String(tag.value) : null;
    }

    const destinatarios: string[] = (Array.isArray(dados.to) ? dados.to : [dados.to])
      .map((valor: any) => normalizarEmail(valor))
      .filter(Boolean);
    const email = destinatarios[0] || null;

    // Idempotência: o Svix reenvia em caso de timeout; o id da
    // entrega vira o id do documento e o contador só anda uma vez.
    const svixId = req.headers['svix-id'] as string | undefined;
    const registro = {
      tipo,
      email,
      campanhaId,
      emailId: dados.email_id ? String(dados.email_id) : null,
      link: dados.click?.link ? String(dados.click.link).slice(0, 500) : null,
      bounceTipo: dados.bounce?.type ? String(dados.bounce.type).slice(0, 100) : null,
      recebidoEm: agoraIso(),
    };
    let jaRegistrado = false;
    if (svixId) {
      try {
        await db.collection(COL_EVENTOS).doc(String(svixId).slice(0, 200)).create(registro);
      } catch {
        jaRegistrado = true; // já existia: entrega repetida
      }
    } else {
      await db.collection(COL_EVENTOS).add(registro);
    }
    if (jaRegistrado) return res.status(200).json({ ok: true });

    if (campanhaId && contador) {
      const refCampanha = db.collection(COL_CAMPANHAS).doc(campanhaId);
      const campanha = await refCampanha.get();
      if (campanha.exists) {
        await refCampanha.update({
          [`metricas.${contador}`]: admin.firestore.FieldValue.increment(1),
        });
      }
    }

    // Bounce e reclamação tiram o contato da lista na hora.
    // Reclamação é o status mais forte: bounce depois dela não
    // "rebaixa" o registro.
    if (email && (tipo === 'email.bounced' || tipo === 'email.complained')) {
      const refContato = db.collection(COL_CONTATOS).doc(idContato(email));
      const contato = await refContato.get();
      if (contato.exists && contato.data()?.status !== 'reclamacao') {
        await refContato.update({
          status: (tipo === 'email.complained'
            ? 'reclamacao'
            : 'bounce') as StatusContato,
          atualizadoEm: agoraIso(),
        });
      }
    }

    return res.status(200).json({ ok: true });
  } catch (error: any) {
    // Nunca quebra: depois da validação, 200 sempre.
    console.error('✉️ Erro ao processar webhook do Resend:', error?.message || error);
    return res.status(200).json({ ok: true });
  }
});

// ============================================================
// ADMIN — públicos e contatos
// ============================================================

// POST /api/email-marketing/sincronizar (admin)
// Força a importação da newsletter antiga agora. Normalmente
// nem precisa: ela roda sozinha nas leituras abaixo.
router.post(
  '/sincronizar',
  autenticarAdmin,
  exigirPermissao('leads_campanhas'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await sincronizarNewsletter(true);
      return res.status(200).json({ ok: true, message: 'Lista sincronizada.' });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/email-marketing/publicos (admin)
// Conta só ativos com aceite registrado.
router.get(
  '/publicos',
  autenticarAdmin,
  exigirPermissao('leads_campanhas'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await sincronizarNewsletter();
      const ativos = await destinatariosDoPublico('todos');
      const contar = (publico: Publico) =>
        publico === 'todos'
          ? ativos.length
          : ativos.filter(
              (contato) =>
                Array.isArray(contato.publicos) && contato.publicos.includes(publico),
            ).length;
      return res.status(200).json({
        publicos: (Object.keys(NOMES_PUBLICOS) as Publico[]).map((id) => ({
          id,
          nome: NOMES_PUBLICOS[id],
          total: contar(id),
        })),
      });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/email-marketing/contatos?publico=todos (admin)
router.get(
  '/contatos',
  autenticarAdmin,
  exigirPermissao('leads_campanhas'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await sincronizarNewsletter();
      const publico = publicoValido(req.query.publico) || 'todos';
      const snapshot = await db
        .collection(COL_CONTATOS)
        .orderBy('criadoEm', 'desc')
        .limit(1000)
        .get();
      const contatos = snapshot.docs
        .map((doc) => formatarContato(doc.id, doc.data()))
        .filter(
          (contato) => publico === 'todos' || contato.publicos.includes(publico),
        );
      return res.status(200).json(contatos);
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/email-marketing/contatos (admin)
// Cadastro manual (ex.: cliente disse "sim" no WhatsApp).
// aceiteConfirmado precisa ser true — é o registro de que a
// pessoa pediu. publicos opcional sobrescreve o da origem.
router.post(
  '/contatos',
  autenticarAdmin,
  exigirPermissao('leads_campanhas'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, nome, origem, aceiteConfirmado, publicos } = req.body || {};
      const emailLimpo = normalizarEmail(email);
      if (!emailValido(emailLimpo)) {
        return res.status(400).json({ error: 'Informe um e-mail válido.' });
      }
      if (aceiteConfirmado !== true) {
        return res.status(400).json({
          error: 'Só cadastre quem confirmou que quer receber os e-mails da Ark.',
        });
      }
      const origemLimpa = origemValida(origem) || 'whatsapp-manual';
      let publicosLimpos = publicosDaOrigem(origemLimpa);
      if (Array.isArray(publicos)) {
        const validos = publicos
          .map((valor: any) => publicoValido(valor))
          .filter((valor): valor is Publico => Boolean(valor) && valor !== 'todos');
        if (validos.length) publicosLimpos = Array.from(new Set(validos));
      }

      const resultado = await registrarAceite({
        email: emailLimpo,
        nome: textoLimitado(nome, 120),
        origem: origemLimpa,
        textoAceite: 'Aceite confirmado manualmente no painel (ex.: cliente pediu no WhatsApp).',
        publicos: publicosLimpos,
      });

      const doc = await db.collection(COL_CONTATOS).doc(idContato(emailLimpo)).get();
      return res
        .status(resultado === 'criado' ? 201 : 200)
        .json(formatarContato(doc.id, doc.data() || {}));
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/email-marketing/contatos/:id (admin)
// Apaga o contato (LGPD). Apaga também da newsletter antiga,
// senão a sincronização traria a pessoa de volta.
router.delete(
  '/contatos/:id',
  autenticarAdmin,
  exigirPermissao('leads_campanhas'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id || '').trim();
      const ref = db.collection(COL_CONTATOS).doc(id);
      const existente = await ref.get();
      if (!existente.exists) {
        return res.status(404).json({ error: 'Contato não encontrado.' });
      }
      const email = normalizarEmail(existente.data()?.email);
      await ref.delete();
      if (email) {
        const antigos = await db
          .collection('newsletter')
          .where('email', '==', email)
          .get();
        for (const doc of antigos.docs) await doc.ref.delete();
      }
      await registrarAuditoria(
        'EXCLUSAO_CONTATO_EMAIL',
        `Contato de e-mail apagado: ${email || id}`,
        null,
        req.usuario,
      );
      return res.status(200).json({ ok: true });
    } catch (error) {
      next(error);
    }
  },
);

// ============================================================
// ADMIN — campanhas (CRUD, seed, teste, envio)
// ============================================================

// POST /api/email-marketing/campanhas/seed (admin)
// Cria as 3 campanhas do plano como rascunho, se ainda não
// existirem (chave seedChave). Não envia nada.
router.post(
  '/campanhas/seed',
  autenticarAdmin,
  exigirPermissao('leads_campanhas'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      let criadas = 0;
      const campanhas: any[] = [];
      for (const seed of CAMPANHAS_SEED) {
        const existentes = await db
          .collection(COL_CAMPANHAS)
          .where('seedChave', '==', seed.seedChave)
          .limit(1)
          .get();
        if (!existentes.empty) {
          const doc = existentes.docs[0];
          campanhas.push(formatarCampanha(doc.id, doc.data()));
          continue;
        }
        const { seedChave, ...dados } = seed;
        const ref = await db.collection(COL_CAMPANHAS).add({
          ...dados,
          seedChave,
          status: 'rascunho',
          criadaEm: agoraIso(),
          enviadaEm: null,
          totalDestinatarios: 0,
          metricas: metricasZeradas(),
        });
        criadas += 1;
        const doc = await ref.get();
        campanhas.push(formatarCampanha(doc.id, doc.data() || {}));
      }
      return res.status(200).json({
        message:
          criadas > 0
            ? `${criadas} campanha(s) criada(s) como rascunho para revisão.`
            : 'As campanhas iniciais já existem.',
        criadas,
        campanhas,
      });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/email-marketing/campanhas (admin)
router.get(
  '/campanhas',
  autenticarAdmin,
  exigirPermissao('leads_campanhas'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const snapshot = await db
        .collection(COL_CAMPANHAS)
        .orderBy('criadaEm', 'desc')
        .limit(200)
        .get();
      return res
        .status(200)
        .json(snapshot.docs.map((doc) => formatarCampanha(doc.id, doc.data())));
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/email-marketing/campanhas (admin) — cria rascunho
router.post(
  '/campanhas',
  autenticarAdmin,
  exigirPermissao('leads_campanhas'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { campos, erro } = validarCamposCampanha(req.body || {}, false);
      if (erro || !campos) return res.status(400).json({ error: erro });
      const ref = await db.collection(COL_CAMPANHAS).add({
        ...campos,
        status: 'rascunho',
        criadaEm: agoraIso(),
        enviadaEm: null,
        totalDestinatarios: 0,
        metricas: metricasZeradas(),
      });
      const doc = await ref.get();
      return res.status(201).json(formatarCampanha(doc.id, doc.data() || {}));
    } catch (error) {
      next(error);
    }
  },
);

// PUT /api/email-marketing/campanhas/:id (admin) — edita rascunho
router.put(
  '/campanhas/:id',
  autenticarAdmin,
  exigirPermissao('leads_campanhas'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ref = db.collection(COL_CAMPANHAS).doc(String(req.params.id || ''));
      const existente = await ref.get();
      if (!existente.exists) {
        return res.status(404).json({ error: 'Campanha não encontrada.' });
      }
      if (existente.data()?.status !== 'rascunho') {
        return res.status(409).json({
          error: 'Só campanha em rascunho pode ser editada. Duplique o texto em uma nova campanha.',
        });
      }
      const { campos, erro } = validarCamposCampanha(req.body || {}, true);
      if (erro || !campos) return res.status(400).json({ error: erro });
      await ref.update({ ...campos, atualizadaEm: agoraIso() });
      const doc = await ref.get();
      return res.status(200).json(formatarCampanha(doc.id, doc.data() || {}));
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/email-marketing/campanhas/:id (admin) — apaga rascunho
router.delete(
  '/campanhas/:id',
  autenticarAdmin,
  exigirPermissao('leads_campanhas'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ref = db.collection(COL_CAMPANHAS).doc(String(req.params.id || ''));
      const existente = await ref.get();
      if (!existente.exists) {
        return res.status(404).json({ error: 'Campanha não encontrada.' });
      }
      if (existente.data()?.status !== 'rascunho') {
        return res
          .status(409)
          .json({ error: 'Só campanha em rascunho pode ser apagada (histórico de envio fica).' });
      }
      await ref.delete();
      return res.status(200).json({ ok: true });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/email-marketing/campanhas/:id/teste (admin) { email }
// Um e-mail de teste, assunto com [TESTE]. Não muda o status
// da campanha nem conta como envio.
router.post(
  '/campanhas/:id/teste',
  autenticarAdmin,
  exigirPermissao('leads_campanhas'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const emailTeste = normalizarEmail(req.body?.email);
      if (!emailValido(emailTeste)) {
        return res.status(400).json({ error: 'Informe um e-mail válido para o teste.' });
      }
      const problema = problemaParaEnviar();
      if (problema) return res.status(503).json({ error: problema });

      const ref = db.collection(COL_CAMPANHAS).doc(String(req.params.id || ''));
      const existente = await ref.get();
      if (!existente.exists) {
        return res.status(404).json({ error: 'Campanha não encontrada.' });
      }
      const campanha = formatarCampanha(existente.id, existente.data() || {});
      const segredo = segredoDescadastro()!;
      const montado = montarEmailCampanha(campanha, emailTeste, segredo, { teste: true });
      const resultado = await enviarUmResend(
        {
          para: emailTeste,
          assunto: montado.assunto,
          html: montado.html,
          texto: montado.texto,
          urlDescadastro: montado.urlDescadastro,
          campanhaId: campanha.id,
          teste: true,
        },
        process.env.RESEND_API_KEY!,
      );
      if (!resultado.ok) {
        console.error(
          `✉️ Teste da campanha ${campanha.id}: Resend ${resultado.status}: ${resultado.detalhe}`,
        );
        return res
          .status(502)
          .json({ error: mensagemErroResend(resultado.status, resultado.detalhe) });
      }
      return res
        .status(200)
        .json({ ok: true, message: `E-mail de teste enviado para ${emailTeste}.` });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/email-marketing/campanhas/:id/enviar (admin)
// { confirmacao: true } — envia para o público da campanha.
// Campanha já enviada (ou enviando) responde 409: nunca sai
// duas vezes. Se falhar no meio, status vira 'erro' e uma nova
// tentativa pula quem já recebeu (destinatariosEnviados).
router.post(
  '/campanhas/:id/enviar',
  autenticarAdmin,
  exigirPermissao('leads_campanhas'),
  async (req: Request, res: Response, next: NextFunction) => {
    const ref = db.collection(COL_CAMPANHAS).doc(String(req.params.id || ''));
    let assumiuEnvio = false;
    try {
      if (req.body?.confirmacao !== true) {
        return res
          .status(400)
          .json({ error: 'Confirme o envio para a campanha sair.' });
      }
      const problema = problemaParaEnviar();
      if (problema) return res.status(503).json({ error: problema });

      const existente = await ref.get();
      if (!existente.exists) {
        return res.status(404).json({ error: 'Campanha não encontrada.' });
      }
      const dados = existente.data() || {};
      if (dados.status === 'enviada' || dados.status === 'enviando') {
        return res.status(409).json({
          error:
            dados.status === 'enviada'
              ? 'Esta campanha já foi enviada.'
              : 'Esta campanha já está sendo enviada.',
        });
      }
      const campanha = formatarCampanha(existente.id, dados);
      const publico = publicoValido(campanha.publico) || 'todos';

      // Garante a newsletter antiga na lista antes de contar.
      await sincronizarNewsletter(true);
      const destinatarios = await destinatariosDoPublico(publico);
      const jaReceberam = new Set<string>(
        Array.isArray(dados.destinatariosEnviados) ? dados.destinatariosEnviados : [],
      );
      const pendentes = destinatarios.filter(
        (contato) => !jaReceberam.has(normalizarEmail(contato.email)),
      );
      if (!destinatarios.length) {
        return res.status(400).json({
          error: `Nenhum contato ativo com aceite no público "${NOMES_PUBLICOS[publico]}". Nada foi enviado.`,
        });
      }

      // Assume o envio em transação: dois cliques ao mesmo
      // tempo, só um passa (o outro recebe 409).
      await db.runTransaction(async (transacao) => {
        const atual = await transacao.get(ref);
        const statusAtual = atual.data()?.status;
        if (statusAtual === 'enviada' || statusAtual === 'enviando') {
          throw new Error('CAMPANHA_OCUPADA');
        }
        transacao.update(ref, {
          status: 'enviando',
          totalDestinatarios: destinatarios.length,
          ultimoErroEnvio: null,
        });
      });
      assumiuEnvio = true;

      const segredo = segredoDescadastro()!;
      const apiKey = process.env.RESEND_API_KEY!;
      const enviadosAgora: string[] = [];
      let falhas = 0;
      let ultimoErro = '';

      for (let i = 0; i < pendentes.length; i += TAMANHO_LOTE) {
        const lote = pendentes.slice(i, i + TAMANHO_LOTE);
        const emails: EmailParaEnviar[] = lote.map((contato) => {
          const email = normalizarEmail(contato.email);
          const montado = montarEmailCampanha(campanha, email, segredo);
          return {
            para: email,
            assunto: montado.assunto,
            html: montado.html,
            texto: montado.texto,
            urlDescadastro: montado.urlDescadastro,
            campanhaId: campanha.id,
          };
        });

        const resultado = await enviarLoteResend(emails, apiKey);
        if (resultado.ok) {
          enviadosAgora.push(...emails.map((email) => email.para));
        } else if (resultado.status === 401 || resultado.status === 403) {
          // Chave ou domínio: insistir nos próximos lotes só
          // repete o mesmo erro. Para aqui e mostra o motivo.
          falhas += pendentes.length - enviadosAgora.length;
          ultimoErro = mensagemErroResend(resultado.status, resultado.detalhe);
          console.error(
            `✉️ Campanha ${campanha.id}: Resend ${resultado.status}: ${resultado.detalhe}`,
          );
          break;
        } else {
          // Falha do lote (ex.: um endereço recusado): tenta um
          // a um para não punir os outros 49 do lote.
          console.warn(
            `✉️ Campanha ${campanha.id}: lote recusado (${resultado.status}: ${resultado.detalhe}); tentando individual.`,
          );
          for (const email of emails) {
            const individual = await enviarUmResend(email, apiKey);
            if (individual.ok) {
              enviadosAgora.push(email.para);
            } else {
              falhas += 1;
              ultimoErro = mensagemErroResend(individual.status, individual.detalhe);
              console.error(
                `✉️ Campanha ${campanha.id}: falha para ${email.para}: ${individual.status}: ${individual.detalhe}`,
              );
            }
            await dormir(120);
          }
        }

        // Registra o progresso: se o servidor cair no meio, a
        // nova tentativa não reenvia para quem já recebeu.
        await ref.update({
          destinatariosEnviados: Array.from(
            new Set([...jaReceberam, ...enviadosAgora]),
          ),
        });
        if (i + TAMANHO_LOTE < pendentes.length) await dormir(PAUSA_ENTRE_LOTES_MS);
      }

      const totalEnviados = jaReceberam.size + enviadosAgora.length;
      const completa = falhas === 0;
      await ref.update({
        status: completa ? 'enviada' : 'erro',
        enviadaEm: completa ? agoraIso() : dados.enviadaEm || null,
        totalDestinatarios: destinatarios.length,
        destinatariosEnviados: Array.from(new Set([...jaReceberam, ...enviadosAgora])),
        ultimoErroEnvio: completa ? null : ultimoErro || 'Falha parcial no envio.',
      });

      await registrarAuditoria(
        'ENVIO_CAMPANHA_EMAIL',
        `Campanha de e-mail "${campanha.assunto}" (${NOMES_PUBLICOS[publico]}): ` +
          `${totalEnviados} enviado(s), ${falhas} falha(s)`,
        completa ? null : ultimoErro || null,
        req.usuario,
      );

      if (!completa && totalEnviados === 0) {
        return res.status(502).json({
          error: ultimoErro || 'Nenhum e-mail saiu. Confira a configuração e tente de novo.',
          totalDestinatarios: destinatarios.length,
          enviados: 0,
          falhas,
        });
      }
      return res.status(200).json({
        ok: completa,
        message: completa
          ? `Campanha enviada para ${totalEnviados} contato(s).`
          : `Campanha enviada para ${totalEnviados} contato(s), com ${falhas} falha(s). ` +
            'Você pode tentar de novo: quem já recebeu não recebe outra vez.',
        totalDestinatarios: destinatarios.length,
        enviados: totalEnviados,
        falhas,
      });
    } catch (error: any) {
      if (error?.message === 'CAMPANHA_OCUPADA') {
        return res.status(409).json({ error: 'Esta campanha já está sendo enviada.' });
      }
      if (assumiuEnvio) {
        // Não deixa a campanha presa em "enviando" para sempre.
        await ref
          .update({
            status: 'erro',
            ultimoErroEnvio: `Erro interno no envio: ${error?.message || error}`,
          })
          .catch(() => undefined);
      }
      next(error);
    }
  },
);

export default router;
