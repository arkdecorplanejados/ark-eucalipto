// ============================================================
// ✉️ E-mail marketing da Ark — peças puras (sem Firestore)
// ============================================================
// Campanhas para quem pediu (opt-in com aceite registrado).
// Este arquivo concentra o que NÃO depende do banco: validação,
// token de descadastro (HMAC), montagem do e-mail (HTML/texto),
// chamada à API do Resend, verificação da assinatura do webhook
// (Svix) e os textos das 3 campanhas iniciais do plano.
// As rotas e o Firestore vivem em routes/emailMarketing.ts.
//
// VARIÁVEIS DE AMBIENTE (Render):
// - RESEND_API_KEY ......... já existe (confirmação de pedido).
// - EMAIL_MARKETING_FROM ... remetente das campanhas. Padrão:
//   'Ark Eucalipto <ark@noticias.arkeucalipto.com.br>' — o
//   subdomínio noticias. precisa estar verificado no Resend
//   (SPF/DKIM), senão o Resend recusa e o painel mostra o erro.
//   O pedidos@ (domínio principal) não é afetado.
// - EMAIL_UNSUBSCRIBE_SECRET  segredo do token de descadastro
//   (HMAC-SHA256). OBRIGATÓRIO para testar/enviar campanha:
//   sem ele o envio responde 503 pedindo a configuração.
//   Gere um valor longo e aleatório e não troque depois de
//   enviar (tokens antigos param de validar).
// - RESEND_WEBHOOK_SECRET .. segredo do webhook do Resend
//   (formato whsec_...). Sem ele o webhook aceita os eventos
//   mas registra aviso no log (não recomendado em produção).
// - EMAIL_UNSUBSCRIBE_URL_BASE (opcional) base pública do link
//   de descadastro. Padrão: o backend no Render, que responde
//   a página "Você saiu da lista" e o POST de 1 clique.

import { createHash, createHmac, timingSafeEqual } from 'crypto';

export const ORIGENS_CAPTURA = [
  'rodape',
  'popup',
  'guia',
  'calculadora',
  'checkout',
  'whatsapp-manual',
  'site',
] as const;
export type OrigemCaptura = (typeof ORIGENS_CAPTURA)[number];

export const PUBLICOS = ['newsletter', 'leads', 'compradores', 'todos'] as const;
export type Publico = (typeof PUBLICOS)[number];

export type StatusContato = 'ativo' | 'descadastrado' | 'bounce' | 'reclamacao';
export type StatusCampanha = 'rascunho' | 'enviando' | 'enviada' | 'erro';

export const TEXTO_ACEITE_PADRAO =
  'Receba a tabela de bitolas e preços e dicas de cerca da Ark Eucalipto por e-mail. ' +
  'Sem spam: no máximo 2 e-mails por mês, e você cancela quando quiser com 1 clique.';

export const REMETENTE_MARKETING_PADRAO =
  'Ark Eucalipto <ark@noticias.arkeucalipto.com.br>';
export const RESPOSTA_PARA = 'arkeucalipto@gmail.com';
const SITE_URL = 'https://www.arkeucalipto.com.br';
const WHATSAPP_NUMERO = '5577998060448';
const WHATSAPP_EXIBICAO = '(77) 99806-0448';

// Mesmo formato já usado no restante do backend (newsletter e
// e-mail do comprador). Não é validação perfeita de RFC, mas é
// a regra da casa e barra o "nao-e-email" da auditoria.
const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizarEmail(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim().toLowerCase().slice(0, 254) : '';
}

export function emailValido(email: string): boolean {
  return REGEX_EMAIL.test(email);
}

// ID do documento do contato: sha256 do e-mail normalizado.
// Determinístico (captura repetida cai no mesmo documento) e
// não expõe o e-mail como ID.
export function idContato(email: string): string {
  return createHash('sha256').update(normalizarEmail(email)).digest('hex');
}

