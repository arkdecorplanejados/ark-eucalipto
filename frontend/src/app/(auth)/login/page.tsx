'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { salvarSessao } from '@/services/api';
import { guardarPerfil, normalizarPerfil, primeiraRotaPermitida } from '@/lib/permissoes';
import '../../(admin)/dashboard/hud.css'; // HUD do painel (login administrativo)

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    setCarregando(true);

    try {
      // 🟢 CORREÇÃO: Lê a variável de ambiente da Vercel (Render) ou usa o localhost se estiver testando nativo
      const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
      
      const resposta = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, senha }),
      });

      // Captura o texto bruto primeiro para evitar quebras silenciosas no Next.js
      const textoBruto = await resposta.text();
      let dados: any = {};

      try {
        dados = JSON.parse(textoBruto);
      } catch (e) {
        if (textoBruto.startsWith('<!DOCTYPE')) {
          throw new Error(`Erro (${resposta.status}): Rota de login inválida ou inacessível no servidor.`);
        }
        throw new Error(textoBruto || 'Resposta inesperada do servidor.');
      }

      if (!resposta.ok) {
        throw new Error(dados.error || dados.message || 'E-mail ou senha incorretos.');
      }

      // 1. Salva a sessão: o idToken (Etapa 2: o login agora devolve
      // o idToken verificável, e não mais o custom token) e o
      // refreshToken, usado para renovar a sessão sem pedir a senha.
      salvarSessao(dados.token, dados.refreshToken);

      // 2. 👥 ADMINISTRADORES: guarda o perfil da sessão
      // (uid/nome/e-mail/papel/permissões/dono) que monta o
      // menu filtrado. Backend antigo sem os campos novos cai
      // no fallback "dono temporário" de lib/permissoes.
      const perfil = normalizarPerfil(dados);
      if (perfil) {
        guardarPerfil(perfil);
      } else if (dados.usuario) {
        localStorage.setItem('ark_user', JSON.stringify(dados.usuario));
      }

      // 3. Redireciona para a primeira área que a pessoa pode
      // abrir (quem não tem 'relatorios' não cai na tela "sem
      // acesso" do Painel Geral logo ao entrar).
      router.push(primeiraRotaPermitida(perfil) || '/dashboard');

    } catch (err: any) {
      setErro(err.message || 'Não foi possível conectar ao servidor.');
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div className="ark-hud relative flex min-h-screen flex-col overflow-hidden">
      {/* anéis concêntricos HUD centrados atrás do cartão */}
      <svg aria-hidden="true" className="hud-aneis left-1/2 top-1/2 z-0 h-[880px] w-[880px] -translate-x-1/2 -translate-y-1/2 opacity-70" viewBox="0 0 400 400" fill="none">
        <g className="hud-girar">
          <circle cx="200" cy="200" r="188" stroke="rgba(212,175,55,0.35)" strokeWidth="10" strokeDasharray="70 26 18 26" />
          <circle cx="200" cy="200" r="158" stroke="rgba(47,214,122,0.4)" strokeWidth="2" strokeDasharray="4 10" />
        </g>
        <g className="hud-girar-reverso">
          <circle cx="200" cy="200" r="128" stroke="rgba(232,193,90,0.5)" strokeWidth="5" strokeDasharray="90 40 14 40" />
          <circle cx="200" cy="200" r="96" stroke="rgba(47,214,122,0.35)" strokeWidth="1.5" />
        </g>
        <circle cx="200" cy="200" r="62" stroke="rgba(212,175,55,0.25)" strokeWidth="1" strokeDasharray="2 7" />
      </svg>

      <div className="relative z-10 px-6 pt-5 sm:px-10">
        <a href="https://www.arkeucalipto.com.br" className="group inline-flex min-h-11 items-center gap-2 text-xs font-medium text-zinc-400 transition-colors hover:text-emerald-600">
          <span className="transition-transform group-hover:-translate-x-1">←</span> Voltar para o site público
        </a>
      </div>

      <main className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 items-center gap-14 px-6 pb-14 pt-20 sm:px-10 lg:grid-cols-2 lg:gap-10 lg:pt-16">
        {/* BANNER: centro de comando */}
        <section className="order-2 text-center lg:order-1 lg:text-left">
          <span className="inline-block rounded-full border border-emerald-900/50 bg-emerald-950/50 px-3 py-1 text-xs font-bold uppercase tracking-widest text-emerald-500">
            Portal Administrativo
          </span>
          <h1 className="mt-6 font-serif text-4xl font-bold leading-tight text-white xl:text-5xl">
            Centro de comando Ark Eucalipto.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-zinc-400 lg:mx-0 xl:text-base">
            O painel administrativo Ark permite que você gerencie orçamentos, produtos e configurações de forma rápida e segura.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-6 text-xs text-zinc-500 lg:justify-start">
            <span className="flex items-center gap-2">
              <span className="hud-pulso h-2 w-2 rounded-full bg-emerald-500" />
              Sistemas Online
            </span>
            <span>📍 Vitória da Conquista - BA</span>
          </div>
        </section>

        {/* CARTÃO DE ACESSO: vidro HUD + medalhão da logo */}
        <section className="order-1 lg:order-2">
          <div className="relative mx-auto w-full max-w-md">
            <span aria-hidden="true" className="login-reticula login-reticula-tl" />
            <span aria-hidden="true" className="login-reticula login-reticula-tr" />
            <span aria-hidden="true" className="login-reticula login-reticula-bl" />
            <span aria-hidden="true" className="login-reticula login-reticula-br" />

            {/* logo oficial exata (asset do app instalável), sem redesenhar */}
            <div className="login-medalhao absolute -top-16 left-1/2 z-20 h-32 w-32 -translate-x-1/2 p-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icons/icon-512.png" alt="Ark Eucalipto" className="h-full w-full object-cover" />
            </div>

            <div className="hud-painel hud-varrer px-7 pb-9 pt-24 sm:px-10">
              <div className="mb-8 text-center">
                <p className="hud-rotulo mb-3">Administrativo · acesso restrito</p>
                <h2 className="text-3xl font-black uppercase tracking-wide text-white">
                  Acesso Restrito
                </h2>
                <p className="mt-2 text-sm text-zinc-500">
                  Olá! Identifique-se para entrar no sistema.
                </p>
              </div>

              {erro && (
                <div className="mb-6 flex items-start gap-3 border border-rose-500/40 bg-rose-950/60 p-4 text-sm font-medium text-rose-200">
                  <span>⚠️</span>
                  <div>{erro}</div>
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-5">
                {/* Campo de E-mail */}
                <div>
                  <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    E-mail Corporativo
                  </label>
                  <div className="relative">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-9 9m4.5-1.206a8.959 8.959 0 01-4.5 1.206" />
                      </svg>
                    </div>
                    <input
                      type="email"
                      required
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@ark.com"
                      className="min-h-11 w-full py-3.5 pl-12 pr-4 text-base text-zinc-900 placeholder-zinc-400 transition-all focus:outline-none sm:text-sm"
                    />
                  </div>
                </div>

                {/* Campo de Senha */}
                <div>
                  <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    Senha de Acesso
                  </label>
                  <div className="relative">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 00-2 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                      </svg>
                    </div>
                    <input
                      type={mostrarSenha ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={senha}
                      onChange={(e) => setSenha(e.target.value)}
                      placeholder="••••••••"
                      className="min-h-11 w-full py-3.5 pl-12 pr-16 text-base text-zinc-900 placeholder-zinc-400 transition-all focus:outline-none sm:text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setMostrarSenha(!mostrarSenha)}
                      className="absolute right-1 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center px-2 text-xs font-semibold text-zinc-400 hover:text-emerald-600"
                    >
                      {mostrarSenha ? 'Ocultar' : 'Mostrar'}
                    </button>
                  </div>
                </div>

                {/* Botão de Entrar */}
                <button
                  type="submit"
                  disabled={carregando}
                  className="mt-2 flex h-12 w-full items-center justify-center gap-3 bg-emerald-600 text-sm font-bold text-white shadow-md transition-all hover:bg-emerald-700 disabled:bg-emerald-400"
                >
                  {carregando ? (
                    <>
                      <svg className="h-5 w-5 animate-spin text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                      Processando...
                    </>
                  ) : (
                    'ENTRAR NO SISTEMA'
                  )}
                </button>
              </form>
            </div>
          </div>
        </section>
      </main>

      <div className="relative z-10 pb-6 text-center text-xs text-zinc-400">
        &copy; {new Date().getFullYear()} Ark Eucalipto Admin.
      </div>
    </div>
  );
}
