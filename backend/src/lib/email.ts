// ============================================================
// ✉️ E-mail transacional — confirmação de pagamento (Resend)
// ============================================================
// Envia ao cliente a confirmação do pagamento Pix depois que o
// pedido é confirmado. Usa a API HTTP do Resend (fetch nativo,
// sem dependência nova) com a chave em RESEND_API_KEY (Render).
//
// Regras:
// 1. Um pedido recebe a confirmação UMA vez: a trava é o campo
//    emailConfirmacaoEnviadoEm no documento do pedido (a menos
//    que o reenvio manual force com { forcar: true }).
// 2. Sem RESEND_API_KEY configurada, o envio é pulado com aviso
//    no log — nunca quebra nada.
// 3. Falha de envio nunca lança exceção para quem chamou: devolve
//    { enviado: false, motivo } e registra no log. O painel pode
//    reenviar pela rota POST /api/pedidos/:id/reenviar-confirmacao.
// 4. O e-mail vai SÓ para o comprador do pedido. Nada de lista
//    nem marketing.

import admin from 'firebase-admin';
import { db } from './firebase.js';

const REMETENTE_PADRAO = 'Ark Eucalipto <pedidos@arkeucalipto.com.br>';
const RESPOSTA_PARA = 'arkeucalipto@gmail.com';
const SITE_URL = 'https://www.arkeucalipto.com.br';
const WHATSAPP_NUMERO = '5577998060448';
const PATIO_ENDERECO = 'Rua B, quadra A, lote 06 — Ibirapuera, Vitória da Conquista - BA, CEP 45075-375';
const PATIO_HORARIO = 'Segunda a sexta, 08:00–18:00; sábado, 08:00–12:00.';