// Para quais públicos cada origem entra. Quem se inscreve pelo
// conteúdo (guia/calculadora) também é lead com aceite; quem
// aceita no checkout é comprador; WhatsApp manual é lead.
export function publicosDaOrigem(origem: OrigemCaptura): Publico[] {
  switch (origem) {
    case 'guia':
    case 'calculadora':
      return ['newsletter', 'leads'];
    case 'checkout':
      return ['compradores'];
    case 'whatsapp-manual':
      return ['leads'];
    default:
      return ['newsletter'];
  }
}

export function origemValida(valor: unknown): OrigemCaptura | null {
  return typeof valor === 'string' &&
    (ORIGENS_CAPTURA as readonly string[]).includes(valor)
    ? (valor as OrigemCaptura)
    : null;
}

export function publicoValido(valor: unknown): Publico | null {
  return typeof valor === 'string' &&
    (PUBLICOS as readonly string[]).includes(valor)
    ? (valor as Publico)
    : null;
}

// ------------------------------------------------------------
// Token de descadastro (HMAC-SHA256)
// ------------------------------------------------------------
// Formato: base64url(email) + '.' + base64url(HMAC(segredo,
// 'descadastrar:' + email)). Sem expiração: o link de um e-mail
// antigo precisa continuar funcionando. Quem tem o token só
// consegue descadastrar aquele e-mail — nada mais.

export function segredoDescadastro(): string | null {
  const segredo = process.env.EMAIL_UNSUBSCRIBE_SECRET;
  if (segredo && segredo.trim().length >= 16) return segredo;
  // Reserva: deriva da chave do Resend já configurada, para o
  // descadastro funcionar sem variável nova. Trocar a chave do
  // Resend invalida links antigos; definir EMAIL_UNSUBSCRIBE_SECRET
  // no Render quando quiser um segredo dedicado e estável.
  const chave = process.env.RESEND_API_KEY;
  return chave && chave.trim().length >= 16 ? `descadastro:${chave}` : null;
}

function assinar(email: string, segredo: string): Buffer {
  return createHmac('sha256', segredo).update(`descadastrar:${email}`).digest();
}

export function gerarTokenDescadastro(email: string, segredo: string): string {
  const normalizado = normalizarEmail(email);
  const parteEmail = Buffer.from(normalizado, 'utf8').toString('base64url');
  const parteAssinatura = assinar(normalizado, segredo).toString('base64url');
  return `${parteEmail}.${parteAssinatura}`;
}

// Devolve o e-mail do token se a assinatura confere; senão null.
// Comparação em tempo constante para não vazar a assinatura.
export function validarTokenDescadastro(
  token: unknown,
  segredo: string | null,
): string | null {
  if (!segredo || typeof token !== 'string') return null;
  const partes = token.trim().split('.');
  if (partes.length !== 2 || !partes[0] || !partes[1]) return null;
  let email: string;
  let assinaturaRecebida: Buffer;
  try {
    email = Buffer.from(partes[0], 'base64url').toString('utf8');
    assinaturaRecebida = Buffer.from(partes[1], 'base64url');
  } catch {
    return null;
  }
  if (!emailValido(email) || email !== normalizarEmail(email)) return null;
  const esperada = assinar(email, segredo);
  if (assinaturaRecebida.length !== esperada.length) return null;
  return timingSafeEqual(assinaturaRecebida, esperada) ? email : null;
}

// URL pública de descadastro daquele destinatário. Por padrão
// aponta para o próprio backend (GET mostra a página simples,
// POST aceita o 1 clique do Gmail/Yahoo). Se um dia o site
// tiver a página /descadastrar, basta apontar a env para ela —
// desde que ela também aceite o POST de 1 clique.
export function urlDescadastro(email: string, segredo: string): string {
  const base = (
    process.env.EMAIL_UNSUBSCRIBE_URL_BASE ||
    'https://ark-eucalipto-backend.onrender.com/api/email-marketing/descadastrar'
  ).replace(/\/+$/, '');
  return `${base}?token=${encodeURIComponent(gerarTokenDescadastro(email, segredo))}`;
}

