// 🟢 SSR (A5): a página passa a ser um Server Component que
// renderiza o FaqCliente — as 4 perguntas E as 4 respostas
// passam a existir no HTML inicial. Antes, a página era
// 'use client' e as respostas só eram renderizadas no DOM depois
// de abrir o acordeão (o robô não as via no HTML; só o JSON-LD
// FAQPage do layout as expunha).
//
// Nada muda no comportamento: o acordeão continua fechado por
// padrão, as respostas ficam escondidas com `hidden` até o
// clique, e o título do banner continua vindo do painel
// (localStorage) quando existir.
import FaqCliente from './FaqCliente';

export default function FAQPage() {
  return <FaqCliente />;
}
