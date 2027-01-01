'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Botão flutuante "Instalar app Ark" (etapa 2 antecipada, igual ao PertoVCA).
 * - Android/Chrome: captura o beforeinstallprompt e instala com 1 toque.
 * - iPhone/Safari: mostra a instrução Compartilhar → Adicionar à Tela de Início.
 * - Só aparece quando instalável e ainda não instalado; dispensável e
 *   lembra a dispensa por 30 dias (não insiste).
 * - Nunca aparece no painel, login, carrinho ou checkout.
 */

type EventoInstalacao = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

const CHAVE_DISPENSA = 'ark-instalar-app-dispensado-em';
const DIAS_SEM_INSISTIR = 30;
const ROTAS_OCULTAS = ['/dashboard', '/login', '/checkout', '/carrinho'];

function jaInstalado(): boolean {
  if (typeof window === 'undefined') return true;
  // PWA é só da loja: no subdomínio admin nunca convida a instalar.
  if (window.location.hostname === 'admin.arkeucalipto.com.br') return true;
  const standalone = window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = (window.navigator as { standalone?: boolean }).standalone === true;
  return standalone || iosStandalone;
}

function dispensadoRecentemente(): boolean {
  try {
    const valor = window.localStorage.getItem(CHAVE_DISPENSA);
    if (!valor) return false;
    const quando = Number(valor);
    if (!Number.isFinite(quando)) return false;
    return Date.now() - quando < DIAS_SEM_INSISTIR * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function ehIOS(): boolean {
  const ua = window.navigator.userAgent;
  const iphoneIpad = /iPhone|iPad|iPod/i.test(ua);
  // iPad moderno se apresenta como Mac com toque
  const ipadDesktop = /Macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1;
  return iphoneIpad || ipadDesktop;
}

export default function BotaoInstalarApp() {
  const pathname = usePathname() || '/';
  const [evento, setEvento] = useState<EventoInstalacao | null>(null);
  const [mostrarIOS, setMostrarIOS] = useState(false);
  const [visivel, setVisivel] = useState(false);
  const [instrucaoAberta, setInstrucaoAberta] = useState(false);

  const rotaOculta = ROTAS_OCULTAS.some(
    (r) => pathname === r || pathname.startsWith(`${r}/`),
  );

  useEffect(() => {
    if (jaInstalado() || dispensadoRecentemente()) return;

    let temporizador: ReturnType<typeof setTimeout> | undefined;

    const aoPoderInstalar = (e: Event) => {
      e.preventDefault();
      setEvento(e as EventoInstalacao);
      // Pequena espera para não piscar junto com o carregamento da página
      temporizador = setTimeout(() => setVisivel(true), 2000);
    };

    const aoInstalar = () => {
      setVisivel(false);
      setEvento(null);
      setMostrarIOS(false);
    };

    window.addEventListener('beforeinstallprompt', aoPoderInstalar);
    window.addEventListener('appinstalled', aoInstalar);

    // iPhone não tem beforeinstallprompt: instrução manual, só no Safari
    if (ehIOS() && !/CriOS|FxiOS|EdgiOS/i.test(window.navigator.userAgent)) {
      setMostrarIOS(true);
      temporizador = setTimeout(() => setVisivel(true), 2000);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', aoPoderInstalar);
      window.removeEventListener('appinstalled', aoInstalar);
      if (temporizador) clearTimeout(temporizador);
    };
  }, []);

  if (rotaOculta || !visivel || (!evento && !mostrarIOS)) return null;

  const dispensar = () => {
    setVisivel(false);
    try {
      window.localStorage.setItem(CHAVE_DISPENSA, String(Date.now()));
    } catch {
      // sem memória local, apenas fecha desta vez
    }
  };

  const instalar = async () => {
    if (mostrarIOS && !evento) {
      setInstrucaoAberta((aberta) => !aberta);
      return;
    }
    if (!evento) return;
    try {
      await evento.prompt();
      const escolha = await evento.userChoice;
      setEvento(null);
      setVisivel(false);
      if (escolha.outcome === 'dismissed') {
        try {
          window.localStorage.setItem(CHAVE_DISPENSA, String(Date.now()));
        } catch {
          // idem
        }
      }
    } catch {
      setVisivel(false);
    }
  };

  return (
    <div
      className="fixed left-3 right-3 z-40 mx-auto max-w-sm sm:left-auto sm:right-5 sm:mx-0"
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 14px)' }}
      role="complementary"
      aria-label="Instalar aplicativo Ark Eucalipto"
    >
      <div className="overflow-hidden rounded-2xl border border-amber-400/60 bg-[#082b18] shadow-2xl shadow-black/40">
        <div className="flex items-center gap-3 px-3.5 py-3">
          {/* Logo oficial (ícone do app) */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/icon-192.png"
            alt="Ark Eucalipto"
            width={44}
            height={44}
            className="h-11 w-11 shrink-0 rounded-xl"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold leading-tight text-white">
              Instalar app Ark
            </p>
            <p className="text-xs leading-snug text-emerald-100/80">
              Catálogo e orçamento direto na tela do celular
            </p>
          </div>
          <button
            type="button"
            onClick={instalar}
            className="shrink-0 rounded-xl bg-amber-400 px-3.5 py-2 text-sm font-black uppercase tracking-wide text-[#082b18] transition hover:bg-amber-300 active:scale-95"
          >
            Instalar
          </button>
          <button
            type="button"
            onClick={dispensar}
            aria-label="Agora não, fechar convite de instalação"
            className="shrink-0 rounded-full p-1 text-emerald-100/70 transition hover:bg-white/10 hover:text-white"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M6 6l12 12M18 6L6 18"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        {mostrarIOS && instrucaoAberta && (
          <div className="border-t border-white/10 px-4 py-3 text-sm leading-relaxed text-emerald-50">
            No iPhone: toque em{' '}
            <strong className="text-amber-300">Compartilhar</strong> (o quadrado
            com a seta para cima, na barra do Safari) e depois em{' '}
            <strong className="text-amber-300">
              Adicionar à Tela de Início
            </strong>
            . O ícone da Ark aparece junto dos seus apps.
          </div>
        )}
      </div>
    </div>
  );
}