// ------------------------------------------------------------
// Montagem do e-mail da campanha
// ------------------------------------------------------------

export interface DadosCampanha {
  assunto: string;
  previa: string;
  corpo: string;
  botaoTexto: string;
  botaoUrl: string;
}

export function escaparHtml(texto: string): string {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Acrescenta ?origem=email ao link do botão se ele ainda não
// tiver origem (o lead/pedido que nasce do e-mail aparece no
// funil como origem "email"). Preserva os demais parâmetros e
// a âncora (#calculadora). URL inválida volta como veio.
export function urlComOrigemEmail(urlBruta: string): string {
  try {
    const url = new URL(urlBruta);
    if (!url.searchParams.has('origem')) {
      url.searchParams.set('origem', 'email');
    }
    return url.toString();
  } catch {
    return urlBruta;
  }
}

// Corpo é texto simples com quebras de linha. Parágrafo =
// linha em branco; quebra simples vira <br>. **negrito** é o
// único enfeite aceito (aplicado DEPOIS de escapar o HTML,
// então texto colado no editor nunca vira HTML livre).
function corpoParaHtml(corpo: string): string {
  return corpo
    .split(/\n{2,}/)
    .map((paragrafo) => paragrafo.trim())
    .filter(Boolean)
    .map((paragrafo) => {
      const seguro = escaparHtml(paragrafo)
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br>');
      return `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;">${seguro}</p>`;
    })
    .join('\n');
}

function corpoParaTexto(corpo: string): string {
  return corpo.replace(/\*\*([^*]+)\*\*/g, '$1').trim();
}

// Monta assunto + HTML + texto para UM destinatário (o link de
// descadastro é individual). A prévia vira preheader oculto.
export function montarEmailCampanha(
  campanha: DadosCampanha,
  emailDestinatario: string,
  segredo: string,
  opts: { teste?: boolean } = {},
): { assunto: string; html: string; texto: string; urlDescadastro: string } {
  const descadastro = urlDescadastro(emailDestinatario, segredo);
  const assunto = `${opts.teste ? '[TESTE] ' : ''}${campanha.assunto}`.slice(0, 220);
  const temBotao = Boolean(campanha.botaoTexto?.trim() && campanha.botaoUrl?.trim());
  const botaoUrl = temBotao ? urlComOrigemEmail(campanha.botaoUrl.trim()) : '';
  const previa = (campanha.previa || '').trim();

  const texto = [
    corpoParaTexto(campanha.corpo),
    ...(temBotao ? ['', `${campanha.botaoTexto.trim()}: ${botaoUrl}`] : []),
    '',
    '—',
    'Ark Eucalipto — Vitória da Conquista (BA)',
    `WhatsApp: ${WHATSAPP_EXIBICAO} · ${SITE_URL}`,
    'Você recebe este e-mail porque se inscreveu na lista da Ark Eucalipto.',
    `Para sair da lista: ${descadastro}`,
  ].join('\n');

  const html = `<!doctype html>
<html lang="pt-BR"><body style="margin:0;font-family:Arial,Helvetica,sans-serif;color:#292524;background:#fafaf9;">
${previa ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escaparHtml(previa)}${'&nbsp;&zwnj;'.repeat(30)}</div>` : ''}
<div style="max-width:560px;margin:0 auto;padding:24px;">
<div style="background:#14532d;color:#ffffff;padding:20px 24px;border-radius:12px 12px 0 0;">
<div style="font-size:20px;font-weight:bold;">Ark Eucalipto</div>
<div style="font-size:13px;color:#bbf7d0;">Madeira que constrói o amanhã</div>
</div>
<div style="background:#ffffff;padding:24px;border:1px solid #e7e5e4;border-top:none;border-radius:0 0 12px 12px;">
${corpoParaHtml(campanha.corpo)}
${temBotao ? `<p style="margin:20px 0 6px;"><a href="${escaparHtml(botaoUrl)}" style="display:inline-block;background:#14532d;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;font-size:15px;">${escaparHtml(campanha.botaoTexto.trim())}</a></p>` : ''}
<hr style="border:none;border-top:1px solid #e7e5e4;margin:24px 0 14px;">
<p style="font-size:12px;color:#78716c;margin:0 0 6px;">Ark Eucalipto — Vitória da Conquista (BA) · WhatsApp <a href="https://wa.me/${WHATSAPP_NUMERO}" style="color:#14532d;">${WHATSAPP_EXIBICAO}</a></p>
<p style="font-size:12px;color:#a8a29e;margin:0;">Você recebe este e-mail porque se inscreveu na lista da Ark Eucalipto. <a href="${escaparHtml(descadastro)}" style="color:#78716c;">Descadastrar</a></p>
</div>
</div>
</body></html>`;

  return { assunto, html, texto, urlDescadastro: descadastro };
}

// ------------------------------------------------------------
// Envio pela API do Resend (fetch nativo, sem dependência nova)
// ------------------------------------------------------------

export interface EmailParaEnviar {
  para: string;
  assunto: string;
  html: string;
  texto: string;
  urlDescadastro: string;
  campanhaId: string;
  teste?: boolean;
}

function payloadResend(email: EmailParaEnviar): Record<string, unknown> {
  return {
    from: process.env.EMAIL_MARKETING_FROM || REMETENTE_MARKETING_PADRAO,
    to: [email.para],
    reply_to: RESPOSTA_PARA,
    subject: email.assunto,
    html: email.html,
    text: email.texto,
    // Descadastro em 1 clique (exigência do Gmail/Yahoo para
    // quem envia em volume): URL https que aceita POST, mais o
    // mailto como alternativa para clientes antigos.
    headers: {
      'List-Unsubscribe': `<${email.urlDescadastro}>, <mailto:${RESPOSTA_PARA}?subject=descadastrar>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    tags: [
      { name: 'campanhaId', value: email.campanhaId },
      { name: 'tipo', value: email.teste ? 'teste' : 'marketing' },
    ],
  };
}

