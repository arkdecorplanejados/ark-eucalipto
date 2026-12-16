'use client';

import { useState, useEffect } from 'react';
import { Search, Calculator } from 'lucide-react';
import Link from 'next/link';
import Diferenciais from '@/components/Diferenciais';
import Setores from '@/components/Setores';
import CalculadoraMadeira from '@/components/CalculadoraMadeira';
import { formatarCentavos } from '@/lib/precos';
// 🏷️ G3 (Pacote Admin 10): preço efetivo e "de/por" da promoção.
import { infoPrecoProduto, formatarDataCurta } from '@/lib/promocao';
import EtiquetaPromocao from '@/components/EtiquetaPromocao';
import { mapearEtiqueta } from '@/lib/produtos-padrao';

interface Produto {
  id: string;
  nome: string;
  descricao?: string;
  categoria: string;
  visivel: boolean;
  preco?: string;
    imagemUrl?: string;
    etiqueta?: 'promocao' | 'baixou-preco';
  precoPromocional?: string;
  promocaoInicio?: string;
  promocaoFim?: string;
}

// 🟢 Dados padrão para garantir que o Googlebot sempre encontre conteúdo HTML completo
const CONFIG_FALLBACK = {
  whatsapp: '5577998060448',
  slides: [
    {
      id: 'slide-1',
      imagem: 'https://images.unsplash.com/photo-1542601906990-b4d3fb778b09',
      titulo: 'Ark Eucalipto In Natura',
      subtitulo: 'Alta qualidade, rigidez estrutural e sustentabilidade com faturamento direto de Vitória da Conquista para toda a Bahia.',
    },
  ],
  parallax: {
    logistica: {
      titulo: 'Logística Pesada e Entrega Programada',
      subtitulo: 'Abastecemos canteiros de obras, estruturas rurais e indústrias com faturamento direto da fonte em qualquer região do estado.',
      imagemUrl: 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&q=80&w=1600',
    },
    catalogo: {
      imagemUrl: 'https://images.unsplash.com/photo-1513836279014-a89f7a76ae86?auto=format&fit=crop&q=80&w=1600',
    },
  },
  produtosVitrine: [
    {
      id: 'prod-1',
      nome: 'Mourão de Eucalipto',
      descricao: 'Madeira robusta de alta densidade selecionada diretamente na fonte para cercas e estruturas rurais.',
      categoria: 'rural',
      visivel: true,
      preco: 'Sob Consulta',
    },
    {
      id: 'prod-2',
      nome: 'Escora de Eucalipto',
      descricao: 'Eucalipto in natura de alta resistência mecânica para escoramento de lajes e vigas na construção civil.',
      categoria: 'innatura',
      visivel: true,
      preco: 'Sob Consulta',
    },
    {
      id: 'prod-3',
      nome: 'Lenha Selecionada',
      descricao: 'Biomassa e lenha de alto rendimento calórico para pizzarias, olarias e caldeiras industriais.',
      categoria: 'lenha',
      visivel: true,
      preco: 'Sob Consulta',
    },
  ],
};

