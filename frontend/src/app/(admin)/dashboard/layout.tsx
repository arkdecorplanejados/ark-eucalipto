'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { apiFetch, limparSessao } from '@/services/api';
import './hud.css'; // HUD centro de comando (só painel administrativo)
import {
  EVENTO_PERFIL,
  guardarPerfil,
  normalizarPerfil,
  obterPerfilGuardado,
  podeAcessarRota,
  primeiraRotaPermitida,
  rotuloPapel,
  temPermissao,
  TODAS_PERMISSOES,
  type PerfilSessao,
  type Permissao,
} from '@/lib/permissoes';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [autorizado, setAutorizado] = useState(false);
  // 👥 ADMINISTRADORES: perfil com papel/permissões vindo do
  // /api/auth/me. Monta o menu filtrado e barra rota digitada
  // sem acesso (a autorização de verdade é do servidor).
  const [perfil, setPerfil] = useState<PerfilSessao | null>(null);
  // Sessão válida mas sem cadastro ativo de administrador
  // (403 do /me: desativado ou fora da lista).
  const [semCadastro, setSemCadastro] = useState(false);
  // 🎨 DESIGN: começa fechada direto no celular (sem piscar aberta
  // no primeiro carregamento); no servidor, começa aberta.
  const [sidebarAberta, setSidebarAberta] = useState(
    () => (typeof window === 'undefined' ? true : window.innerWidth >= 768)
  );
  const usuario = perfil;
  // HUD: relógio ao vivo do centro de comando.
  const [agora, setAgora] = useState<Date | null>(null);
  useEffect(() => {
    setAgora(new Date());
    const t = setInterval(() => setAgora(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  // 🎨 DESIGN (06/12/2026): lembra se o fechamento foi automático
  // (janela estreita/celular), para reabrir sozinho ao voltar ao desktop.
  const colapsoAutomatico = useRef(false);

  useEffect(() => {
    const validarSessao = async () => {
      const token = localStorage.getItem('ark_token');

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
      // falha de rede não tranca a tela: o painel abre com o
      // perfil guardado no login e as chamadas de gestão vão
      // validar de novo quando o servidor responder.
      //
      // 👥 ADMINISTRADORES (19/12/2026): o /me agora devolve
      // papel/permissões/dono; o perfil é guardado na sessão e
      // monta o menu. Resposta 403 = conta sem cadastro ativo
      // de administrador (desativada ou fora da lista): tela
      // amigável em vez de painel vazio. Backend antigo sem os
      // campos novos cai no fallback "dono temporário" de
      // lib/permissoes (janela de deploy; backend publica
      // primeiro).
      try {
        const res = await apiFetch('/api/auth/me');
        if (res.status === 401) return; // apiFetch já limpou a sessão e redirecionou
        if (res.status === 403) {
          setSemCadastro(true);
          setAutorizado(true);
          return;
        }
        if (res.ok) {
          const dados = await res.json().catch(() => null);
          const perfilServidor = normalizarPerfil(dados);
          if (perfilServidor) {
            guardarPerfil(perfilServidor);
            setPerfil(perfilServidor);
            setAutorizado(true);
            return;
          }
        }
        // Resposta inesperada do servidor: segue com o perfil
        // guardado, como na falha de rede.
        console.error('Resposta inesperada ao validar a sessão; seguindo com o perfil guardado.');
      } catch {
        console.error('Não foi possível validar a sessão no servidor; seguindo com o token guardado.');
      }

      const guardado = obterPerfilGuardado();
      // Sem perfil guardado e sem resposta do servidor, mantém
      // o comportamento anterior ao pacote (painel abre, menu
      // completo) para o dono não ficar trancado fora numa
      // queda do backend; as chamadas de gestão continuam
      // barradas no servidor até ele responder.
      setPerfil(
        guardado || {
          uid: '',
          nome: 'Administrador',
          email: '',
          papel: 'dono',
          permissoes: [...TODAS_PERMISSOES],
          dono: true,
          legado: true,
        }
      );
      setAutorizado(true);
    };

    validarSessao();
  }, [router]);

  // "Meus dados" (Administradores) avisa quando nome/e-mail
  // mudam: o rodapé do menu atualiza sem recarregar a página.
  useEffect(() => {
    const aoAtualizar = (evento: Event) => {
      const novo = (evento as CustomEvent<PerfilSessao>).detail;
      if (novo) setPerfil(novo);
    };
    window.addEventListener(EVENTO_PERFIL, aoAtualizar);
    return () => window.removeEventListener(EVENTO_PERFIL, aoAtualizar);
  }, []);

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
      <div className="ark-hud min-h-screen flex items-center justify-center font-bold uppercase tracking-[0.3em] text-emerald-300">
        Verificando credenciais...
      </div>
    );
  }

  // Conta autenticada, mas sem cadastro ativo de administrador
  // (desativada ou removida da lista): não abre área nenhuma.
  if (semCadastro) {
    return (
      <div className="ark-hud min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <h1 className="font-serif text-xl font-black uppercase tracking-tight text-zinc-900">
            Acesso não liberado
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-600">
            Esta conta não está ativa como administradora da Ark Eucalipto. Se você
            trabalha com a gente, peça ao dono para conferir o seu cadastro em
            Administradores.
          </p>
          <button
            type="button"
            onClick={handleSairDoSistema}
            className="mt-6 min-h-11 w-full rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white transition-colors hover:bg-emerald-900"
          >
            Sair e entrar com outra conta
          </button>
        </div>
      </div>
    );
  }

  // 👥 ADMINISTRADORES (19/12/2026): cada item declara o acesso
  // exigido e o menu só mostra o que a pessoa pode abrir.
  // Painel Geral exige 'relatorios' (sem ela, some do menu);
  // Gerenciar Site abre para quem tem site, pedidos ou fiscal
  // (as abas internas são filtradas na própria página);
  // Configurações (backup/auditoria) e Administradores são só
  // do dono. Esconder é cosmética: a API barra com 403 quem
  // chamar direto sem permissão.
  const menuItens = [
    {
      nome: 'Painel Geral',
      href: '/dashboard',
      acesso: ['relatorios'] as Permissao[],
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
    acesso: ['financeiro'] as Permissao[],
    icone: (
      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
    {
      nome: 'Gerenciar Leads',
      href: '/dashboard/leads',
      acesso: ['leads_campanhas'] as Permissao[],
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
      acesso: ['comercial'] as Permissao[],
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
      acesso: ['comercial'] as Permissao[],
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
    },
    {
      // 🧾 Módulo Comercial — NF-e numa área só, modelo SG (Etapa 9):
      // notas + configuração fiscal em abas dentro de Notas Fiscais.
      nome: 'Notas Fiscais',
      href: '/dashboard/notas-fiscais',
      acesso: ['fiscal'] as Permissao[],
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
      acesso: ['leads_campanhas'] as Permissao[],
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      nome: 'Madeiras e Estoque',
      href: '/dashboard/produtos',
      acesso: ['produtos_estoque'] as Permissao[],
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
      acesso: 'dono' as const,
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
    {
      // 👥 ADMINISTRADORES: só o dono vê e acessa. Meus dados,
      // lista, convite com permissões, desativar e remover.
      nome: 'Administradores',
      href: '/dashboard/administradores',
      acesso: 'dono' as const,
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
        </svg>
      ),
    },
    {
      nome: 'Gerenciar Site',
      href: '/dashboard/site',
      acesso: ['site', 'pedidos', 'fiscal'] as Permissao[],
      icone: (
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
      ),
    },
  ];

  const menuVisivel = menuItens.filter((item) =>
    item.acesso === 'dono'
      ? perfil?.dono === true
      : item.acesso.some((p) => temPermissao(perfil, p))
  );

  // Rota digitada na mão sem acesso à área: a página nem monta
  // (nenhuma chamada de gestão dispara) e a pessoa vê a tela
  // amigável com o caminho para a primeira área dela.
  const rotaPermitida = podeAcessarRota(perfil, pathname || '/dashboard');
  const rotaInicial = primeiraRotaPermitida(perfil);

  return (
    <div className="ark-hud min-h-screen flex transition-all duration-300">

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
        className={`bg-[#03130b]/95 backdrop-blur text-emerald-300 flex flex-col justify-between fixed h-full border-r border-amber-400/20 shadow-[18px_0_50px_rgba(0,0,0,0.55)] z-20 transition-all duration-300 ${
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
            {menuVisivel.map((item) => {
              const ativo =
                pathname === item.href ||
                (item.href !== '/dashboard' && pathname?.startsWith(`${item.href}/`));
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
                      ? 'bg-gradient-to-r from-emerald-400/20 via-emerald-400/10 to-transparent text-emerald-50 shadow-[inset_3px_0_0_#e8c15a,0_0_24px_rgba(47,214,122,0.18)]' 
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
                {usuario && (
                  <p className="text-[11px] font-bold text-emerald-400 truncate mt-0.5">
                    {rotuloPapel(usuario.papel)}
                  </p>
                )}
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
        <header className="h-16 bg-[#04150c]/90 backdrop-blur border-b border-amber-400/20 flex items-center justify-between px-4 sm:px-6 sticky top-0 z-10 shadow-[0_14px_40px_rgba(0,0,0,0.5)]">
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
            <div className="hidden sm:block">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.3em] text-amber-300">Centro de comando</p>
              <p className="text-xs font-medium text-emerald-200/70">
                Vitória da Conquista - BA{agora ? ` · ${agora.toLocaleDateString('pt-BR')} · ${agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}
                {' '}<span className="hud-pulso inline-block h-2 w-2 rounded-full bg-emerald-400 align-middle" aria-hidden="true" />
              </p>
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
        <main className="p-3 sm:p-5 lg:p-6 flex-1 min-w-0 w-full max-w-full overflow-x-clip animate-fadeIn">
          {rotaPermitida ? (
            children
          ) : (
            <div className="mx-auto w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-sm sm:p-8">
              <h1 className="font-serif text-xl font-black uppercase tracking-tight text-zinc-900">
                Sem acesso a esta área
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-zinc-600">
                {perfil
                  ? `O seu acesso (${rotuloPapel(perfil.papel)}) não inclui esta parte do painel. `
                  : 'O seu acesso não inclui esta parte do painel. '}
                Se você precisa dela para trabalhar, peça ao dono para liberar em
                Administradores.
              </p>
              {rotaInicial ? (
                <a
                  href={rotaInicial}
                  className="mt-6 flex min-h-11 w-full items-center justify-center rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white transition-colors hover:bg-emerald-900"
                >
                  Ir para a minha área
                </a>
              ) : (
                <p className="mt-6 rounded-xl bg-amber-50 p-3 text-xs font-medium text-amber-900">
                  Nenhuma área está liberada para a sua conta ainda.
                </p>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