export interface ResultadoResend {
  ok: boolean;
  status: number;
  detalhe: string;
  ids: string[];
}

// Traduz a recusa do Resend para uma mensagem que o painel
// mostra sem assustar: o caso mais provável no começo é o
// subdomínio de marketing ainda não verificado.
export function mensagemErroResend(status: number, detalhe: string): string {
  const texto = detalhe.toLowerCase();
  if (status === 401 || texto.includes('api key')) {
    return 'O Resend recusou a chave de API (RESEND_API_KEY). Confira a variável no Render.';
  }
  if (
    texto.includes('domain') ||
    texto.includes('not verified') ||
    texto.includes('verify')
  ) {
    return (
      'O Resend recusou o envio: o domínio do remetente de marketing ' +
      '(noticias.arkeucalipto.com.br) ainda não está verificado. ' +
      'Adicione o subdomínio no painel do Resend e publique os registros ' +
      'DNS (SPF/DKIM) que ele mostrar. O e-mail de confirmação de pedido ' +
      '(pedidos@) não é afetado.'
    );
  }
  if (status === 429) {
    return 'O Resend limitou o ritmo de envio (429). Aguarde alguns minutos e tente de novo.';
  }
  return `O Resend recusou o envio (HTTP ${status}): ${detalhe.slice(0, 200)}`;
}

