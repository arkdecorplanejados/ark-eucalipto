// ============================================================
// 🌅 Resumo diário de pendências (Pacote Admin 5 — H1, D4, F2)
// ============================================================
// GET /api/resumo/diario           -> JSON + texto pronto
// GET /api/resumo/diario?enviar=1  -> idem + envia ao Telegram
//
// Somente leitura (a única "escrita" é a mensagem no Telegram
// quando ?enviar=1). Proteção na rota (routes/resumo.ts):
// idToken de admin OU header x-resumo-secret igual à variável
// RESUMO_DIARIO_SECRET do Render (para agendador externo).
//
// Conteúdo: vendas de ontem, pedidos aguardando pagamento,
// cotações de frete expirando em 48h, estoque baixo, contas
// vencendo em 3 dias (e vencidas) e leads novos. Seções vazias
// não entram na mensagem — resumo enxuto, só pendência real.
// Datas no fuso da Bahia (UTC-3, sem horário de verão).

import { Request, Response, NextFunction } from 'express';
import { db } from '../lib/firebase.js';
import { STATUS_PAGO } from '../lib/estoque.js';
import { statusCalculadoCotacao } from '../lib/frete.js';
import { enviarTelegram, formatarReaisCentavos, telegramConfigurado } from '../lib/telegram.js';

const DESLOCAMENTO_BAHIA_MS = -3 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

function paraMillis(valor: any): number {
  if (!valor) return 0;
  if (typeof valor.toMillis === 'function') return valor.toMillis();
  if (valor instanceof Date) return valor.getTime();
  const n = new Date(valor).getTime();
  return Number.isFinite(n) ? n : 0;
}

// Início do dia (Bahia) deslocado de N dias a partir de hoje.
function inicioDiaBahia(deslocamentoDias: number): number {
  const agoraBahia = new Date(Date.now() + DESLOCAMENTO_BAHIA_MS);
  const inicioUtc = Date.UTC(agoraBahia.getUTCFullYear(), agoraBahia.getUTCMonth(), agoraBahia.getUTCDate());
  return inicioUtc - DESLOCAMENTO_BAHIA_MS + deslocamentoDias * DIA_MS;
}

// 'AAAA-MM-DD' no fuso da Bahia para um instante.
function dataBahiaTexto(ms: number): string {
  return new Date(ms + DESLOCAMENTO_BAHIA_MS).toISOString().slice(0, 10);
}

