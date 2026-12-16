// ============================================================
// 🔔 Telegram — alertas do backend (Pacote Admin 5, 2026-12-16)
// ============================================================
// Até aqui o Telegram só existia no FRONTEND (Vercel), na rota
// de leads (frontend/src/app/api/leads/route.ts), com as
// variáveis TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID configuradas
// na Vercel. O backend (Render) NÃO tinha acesso a elas — por
// isso pedido pago não gerava aviso nenhum.
//
// Este módulo lê as MESMAS variáveis, que precisam ser
// cadastradas também no Render (Environment). Sem elas, nada
// quebra: o alerta é pulado e só fica um aviso no log.
//
// Regras:
// - NUNCA lança exceção: alerta é acessório, pagamento/estoque
//   não podem falhar por causa do Telegram.
// - Timeout curto (5s): o webhook do Mercado Pago não pode
//   ficar esperando o Telegram.
// - Token nunca aparece em log nem em código.

const TIMEOUT_MS = 5000;

export function telegramConfigurado(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

// Envia uma mensagem de texto simples. Devolve true se o
// Telegram aceitou; false se não configurado ou se falhou.
export async function enviarTelegram(texto: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.warn(
      '⚠️ Telegram não configurado no backend (TELEGRAM_BOT_TOKEN ou TELEGRAM_CHAT_ID ausente no Render). Alerta não enviado.'
    );
    return false;
  }
  try {
    const controle = new AbortController();
    const temporizador = setTimeout(() => controle.abort(), TIMEOUT_MS);
    try {
      const resposta = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: texto.slice(0, 4000),
          disable_web_page_preview: true,
        }),
        signal: controle.signal,
      });
      if (!resposta.ok) {
        // Não logar o corpo inteiro nem a URL (contém o token).
        console.error(`❌ Telegram recusou o alerta (HTTP ${resposta.status}).`);
        return false;
      }
      return true;
    } finally {
      clearTimeout(temporizador);
    }
  } catch (e: any) {
    console.error('❌ Falha ao enviar alerta ao Telegram:', e?.name === 'AbortError' ? 'timeout' : e?.message || e);
    return false;
  }
}

export function formatarReaisCentavos(centavos: unknown): string {
  const valor = (Number(centavos) || 0) / 100;
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// 💰 H2 — pedido pago. Chamado UMA vez, na transição para o
// conjunto "pago" (webhook do Mercado Pago ou confirmação
// manual no painel). Sem CPF/e-mail na mensagem.
export async function alertarPedidoPago(pedido: any, origem: 'webhook' | 'painel'): Promise<void> {
  try {
    const itens = Array.isArray(pedido?.itens) ? pedido.itens : [];
    const linhasItens = itens
      .slice(0, 10)
      .map((i: any) => `• ${Number(i.quantidade) || 0}x ${String(i.titulo || 'Produto')}`)
      .join('\n');
    const entrega = pedido?.entrega === 'ENTREGA' ? 'Entrega (frete combinado)' : 'Retirada no pátio';
    const mensagem =
      `💰 Pedido pago — ${String(pedido?.numero || 'sem número')}\n\n` +
      `👤 ${String(pedido?.comprador?.nome || 'Cliente')}\n` +
      `📞 ${String(pedido?.comprador?.telefone || 'sem telefone')}\n` +
      `🚚 ${entrega}\n` +
      (linhasItens ? `\n${linhasItens}\n` : '') +
      `\nTotal: ${formatarReaisCentavos(pedido?.totalCentavos)}` +
      (origem === 'painel' ? '\n(confirmado manualmente no painel)' : '\n(Pix confirmado)');
    await enviarTelegram(mensagem);
  } catch (e) {
    console.error('⚠️ Falha ao montar alerta de pedido pago:', e);
  }
}

export interface ItemEstoqueBaixo {
  titulo: string;
  saldoApos: number;
  estoqueMinimo: number;
}

// 📦 C1 — produto cruzou o estoque mínimo ou zerou após uma
// saída/abate. Uma mensagem só, mesmo com vários itens.
export async function alertarEstoqueBaixo(itens: ItemEstoqueBaixo[], contexto: string): Promise<void> {
  if (!itens || itens.length === 0) return;
  try {
    const linhas = itens
      .map((i) =>
        i.saldoApos <= 0
          ? `• ${i.titulo}: ZEROU (saldo ${i.saldoApos}, mínimo ${i.estoqueMinimo})`
          : `• ${i.titulo}: saldo ${i.saldoApos} (mínimo ${i.estoqueMinimo})`
      )
      .join('\n');
    await enviarTelegram(`📦 Estoque baixo — Ark Eucalipto\n${contexto}\n\n${linhas}`);
  } catch (e) {
    console.error('⚠️ Falha ao montar alerta de estoque baixo:', e);
  }
}
