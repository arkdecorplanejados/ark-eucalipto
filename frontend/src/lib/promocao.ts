// ============================================================
// 🏷️ Promoção com prazo (Pacote Admin 10 — G3) + preços do
// catálogo na calculadora/guia (G1)
// ============================================================
// Regra ÚNICA de preço promocional no site: o produto guarda no
// servidor (produtosVitrine) o preço normal em `preco` e, quando
// há promoção, `precoPromocional` + `promocaoInicio` /
// `promocaoFim` (datas "AAAA-MM-DD", vazias = sem limite).
//
// A promoção só vale quando TODAS as condições batem:
// - preço promocional válido e MENOR que o preço normal;
// - hoje (fuso America/Bahia) dentro do período, inclusive.
// Fora disso, vale o preço normal — sozinho, sem ninguém precisar
// desligar nada no painel quando o prazo acaba.
//
// O backend tem a mesma regra em backend/src/lib/promocao.ts e é
// ele quem valida o preço ao criar o pedido: o que a vitrine
// mostra como "por" é o que o Pix cobra. Se mudar a regra aqui,
// mudar lá também.
//
// Módulo puro (sem fetch, sem 'react'): pode ser importado de
// Server Components (guia, lib/seo) e de componentes 'use client'.

import { precoTextoParaCentavos } from './precos';

export interface CamposPromocao {
  preco?: unknown;
  precoPromocional?: unknown;
  promocaoInicio?: unknown;
  promocaoFim?: unknown;
}

export interface InfoPreco {
  /** Preço normal do catálogo, em centavos (null = sob consulta). */
  originalCentavos: number | null;
  /** Preço que vale agora: promocional vigente ou o normal. */
  efetivoCentavos: number | null;
  /** True só quando a promoção está valendo neste momento. */
  emPromocao: boolean;
  /** Data final "AAAA-MM-DD" quando há promoção vigente com prazo. */
  promocaoFim: string | null;
}

// Hoje no fuso da loja (America/Bahia), como "AAAA-MM-DD" — a
// promoção vira à meia-noite de Vitória da Conquista, não UTC.
export function hojeBahia(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bahia',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora);
}

// "AAAA-MM-DD" de verdade (rejeita 2026-02-31 e textos livres).
export function dataPromocaoValida(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const v = valor.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [ano, mes, dia] = v.split('-').map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) {
    return null;
  }
  return v;
}

// Preço que vale agora para um produto do catálogo.
export function infoPrecoProduto(produto: CamposPromocao, agora: Date = new Date()): InfoPreco {
  const originalCentavos = precoTextoParaCentavos(produto?.preco);
  const promocionalCentavos = precoTextoParaCentavos(produto?.precoPromocional);
  const inicio = dataPromocaoValida(produto?.promocaoInicio);
  const fim = dataPromocaoValida(produto?.promocaoFim);
  // Data preenchida mas inválida (só via edição manual no banco —
  // o painel e o servidor barram ao salvar) NÃO vira "sem limite":
  // promoção quebrada não vale, cai para o preço normal.
  const dataQuebrada =
    (String(produto?.promocaoInicio || '').trim() !== '' && inicio === null) ||
    (String(produto?.promocaoFim || '').trim() !== '' && fim === null);
  const hoje = hojeBahia(agora);

  const emPromocao =
    !dataQuebrada &&
    originalCentavos !== null &&
    promocionalCentavos !== null &&
    promocionalCentavos < originalCentavos &&
    (inicio === null || hoje >= inicio) &&
    (fim === null || hoje <= fim);

  return {
    originalCentavos,
    efetivoCentavos: emPromocao ? promocionalCentavos : originalCentavos,
    emPromocao,
    promocaoFim: emPromocao ? fim : null,
  };
}

// Situação da promoção para o painel: o que o Fabiano cadastrou
// está valendo, ainda vai começar, já acabou ou está inválido?
export type StatusPromocao = 'vigente' | 'agendada' | 'encerrada' | 'invalida' | null;

export function statusPromocao(produto: CamposPromocao, agora: Date = new Date()): StatusPromocao {
  const temAlgo =
    String(produto?.precoPromocional || '').trim() !== '' ||
    String(produto?.promocaoInicio || '').trim() !== '' ||
    String(produto?.promocaoFim || '').trim() !== '';
  if (!temAlgo) return null;

  const originalCentavos = precoTextoParaCentavos(produto?.preco);
  const promocionalCentavos = precoTextoParaCentavos(produto?.precoPromocional);
  if (
    originalCentavos === null ||
    promocionalCentavos === null ||
    promocionalCentavos >= originalCentavos
  ) {
    return 'invalida';
  }
  const inicio = dataPromocaoValida(produto?.promocaoInicio);
  const fim = dataPromocaoValida(produto?.promocaoFim);
  if (
    (String(produto?.promocaoInicio || '').trim() !== '' && inicio === null) ||
    (String(produto?.promocaoFim || '').trim() !== '' && fim === null) ||
    (inicio !== null && fim !== null && fim < inicio)
  ) {
    return 'invalida';
  }

  const hoje = hojeBahia(agora);
  if (inicio !== null && hoje < inicio) return 'agendada';
  if (fim !== null && hoje > fim) return 'encerrada';
  return 'vigente';
}

// "2026-12-25" -> "25/12" (para o selo "promoção até 25/12").
export function formatarDataCurta(dataIso: string | null): string | null {
  const v = dataPromocaoValida(dataIso);
  if (!v) return null;
  const [, mes, dia] = v.split('-');
  return `${dia}/${mes}`;
}

// "2026-12-25" -> "25/12/2026" (para o painel).
export function formatarDataCompleta(dataIso: unknown): string | null {
  const v = dataPromocaoValida(dataIso);
  if (!v) return null;
  const [ano, mes, dia] = v.split('-');
  return `${dia}/${mes}/${ano}`;
}
