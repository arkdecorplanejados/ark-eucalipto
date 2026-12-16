'use client';

// ============================================================
// 📣 Banner de aviso (Pacote Admin 6 — G2)
// ============================================================
// Faixa curta no topo do site público, editável no painel
// (Gerenciar Site → Informações Gerais). Só aparece quando
// ligado e com texto; sem banner, o site fica idêntico ao de
// antes. O botão fechar lembra por sessão (sessionStorage) e
// a chave inclui o texto: aviso novo volta a aparecer.
// Fica ACIMA do cabeçalho fixo e rola junto com a página, sem
// empurrar o menu nem quebrar a rolagem para âncoras.

import { useEffect, useState } from 'react';
import { X, Megaphone } from 'lucide-react';

export default function BannerAviso({ banner }: { banner?: { ativo?: boolean; texto?: string } | null }) {
  const texto = String(banner?.texto || '').trim();
  const ativo = banner?.ativo === true && texto.length > 0;
  const chave = `ark_banner_aviso:${texto}`;
  const [fechado, setFechado] = useState(true);

  useEffect(() => {
    if (!ativo) return;
    try {
      setFechado(sessionStorage.getItem(chave) === 'fechado');
    } catch {
      setFechado(false);
    }
  }, [ativo, chave]);

  if (!ativo || fechado) return null;

  const fechar = () => {
    setFechado(true);
    try {
      sessionStorage.setItem(chave, 'fechado');
    } catch {
      // Sem sessionStorage, só fecha nesta página mesmo.
    }
  };

  return (
    <div className="bg-emerald-950 text-emerald-50" role="region" aria-label="Aviso da Ark Eucalipto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-center gap-3">
        <Megaphone className="w-4 h-4 shrink-0 text-amber-400" aria-hidden="true" />
        <p className="flex-1 min-w-0 text-center text-xs sm:text-sm font-bold leading-snug">{texto}</p>
        <button
          type="button"
          onClick={fechar}
          aria-label="Fechar aviso"
          className="shrink-0 p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-white/10 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
