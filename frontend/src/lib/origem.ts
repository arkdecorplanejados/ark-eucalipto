// ============================================================
// 📍 Origem da venda (Pacote Admin 8 — A3)
// ============================================================
// Links divulgados podem trazer ?origem=instagram (ou
// utm_source=tiktok). Ao chegar no site, a origem é guardada
// na sessão (sessionStorage, primeira visita da sessão vence)
// e enviada junto quando o cliente gera lead/simulação ou
// fecha um pedido. O servidor valida de novo com a mesma lista
// (backend/src/lib/origem.ts) — aqui é só captura e rótulo.
//
// Sem parâmetro: nada é gravado e o painel mostra
// "Direto / não registrada". Valor desconhecido vira 'outro'.

export const ORIGENS_VENDA = [
  { valor: 'instagram', rotulo: 'Instagram' },
  { valor: 'tiktok', rotulo: 'TikTok' },
  { valor: 'google', rotulo: 'Google' },
  { valor: 'whatsapp', rotulo: 'WhatsApp' },
  { valor: 'facebook', rotulo: 'Facebook' },
  { valor: 'youtube', rotulo: 'YouTube' },
  { valor: 'mercado_livre', rotulo: 'Mercado Livre' },
  { valor: 'indicacao', rotulo: 'Indicação' },
  { valor: 'email', rotulo: 'E-mail' },
  { valor: 'b2b-escora', rotulo: 'B2B — Escora' },
  { valor: 'b2b-rodovias', rotulo: 'B2B — Rodovias' },
  { valor: 'b2b-pecuaria', rotulo: 'B2B — Pecuária' },
  { valor: 'outro', rotulo: 'Outro' },
] as const;

const APELIDOS_ORIGEM: Record<string, string> = {
  ig: 'instagram',
  insta: 'instagram',
  instagram: 'instagram',
  tiktok: 'tiktok',
  tik_tok: 'tiktok',
  google: 'google',
  google_ads: 'google',
  gads: 'google',
  whatsapp: 'whatsapp',
  wa: 'whatsapp',
  facebook: 'facebook',
  fb: 'facebook',
  youtube: 'youtube',
  yt: 'youtube',
  mercado_livre: 'mercado_livre',
  mercadolivre: 'mercado_livre',
  'mercado-livre': 'mercado_livre',
  ml: 'mercado_livre',
  indicacao: 'indicacao',
  email: 'email',
  'e-mail': 'email',
  'b2b-escora': 'b2b-escora',
  b2b_escora: 'b2b-escora',
  escora: 'b2b-escora',
  'escora-laje': 'b2b-escora',
  'b2b-rodovias': 'b2b-rodovias',
  b2b_rodovias: 'b2b-rodovias',
  rodovias: 'b2b-rodovias',
  rodovia: 'b2b-rodovias',
  'b2b-pecuaria': 'b2b-pecuaria',
  b2b_pecuaria: 'b2b-pecuaria',
  pecuaria: 'b2b-pecuaria',
  'cerca-de-gado': 'b2b-pecuaria',
  'indicação': 'indicacao',
  outro: 'outro',
};

export function normalizarOrigemVenda(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const limpo = valor.trim().toLowerCase().slice(0, 40);
  if (!limpo) return null;
  return APELIDOS_ORIGEM[limpo] || 'outro';
}

export function rotuloOrigemVenda(valor: unknown): string {
  const origem = normalizarOrigemVenda(valor);
  if (!origem) return 'Direto / não registrada';
  return ORIGENS_VENDA.find((o) => o.valor === origem)?.rotulo || 'Outro';
}

const CHAVE_SESSAO = 'ark_origem_venda';

// Chamada no layout público: lê ?origem= / utm_source da URL e
// guarda na sessão. Primeira origem da sessão vence (atribuição
// de chegada); sem parâmetro, não mexe em nada. Nunca lança.
export function capturarOrigemDaUrl(): void {
  try {
    if (typeof window === 'undefined') return;
    if (sessionStorage.getItem(CHAVE_SESSAO)) return;
    const params = new URLSearchParams(window.location.search);
    const origem = normalizarOrigemVenda(params.get('origem') || params.get('utm_source'));
    if (origem) sessionStorage.setItem(CHAVE_SESSAO, origem);
  } catch {
    // Sem sessionStorage (navegador restrito), a origem só não é
    // registrada — o site segue normal.
  }
}

// Origem guardada na sessão, para enviar no lead/pedido.
export function lerOrigemSessao(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return normalizarOrigemVenda(sessionStorage.getItem(CHAVE_SESSAO));
  } catch {
    return null;
  }
}
