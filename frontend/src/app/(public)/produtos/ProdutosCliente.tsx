'use client';

import { useState, useEffect } from 'react';
import { Tag, Phone, ArrowLeft, ShieldCheck, Layers, Flame, Trees } from 'lucide-react';
import Link from 'next/link';
// 🟢 SSR (A5): tipo, produtos padrão e mapeamento de categoria
// vivem no módulo puro @/lib/produtos-padrao (antes, duplicados
// aqui e em /produtos/[id]). Preço formatado por @/lib/precos —
// mesma função que a página de detalhe já usava.
import { DADOS_INICIAIS, mapearCategoria, mapearEtiqueta, rotuloCategoria } from '@/lib/produtos-padrao';
import type { ProdutoVitrine } from '@/lib/produtos-padrao';
import { formatarCentavos } from '@/lib/precos';
// 🏷️ G3 (Pacote Admin 10): preço efetivo e "de/por" da promoção.
import { infoPrecoProduto, formatarDataCurta } from '@/lib/promocao';
import EtiquetaPromocao from '@/components/EtiquetaPromocao';

interface ParallaxConfig {
  titulo: string;
  subtitulo: string;
  imagemUrl: string;
}

// URL do backend (Render em produção, localhost em desenvolvimento)
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface ProdutosClienteProps {
  // 🟢 SSR (A5): produtos que o servidor já buscou e renderizou
  // no HTML inicial. O estado inicial é ESTA lista — não mais
  // vazia — então o robô e o visitante veem a vitrine no primeiro
  // HTML, sem esperar o fetch do navegador.
  produtosIniciais: ProdutoVitrine[];
  // True quando produtosIniciais veio do servidor (e não do
  // fallback padrão): nesse caso, um erro transitório no fetch do
  // navegador NÃO pode trocar a vitrine real pelo fallback.
  origemServidor: boolean;
}

