'use client';

import { useState, useEffect } from 'react';
import { Phone, ArrowLeft, ShieldCheck, Layers, Flame, Trees, ShoppingCart, Check, Calculator } from 'lucide-react';
import Link from 'next/link';
// 🟢 ETAPA 4: Carrinho e formatação de preço compartilhada
import { useCarrinho } from '@/contexts/CarrinhoContext';
import { formatarCentavos } from '@/lib/precos';
// 🏷️ G3 (Pacote Admin 10): preço efetivo e "de/por" da promoção.
import { infoPrecoProduto, formatarDataCurta } from '@/lib/promocao';
import EtiquetaPromocao from '@/components/EtiquetaPromocao';
// 🟢 SSR (A5): tipo, produtos padrão e mapeamento de categoria
// vivem no módulo puro @/lib/produtos-padrao (antes, duplicados
// aqui e em /produtos).
import { DADOS_INICIAIS, mapearCategoria, mapearEtiqueta, rotuloCategoria } from '@/lib/produtos-padrao';
import type { ProdutoVitrine } from '@/lib/produtos-padrao';

// URL do backend (Render em produção, localhost em desenvolvimento)
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface ProdutoDetalheClienteProps {
  id: string;
  // 🟢 SSR (A5): produto que o servidor já buscou e renderizou
  // no HTML inicial (null quando o servidor não o encontrou —
  // backend adormecido ou produto removido — e o cliente tenta
  // de novo no navegador, como antes).
  produtoInicial: ProdutoVitrine | null;
  outrosIniciais: ProdutoVitrine[];
  // True quando produtoInicial veio do servidor (e não do
  // fallback padrão): um erro transitório no fetch do navegador
  // NÃO pode trocar o produto real por "não encontrado".
  origemServidor: boolean;
}