function formatarReais(centavos: number): string {
  const valor = Number(centavos || 0) / 100;
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarData(valor: any): string {
  try {
    const data = valor?.toDate ? valor.toDate() : valor ? new Date(valor) : null;
    if (!data || Number.isNaN(data.getTime())) return '';
    return data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return '';
  }
}

function escaparHtml(texto: string): string {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function primeiroNome(nome: string): string {
  return String(nome || '').trim().split(/\s+/)[0] || 'Cliente';
}

// Monta assunto + versões texto e HTML da confirmação.
function montarConfirmacao(pedidoId: string, pedido: any): { assunto: string; texto: string; html: string } {
  const numero = String(pedido?.numero || pedidoId);
  const nome = String(pedido?.comprador?.nome || '').trim();
  const itens: any[] = Array.isArray(pedido?.itens) ? pedido.itens : [];
  const subtotal = Number(pedido?.subtotalCentavos || 0);
  const frete = Number(pedido?.freteCentavos || 0);
  const total = Number(pedido?.totalCentavos || subtotal + frete);
  const entrega = String(pedido?.entrega || '');
  const endereco = pedido?.endereco || null;
  const dataPedido = formatarData(pedido?.criadoEm);
  const linkPedido = `${SITE_URL}/pedido/${pedidoId}`;
  const linkWhats = `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(`Olá! Sou ${nome || 'cliente'}, pedido ${numero}.`)}`;

  const assunto = `Pagamento confirmado — Pedido ${numero} | Ark Eucalipto`;

  const linhasItensTexto = itens.map(
    (item) => `${item.quantidade}x ${item.titulo} — ${formatarReais(item.subtotalCentavos)}`,
  );
  const linhasItensHtml = itens
    .map(
      (item) =>
        `<tr><td style="padding:8px 0;border-bottom:1px solid #e7e5e4;">${item.quantidade}x ${escaparHtml(item.titulo)}</td><td style="padding:8px 0;border-bottom:1px solid #e7e5e4;text-align:right;">${formatarReais(item.subtotalCentavos)}</td></tr>`,
    )
    .join('');

  const freteTexto =
    entrega === 'RETIRADA'
      ? 'Frete: Grátis (retirada no pátio)'
      : frete > 0
        ? `Frete: ${formatarReais(frete)}`
        : 'Frete: a combinar';

  const entregaTexto =
    entrega === 'RETIRADA'
      ? `Retirada no pátio: ${PATIO_ENDERECO}. Horário: ${PATIO_HORARIO}`
      : endereco
        ? `Entrega em: ${[endereco.logradouro, endereco.numero].filter(Boolean).join(', ')}${endereco.complemento ? ` - ${endereco.complemento}` : ''}, ${endereco.bairro}, ${endereco.cidade} - ${endereco.uf}, CEP ${endereco.cep}. Vamos preparar seu pedido e avisar sobre o despacho.`
        : 'Entrega: endereço informado no pedido. Vamos preparar seu pedido e avisar sobre o despacho.';

  const entregaHtml =
    entrega === 'RETIRADA'
      ? `<p style="margin:0 0 8px;"><strong>Retirada no pátio</strong><br>${escaparHtml(PATIO_ENDERECO)}<br>Horário: ${escaparHtml(PATIO_HORARIO)}</p>`
      : endereco
        ? `<p style="margin:0 0 8px;"><strong>Entrega em</strong><br>${escaparHtml([endereco.logradouro, endereco.numero].filter(Boolean).join(', '))}${endereco.complemento ? ` - ${escaparHtml(endereco.complemento)}` : ''}<br>${escaparHtml(endereco.bairro)}, ${escaparHtml(endereco.cidade)} - ${escaparHtml(endereco.uf)}, CEP ${escaparHtml(endereco.cep)}<br>Vamos preparar seu pedido e avisar sobre o despacho.</p>`
        : `<p style="margin:0 0 8px;"><strong>Entrega</strong><br>Endereço informado no pedido. Vamos preparar seu pedido e avisar sobre o despacho.</p>`;

  const texto = [
    `Olá, ${primeiroNome(nome)}!`,
    '',
    `Pagamento confirmado! Seu pedido ${numero}${dataPedido ? `, de ${dataPedido},` : ''} está confirmado.`,
    '',
    'Itens:',
    ...linhasItensTexto,
    `Subtotal: ${formatarReais(subtotal)}`,
    freteTexto,
    `Total: ${formatarReais(total)}`,
    'Pagamento: Pix',
    '',
    entregaTexto,
    '',
    `Acompanhe seu pedido: ${linkPedido}`,
    '',
    `Precisa de ajuda? Fale com a Ark no WhatsApp: ${linkWhats}`,
    '',
    'Ark Eucalipto — Madeira que constrói o amanhã.',
    'Trocas e devoluções seguem a política publicada no site.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="pt-BR"><body style="margin:0;font-family:Arial,Helvetica,sans-serif;color:#292524;background:#fafaf9;">
<div style="max-width:560px;margin:0 auto;padding:24px;">
<div style="background:#14532d;color:#fff;padding:20px 24px;border-radius:12px 12px 0 0;">
<div style="font-size:20px;font-weight:bold;">Ark Eucalipto</div>
<div style="font-size:13px;color:#bbf7d0;">Madeira que constrói o amanhã</div>
</div>
<div style="background:#fff;padding:24px;border:1px solid #e7e5e4;border-top:none;border-radius:0 0 12px 12px;">
<h1 style="font-size:20px;margin:0 0 4px;">Pagamento confirmado!</h1>
<p style="margin:0 0 16px;">Olá, ${escaparHtml(primeiroNome(nome))}! Seu pedido <strong>${escaparHtml(numero)}</strong>${dataPedido ? `, de ${escaparHtml(dataPedido)},` : ''} está confirmado.</p>
<table style="width:100%;border-collapse:collapse;font-size:14px;">${linhasItensHtml}</table>
<p style="font-size:14px;margin:16px 0 4px;">Subtotal: ${formatarReais(subtotal)}<br>${escaparHtml(freteTexto)}<br><strong>Total: ${formatarReais(total)}</strong><br>Pagamento: Pix</p>
${entregaHtml}
<p style="margin:16px 0;"><a href="${linkPedido}" style="display:inline-block;background:#14532d;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;">Acompanhar meu pedido</a></p>
<p style="font-size:13px;color:#57534e;">Precisa de ajuda? Fale com a Ark no <a href="${linkWhats}" style="color:#14532d;">WhatsApp (77) 99806-0448</a>.</p>
<p style="font-size:12px;color:#a8a29e;">Trocas e devoluções seguem a política publicada no site.</p>
</div>
</div>
</body></html>`;

  return { assunto, texto, html };
}

export async function enviarConfirmacaoPagamento(
  pedidoId: string,
  pedido: any,
  opts: { forcar?: boolean } = {},
): Promise<{ enviado: boolean; motivo?: string; emailId?: string }> {
  const docRef = db.collection('pedidos').doc(pedidoId);
  try {
    const email = String(pedido?.comprador?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      console.warn(`✉️ Pedido ${pedido?.numero || pedidoId}: e-mail do comprador inválido — confirmação não enviada.`);
      return { enviado: false, motivo: 'email-invalido' };
    }
    if (!opts.forcar && pedido?.emailConfirmacaoEnviadoEm) {
      return { enviado: false, motivo: 'ja-enviado' };
    }
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      console.warn(`✉️ Pedido ${pedido?.numero || pedidoId}: RESEND_API_KEY não configurada — confirmação não enviada.`);
      return { enviado: false, motivo: 'nao-configurado' };
    }
    const { assunto, texto, html } = montarConfirmacao(pedidoId, pedido);
    const resposta = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'ark-eucalipto-backend/1.0',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_REMETENTE || REMETENTE_PADRAO,
        to: [email],
        reply_to: RESPOSTA_PARA,
        subject: assunto,
        html,
        text: texto,
      }),
      // O webhook do Mercado Pago espera uma resposta rápida: se o
      // Resend demorar, desiste do envio em vez de travar a resposta.
      signal: AbortSignal.timeout(15000),
    });
    if (!resposta.ok) {
      const detalhe = (await resposta.text().catch(() => '')).slice(0, 300);
      console.error(`✉️ Pedido ${pedido?.numero || pedidoId}: Resend devolveu ${resposta.status}: ${detalhe}`);
      return { enviado: false, motivo: `resend-${resposta.status}` };
    }
    const dados: any = await resposta.json().catch(() => ({}));
    await docRef.update({
      emailConfirmacaoEnviadoEm: admin.firestore.FieldValue.serverTimestamp(),
      emailConfirmacaoId: dados?.id ? String(dados.id) : null,
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
    console.log(`✉️ Pedido ${pedido?.numero || pedidoId}: confirmação enviada para ${email} (Resend ${dados?.id || ''}).`);
    return { enviado: true, emailId: dados?.id ? String(dados.id) : undefined };
  } catch (erro: any) {
    console.error(`✉️ Pedido ${pedido?.numero || pedidoId}: falha ao enviar confirmação:`, erro?.message || erro);
    return { enviado: false, motivo: 'erro-envio' };
  }
}

// ============================================================
// 🧾 E-mail do orçamento (Módulo Comercial — Etapa 2)
// ============================================================
// Envia o orçamento ao cliente com o PDF anexo e o link
// público de visualização. Mesmo padrão da confirmação:
// Resend via fetch, sem dependência nova, falha nunca lança
// exceção — devolve { enviado: false, motivo }.

export async function enviarOrcamentoEmail(dados: {
  para: string;
  nomeCliente: string;
  numero: string;
  totalCentavos: number;
  validoAte: string | null;
  linkPublico: string | null;
  pdfBase64: string;
}): Promise<{ enviado: boolean; motivo?: string; emailId?: string }> {
  try {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      return { enviado: false, motivo: 'Envio de e-mail não configurado no servidor (RESEND_API_KEY).' };
    }
    const validade = dados.validoAte ? formatarData(dados.validoAte) : '';
    const assunto = `Orçamento ${dados.numero} — Ark Eucalipto`;
    const texto = [
      `Olá, ${primeiroNome(dados.nomeCliente)}!`,
      '',
      `Segue o orçamento ${dados.numero} da Ark Eucalipto, no valor total de ${formatarReais(dados.totalCentavos)}${validade ? `, válido até ${validade}` : ''}.`,
      'O PDF está anexo a este e-mail.',
      dados.linkPublico ? `Você também pode ver pelo link: ${dados.linkPublico}` : '',
      '',
      'Para aprovar ou tirar dúvidas, responda este e-mail ou chame no WhatsApp (77) 99806-0448.',
      '',
      'Ark Eucalipto — Vitória da Conquista/BA',
    ]
      .filter(Boolean)
      .join('\n');
    const html = `<div style="font-family:Arial,sans-serif;color:#1c1917;max-width:560px;margin:0 auto;padding:24px">
<h2 style="color:#14532d;margin:0 0 12px">Orçamento ${escaparHtml(dados.numero)}</h2>
<p>Olá, ${escaparHtml(primeiroNome(dados.nomeCliente))}!</p>
<p>Segue o orçamento da <strong>Ark Eucalipto</strong>, no valor total de <strong>${formatarReais(dados.totalCentavos)}</strong>${validade ? `, válido até <strong>${validade}</strong>` : ''}. O PDF está anexo.</p>
${dados.linkPublico ? `<p><a href="${dados.linkPublico}" style="color:#14532d;font-weight:bold">Ver o orçamento online</a></p>` : ''}
<p>Para aprovar ou tirar dúvidas, responda este e-mail ou chame no <a href="https://wa.me/${WHATSAPP_NUMERO}" style="color:#14532d">WhatsApp (77) 99806-0448</a>.</p>
<p style="color:#57534e;font-size:13px">${PATIO_ENDERECO}<br>${PATIO_HORARIO}</p>
</div>`;

    const resposta = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'ark-eucalipto-backend/1.0',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_REMETENTE || REMETENTE_PADRAO,
        to: [dados.para],
        reply_to: RESPOSTA_PARA,
        subject: assunto,
        html,
        text: texto,
        attachments: [
          { filename: `orcamento-${dados.numero}.pdf`, content: dados.pdfBase64 },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!resposta.ok) {
      const detalhe = (await resposta.text().catch(() => '')).slice(0, 300);
      console.error(`🧾 Orçamento ${dados.numero}: Resend devolveu ${resposta.status}: ${detalhe}`);
      return { enviado: false, motivo: 'O serviço de e-mail recusou o envio. Tente de novo em instantes.' };
    }
    const corpo: any = await resposta.json().catch(() => ({}));
    return { enviado: true, emailId: corpo?.id ? String(corpo.id) : undefined };
  } catch (erro: any) {
    console.error(`🧾 Orçamento ${dados.numero}: falha ao enviar e-mail:`, erro?.message || erro);
    return { enviado: false, motivo: 'Falha ao enviar o e-mail. Tente de novo em instantes.' };
  }
}

// ============================================================
// 🧾 NF-e autorizada — envio ao cliente (Etapa 4)
// XML e DANFE (PDF) vão anexos quando o servidor conseguiu
// baixar; sem anexo, vão os links no corpo. Nunca lança.
// ============================================================
export async function enviarNotaFiscalEmail(dados: {
  para: string;
  nomeCliente: string;
  numero: number | string | null;
  serie: number | string | null;
  chaveAcesso: string | null;
  totalCentavos: number;
  pedidoNumero: string | null;
  linkDanfe: string | null;
  linkXml: string | null;
  xmlBase64?: string | null;
  danfeBase64?: string | null;
}): Promise<{ enviado: boolean; motivo?: string; emailId?: string }> {
  try {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      return { enviado: false, motivo: 'Envio de e-mail não configurado no servidor (RESEND_API_KEY).' };
    }
    const rotulo = dados.numero ? `NF-e ${dados.numero}${dados.serie ? ` (série ${dados.serie})` : ''}` : 'NF-e';
    const assunto = `${rotulo} — Ark Eucalipto`;
    const anexos: { filename: string; content: string }[] = [];
    if (dados.xmlBase64) anexos.push({ filename: `nfe-${dados.chaveAcesso || dados.numero || 'ark'}.xml`, content: dados.xmlBase64 });
    if (dados.danfeBase64) anexos.push({ filename: `danfe-${dados.numero || 'ark'}.pdf`, content: dados.danfeBase64 });
    const texto = [
      `Olá, ${primeiroNome(dados.nomeCliente)}!`,
      '',
      `Segue a ${rotulo} da Ark Eucalipto, no valor de ${formatarReais(dados.totalCentavos)}${dados.pedidoNumero ? `, referente ao pedido ${dados.pedidoNumero}` : ''}.`,
      dados.chaveAcesso ? `Chave de acesso: ${dados.chaveAcesso}` : '',
      anexos.length ? 'O XML e o DANFE estão anexos a este e-mail.' : '',
      dados.linkDanfe ? `DANFE (PDF): ${dados.linkDanfe}` : '',
      dados.linkXml ? `XML: ${dados.linkXml}` : '',
      '',
      'Qualquer dúvida, responda este e-mail ou chame no WhatsApp (77) 99806-0448.',
      '',
      'Ark Eucalipto — Vitória da Conquista/BA',
    ].filter(Boolean).join('\n');
    const html = `<div style="font-family:Arial,sans-serif;color:#1c1917;max-width:560px;margin:0 auto;padding:24px">
<h2 style="color:#14532d;margin:0 0 12px">${escaparHtml(rotulo)}</h2>
<p>Olá, ${escaparHtml(primeiroNome(dados.nomeCliente))}!</p>
<p>Segue a nota fiscal da <strong>Ark Eucalipto</strong>, no valor de <strong>${formatarReais(dados.totalCentavos)}</strong>${dados.pedidoNumero ? `, referente ao pedido ${escaparHtml(dados.pedidoNumero)}` : ''}.</p>
${dados.chaveAcesso ? `<p style="font-size:13px;word-break:break-all">Chave de acesso: ${escaparHtml(dados.chaveAcesso)}</p>` : ''}
${anexos.length ? '<p>O XML e o DANFE estão anexos a este e-mail.</p>' : ''}
${dados.linkDanfe ? `<p><a href="${dados.linkDanfe}" style="color:#14532d;font-weight:bold">Abrir o DANFE (PDF)</a></p>` : ''}
${dados.linkXml ? `<p><a href="${dados.linkXml}" style="color:#14532d;font-weight:bold">Baixar o XML</a></p>` : ''}
<p>Qualquer dúvida, responda este e-mail ou chame no <a href="https://wa.me/${WHATSAPP_NUMERO}" style="color:#14532d">WhatsApp (77) 99806-0448</a>.</p>
<p style="color:#57534e;font-size:13px">${PATIO_ENDERECO}<br>${PATIO_HORARIO}</p>
</div>`;
    const resposta = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'ark-eucalipto-backend/1.0',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_REMETENTE || REMETENTE_PADRAO,
        to: [dados.para],
        reply_to: RESPOSTA_PARA,
        subject: assunto,
        html,
        text: texto,
        ...(anexos.length ? { attachments: anexos } : {}),
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!resposta.ok) {
      const detalhe = (await resposta.text().catch(() => '')).slice(0, 300);
      console.error(`🧾 ${rotulo}: Resend devolveu ${resposta.status}: ${detalhe}`);
      return { enviado: false, motivo: 'O serviço de e-mail recusou o envio. Tente de novo em instantes.' };
    }
    const corpo: any = await resposta.json().catch(() => ({}));
    return { enviado: true, emailId: corpo?.id ? String(corpo.id) : undefined };
  } catch (erro: any) {
    console.error('🧾 NF-e: falha ao enviar e-mail:', erro?.message || erro);
    return { enviado: false, motivo: 'Falha ao enviar o e-mail. Tente de novo em instantes.' };
  }
}

// ============================================================
// 👥 E-mail de acesso ao painel (administradores, 19/12/2026)
// ============================================================
// Convite de novo administrador, redefinição de senha de outro
// admin e confirmação do novo e-mail do dono. O link é gerado
// pelo Firebase Admin (generatePasswordResetLink /
// generateEmailVerificationLink) e enviado pelo Resend com o
// remetente TRANSACIONAL já verificado (pedidos@, via
// EMAIL_REMETENTE quando configurado) — nunca pelo subdomínio
// de marketing (noticias@), que é para campanha. O link é
// pessoal e expira: vai só para o e-mail da pessoa, nunca
// volta na resposta da API nem entra em log/auditoria.
// Falha nunca lança: devolve { enviado: false, motivo }.

export type TipoEmailAcessoAdmin = 'convite' | 'redefinicao-senha' | 'confirmacao-email';

export async function enviarLinkAcessoAdmin(dados: {
  para: string;
  nome: string;
  link: string;
  tipo: TipoEmailAcessoAdmin;
}): Promise<{ enviado: boolean; motivo?: string; emailId?: string }> {
  try {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      return { enviado: false, motivo: 'Envio de e-mail não configurado no servidor (RESEND_API_KEY).' };
    }

    const textos: Record<
      TipoEmailAcessoAdmin,
      { assunto: string; titulo: string; corpo: string; botao: string }
    > = {
      convite: {
        assunto: 'Seu acesso ao painel da Ark Eucalipto',
        titulo: 'Bem-vindo(a) ao painel da Ark',
        corpo:
          'Você foi cadastrado(a) como administrador(a) do painel da Ark Eucalipto. ' +
          'Clique no botão abaixo para definir a sua senha e entrar. ' +
          'Ninguém da Ark conhece ou pede a sua senha.',
        botao: 'Definir minha senha',
      },
      'redefinicao-senha': {
        assunto: 'Redefinir sua senha — Painel Ark Eucalipto',
        titulo: 'Redefinição de senha',
        corpo:
          'Foi pedida a redefinição da senha do seu acesso ao painel da Ark Eucalipto. ' +
          'Clique no botão abaixo para escolher uma nova senha. ' +
          'Se não foi você, ignore este e-mail e avise o dono da Ark.',
        botao: 'Redefinir minha senha',
      },
      'confirmacao-email': {
        assunto: 'Confirme seu novo e-mail — Ark Eucalipto',
        titulo: 'Confirmação de e-mail',
        corpo:
          'Este é o novo e-mail de acesso do dono ao painel da Ark Eucalipto. ' +
          'Clique no botão abaixo para confirmar. Depois, entre no painel com este e-mail.',
        botao: 'Confirmar meu e-mail',
      },
    };
    const t = textos[dados.tipo];

    const texto = [
      `Olá, ${primeiroNome(dados.nome)}!`,
      '',
      t.corpo,
      '',
      `${t.botao}: ${dados.link}`,
      '',
      'O link é pessoal, expira em pouco tempo e não deve ser compartilhado.',
      'Se ele expirar, peça um novo convite/redefinição ao dono da Ark.',
      '',
      'Ark Eucalipto — Vitória da Conquista/BA',
    ].join('\n');

    const html = `<div style="font-family:Arial,sans-serif;color:#1c1917;max-width:560px;margin:0 auto;padding:24px">
<h2 style="color:#14532d;margin:0 0 12px">${escaparHtml(t.titulo)}</h2>
<p>Olá, ${escaparHtml(primeiroNome(dados.nome))}!</p>
<p>${escaparHtml(t.corpo)}</p>
<p style="margin:20px 0"><a href="${escaparHtml(dados.link)}" style="display:inline-block;background:#14532d;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">${escaparHtml(t.botao)}</a></p>
<p style="font-size:13px;color:#57534e">O link é pessoal, expira em pouco tempo e não deve ser compartilhado. Se ele expirar, peça um novo convite/redefinição ao dono da Ark.</p>
<p style="font-size:13px;color:#57534e">Ark Eucalipto — Vitória da Conquista/BA</p>
</div>`;

    const resposta = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'ark-eucalipto-backend/1.0',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_REMETENTE || REMETENTE_PADRAO,
        to: [dados.para],
        reply_to: RESPOSTA_PARA,
        subject: t.assunto,
        html,
        text: texto,
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!resposta.ok) {
      const detalhe = (await resposta.text().catch(() => '')).slice(0, 300);
      console.error(`👥 E-mail de acesso (${dados.tipo}) recusado pelo Resend ${resposta.status}: ${detalhe}`);
      return { enviado: false, motivo: 'O serviço de e-mail recusou o envio. Tente de novo em instantes.' };
    }
    const corpo: any = await resposta.json().catch(() => ({}));
    return { enviado: true, emailId: corpo?.id ? String(corpo.id) : undefined };
  } catch (erro: any) {
    console.error(`👥 Falha ao enviar e-mail de acesso (${dados.tipo}):`, erro?.message || erro);
    return { enviado: false, motivo: 'Falha ao enviar o e-mail. Tente de novo em instantes.' };
  }
}
