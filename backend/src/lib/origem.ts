// ============================================================
// 📍 Origem da venda (Pacote Admin 8 — A3)
// ============================================================
// De onde o cliente veio: parâmetro ?origem= (ou utm_source)
// nos links divulgados (Instagram, TikTok, Google, WhatsApp…),
// guardado na sessão do site e gravado no lead/pedido; na
// cotação de frete, campo manual opcional no painel.
//
// Regra única de validação (site, leads, pedidos e cotações
// passam por aqui): só valores conhecidos são gravados como
// estão; apelidos comuns viram o valor oficial; qualquer
// outra coisa presente vira 'outro'; ausente/vazio vira null
// (painel mostra "Direto / não registrada"). Nunca quebra a
// criação de lead/pedido/cotação — origem é indicativo.

export const ORIGENS_VENDA = [
  'instagram',
  'tiktok',
  'google',
  'whatsapp',
  'facebook',
  'youtube',
  'mercado_livre',
  'indicacao',
  'email',
  'b2b-escora',
  'b2b-rodovias',
  'b2b-pecuaria',
  'outro',
] as const;

export type OrigemVenda = (typeof ORIGENS_VENDA)[number];

// Apelidos aceitos nos links (ex.: ?origem=ig, utm_source=fb).
const APELIDOS_ORIGEM: Record<string, OrigemVenda> = {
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
  newsletter: 'email',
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

// Normaliza o valor recebido. Devolve a origem oficial, 'outro'
// para valor presente desconhecido, ou null quando não veio nada.
export function normalizarOrigemVenda(valor: unknown): OrigemVenda | null {
  if (typeof valor !== 'string') return null;
  const limpo = valor.trim().toLowerCase().slice(0, 40);
  if (!limpo) return null;
  return APELIDOS_ORIGEM[limpo] || 'outro';
}