export default function PublicPage() {
  const [slideAtivo, setSlideAtivo] = useState<number>(0);
  // 🟢 Inicializa com dados estáticos para renderização imediata no SSR
  const [config, setConfig] = useState<any>(CONFIG_FALLBACK);
  const [termoBusca, setTermoBusca] = useState<string>('');
  const [categoriaAtiva, setCategoriaAtiva] = useState<string>('todos');

  const otimizarImagemUrl = (url: string) => {
    if (!url) return '';
    if (url.includes('cloudinary.com') && !url.includes('f_auto')) {
      return url.replace('/image/upload/', '/image/upload/f_auto,q_auto/');
    }
    return url;
  };

  useEffect(() => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
    fetch(`${apiUrl}/api/site/config`)
      .then((res) => res.json())
      .then((data) => {
        if (data && typeof data === 'object') {
          setConfig((prev: any) => ({ ...prev, ...data }));
        }
      })
      .catch((err) => {
        console.error('Erro ao carregar dados dinâmicos da Home:', err);
      });
  }, []);

  // 🧭 CORREÇÃO ROLAGEM ÂNCORA (2026-12-16): ao chegar na home com hash
  // (ex.: /#calculadora vindo de outra página ou URL direta), o navegador
  // rola uma única vez sobre o layout inicial curto. Depois o conteúdo
  // assíncrono (Diferenciais/Setores e catálogo 3 placeholders → produtos
  // reais) entra acima da calculadora e empurra a seção para baixo,
  // deixando a tela parada no meio dos produtos. Aqui reaplicamos a
  // rolagem para o hash enquanto a altura da página muda, por até 4s,
  // e paramos na hora se o usuário rolar manualmente. Vale para
  // qualquer âncora da home (#calculadora, #catalogo, #diferenciais...).
  useEffect(() => {
    if (!window.location.hash) return;

    let cancelado = false;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const inicio = Date.now();
    const JANELA_MS = 4000;

    const rolarParaHash = () => {
      if (cancelado || Date.now() - inicio > JANELA_MS) return;
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id) return;
      const el = document.getElementById(id);
      if (!el) return;
      // Só rola se ainda não estiver alinhado (respeita scroll-margin),
      // para não gerar tremida quando já está no lugar certo.
      const margem = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
      if (Math.abs(el.getBoundingClientRect().top - margem) > 4) {
        el.scrollIntoView({ block: 'start', behavior: 'auto' });
      }
    };

    const agendar = () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(rolarParaHash, 60);
    };

    const cancelar = () => {
      cancelado = true;
    };
    const cancelarPorTecla = (e: KeyboardEvent) => {
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key)) {
        cancelado = true;
      }
    };

    window.addEventListener('wheel', cancelar, { passive: true });
    window.addEventListener('touchmove', cancelar, { passive: true });
    window.addEventListener('keydown', cancelarPorTecla);

    // Reancora quando a altura da página muda (seções/catálogo carregando).
    const observer = new ResizeObserver(agendar);
    observer.observe(document.body);

    // Tentativas iniciais e de reserva enquanto o conteúdo estabiliza.
    const raf = requestAnimationFrame(rolarParaHash);
    const timers = [250, 750, 1500, 2500].map((ms) => setTimeout(rolarParaHash, ms));
    const fim = setTimeout(() => {
      cancelado = true;
      observer.disconnect();
    }, JANELA_MS);

    return () => {
      cancelado = true;
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      clearTimeout(fim);
      if (debounce) clearTimeout(debounce);
      observer.disconnect();
      window.removeEventListener('wheel', cancelar);
      window.removeEventListener('touchmove', cancelar);
      window.removeEventListener('keydown', cancelarPorTecla);
    };
  }, []);

  useEffect(() => {
    if (!config?.slides || config.slides.length <= 1) return;

    const intervalo = setInterval(() => {
      setSlideAtivo((prev) => (prev + 1) % config.slides.length);
    }, 5000);

    return () => clearInterval(intervalo);
  }, [config?.slides]);

  // 🔧 CORREÇÃO TELEFONE (2026-12-06): o número da configuração vem no
  // formato nacional ("77 99806-0448" → 11 dígitos) e o wa.me exige o DDI
  // 55. Garante o DDI como a CalculadoraMadeira já faz, senão o link sai
  // como wa.me/77998060448 (DDD 77 interpretado como código de país).
  const digitosWhatsapp = config?.whatsapp?.replace(/\D/g, '') || '';
  const whatsappLimpo = digitosWhatsapp
    ? (digitosWhatsapp.startsWith('55') ? digitosWhatsapp : `55${digitosWhatsapp}`)
    : '5577998060448';

  const produtosFiltrados = (config?.produtosVitrine || []).filter((prod: Produto) => {
    const nomeDesc = `${prod.nome} ${prod.descricao || ''}`.toLowerCase();
    const bateTermo = nomeDesc.includes(termoBusca.toLowerCase());
    const bateCat = categoriaAtiva === 'todos' || prod.categoria === categoriaAtiva;
    return prod.visivel && bateCat && bateTermo;
  });

  // 🟢 SEO (A12): só os produtos do servidor têm página própria
  // (/produtos/[id]); os 3 produtos de fallback (prod-1/2/3) não têm.
  const temPaginaProduto = (id: string) => !!id && !id.startsWith('prod-');

  return (
    <div className="w-full animate-fadeIn">
      {/* 🌳 1. HERO PRINCIPAL */}
      <section className="relative bg-emerald-950 text-white py-36 px-6 overflow-hidden h-[560px] flex items-center justify-center">
        {config?.slides?.[slideAtivo]?.imagem && (
          <img
            src={otimizarImagemUrl(config.slides[slideAtivo].imagem)}
            alt=""
            className="hidden"
            // @ts-ignore
            fetchpriority="high"
          />
        )}

        {(config?.slides || []).map((slide: any, idx: number) => (
          <div
            key={slide.id || `bg-slide-${idx}`}
            className={`absolute inset-0 transition-opacity duration-1000 ease-in-out select-none pointer-events-none ${
              idx === slideAtivo ? 'opacity-35' : 'opacity-0'
            }`}
          >
            <div
              className="absolute inset-0 bg-cover bg-center bg-fixed"
              style={{
                backgroundImage: `url(${otimizarImagemUrl(
                  slide.imagem || 'https://images.unsplash.com/photo-1542601906990-b4d3fb778b09'
                )})`,
              }}
            />
          </div>
        ))}

        <div className="absolute inset-0 bg-stone-950/45 z-10" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent from-70% via-stone-50/[0.02] via-[68%] via-stone-50/[0.12] via-[76%] via-stone-50/[0.35] via-[84%] via-stone-50/[0.70] via-[92%] to-stone-50 z-10" />

        <div className="relative max-w-5xl mx-auto text-center space-y-6 z-20">
          <span className="bg-emerald-800/80 text-emerald-200 border border-emerald-600 px-5 py-2 rounded-full text-xs font-black uppercase tracking-widest shadow-sm inline-block">
            Direto do Produtor • Faturamento Direto
          </span>

          <div className="min-h-[150px] flex flex-col justify-center">
            {/* 🟢 SEO (A9): H1 FIXO e com palavra-chave. Antes o H1 era o
                título do slide (mudava se o painel mudasse o slide) e
                não tinha "mourão" nem a cidade. O título do slide
                continua existindo no painel, mas não é mais o H1. */}
            <h1 className="text-4xl md:text-6xl font-serif font-black leading-tight max-w-4xl mx-auto text-stone-100 transition-all duration-700">
              Mourões de eucalipto in natura e tratado em Vitória da Conquista (BA)
            </h1>
            <p className="text-base md:text-xl text-stone-200 max-w-2xl mx-auto font-normal leading-relaxed mt-4 transition-all duration-700">
              {config?.slides?.[slideAtivo]?.subtitulo ||
                'Alta qualidade, rigidez estrutural e sustentabilidade com faturamento direto de Vitória da Conquista para toda a Bahia.'}
            </p>
          </div>

          {/* Botões de Ação Rápida no Hero */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <a
              href="#calculadora"
              className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-6 py-3.5 rounded-xl text-xs font-black uppercase tracking-wider shadow-lg transition-all"
            >
              <Calculator className="w-4 h-4" /> Simular Cerca / Madeiramento
            </a>
            <a
              href="#catalogo"
              className="inline-flex items-center gap-2 bg-zinc-900/80 hover:bg-zinc-900 text-stone-100 border border-stone-600/60 px-6 py-3.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
            >
              Ver Estoque do Pátio
            </a>
          </div>

          {config?.slides?.length > 1 && (
            <div className="flex justify-center gap-2 pt-4">
              {config.slides.map((_: any, idx: number) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSlideAtivo(idx)}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    idx === slideAtivo ? 'w-8 bg-emerald-400' : 'w-2 bg-white/40 hover:bg-white/70'
                  }`}
                  aria-label={`Mudar para slide ${idx + 1}`}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 🚀 2. DIFERENCIAIS */}
      <div className="bg-stone-50">
        <Diferenciais diferenciais={config?.diferenciais} />
      </div>

      {/* 🚛 3. PARALLAX LOGÍSTICA */}
      <section
        className="relative h-[440px] bg-fixed bg-center bg-cover flex items-center justify-center overflow-hidden"
        style={{
          backgroundImage: `url(${otimizarImagemUrl(
            config?.parallax?.logistica?.imagemUrl ||
              'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&q=80&w=1600'
          )})`,
        }}
      >
        <div className="absolute inset-0 bg-stone-950/75 z-10" />
        <div className="relative z-20 max-w-5xl px-6 text-center text-white space-y-6">
          <h2 className="text-3xl md:text-5xl font-serif font-black tracking-tight uppercase text-stone-100">
            {config?.parallax?.logistica?.titulo || 'Logística Pesada e Entrega Programada'}
          </h2>
          <p className="text-sm md:text-base text-stone-300 max-w-2xl mx-auto font-light leading-relaxed">
            {config?.parallax?.logistica?.subtitulo ||
              'Abastecemos canteiros de obras, estruturas rurais e indústrias com faturamento direto da fonte em qualquer região do estado.'}
          </p>
        </div>
      </section>

      {/* 🚀 4. SETORES ATENDIDOS */}
      <div className="bg-white">
        <Setores whatsapp={whatsappLimpo} setores={config?.setores} />
      </div>

      {/* 📊 5. MIX DE PRODUTOS */}
      <main
        id="catalogo"
        className="relative bg-fixed bg-center bg-cover py-24 px-6 space-y-16 overflow-hidden text-stone-100"
        style={{
          backgroundImage: `url(${otimizarImagemUrl(
            config?.parallax?.catalogo?.imagemUrl ||
              'https://images.unsplash.com/photo-1513836279014-a89f7a76ae86?auto=format&fit=crop&q=80&w=1600'
          )})`,
        }}
      >
        <div className="absolute inset-0 bg-emerald-950/90 z-10" />
        <div className="absolute inset-0 bg-gradient-to-b from-white via-transparent to-zinc-900/40 opacity-10 z-10" />

        <div className="text-center space-y-3 relative z-20">
          <div className="flex items-center justify-center gap-3">
            <span className="w-8 h-[1px] bg-emerald-500 inline-block"></span>
            <span className="text-[11px] font-black tracking-[0.2em] uppercase text-emerald-400">Prontidão de Pátio</span>
            <span className="w-8 h-[1px] bg-emerald-500 inline-block"></span>
          </div>
          <h2 className="text-3xl md:text-5xl font-serif font-black tracking-tight text-white uppercase">
            Nosso Mix de Produtos
          </h2>
          <p className="text-stone-300 max-w-xl mx-auto text-xs md:text-sm leading-relaxed">
            Consulte as especificações brutas disponíveis para retirada imediata no pátio central em Vitória da Conquista ou entrega programada.
          </p>
        </div>

        <div className="bg-zinc-900/90 backdrop-blur-sm border border-zinc-800 rounded-3xl p-6 shadow-2xl max-w-4xl mx-auto relative group transition-all duration-300 hover:border-emerald-600/50 z-20">
          <div className="relative">
            <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-4 text-zinc-500 group-focus-within:text-emerald-400 transition-colors" />
            <input
              type="text"
              placeholder="Buscar no pátio... (Ex: Mourão, Escora, Lenha)"
              value={termoBusca}
              onChange={(e) => setTermoBusca(e.target.value)}
              className="w-full bg-zinc-950/80 border border-zinc-800 rounded-2xl py-4 pr-5 pl-14 text-xs md:text-sm focus:outline-none focus:border-emerald-600 focus:bg-zinc-950 text-white transition-all font-medium placeholder-zinc-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-2 max-w-4xl mx-auto relative z-20">
          {[
            { id: 'todos', label: 'Ver Todo o Estoque' },
            { id: 'innatura', label: '🪵 In Natura' },
            { id: 'rural', label: '🌲 Linha Rural' },
            { id: 'lenha', label: '🔥 Biomassa / Lenha' }, { id: 'tratado', label: '🛡️ Tratado' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
                                          onClick={() => setCategoriaAtiva(tab.id)}
              className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider border transition-all ${
                categoriaAtiva === tab.id
                  ? 'bg-emerald-700 border-emerald-500 text-white shadow-lg scale-105'
                  : 'bg-zinc-900/80 backdrop-blur-sm border-zinc-800 text-stone-300 hover:bg-zinc-800 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="max-w-6xl mx-auto flex justify-center relative z-20">
          {produtosFiltrados.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 w-full">
              {produtosFiltrados.map((prod: any) => (
                <div
                  key={prod.id}
                  className="bg-zinc-900/90 backdrop-blur-sm border border-zinc-800/80 rounded-3xl p-8 flex flex-col justify-between shadow-2xl hover:border-emerald-600/40 hover:-translate-y-2 transition-all duration-500 group"
                >
                  <div className="space-y-4">{prod.imagemUrl && (<div className="relative h-44 w-full overflow-hidden rounded-2xl"><EtiquetaPromocao etiqueta={infoPrecoProduto(prod).emPromocao ? 'promocao' : mapearEtiqueta(prod.etiqueta)} /><img src={otimizarImagemUrl(prod.imagemUrl)} alt={prod.nome} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" /></div>)}
                    <span className="inline-block bg-zinc-950 text-emerald-400 text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-md border border-zinc-800">
                      {prod.categoria === 'rural' && 'Linha Rural'}
                      {prod.categoria === 'innatura' && 'In Natura'} {prod.categoria === 'tratado' && 'Tratado Autoclave'}
                      {prod.categoria === 'lenha' && 'Biomassa / Lenha'}
                      {!['rural', 'innatura', 'tratado', 'lenha'].includes(prod.categoria) && prod.categoria}
                    </span>
                    <h3 className="font-serif font-black text-xl text-white tracking-tight leading-snug group-hover:text-emerald-400 transition-colors">
                      {temPaginaProduto(prod.id) ? (
                        <Link href={`/produtos/${prod.id}`}>{prod.nome}</Link>
                      ) : (
                        prod.nome
                      )}
                    </h3>
                    <p className="text-xs text-stone-400 leading-relaxed line-clamp-3">
                      {prod.descricao || 'Madeira robusta de alta densidade selecionada diretamente na fonte pautada no manejo sustentável.'}
                    </p>
                  </div>

                  <div className="pt-8 space-y-4">
                    {(() => { const info = infoPrecoProduto(prod); return (
                    <div className="flex items-baseline flex-wrap gap-x-2 gap-y-1 border-t border-zinc-800 pt-4">
                      <span className="text-[10px] uppercase font-black tracking-wider text-zinc-500">Preço Pátio:</span>
                      {info.emPromocao && info.originalCentavos !== null && (
                        <span className="text-stone-500 line-through text-sm font-bold">{formatarCentavos(info.originalCentavos)}</span>
                      )}
                      <span className="text-emerald-400 font-serif font-black text-lg">{info.efetivoCentavos !== null ? formatarCentavos(info.efetivoCentavos) : 'Sob Consulta'}</span>
                      {info.emPromocao && formatarDataCurta(info.promocaoFim) && (
                        <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">Promoção até {formatarDataCurta(info.promocaoFim)}</span>
                      )}
                    </div>
                    ); })()}
                    {/* 🟢 SEO (A12): link interno para a página do produto */}
                    {temPaginaProduto(prod.id) && (
                      <Link
                        href={`/produtos/${prod.id}`}
                        className="block text-xs font-bold text-emerald-400 hover:text-emerald-300 underline underline-offset-2"
                      >
                        Ver detalhes do produto →
                      </Link>
                    )}
                    <a
                      href={`https://wa.me/${whatsappLimpo}?text=Olá!%20Gostaria%20de%20solicitar%20um%20orçamento%20para%20o%20material:%20${encodeURIComponent(
                        prod.nome
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Cotar no WhatsApp para o produto ${prod.nome}`}
                      className="w-full bg-emerald-700 text-white text-center py-3.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-300 hover:bg-emerald-800 shadow-md block"
                    >
                      Cotar no WhatsApp
                    </a>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="w-full text-center py-16 text-stone-500 text-sm bg-zinc-900/90 border border-zinc-800 rounded-3xl font-medium shadow-inner">
              Nenhum material encontrado no pátio com os critérios filtrados.
            </div>
          )}
        </div>
      </main>

      {/* 🧮 6. CALCULADORA TÉCNICA DE CERCA E MADEIRAMENTO */}
      <CalculadoraMadeira whatsappLimpo={whatsappLimpo} />
    </div>
  );
}