export default function ProdutoDetalheCliente({ id, produtoInicial, outrosIniciais, origemServidor }: ProdutoDetalheClienteProps) {
  const [produto, setProduto] = useState<ProdutoVitrine | null>(produtoInicial);
  const [outros, setOutros] = useState<ProdutoVitrine[]>(outrosIniciais);
  const [carregando, setCarregando] = useState(produtoInicial === null);
  // 🟢 ETAPA 4: Quantidade e confirmação de inclusão no carrinho
  const [quantidade, setQuantidade] = useState(1);
  const [adicionado, setAdicionado] = useState(false);
  // 🔍 Zoom lupa na foto do produto (mouse segue o cursor; toque alterna)
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const { adicionar } = useCarrinho();

  const otimizarImagemUrl = (url: string) => {
    if (!url) return '';
    if (url.includes('cloudinary.com') && !url.includes('f_auto')) {
      return url.replace('/image/upload/', '/image/upload/f_auto,q_auto/');
    }
    return url;
  };

  useEffect(() => {
    const carregar = async () => {
      // 1º servidor (Firestore, via backend) — vale para todos os visitantes
      //
      // 🟢 SSR (A5): este efeito continua como ATUALIZAÇÃO. Se o
      // HTML já trouxe o produto do servidor e a nova leitura
      // falhar, mantém o produto do SSR — não desce para
      // localStorage/padrão nem para "não encontrado".
      try {
        const res = await fetch(`${API_URL}/api/site/config`);
        if (res.ok) {
          const config = await res.json();
          const lista = ((config?.produtosVitrine || []) as any[])
            .filter((p: any) => p.visivel !== false)
            .map((p: any) => ({
              id: String(p.id || ''),
              titulo: p.nome || p.titulo || 'Produto Ark Eucalipto',
              categoria: mapearCategoria(p.categoria),
              descricao: p.descricao || '',
              imagemUrl: p.imagemUrl || '',
              preco: p.preco || '',
              etiqueta: mapearEtiqueta(p.etiqueta),
              precoPromocional: p.precoPromocional || '',
              promocaoInicio: p.promocaoInicio || '',
              promocaoFim: p.promocaoFim || '',
            }));
          const achado = lista.find((p) => p.id === id);
          if (achado) {
            setProduto(achado);
            setOutros(lista.filter((p) => p.id !== id));
            setCarregando(false);
            return;
          }
          // Servidor respondeu mas o produto não está na vitrine:
          // cai para localStorage/padrão como antes (o produto pode
          // ter sido removido do painel depois do SSR).
        } else if (origemServidor) {
          setCarregando(false);
          return;
        }
      } catch (e) {
        console.error('Não foi possível carregar o produto do servidor.', e);
        if (origemServidor) {
          setCarregando(false);
          return;
        }
      }

      // 2º navegador (localStorage) — só vale neste navegador
      try {
        const dadosLocais = localStorage.getItem('ark_eucalipto_produtos');
        if (dadosLocais) {
          const lista = JSON.parse(dadosLocais) as ProdutoVitrine[];
          const achado = lista.find((p) => String(p.id) === id);
          if (achado) {
            setProduto({ ...achado, preco: achado.preco || '' });
            setOutros(lista.filter((p) => String(p.id) !== id));
            setCarregando(false);
            return;
          }
        }
      } catch { /* cai para o padrão abaixo */ }

      // 3º padrão com foto — vem no código do site
      const achado = DADOS_INICIAIS.find((p) => p.id === id);
      setProduto(achado || null);
      setOutros(DADOS_INICIAIS.filter((p) => p.id !== id));
      setCarregando(false);
    };

    carregar();
  }, [id]);

  const handleSolicitarCotacao = (nomeProduto: string) => {
    const mensagem = encodeURIComponent(`Olá! Gostaria de solicitar um orçamento e checar a disponibilidade do lote para o produto: ${nomeProduto}.`);
    window.open(`https://wa.me/5577998060448?text=${mensagem}`, '_blank');
  };

  // 🟢 ETAPA 4: Adicionar ao carrinho (só quando há preço no servidor)
  const handleAdicionarAoCarrinho = () => {
    if (!produto) return;
    // Carrinho recebe o preço EFETIVO (promoção vigente ou
    // normal) — o mesmo que o servidor cobra ao criar o pedido.
    const info = infoPrecoProduto(produto);
    if (info.efetivoCentavos === null) return;
    const ok = adicionar(
      { id: produto.id, titulo: produto.titulo, imagemUrl: produto.imagemUrl, preco: formatarCentavos(info.efetivoCentavos) },
      quantidade
    );
    if (ok) setAdicionado(true);
  };

  if (carregando) {
    return (
      <div className="bg-white min-h-screen text-zinc-800 flex items-center justify-center">
        <p className="text-sm text-zinc-400 font-medium">Carregando produto...</p>
      </div>
    );
  }

  if (!produto) {
    return (
      <div className="bg-white min-h-screen text-zinc-800 flex flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-xl font-serif font-black text-zinc-900">Produto não encontrado</h1>
        <p className="text-sm text-zinc-500">Este produto pode ter sido removido da vitrine.</p>
        <Link href="/produtos" className="inline-flex items-center gap-1.5 text-xs font-black text-white uppercase tracking-wider bg-zinc-900 px-4 py-3 rounded-xl">
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar para o catálogo
        </Link>
      </div>
    );
  }

  const infoPreco = infoPrecoProduto(produto);
  const preco = infoPreco.efetivoCentavos !== null ? formatarCentavos(infoPreco.efetivoCentavos) : null;
  // A descrição do servidor vem em 2 parágrafos separados por linha
  // em branco: especificação + condições de envio. Renderizar
  // separado acaba com a "parede de texto".
  const [descricaoPrincipal, ...descricaoResto] = (produto.descricao || '').split('\n\n');

  return (
    <div className="bg-white min-h-screen text-zinc-800 antialiased selection:bg-emerald-50 selection:text-emerald-800">
      <div className="max-w-7xl mx-auto px-4 py-8">
        <Link
          href="/produtos"
          className="inline-flex items-center gap-1.5 text-xs font-black text-zinc-500 uppercase tracking-wider hover:text-emerald-700 transition-colors mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar para o catálogo
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* 🖼️ Foto do produto */}
          <div
            className="relative bg-zinc-50 border border-zinc-200 rounded-2xl overflow-hidden flex items-center justify-center min-h-[320px] cursor-zoom-in"
            onMouseMove={(e) => { const rect = e.currentTarget.getBoundingClientRect(); setZoom({ x: ((e.clientX - rect.left) / rect.width) * 100, y: ((e.clientY - rect.top) / rect.height) * 100 }); }}
            onMouseLeave={() => setZoom(null)}
            onClick={() => setZoom((z) => (z ? null : { x: 50, y: 50 }))}
          >
            <EtiquetaPromocao etiqueta={infoPreco.emPromocao ? 'promocao' : undefined} className="top-10 left-4" />
            {produto.imagemUrl ? (
              <img
                src={otimizarImagemUrl(produto.imagemUrl)}
                alt={produto.titulo}
                style={zoom ? { transform: 'scale(2)', transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
                className="w-full h-full object-cover transition-transform duration-200"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-zinc-300 py-16">
                <Layers className="w-8 h-8 stroke-[1.2]" />
                <span className="text-[10px] font-black text-zinc-400 tracking-widest uppercase">Ark Eucalipto</span>
              </div>
            )}
            {produto.imagemUrl && !zoom && (
              <span className="pointer-events-none absolute bottom-3 right-3 z-10 rounded-full bg-black/60 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white">Passe o mouse para ampliar</span>
            )}
          </div>

          {/* 📋 Informações do produto */}
          <div className="space-y-5">
            <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded border inline-flex items-center gap-1 ${
              produto.categoria === 'INNATURA' ? 'bg-teal-50 text-teal-700 border-teal-100' :
              produto.categoria === 'TRATADO' ? 'bg-emerald-50 text-emerald-800 border-emerald-100' :
              produto.categoria === 'RURAL' ? 'bg-amber-50 text-amber-800 border-amber-100' :
              'bg-orange-50 text-orange-800 border-orange-100'
            }`}>
              {produto.categoria === 'TRATADO' && <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 stroke-[2.5]" />}
              {produto.categoria === 'INNATURA' && <Trees className="w-3.5 h-3.5 text-teal-600" />}
              {produto.categoria === 'LENHA' && <Flame className="w-3.5 h-3.5 text-orange-600" />}
              {rotuloCategoria(produto.categoria)}
            </span>

            <h1 className="text-2xl md:text-3xl font-serif font-black text-zinc-900 leading-tight">
              {produto.titulo}
            </h1>

            <p className="text-sm text-zinc-500 leading-relaxed">
              {descricaoPrincipal}
            </p>
            {descricaoResto.length > 0 && (
              <div className="border-t border-zinc-100 pt-4 space-y-2">
                {descricaoResto.map((paragrafo, i) => (
                  <p key={i} className="text-xs text-zinc-400 leading-relaxed">
                    {paragrafo}
                  </p>
                ))}
              </div>
            )}

            {/* 💲 Preço efetivo; em promoção, "de/por" + prazo */}
            {preco ? (
              <div>
                {infoPreco.emPromocao && infoPreco.originalCentavos !== null && (
                  <p className="text-base font-bold text-zinc-400 line-through leading-none mb-1">
                    de {formatarCentavos(infoPreco.originalCentavos)}
                  </p>
                )}
                <p className="text-3xl font-black text-emerald-800 leading-none">
                  {infoPreco.emPromocao ? 'por ' : ''}{preco} <span className="text-sm font-bold text-zinc-500">a peça</span>
                </p>
                {infoPreco.emPromocao && formatarDataCurta(infoPreco.promocaoFim) && (
                  <p className="text-xs font-black uppercase tracking-wider text-amber-700 mt-2">
                    Promoção até {formatarDataCurta(infoPreco.promocaoFim)}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xl font-bold text-zinc-500">Sob consulta</p>
            )}

            {/* 🛒 ETAPA 4: Quantidade + adicionar ao carrinho */}
            {preco && (
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex items-center border border-zinc-200 rounded-xl overflow-hidden shrink-0">
                  <button
                    type="button"
                    aria-label="Diminuir quantidade"
                    onClick={() => { setQuantidade((q) => Math.max(1, q - 1)); setAdicionado(false); }}
                    className="px-4 py-3.5 text-lg font-black text-zinc-600 hover:bg-zinc-100 transition-colors"
                  >
                    −
                  </button>
                  <span className="w-12 text-center text-sm font-black text-zinc-900" aria-label={`Quantidade: ${quantidade}`}>
                    {quantidade}
                  </span>
                  <button
                    type="button"
                    aria-label="Aumentar quantidade"
                    onClick={() => { setQuantidade((q) => Math.min(999, q + 1)); setAdicionado(false); }}
                    className="px-4 py-3.5 text-lg font-black text-zinc-600 hover:bg-zinc-100 transition-colors"
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleAdicionarAoCarrinho}
                  aria-label={`Adicionar ${quantidade} ${quantidade === 1 ? 'peça' : 'peças'} de ${produto.titulo} ao carrinho`}
                  className="flex-1 bg-emerald-700 text-white hover:bg-emerald-800 px-6 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-2 shadow-sm"
                >
                  <ShoppingCart className="w-4 h-4" /> Adicionar ao carrinho
                </button>
              </div>
            )}

            {adicionado && (
              <p className="text-sm font-bold text-emerald-700 flex items-center gap-2">
                <Check className="w-4 h-4" /> Adicionado ao carrinho!{' '}
                <Link href="/carrinho" className="underline underline-offset-2">
                  Ver carrinho
                </Link>
              </p>
            )}

            <button
              type="button"
              onClick={() => handleSolicitarCotacao(produto.titulo)}
              aria-label={`Solicitar cotação via WhatsApp para o produto ${produto.titulo}`}
              className="w-full sm:w-auto bg-zinc-900 text-white hover:bg-emerald-700 px-6 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-2 shadow-sm"
            >
              <Phone className="w-4 h-4" /> Solicitar Cotação no WhatsApp
            </button>

            {/* 🧮 Calculadora: quantos mourões a cerca precisa */}
            <Link
              href="/#calculadora"
              className="w-full sm:w-auto border-2 border-emerald-700 text-emerald-800 hover:bg-emerald-50 px-6 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-2"
            >
              <Calculator className="w-4 h-4" /> Calcular quantos mourões preciso
            </Link>

            <p className="text-sm text-zinc-600">
              Não sabe se esta é a bitola certa para a sua cerca?{' '}
              <Link href="/guia-de-bitolas" className="font-bold text-emerald-800 underline underline-offset-2">
                Veja o guia de bitolas
              </Link>
              .
            </p>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Retirada gratuita no pátio em Vitória da Conquista (BA), em qualquer quantidade. Para entrega, combine o frete no WhatsApp (77) 99806-0448 antes de comprar — entrega para todo o Brasil a partir de uma carga de caminhão truck.
            </p>
          </div>
        </div>

        {/* 🔗 Outros produtos */}
        {outros.length > 0 && (
          <div className="mt-16">
            <h2 className="text-lg font-serif font-black text-zinc-900 mb-6">Outros produtos</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {outros.slice(0, 3).map((outro) => (
                <Link
                  key={outro.id}
                  href={`/produtos/${outro.id}`}
                  className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-sm hover:shadow-md hover:-translate-y-1 transition-all duration-300 group"
                >
                  <div className="relative h-44 w-full bg-zinc-50 overflow-hidden">
                    <EtiquetaPromocao etiqueta={infoPrecoProduto(outro).emPromocao ? 'promocao' : undefined} />
                    {outro.imagemUrl ? (
                      <img
                        src={otimizarImagemUrl(outro.imagemUrl)}
                        alt={outro.titulo}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-300">
                        <Layers className="w-6 h-6 stroke-[1.2]" />
                      </div>
                    )}
                  </div>
                  <div className="p-5 space-y-2">
                    <h3 className="text-sm font-serif font-black text-zinc-900 leading-tight group-hover:text-emerald-800 transition-colors">
                      {outro.titulo}
                    </h3>
                    {(() => { const info = infoPrecoProduto(outro); return info.efetivoCentavos !== null ? (
                      <p className="text-base font-black text-emerald-800">
                        {info.emPromocao && info.originalCentavos !== null && (
                          <span className="text-xs font-bold text-zinc-400 line-through mr-1.5">{formatarCentavos(info.originalCentavos)}</span>
                        )}
                        {formatarCentavos(info.efetivoCentavos)} <span className="text-xs font-bold text-zinc-500">a peça</span>
                      </p>
                    ) : (
                      <p className="text-sm font-bold text-zinc-500">Sob consulta</p>
                    ); })()}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
