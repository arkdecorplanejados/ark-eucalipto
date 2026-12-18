'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { apiFetch, limparSessao } from '@/services/api';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [autorizado, setAutorizado] = useState(false);
  // 🎨 DESIGN: começa fechada direto no celular (sem piscar aberta
  // no primeiro carregamento); no servidor, começa aberta.
  const [sidebarAberta, setSidebarAberta] = useState(
    () => (typeof window === 'undefined' ? true : window.innerWidth >= 768)
  );
  const [usuario, setUsuario] = useState<{ nome: string; email: string } | null>(null);
  // 🎨 DESIGN (06/12/2026): lembra se o fechamento foi automático
  // (janela estreita/celular), para reabrir sozinho ao voltar ao desktop.
  const colapsoAutomatico = useRef(false);

  useEffect(() => {
    const validarSessao = async () => {
      const token = localStorage.getItem('ark_token');
      const userString = localStorage.getItem('ark_user');

      if (!token) {
        router.push('/login');
        return;
      }

      // 🔒 ETAPA 2 SEGURANÇA (2026-12-06): antes o painel só
      // conferia se existia qualquer valor em ark_token — qualquer
      // texto abria o painel. Agora a sessão é validada no
      // servidor (GET /api/auth/me). Se o token não vale mais, o
      // apiFetch limpa a sessão e volta para o login. Se o backend
      // estiver fora do ar no momento (ex.: Render acordando), a
      // falha de rede não tranca a tela: o painel abre e as
      // chamadas de gestão vão validar de novo quando o servidor
      // responder.
      try {
        const res = await apiFetch('/api/auth/me');
        if (!res.ok) return; // apiFetch já limpou a sessão e redirecionou
      } catch {
        console.error('Não foi possível validar a sessão no servidor; seguindo com o token guardado.');
      }

      setAutorizado(true);
      if (userString) {
        setUsuario(JSON.parse(userString));
      }
    };

    validarSessao();
  }, [router]);

  // 🎨 DESIGN (06/12/2026): menu colapsável no celular. Abaixo de 768px
  // a barra lateral começa fechada (antes ela comia ~40% da tela e
  // cortava os rótulos); ao voltar para o desktop (≥1024px) ela reabre
  // sozinha, só quando o fechamento foi automático — o botão manual do
  // dono continua valendo e não é desfeito pelo redimensionamento.
  useEffect(() => {
    const ajustarSidebar = () => {
      if (window.innerWidth < 768) {
        colapsoAutomatico.current = true;
        setSidebarAberta(false);
      } else if (window.innerWidth >= 1024 && colapsoAutomatico.current) {
        colapsoAutomatico.current = false;
        setSidebarAberta(true);
      }
    };
    ajustarSidebar();
    window.addEventListener('resize', ajustarSidebar);
    return () => window.removeEventListener('resize', ajustarSidebar);
  }, []);

  // 🟢 FUNÇÃO DE SAÍDA SEGURA: Limpa apenas a sessão do administrador
  const handleSairDoSistema = () => {
    limparSessao();
    router.push('/login');
  };

  if (!autorizado) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center font-medium text-emerald-800">
        Verificando credenciais...
      </div>
    );
  }

  // 🔒 ETAPA 1 SEGURANÇA (2026-12-06): o item "Cadastrar Admin" foi
  // removido do menu. O cadastro público de administrador foi fechado;
  // administradores passam a ser criados só no console do Firebase.
  const menuItens = [
    {
      nome: 'Painel Geral',
      href: '/dashboard',
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 3.055A9.003 9.003 0 1020.945 13H11V3.055z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z" />
        </svg>
      ),
    },
    {
    nome: 'Fluxo Financeiro', // 🟢 NOVO LINK INJETADO COM ÍCONE DE MOEDA (DIRETO PRO DIRETÓRIO NOVO)
    href: '/dashboard/financeiro',
    icone: (
      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
    {
      nome: 'Gerenciar Leads',
      href: '/dashboard/leads',
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
      ),
    },
    {
      // 👥 Módulo Comercial — Etapa 1: cadastro de clientes do pátio.
      nome: 'Clientes',
      href: '/dashboard/clientes',
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
        </svg>
      ),
    },
    {
      // 🧾 Módulo Comercial — Etapa 2: orçamentos do pátio.
      nome: 'Orçamentos',
      href: '/dashboard/orcamentos',
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
    },
    {
      // 🧾 Módulo Comercial — Etapa 3: preparação fiscal da NF-e.
      nome: 'Fiscal (NF-e)',
      href: '/dashboard/fiscal',
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m-6 4h6m-6 4h4m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
    },
    {
      // 🧾 Módulo Comercial — Etapa 4: emissão de NF-e (Notaas).
      nome: 'Notas Fiscais',
      href: '/dashboard/notas-fiscais',
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2zM9 7h6" />
        </svg>
      ),
    },
    {
      // 📧 Campanhas de e-mail (plano de 16/12/2026): públicos,
      // contatos com aceite, rascunhos, teste e envio.
      nome: 'Campanhas',
      href: '/dashboard/campanhas',
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      nome: 'Madeiras e Estoque',
      href: '/dashboard/produtos',
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
        </svg>
      ),
    },
    {
      // 🛡️ J1: Configurações ganha item no menu (a página existia
      // órfã, sem caminho para chegar nela).
      nome: 'Configurações',
      href: '/dashboard/configuracoes',
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
    {
      nome: 'Gerenciar Site',
      href: '/dashboard/site',
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
      ),
    },
  ];

  return (
    <div className="min-h-screen bg-stone-50 flex text-zinc-800 transition-all duration-300">

      {/* 🎨 DESIGN (06/12/2026): véu de fundo no celular quando o menu
          está aberto — tocar fora dele fecha a barra lateral. */}
      {sidebarAberta && (
        <button
          type="button"
          aria-label="Fechar menu"
          onClick={() => setSidebarAberta(false)}
          className="fixed inset-0 z-10 bg-zinc-950/50 md:hidden"
        />
      )}

      {/* SIDEBAR */}
      <aside
        className={`bg-emerald-950 text-emerald-300 flex flex-col justify-between fixed h-full border-r border-emerald-900/40 z-20 transition-all duration-300 ${
          // 🎨 DESIGN: no celular a barra fechada some da tela
          // (translate) em vez de ficar como coluna de ícones; no
          // desktop continua o comportamento anterior (w-64 / w-20).
          sidebarAberta ? 'w-64' : 'w-20 max-md:-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 flex items-center border-b border-emerald-900/60 px-5 gap-3 overflow-hidden whitespace-nowrap">
            <img src="/images/logo-ark.jpg" alt="Ark Eucalipto" className="h-9 w-9 rounded-full object-cover flex-shrink-0 ring-1 ring-emerald-400/30" />
            {sidebarAberta && (
              <span className="font-serif font-bold text-white tracking-wide text-lg transition-opacity duration-300">
                Ark Eucalipto
              </span>
            )}
          </div>

          <nav className="p-3 space-y-2">
            {menuItens.map((item) => {
              const ativo = pathname === item.href;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  // 🎨 DESIGN: no celular, navegar fecha o menu sozinho.
                  onClick={() => { if (window.innerWidth < 768) setSidebarAberta(false); }}
                  title={!sidebarAberta ? item.nome : ''}
                  className={`flex min-h-11 items-center gap-4 py-3 rounded-xl text-sm font-medium transition-all duration-200 group ${
                    sidebarAberta ? 'px-4' : 'justify-center px-0 mx-2'
                  } ${
                    ativo 
                      ? 'bg-emerald-400/10 text-emerald-50' 
                      : 'hover:bg-emerald-400/[0.06] hover:text-emerald-100'
                  }`}
                >
                  <span className={`${ativo ? 'text-emerald-300' : 'text-emerald-500 group-hover:text-emerald-400'}`}>
                    {item.icone}
                  </span>
                  
                  {sidebarAberta && (
                    <span className="truncate transition-opacity duration-300">
                      {item.nome}
                    </span>
                  )}
                </a>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-emerald-900/60 bg-emerald-950/80 overflow-hidden whitespace-nowrap">
          <div className={`flex flex-col ${sidebarAberta ? 'px-2' : 'items-center px-0'}`}>
            {sidebarAberta ? (
              <>
                <p className="text-xs font-semibold text-emerald-100 truncate">
                  {usuario?.nome || 'Administrador'}
                </p>
                <p className="text-[11px] text-emerald-500 truncate mt-0.5">
                  {usuario?.email || 'admin@ark.com'}
                </p>
              </>
            ) : (
              <div className="w-8 h-8 rounded-full bg-emerald-900 flex items-center justify-center font-bold text-xs text-emerald-300 uppercase">
                {(usuario?.nome || 'A').charAt(0)}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* ÁREA DO CONTEÚDO PRINCIPAL */}
      <div
        // 🎨 DESIGN (06/12/2026): min-w-0 é a correção do transbordo
        // horizontal — sem ele, o item flex cresce além da janela quando
        // o conteúdo interno é largo (era o que cortava o Gerenciar
        // Site). No celular o conteúdo não reserva mais espaço para a
        // barra fechada (pl-0; o pl-20/pl-64 só vale a partir de md).
        className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ${
          sidebarAberta ? 'pl-0 md:pl-64' : 'pl-0 md:pl-20'
        }`}
      >
        {/* NAVBAR SUPERIOR */}
        <header className="h-16 bg-white border-b border-stone-200 flex items-center justify-between px-4 sm:px-6 sticky top-0 z-10 shadow-sm shadow-stone-100/40">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSidebarAberta(!sidebarAberta)}
              className="min-h-11 min-w-11 flex items-center justify-center rounded-xl text-emerald-950 hover:bg-emerald-50 active:scale-95 border border-stone-200 hover:border-emerald-100 transition-all duration-200"
              aria-label="Alternar Menu"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                {sidebarAberta ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h10M4 18h16" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>
            <div className="text-xs text-stone-400 font-medium hidden sm:block">
              Vitória da Conquista - BA
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button 
              type="button"
              onClick={handleSairDoSistema}
              className="min-h-11 text-xs font-bold text-emerald-800 hover:text-white border border-emerald-200 hover:bg-emerald-600 px-3 sm:px-4 rounded-xl transition-all duration-200"
            >
              Sair do Sistema
            </button>
          </div>
        </header>

        {/* CONTEÚDO INTERNO */}
        <main className="p-3 sm:p-6 md:p-8 flex-1 min-w-0 w-full max-w-full overflow-x-clip animate-fadeIn">
          {children}
        </main>
      </div>
    </div>
  );
}