async function chamarResend(
  caminho: string,
  corpo: unknown,
  apiKey: string,
): Promise<ResultadoResend> {
  try {
    const resposta = await fetch(`https://api.resend.com${caminho}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'ark-eucalipto-backend/1.0',
      },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(30000),
    });
    const bruto = await resposta.text().catch(() => '');
    let dados: any = {};
    try {
      dados = bruto ? JSON.parse(bruto) : {};
    } catch {
      dados = {};
    }
    if (!resposta.ok) {
      const detalhe = String(dados?.message || dados?.name || bruto || '').slice(0, 300);
      return { ok: false, status: resposta.status, detalhe, ids: [] };
    }
    // /emails devolve {id}; /emails/batch devolve {data:[{id}]}.
    const ids: string[] = Array.isArray(dados?.data)
      ? dados.data.map((item: any) => String(item?.id || '')).filter(Boolean)
      : dados?.id
        ? [String(dados.id)]
        : [];
    return { ok: true, status: resposta.status, detalhe: '', ids };
  } catch (erro: any) {
    return {
      ok: false,
      status: 0,
      detalhe: `Falha de rede ao falar com o Resend: ${erro?.message || erro}`,
      ids: [],
    };
  }
}

export function enviarUmResend(
  email: EmailParaEnviar,
  apiKey: string,
): Promise<ResultadoResend> {
  return chamarResend('/emails', payloadResend(email), apiKey);
}

// Lote de até 100 pela API batch (usamos 50). Cada item é um
// e-mail individual — destinatários nunca veem uns aos outros.
export function enviarLoteResend(
  emails: EmailParaEnviar[],
  apiKey: string,
): Promise<ResultadoResend> {
  return chamarResend('/emails/batch', emails.map(payloadResend), apiKey);
}

// ------------------------------------------------------------
// Webhook do Resend — assinatura Svix
// ------------------------------------------------------------
// O Resend assina cada webhook no padrão Svix: headers
// svix-id, svix-timestamp e svix-signature ("v1,<base64>",
// pode vir mais de uma separada por espaço). O conteúdo
// assinado é "<id>.<timestamp>.<corpo bruto>" e a chave é o
// segredo whsec_... decodificado de base64.

export function verificarAssinaturaSvix(
  corpoBruto: Buffer,
  cabecalhos: { id?: string; timestamp?: string; assinatura?: string },
  segredo: string,
): boolean {
  const { id, timestamp, assinatura } = cabecalhos;
  if (!id || !timestamp || !assinatura) return false;

  // Janela de 5 minutos contra replay de webhook antigo.
  const instante = Number(timestamp);
  if (!Number.isFinite(instante)) return false;
  if (Math.abs(Date.now() / 1000 - instante) > 5 * 60) return false;

  const chaveBruta = segredo.startsWith('whsec_') ? segredo.slice(6) : segredo;
  let chave: Buffer;
  try {
    chave = Buffer.from(chaveBruta, 'base64');
  } catch {
    return false;
  }
  if (!chave.length) return false;

  const conteudo = Buffer.concat([
    Buffer.from(`${id}.${timestamp}.`, 'utf8'),
    corpoBruto,
  ]);
  const esperada = createHmac('sha256', chave).update(conteudo).digest();

  for (const parte of assinatura.split(' ')) {
    const [versao, valor] = parte.split(',');
    if (versao !== 'v1' || !valor) continue;
    let recebida: Buffer;
    try {
      recebida = Buffer.from(valor, 'base64');
    } catch {
      continue;
    }
    if (recebida.length === esperada.length && timingSafeEqual(recebida, esperada)) {
      return true;
    }
  }
  return false;
}

// Evento do Resend → contador da campanha.
export const CONTADOR_POR_EVENTO: Record<string, string> = {
  'email.delivered': 'entregues',
  'email.opened': 'aberturas',
  'email.clicked': 'cliques',
  'email.bounced': 'bounces',
  'email.complained': 'reclamacoes',
};

// ------------------------------------------------------------
// As 3 campanhas iniciais (plano de 16/12/2026, seção 4)
// ------------------------------------------------------------
// Entram como RASCUNHO pelo POST /campanhas/seed — nada é
// enviado sem o Fabiano revisar (preços conferidos no dia) e
// aprovar. Botão e URL separados do corpo, como o editor pede.

export interface CampanhaSeed extends DadosCampanha {
  seedChave: string;
  publico: Publico;
}

export const CAMPANHAS_SEED: CampanhaSeed[] = [
  {
    seedChave: 'boas-vindas-tabela-bitolas',
    publico: 'newsletter',
    assunto: 'Sua tabela de bitolas e preços da Ark Eucalipto',
    previa: 'Mourões in natura e tratado, com preço — e como escolher a bitola certa.',
    corpo: [
      'Olá! Obrigado por entrar para a lista da **Ark Eucalipto**, de Vitória da Conquista (BA).',
      'Como prometido, aqui está o resumo para você guardar:',
      '**Mourões in natura de 2,20 m** (conferir preço no dia)\n• BT 6–8 — R$ 7,00\n• BT 8–10 — R$ 9,00\n• BT 10–12 — R$ 12,00',
      '**Também temos:** escora de 3 m — R$ 12,50 · mourão autoclavado BT 10–12 — R$ 35,00 · poste duplo B rural — R$ 150,00. (conferir no dia)',
      'Não sabe qual bitola usar? Nosso guia explica qual serve para cada tipo de cerca, sem enrolação.',
      'Retirada grátis no pátio, em qualquer quantidade. Entrega para todo o Brasil, com frete combinado antes da compra.\nCotação no WhatsApp: **(77) 99806-0448**',
      'Você recebe no máximo 2 e-mails por mês. Para sair, é só clicar em "descadastrar" abaixo.',
    ].join('\n\n'),
    botaoTexto: 'Ver o guia de bitolas',
    botaoUrl: 'https://www.arkeucalipto.com.br/guia-de-bitolas?origem=email',
  },
  {
    seedChave: 'in-natura-ou-tratado',
    publico: 'todos',
    assunto: 'Mourão in natura ou tratado: qual compensa para a sua cerca?',
    previa: 'A conta em 40 mourões: R$ 480 contra R$ 1.400 — e quando cada um vale a pena.',
    corpo: [
      'Essa é a pergunta que mais ouvimos no pátio.',
      '**In natura** é a madeira sem tratamento: preço baixo, ideal para cerca temporária, reparo e quem vai trocar a cerca em poucos anos.\n**Tratado (autoclavado)** passa por tratamento em autoclave: custa mais e é a escolha de quem quer montar a cerca uma vez só, principalmente nos mourões de canto e de porteira, que seguram o esforço do arame.',
      'A conta rápida, em 40 mourões BT 10–12 (conferir preço no dia):\n• In natura: 40 × R$ 12,00 = **R$ 480,00**\n• Tratado: 40 × R$ 35,00 = **R$ 1.400,00**',
      'Muita gente faz a **estratégia mista**: tratado nos cantos e porteiras, in natura no meio do lance. Explicamos os prós e contras de cada um na página nova do site.',
      'Quer a conta para a sua cerca? Chama no WhatsApp: **(77) 99806-0448**',
    ].join('\n\n'),
    botaoTexto: 'In natura ou tratado? Veja a comparação',
    botaoUrl: 'https://www.arkeucalipto.com.br/mourao-in-natura-ou-tratado?origem=email',
  },
  {
    seedChave: 'quantos-mouroes-100-metros',
    publico: 'todos',
    assunto: 'Quantos mourões vão em 100 metros de cerca?',
    previa: 'Com espaçamento de 2,5 m: 36 mourões + 10 escoras. Faça a sua conta em 1 minuto.',
    corpo: [
      'Antes de comprar mourão, vale fazer a conta — comprar a mais é dinheiro parado, a menos é viagem extra.',
      'Exemplo para **100 metros de cerca, espaçamento de 2,5 m e 5 fios**:\n• **36 mourões** BT 8–10 — R$ 324,00 (conferir preço no dia)\n• **10 escoras** de 3 m — R$ 125,00 (conferir no dia)\n• Esticadores e arame: cotação no WhatsApp\n• **Subtotal parcial: R$ 449,00**',
      'Na calculadora do site você coloca os metros da sua cerca e ela monta a lista na hora — e já manda a simulação para o nosso WhatsApp se quiser cotação.',
      'Retirada grátis no pátio em Vitória da Conquista. WhatsApp: **(77) 99806-0448**',
    ].join('\n\n'),
    botaoTexto: 'Calcular minha cerca',
    botaoUrl: 'https://www.arkeucalipto.com.br/?origem=email#calculadora',
  },
];
