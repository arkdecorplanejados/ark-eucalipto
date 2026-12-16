'use client';

// ============================================================
// 💸 F4 — Unificação financeira (Pacote Admin 9)
// Este componente era a antiga aba "Financeiro" de Gerenciar
// Site: guardava lançamentos só no navegador (localStorage,
// chave ark_eucalipto_financeiro), divergindo da tela oficial
// /dashboard/financeiro, que lê e grava no servidor. Ele já
// não era importado por nenhuma tela (código órfão).
//
// Agora ele só aponta para a tela oficial, para nunca mais
// existir uma segunda fonte de verdade. Lançamentos antigos
// que porventura estejam no navegador NÃO são apagados nem
// migrados automaticamente — se o Fabiano lembrar de ter usado
// a aba antiga, exportar/conferir antes de qualquer limpeza.
// ============================================================

import Link from 'next/link';

export default function Financeiro() {
  return (
    <div className="bg-white border border-zinc-200 rounded-2xl shadow-sm p-6 space-y-3">
      <h3 className="text-lg font-serif font-bold text-zinc-900">Financeiro mudou de lugar</h3>
      <p className="text-sm text-zinc-500">
        Despesas, DRE do mês e conciliação Pix ficam na tela oficial do financeiro, com os dados
        guardados no servidor.
      </p>
      <Link
        href="/dashboard/financeiro"
        className="inline-flex bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold px-4 py-2 rounded-xl transition-all"
      >
        Abrir o financeiro →
      </Link>
    </div>
  );
}
