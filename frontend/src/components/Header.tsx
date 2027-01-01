'use client';

import { useState } from 'react';
import { Phone, Menu, X, ShoppingCart, ChevronDown } from 'lucide-react';
import Link from 'next/link';
// 🟢 ETAPA 4: Contador do carrinho no cabeçalho
import { useCarrinho } from '@/contexts/CarrinhoContext';

interface HeaderProps {
  config: any;
  whatsappLimpo: string;
  menuAberto: boolean;
  setMenuAberto: (aberto: boolean) => void;
}

export default function Header({ config, whatsappLimpo, menuAberto, setMenuAberto }: HeaderProps) {
  const { totalItens } = useCarrinho();
  // 📚 Sub-menu "Guias" (Google+IA, aprovado 16/12/2026): agrupa o
  // guia de bitolas e as páginas de compra, sem duplicar item solto.
  const [guiasAbertoMobile, setGuiasAbertoMobile] = useState(false);
  const guias = [
    { label: 'Guia de bitolas', href: '/guia-de-bitolas' },
    { label: 'In natura ou tratado?', href: '/mourao-in-natura-ou-tratado' },
    { label: 'Quantos mourões p/ 100 m?', href: '/quantos-mouroes-para-100-metros-de-cerca' },
    { label: 'Mourão em Vitória da Conquista', href: '/mourao-de-eucalipto-em-vitoria-da-conquista' },
  ];
  // 🏢 Sub-menu "Para Empresas" (páginas B2B, aprovado 18/12/2026).
  const [empresasAbertoMobile, setEmpresasAbertoMobile] = useState(false);
  const empresas = [
    { label: 'Escora para laje', href: '/escora-de-eucalipto-para-laje' },
    { label: 'Cercamento de rodovias e obras', href: '/mourao-para-cercamento-de-rodovias-e-obras' },
    { label: 'Cerca de gado', href: '/mourao-para-cerca-de-gado' },
  ];
  // 🧮 Links fixos do menu (calculadora/guia/acompanhar): o menu do
  // painel pode já ter algum deles — filtrar para não duplicar.
  const menuPainel = (config?.menu || []).filter((link: any) => {
    const titulo = String(link.titulo || link.label || '').toLowerCase();
    return !titulo.includes('calculadora') && !titulo.includes('guia') && !titulo.includes('acompanhar') && !titulo.includes('empresa');
  });
  // Otimização dinâmica da URL do Cloudinary para injetar f_auto,q_auto automaticamente
  const otimizarLogoUrl = (url: string) => {
    if (!url) return '';
    if (url.includes('cloudinary.com') && !url.includes('f_auto')) {
      return url.replace('/image/upload/', '/image/upload/f_auto,q_auto/');
    }
    return url;
  };

  return (
    <header className="bg-white sticky top-0 z-50 border-b border-stone-100 shadow-md">
      <div className="max-w-7xl mx-auto px-6 h-28 flex items-center justify-between gap-4">
        
        {/* LOGO CLOUDINARY */}
        <div className="flex-shrink-0">
          <a href="/" className="block transition-transform hover:scale-105 py-2">
            {config?.logoUrl ? (
              <img 
                src={otimizarLogoUrl(config.logoUrl)} 
                alt="Ark Eucalipto" 
                width={285} 
                height={96} 
                className="h-20 md:h-24 w-auto object-contain max-w-[280px] drop-shadow-md select-none" 
              />
            ) : (
              <div className="flex flex-col">
                <span className="text-2xl font-serif font-black text-emerald-950 tracking-tight leading-none">Ark Eucalipto</span>
                <span className="text-[10px] uppercase font-black tracking-widest text-emerald-800 mt-1">Madeiras In Natura</span>
              </div>
            )}
          </a>
        </div>
        
        {/* NAVEGAÇÃO DESKTOP */}
        <nav className="hidden lg:flex items-center gap-4 xl:gap-7">
          {menuPainel.map((link: any, index: number) => (
            <a 
              key={index} 
              href={link.url || link.href} 
              className="group relative text-sm font-bold text-zinc-600 hover:text-emerald-900 py-2 block transition-colors"
            >
              {link.titulo || link.label}
              <span className="absolute bottom-0 left-0 w-full h-[2px] bg-emerald-700 scale-x-0 group-hover:scale-x-100 transition-transform origin-left duration-300" />
            </a>
          ))}
          <a
            href="/#calculadora"
            className="group relative text-sm font-bold text-zinc-600 hover:text-emerald-900 py-2 block transition-colors whitespace-nowrap"
          >
            Calculadora
            <span className="absolute bottom-0 left-0 w-full h-[2px] bg-emerald-700 scale-x-0 group-hover:scale-x-100 transition-transform origin-left duration-300" />
          </a>
          <div className="group relative">
            <button
              type="button"
              aria-haspopup="true"
              className="relative text-sm font-bold text-zinc-600 hover:text-emerald-900 py-2 flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              Guias
              <ChevronDown className="w-3.5 h-3.5 transition-transform duration-300 group-hover:rotate-180 group-focus-within:rotate-180" />
              <span className="absolute bottom-0 left-0 w-full h-[2px] bg-emerald-700 scale-x-0 group-hover:scale-x-100 transition-transform origin-left duration-300" />
            </button>
            <div className="absolute left-1/2 -translate-x-1/2 top-full pt-3 invisible opacity-0 translate-y-1 group-hover:visible group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:visible group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-all duration-200 z-50">
              <div className="bg-white border border-stone-100 shadow-xl rounded-2xl py-2 min-w-64 overflow-hidden">
                {guias.map((guia) => (
                  <a
                    key={guia.href}
                    href={guia.href}
                    className="group/item relative block px-5 py-2.5 text-sm font-bold text-zinc-600 hover:text-emerald-900 hover:bg-emerald-50 focus-visible:text-emerald-900 focus-visible:bg-emerald-50 focus-visible:outline-none transition-colors whitespace-nowrap"
                  >
                    {guia.label}
                    <span className="absolute bottom-0 left-5 right-5 h-[2px] bg-emerald-700 scale-x-0 group-hover/item:scale-x-100 group-focus-visible/item:scale-x-100 transition-transform origin-left duration-300" />
                  </a>
                ))}
              </div>
            </div>
          </div>
          <div className="group relative">
            <button
              type="button"
              aria-haspopup="true"
              className="relative text-sm font-bold text-zinc-600 hover:text-emerald-900 py-2 flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              Para Empresas
              <ChevronDown className="w-3.5 h-3.5 transition-transform duration-300 group-hover:rotate-180 group-focus-within:rotate-180" />
              <span className="absolute bottom-0 left-0 w-full h-[2px] bg-emerald-700 scale-x-0 group-hover:scale-x-100 transition-transform origin-left duration-300" />
            </button>
            <div className="absolute left-1/2 -translate-x-1/2 top-full pt-3 invisible opacity-0 translate-y-1 group-hover:visible group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:visible group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-all duration-200 z-50">
              <div className="bg-white border border-stone-100 shadow-xl rounded-2xl py-2 min-w-64 overflow-hidden">
                {empresas.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    className="group/item relative block px-5 py-2.5 text-sm font-bold text-zinc-600 hover:text-emerald-900 hover:bg-emerald-50 focus-visible:text-emerald-900 focus-visible:bg-emerald-50 focus-visible:outline-none transition-colors whitespace-nowrap"
                  >
                    {item.label}
                    <span className="absolute bottom-0 left-5 right-5 h-[2px] bg-emerald-700 scale-x-0 group-hover/item:scale-x-100 group-focus-visible/item:scale-x-100 transition-transform origin-left duration-300" />
                  </a>
                ))}
              </div>
            </div>
          </div>
          <a
            href="/acompanhar"
            className="group relative text-sm font-bold text-zinc-600 hover:text-emerald-900 py-2 block transition-colors whitespace-nowrap"
          >
            <span className="xl:hidden">Acompanhar</span>
            <span className="hidden xl:inline">Acompanhar pedido</span>
            <span className="absolute bottom-0 left-0 w-full h-[2px] bg-emerald-700 scale-x-0 group-hover:scale-x-100 transition-transform origin-left duration-300" />
          </a>
        </nav>

        {/* REDES SOCIAIS E ORÇAMENTO */}
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-4 border-r border-stone-200 pr-6 hidden sm:flex">
            <a 
              href="https://instagram.com/arkeucalipto" 
              target="_blank" 
              rel="noopener noreferrer" 
              aria-label="Acesse nosso perfil no Instagram" 
              className="text-zinc-500 hover:text-emerald-800 transition-all hover:scale-110 p-1"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg>
            </a>
            <a 
              href="https://facebook.com/arkeucalipto" 
              target="_blank" 
              rel="noopener noreferrer" 
              aria-label="Acesse nossa página no Facebook" 
              className="text-zinc-500 hover:text-emerald-800 transition-all hover:scale-110 p-1"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>
            </a>
          </div>

          <a 
            href={`https://wa.me/${whatsappLimpo}?text=Olá!%20Gostaria%20de%20solicitar%20um%20orçamento%20de%20eucalipto%20in%20natura.`} 
            target="_blank" 
            rel="noopener noreferrer"
            className="bg-emerald-800 text-white px-6 py-3.5 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-emerald-900 transition-all shadow-sm flex items-center gap-2 whitespace-nowrap hidden sm:flex"
          >
            <Phone className="w-3.5 h-3.5" /> Cotar Agora
          </a>

          {/* 🛒 ETAPA 4: Carrinho com contador */}
          <Link
            href="/carrinho"
            aria-label={`Ver carrinho (${totalItens} ${totalItens === 1 ? 'item' : 'itens'})`}
            className="relative p-2.5 text-zinc-600 hover:text-emerald-800 transition-colors"
          >
            <ShoppingCart className="w-6 h-6" />
            {totalItens > 0 && (
              <span className="absolute -top-0.5 -right-0.5 bg-emerald-700 text-white text-[10px] font-black rounded-full min-w-5 h-5 px-1 flex items-center justify-center">
                {totalItens > 99 ? '99+' : totalItens}
              </span>
            )}
          </Link>

          <button 
            onClick={() => setMenuAberto(!menuAberto)} 
            aria-label={menuAberto ? "Fechar menu" : "Abrir menu"} 
            className="lg:hidden p-2 text-zinc-700 hover:text-emerald-800 transition-colors focus:outline-none"
          >
            {menuAberto ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* MOBILE PANEL */}
      {menuAberto && (
        <div className="lg:hidden bg-white border-t border-stone-100 px-6 py-6 space-y-4 shadow-inner">
          <nav className="flex flex-col gap-4">
            {menuPainel.map((link: any, index: number) => (
              <a 
                key={index} 
                href={link.url || link.href} 
                onClick={() => setMenuAberto(false)} 
                className="text-base font-bold text-zinc-700 hover:text-emerald-900"
              >
                {link.titulo || link.label}
              </a>
            ))}
            <a
              href="/#calculadora"
              onClick={() => setMenuAberto(false)}
              className="text-base font-bold text-zinc-700 hover:text-emerald-900"
            >
              Calculadora
            </a>
            <div>
              <button
                type="button"
                aria-expanded={guiasAbertoMobile}
                onClick={() => setGuiasAbertoMobile(!guiasAbertoMobile)}
                className="w-full min-h-[44px] flex items-center justify-between text-base font-bold text-zinc-700 hover:text-emerald-900"
              >
                Guias
                <ChevronDown className={`w-4 h-4 transition-transform duration-300 ${guiasAbertoMobile ? 'rotate-180' : ''}`} />
              </button>
              {guiasAbertoMobile && (
                <div className="pl-4 border-l-2 border-emerald-100 ml-1">
                  {guias.map((guia) => (
                    <a
                      key={guia.href}
                      href={guia.href}
                      onClick={() => setMenuAberto(false)}
                      className="min-h-[44px] flex items-center text-base font-bold text-zinc-600 hover:text-emerald-900"
                    >
                      {guia.label}
                    </a>
                  ))}
                </div>
              )}
            </div>
            <div>
              <button
                type="button"
                aria-expanded={empresasAbertoMobile}
                onClick={() => setEmpresasAbertoMobile(!empresasAbertoMobile)}
                className="w-full min-h-[44px] flex items-center justify-between text-base font-bold text-zinc-700 hover:text-emerald-900"
              >
                Para Empresas
                <ChevronDown className={`w-4 h-4 transition-transform duration-300 ${empresasAbertoMobile ? 'rotate-180' : ''}`} />
              </button>
              {empresasAbertoMobile && (
                <div className="pl-4 border-l-2 border-emerald-100 ml-1">
                  {empresas.map((item) => (
                    <a
                      key={item.href}
                      href={item.href}
                      onClick={() => setMenuAberto(false)}
                      className="min-h-[44px] flex items-center text-base font-bold text-zinc-600 hover:text-emerald-900"
                    >
                      {item.label}
                    </a>
                  ))}
                </div>
              )}
            </div>
            <a
              href="/acompanhar"
              onClick={() => setMenuAberto(false)}
              className="text-base font-bold text-zinc-700 hover:text-emerald-900"
            >
              Acompanhar pedido
            </a>
          </nav>
          <div className="pt-4 border-t border-stone-100 flex flex-col gap-4">
            <div className="flex gap-4 justify-center py-2">
              <a href="https://instagram.com/arkeucalipto" target="_blank" rel="noopener noreferrer" aria-label="Instagram da Ark Eucalipto" className="text-zinc-500">Instagram</a>
              <a href="https://facebook.com/arkeucalipto" target="_blank" rel="noopener noreferrer" aria-label="Facebook da Ark Eucalipto" className="text-zinc-500">Facebook</a>
            </div>
            <a href={`https://wa.me/${whatsappLimpo}?text=Olá!%20Gostaria%20de%20solicitar%20um%20orçamento.`} target="_blank" rel="noopener noreferrer" className="bg-emerald-800 text-white text-center py-4 rounded-xl text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2">
              <Phone className="w-4 h-4" /> Cotar Agora
            </a>
            {/* 🛒 ETAPA 4: Carrinho no menu mobile */}
            <Link
              href="/carrinho"
              onClick={() => setMenuAberto(false)}
              className="bg-zinc-900 text-white text-center py-4 rounded-xl text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2"
            >
              <ShoppingCart className="w-4 h-4" /> Ver carrinho {totalItens > 0 ? `(${totalItens})` : ''}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