function formatarDataCurta(ms: number): string {
  const d = new Date(ms + DESLOCAMENTO_BAHIA_MS);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export async function montarResumoDiario() {
  const agora = Date.now();
  const inicioHoje = inicioDiaBahia(0);
  const inicioOntem = inicioDiaBahia(-1);

  const [pedidosSnap, cotacoesSnap, estoqueSnap, configSnap, despesasSnap, leadsSnap] = await Promise.all([
    db.collection('pedidos').orderBy('criadoEm', 'desc').limit(300).get(),
    db.collection('cotacoes_frete').orderBy('criadoEm', 'desc').limit(100).get(),
    db.collection('estoque').get(),
    db.collection('site').doc('config').get(),
    db.collection('expenses').get(),
    db.collection('leads').where('status', '==', 'NEW').get(),
  ]);

  const pedidos = pedidosSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));

  // --- Vendas de ontem (pedidos pagos, pela data do pagamento) ---
  const vendasOntem = pedidos.filter((p) => {
    if (!STATUS_PAGO.includes(p.status)) return false;
    const quando = paraMillis(p.pagoEm) || paraMillis(p.criadoEm);
    return quando >= inicioOntem && quando < inicioHoje;
  });
  const totalVendasOntemCentavos = vendasOntem.reduce((s, p) => s + (Number(p.totalCentavos) || 0), 0);

  // --- Aguardando pagamento (recentes separados dos antigos) ---
  const aguardando = pedidos.filter((p) => p.status === 'AGUARDANDO_PAGAMENTO');
  const aguardandoRecentes = aguardando.filter((p) => paraMillis(p.criadoEm) >= agora - 7 * DIA_MS);
  const aguardandoAntigos = aguardando.length - aguardandoRecentes.length;

  // --- Cotações expirando em 48h (D4) ---
  const cotacoesExpirando = cotacoesSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }))
    .filter((c) => statusCalculadoCotacao(c) === 'ATIVA')
    .map((c) => ({ ...c, expiraMs: paraMillis(c.expiraEm) }))
    .filter((c) => c.expiraMs > agora && c.expiraMs <= agora + 48 * 60 * 60 * 1000)
    .sort((a, b) => a.expiraMs - b.expiraMs);

  // --- Estoque baixo (mesma regra do resumo de estoque) ---
  const saldos = new Map<string, any>();
  estoqueSnap.forEach((doc) => saldos.set(doc.id, doc.data()));
  const produtos = ((configSnap.exists ? configSnap.data()?.produtosVitrine : []) || []) as any[];
  const estoqueBaixo: { titulo: string; estoqueAtual: number; estoqueMinimo: number }[] = [];
  let semCadastroEstoque = 0;
  for (const p of produtos) {
    const saldo = saldos.get(String(p.id));
    const atual = saldo && typeof saldo.estoqueAtual === 'number' ? Number(saldo.estoqueAtual) : null;
    const minimo = saldo && typeof saldo.estoqueMinimo === 'number' ? Number(saldo.estoqueMinimo) : 0;
    if (atual === null) {
      semCadastroEstoque += 1;
    } else if (atual <= 0 || atual < minimo) {
      estoqueBaixo.push({ titulo: p.nome || p.titulo || 'Produto', estoqueAtual: atual, estoqueMinimo: minimo });
    }
  }

  // --- Contas vencendo em 3 dias e vencidas (F2) ---
  // O financeiro grava status 'PENDING' e não tem baixa no
  // backend: conta vencida continua aparecendo até ser tratada
  // no painel. Lista limitada; o total vai no JSON.
  const hojeTexto = dataBahiaTexto(agora);
  const limiteTexto = dataBahiaTexto(inicioDiaBahia(3));
  const contas = despesasSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }))
    .filter((e) => !e.status || e.status === 'PENDING')
    .map((e) => {
      const bruto = String(e.dueDate || '');
      const vencimentoTexto = /^\d{4}-\d{2}-\d{2}/.test(bruto)
        ? bruto.slice(0, 10)
        : dataBahiaTexto(paraMillis(e.dueDate));
      return { ...e, vencimentoTexto };
    })
    .filter((e) => e.vencimentoTexto && e.vencimentoTexto <= limiteTexto)
    .sort((a, b) => a.vencimentoTexto.localeCompare(b.vencimentoTexto));
  const contasVencidas = contas.filter((e) => e.vencimentoTexto < hojeTexto);
  const contasVencendo = contas.filter((e) => e.vencimentoTexto >= hojeTexto);

  // --- Leads novos ---
  const leadsNovos = leadsSnap.size;

  // --- Mensagem enxuta ---
  const linhas: string[] = [`🌅 Bom dia, Fabiano — resumo Ark (${formatarDataCurta(agora)})`, ''];
  linhas.push(
    vendasOntem.length > 0
      ? `💰 Vendas de ontem: ${vendasOntem.length} pedido(s), ${formatarReaisCentavos(totalVendasOntemCentavos)}`
      : '💰 Vendas de ontem: nenhuma'
  );
  if (aguardandoRecentes.length > 0) {
    const total = aguardandoRecentes.reduce((s, p) => s + (Number(p.totalCentavos) || 0), 0);
    linhas.push(`⏳ Aguardando pagamento (7 dias): ${aguardandoRecentes.length} pedido(s), ${formatarReaisCentavos(total)}`);
  }
  if (cotacoesExpirando.length > 0) {
    linhas.push('', '🚚 Cotações de frete expirando em 48h:');
    for (const c of cotacoesExpirando.slice(0, 10)) {
      linhas.push(`• ${c.id} — ${String(c.clienteNome || c.nome || 'cliente')} (expira ${formatarDataCurta(c.expiraMs)})`);
    }
  }
  if (estoqueBaixo.length > 0) {
    linhas.push('', '📦 Estoque baixo:');
    for (const i of estoqueBaixo) {
      linhas.push(`• ${i.titulo}: saldo ${i.estoqueAtual} (mínimo ${i.estoqueMinimo})`);
    }
  }
  if (semCadastroEstoque > 0) {
    linhas.push(`📦 ${semCadastroEstoque} produto(s) sem estoque inicial cadastrado`);
  }
  if (contasVencendo.length > 0 || contasVencidas.length > 0) {
    linhas.push('', '🧾 Contas:');
    for (const e of contasVencidas.slice(-5)) {
      linhas.push(`• VENCIDA ${e.vencimentoTexto.slice(8, 10)}/${e.vencimentoTexto.slice(5, 7)} — ${String(e.description || 'despesa')}: ${Number(e.value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`);
    }
    for (const e of contasVencendo.slice(0, 10)) {
      linhas.push(`• vence ${e.vencimentoTexto.slice(8, 10)}/${e.vencimentoTexto.slice(5, 7)} — ${String(e.description || 'despesa')}: ${Number(e.value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`);
    }
  }
  if (leadsNovos > 0) {
    linhas.push('', `🙋 Leads novos sem resposta: ${leadsNovos}`);
  }
  const temPendencia =
    aguardandoRecentes.length > 0 ||
    cotacoesExpirando.length > 0 ||
    estoqueBaixo.length > 0 ||
    contas.length > 0 ||
    leadsNovos > 0;
  if (!temPendencia) linhas.push('', '✅ Sem pendências. Bom trabalho!');

  return {
    geradoEm: new Date().toISOString(),
    vendasOntem: { pedidos: vendasOntem.length, totalCentavos: totalVendasOntemCentavos },
    aguardandoPagamento: {
      recentes7Dias: aguardandoRecentes.length,
      antigos: aguardandoAntigos,
      totalCentavosRecentes: aguardandoRecentes.reduce((s, p) => s + (Number(p.totalCentavos) || 0), 0),
    },
    cotacoesExpirando48h: cotacoesExpirando.map((c) => ({
      codigo: c.id,
      cliente: String(c.clienteNome || c.nome || ''),
      expiraEm: new Date(c.expiraMs).toISOString(),
    })),
    estoqueBaixo,
    semCadastroEstoque,
    contas: {
      vencidas: contasVencidas.length,
      vencendo3Dias: contasVencendo.length,
      lista: contas.slice(0, 15).map((e) => ({
        descricao: String(e.description || ''),
        valor: Number(e.value) || 0,
        vencimento: e.vencimentoTexto,
      })),
    },
    leadsNovos,
    mensagem: linhas.join('\n'),
  };
}

// GET /api/resumo/diario (?enviar=1 manda ao Telegram)
export const getResumoDiario = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const resumo = await montarResumoDiario();
    let enviado: boolean | null = null;
    if (String(req.query.enviar || '') === '1') {
      enviado = await enviarTelegram(resumo.mensagem);
    }
    res.status(200).json({ ...resumo, telegramConfigurado: telegramConfigurado(), enviado });
  } catch (error) {
    next(error);
  }
};

// POST /api/resumo/teste-telegram (admin) — confere as variáveis
// do Render sem precisar de pedido real.
export const postTesteTelegram = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!telegramConfigurado()) {
      res.status(503).json({
        error: 'Telegram não configurado no backend. Cadastre TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID no Render.',
      });
      return;
    }
    const enviado = await enviarTelegram('✅ Teste de alerta Ark Eucalipto — o backend (Render) está falando com o Telegram.');
    res.status(enviado ? 200 : 502).json({ enviado });
  } catch (error) {
    next(error);
  }
};