export default function ProdutosCliente({ produtosIniciais, origemServidor }: ProdutosClienteProps) {
  const [produtos, setProdutos] = useState<ProdutoVitrine[]>(produtosIniciais);
  const [categoriaAtiva, setCategoriaAtiva] = useState<string>('TODOS');

  const [configBanner, setConfigBanner] = useState<ParallaxConfig>({
    // 🟢 SEO (A9): H1 padrão com palavra-chave. O Google (sem
    // localStorage) vê este título; o título salvo no painel
    // continua valendo quando existir.
    titulo: 'Mourões, escoras e postes de eucalipto em Vitória da Conquista (BA)',
    subtitulo: "Confira nossa linha completa de eucalipto estrutural in natura, materiais tratados e biomassa de alta performance.",
    imagemUrl: "https://images.unsplash.com/photo-1601597111158-2fceff292cdc?w=1600&auto=format&fit=crop&q=80"
  });

  // 🌳 Função para otimizar e comprimir assets vindos do Cloudinary
  const otimizarImagemUrl = (url: string) => {
    if (!url) return '';
    if (url.includes('cloudinary.com') && !url.includes('f_auto')) {
      return url.replace('/image/upload/', '/image/upload/f_auto,q_auto/');
    }
    return url;
  };

  useEffect(() => {
    // Ordem de leitura dos produtos (do mais atual para o mais antigo):
    // 1º servidor (Firestore, via backend) — vale para todos os visitantes
    // 2º navegador (localStorage) — só vale neste navegador
    // 3º padrão com foto — vem no código do site
    //
    // 🟢 SSR (A5): este efeito continua existindo como ATUALIZAÇÃO
    // (o painel pode ter mudado a vitrine depois do HTML). A única
    // diferença: quando o HTML já trouxe os produtos do servidor,
    // um erro transitório aqui não desce para o fallback — mantém
    // o que veio do servidor.
    const carregarProdutos = async () => {
      try {
        const res = await fetch(`${API_URL}/api/site/config`);
        if (res.ok) {
          const config = await res.json();
          const lista = (config?.produtosVitrine || []).filter((p: any) => p.visivel !== false);
          if (lista.length > 0) {
            setProdutos(lista.map((p: any) => ({
              id: String(p.id || `prod_${Date.now()}_${Math.random()}`),
              titulo: p.nome || p.titulo || 'Produto Ark Eucalipto',
              categoria: mapearCategoria(p.categoria),
              descricao: p.descricao || '',
              imagemUrl: p.imagemUrl || '',
              preco: p.preco || '',
      etiqueta: mapearEtiqueta(p.etiqueta),
              precoPromocional: p.precoPromocional || '',
              promocaoInicio: p.promocaoInicio || '',
              promocaoFim: p.promocaoFim || '',
            })));
            return;
          }
        }
      } catch (e) {
        console.error('Não foi possível carregar produtos do servidor, usando cópia local.', e);
      }

      // 🟢 SSR (A5): o servidor não respondeu ou veio vazio. Só
      // usa o fallback local/padrão quando o SSR também não veio
      // do servidor — senão, mantém a vitrine real do HTML.
      if (origemServidor) return;

      const dadosLocais = localStorage.getItem('ark_eucalipto_produtos');
      if (dadosLocais !== null) {
        try {
          setProdutos(JSON.parse(dadosLocais));
          return;
        } catch { /* cai para o padrão abaixo */ }
      }

      setProdutos(DADOS_INICIAIS);
    };

    carregarProdutos();

    const dadosGlobais = localStorage.getItem('ark_eucalipto_config');
    if (dadosGlobais) {
      const parsed = JSON.parse(dadosGlobais);
      const catalogoCms = parsed.parallax?.catalogo;

      if (catalogoCms) {
        setConfigBanner({
          titulo: catalogoCms.titulo?.toUpperCase() || 'Mourões, escoras e postes de eucalipto em Vitória da Conquista (BA)',
          subtitulo: catalogoCms.subtitulo || "Confira nossa linha completa de eucalipto estrutural in natura, materiais tratados e biomassa",
          imagemUrl: catalogoCms.imagemUrl || "https://images.unsplash.com/photo-1601597111158-2fceff292cdc?w=1600&auto=format&fit=crop&q=80"
        });
      }
    }
  }, []);

  const handleSolicitarCotacao = (nomeProduto: string) => {
    const mensagem = encodeURIComponent(`Olá! Gostaria de solicitar um orçamento e checar a disponibilidade do lote para o produto: ${nomeProduto}.`);
    window.open(`https://wa.me/5577998060448?text=${mensagem}`, '_blank');
  };

  const produtosFiltrados = produtos.filter(p => {
    if (categoriaAtiva === 'TODOS') return true;
    return p.categoria === categoriaAtiva;
  });

  return (
    <div className="bg-white min-h-screen text-zinc-800 antialiased selection:bg-emerald-50 selection:text-emerald-800">

      {/* 🌲 BANNER PARALLAX PREMIUM OTIMIZADO */}
      <div
        className="relative h-[280px] md:h-[340px] bg-fixed bg-cover bg-center flex items-center justify-center overflow-hidden transition-all duration-500"
        style={{ backgroundImage: `url('${otimizarImagemUrl(configBanner.imagemUrl)}')` }}
      >
        {/* ⚡ Acelera o LCP forçando o pre-load prioritário no celular */}
        <img
          src={otimizarImagemUrl(configBanner.imagemUrl)}
          alt=""
          className="hidden"
          // @ts-ignore
          fetchpriority="high"
        />

        <div className="absolute inset-0 bg-black/55 backdrop-blur-[0.5px]" />

        <div className="absolute top-6 left-4 md:left-8 z-10">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-black text-white/90 uppercase tracking-wider hover:text-emerald-400 transition-colors bg-black/20 backdrop-blur-sm px-3 py-2 rounded-xl border border-white/10"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Voltar para o Início
          </Link>
        </div>

        <div className="relative text-center space-y-2 max-w-3xl px-4 animate-fadeIn">
          <h1 className="text-2xl md:text-4xl font-serif font-black text-white uppercase tracking-tight leading-none drop-shadow-sm">
            {configBanner.titulo}
          </h1>
          <p className="text-xs md:text-sm text-zinc-200/90 font-medium tracking-wide drop-shadow-sm max-w-xl mx-auto leading-relaxed">
            {configBanner.subtitulo}
          </p>
        </div>
      </div>

      {/* 🎚️ NAVEGAÇÃO / FILTROS ELEGANTES */}
      <div className="max-w-7xl mx-auto px-4 pt-8 pb-4">
        <div className="flex gap-2 overflow-x-auto pb-2 pt-2 scrollbar-none border-b border-zinc-100">
          {[
            { id: 'TODOS', label: '📦 Todos os Materiais' },
            { id: 'TRATADO', label: '🪵 Tratado Autoclave' },
            { id: 'INNATURA', label: '🌲 In Natura' },
            { id: 'RURAL', label: '🚜 Mourão / Obra' },
            { id: 'LENHA', label: '🔥 Lenha / Biomassa' }
          ].map(cat => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoriaAtiva(cat.id)}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider whitespace-nowrap transition-all border ${
                categoriaAtiva === cat.id
                  ? 'bg-zinc-900 border-zinc-900 text-white shadow-sm'
                  : 'bg-zinc-50 border-zinc-200 text-zinc-500 hover:text-zinc-800'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* 🎨 GRID DE CARDS PREMIUM PÚBLICO */}
      <div className="max-w-7xl mx-auto px-4 pb-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {produtosFiltrados.map((prod) => (
            <div
              key={prod.id}
              className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-sm hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group"
            >
              {/* 🖼️ Espaço para Foto com Compressão Ativa — abre a página do produto */}
              <Link href={`/produtos/${prod.id}`} className="h-52 w-full bg-zinc-50 overflow-hidden relative border-b border-zinc-100 flex items-center justify-center text-zinc-300 select-none">
                <EtiquetaPromocao etiqueta={infoPrecoProduto(prod).emPromocao ? 'promocao' : prod.etiqueta} />
                {prod.imagemUrl ? (
                  <img
                    src={otimizarImagemUrl(prod.imagemUrl)}
                    alt={prod.titulo}
                    width={400} // Evita saltos de layout definindo dimensões básicas
                    height={208}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <Layers className="w-7 h-7 stroke-[1.2] text-zinc-300" />
                    <span className="text-[9px] font-black text-zinc-400 tracking-widest uppercase">Ark Eucalipto</span>
                  </div>
                              )}
              </Link>

              {/* Corpo de Informações do Card */}
              <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-2.5">
                  <div>
                    <span className={`text-[9px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded border inline-flex items-center gap-1 ${
                      prod.categoria === 'INNATURA' ? 'bg-teal-50 text-teal-700 border-teal-100' :
                      prod.categoria === 'TRATADO' ? 'bg-emerald-50 text-emerald-800 border-emerald-100 font-black' :
                      prod.categoria === 'RURAL' ? 'bg-amber-50 text-amber-800 border-amber-100' :
                      'bg-orange-50 text-orange-800 border-orange-100'
                    }`}>
                      {prod.categoria === 'TRATADO' && <ShieldCheck className="w-3 h-3 text-emerald-600 stroke-[2.5]" />}
                      {prod.categoria === 'INNATURA' && <Trees className="w-3 h-3 text-teal-600" />}
                      {prod.categoria === 'LENHA' && <Flame className="w-3 h-3 text-orange-600" />}
                      {rotuloCategoria(prod.categoria)}
                    </span>
                  </div>

                  <h3 className="text-base font-serif font-black text-zinc-900 leading-tight group-hover:text-emerald-800 transition-colors">
                    <Link href={`/produtos/${prod.id}`}>{prod.titulo}</Link>
                  </h3>

                  <p className="text-xs text-zinc-500 font-normal leading-relaxed">
                    {prod.descricao.split('\n\n')[0]}
                  </p>

                  {/* 💲 Preço efetivo; em promoção, "de/por" + prazo */}
                  {(() => { const info = infoPrecoProduto(prod); return info.efetivoCentavos !== null ? (
                    <div className="pt-1">
                      {info.emPromocao && info.originalCentavos !== null && (
                        <p className="text-xs font-bold text-zinc-400 line-through leading-none">
                          de {formatarCentavos(info.originalCentavos)}
                        </p>
                      )}
                      <p className="text-lg font-black text-emerald-800 leading-none pt-1">
                        {info.emPromocao ? 'por ' : ''}{formatarCentavos(info.efetivoCentavos)} <span className="text-xs font-bold text-zinc-500">a peça</span>
                      </p>
                      {info.emPromocao && formatarDataCurta(info.promocaoFim) && (
                        <p className="text-[11px] font-black uppercase tracking-wider text-amber-700 mt-1">
                          Promoção até {formatarDataCurta(info.promocaoFim)}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm font-bold text-zinc-500 pt-1">Sob consulta</p>
                  ); })()}
                </div>

                {/* 📞 BOTÃO COM ARIA-LABEL ÚNICO E DINÂMICO */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => handleSolicitarCotacao(prod.titulo)}
                    aria-label={`Solicitar cotação via WhatsApp para o produto ${prod.titulo}`} // 🟢 Remove a duplicidade de links para o Google
                    className="w-full bg-zinc-900 text-white hover:bg-emerald-700 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-2 shadow-sm"
                  >
                    <Phone className="w-3.5 h-3.5" /> Solicitar Cotação
                  </button>
                </div>
              </div>
            </div>
          ))}

          {/* Estado Vazio */}
          {produtosFiltrados.length === 0 && (
            <div className="col-span-full text-center py-16 text-zinc-400 text-xs font-medium border border-dashed rounded-3xl bg-zinc-50/50">
              Nenhum material disponível nesta categoria no momento. Entre em contato para encomendas.
            </div>
          )}
        </div>
      </div>

    </div>
  );
}
