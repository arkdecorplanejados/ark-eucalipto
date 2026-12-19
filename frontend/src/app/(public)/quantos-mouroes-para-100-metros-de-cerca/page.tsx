// ============================================================
// 📏 Quantos mourões para 100 metros de cerca?
//    /quantos-mouroes-para-100-metros-de-cerca
// ============================================================
// Página de conteúdo/SEO do pacote Google+IA (base main
// a4d6549), no padrão da /guia-de-bitolas. Conta reaproveitada
// da calculadora do site, sem alteração:
//   esticadores   = max(2, ceil(metros / 25) + 1)
//   totalPostes   = ceil(metros / espaçamento) + 1
//   intermediários = totalPostes - esticadores
//   escoras       = esticadores * 2
//   arame (m)     = metros * fios; rolos de 500 m = ceil(arame / 500)
//
// Exemplo verificado: 100 m, espaçamento de 2,5 m, 5 fios →
// 36 mourões BT 8-10 + 5 esticadores (sob encomenda) +
// 10 escoras de 3 m + 1 rolo de arame de 500 m (cotação).
// Subtotal parcial da loja com preços de reserva:
// 36 × R$ 9,00 + 10 × R$ 12,50 = R$ 449,00.
//
// Preços exibidos vêm do catálogo do servidor (mesma fonte da
// vitrine); os valores de reserva abaixo valem quando a API
// não responde. O subtotal é calculado dos valores exibidos e
// é sempre rotulado parcial: esticador sob encomenda e arame
// de cotação ficam fora dele. Sem promessa de anos de
// durabilidade nem garantia.
import type { Metadata } from 'next';
import '../../../components/paginas/pagina-conteudo.css';
import Link from 'next/link';
import { ArrowLeft, Calculator, MessageCircle, Ruler } from 'lucide-react';
import { OG_IMAGE, OG_IMAGE_ALT, SITE_URL, serializarJsonLd } from '@/lib/seo';
import { formatarCentavos } from '@/lib/precos';
import { infoPrecoProduto, formatarDataCurta } from '@/lib/promocao';
import CapturaEmail from '@/components/CapturaEmail';
import { buscarConteudoPagina, secaoPorId } from '@/lib/paginasConteudo';

// Preço acompanha o painel: página dinâmica com fetch de cache
// curto (5 min), como a /guia-de-bitolas já faz.
export const dynamic = 'force-dynamic';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'https://ark-eucalipto-backend.onrender.com';

// Catálogo cru do servidor por id; {} quando a API não responde
// (aí valem os preços de reserva).
async function buscarCatalogo(): Promise<Record<string, any>> {
  try {
    const res = await fetch(`${API_URL}/api/site/config`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return {};
    const config = await res.json();
    const lista = Array.isArray(config?.produtosVitrine) ? config.produtosVitrine : [];
    const mapa: Record<string, any> = {};
    lista.forEach((produto: any) => {
      if (produto?.id && produto.visivel !== false) mapa[String(produto.id)] = produto;
    });
    return mapa;
  } catch {
    return {};
  }
}

const TITLE = 'Quantos mourões para 100 metros de cerca? | Ark Eucalipto';
const DESCRIPTION =
  'Para 100 m de cerca com mourões a cada 2,5 m: 36 mourões BT 8-10, 5 esticadores, 10 escoras e 1 rolo de arame de 500 m (5 fios). Veja a tabela por espaçamento e a fórmula.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/quantos-mouroes-para-100-metros-de-cerca' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/quantos-mouroes-para-100-metros-de-cerca`,
    siteName: 'Ark Eucalipto',
    locale: 'pt_BR',
    type: 'website',
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: OG_IMAGE_ALT }],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: [OG_IMAGE],
  },
};

// Produtos do exemplo — `reservaCentavos` é o preço confirmado
// de reserva; o valor exibido vem do catálogo pelo produtoId.
const MOURAO = {
  nome: 'Mourão in natura BT 8-10 · 2,20 m',
  produtoId: 'prod_1796525553699',
  href: '/produtos/prod_1796525553699',
  reservaCentavos: 900,
  quantidade: 36,
};

const ESCORA = {
  nome: 'Escora in natura BT 8-10 · 3 m',
  produtoId: 'p1',
  href: '/produtos/p1',
  reservaCentavos: 1250,
  quantidade: 10,
};

// Tabela para 100 m pela fórmula da calculadora: esticadores =
// max(2, ceil(100 / 25) + 1) = 5 e escoras = 5 × 2 = 10 em
// todos os espaçamentos; total = ceil(100 / espaçamento) + 1.
const ESPACAMENTOS = [
  { espacamento: '2,0 m', total: 51, intermediarios: 46, esticadores: 5, escoras: 10 },
  { espacamento: '2,5 m', total: 41, intermediarios: 36, esticadores: 5, escoras: 10 },
  { espacamento: '3,0 m', total: 35, intermediarios: 30, esticadores: 5, escoras: 10 },
  { espacamento: '3,5 m', total: 30, intermediarios: 25, esticadores: 5, escoras: 10 },
];

// Preço exibido de um produto do exemplo: catálogo quando
// possível (promoção vigente incluída), reserva caso contrário.
function precoExibido(catalogo: Record<string, any>, produto: typeof MOURAO) {
  const info = catalogo[produto.produtoId]
    ? infoPrecoProduto(catalogo[produto.produtoId])
    : null;
  const efetivoCentavos =
    info && info.efetivoCentavos !== null
      ? info.efetivoCentavos
      : produto.reservaCentavos;
  const precoDe =
    info && info.emPromocao && info.originalCentavos !== null
      ? formatarCentavos(info.originalCentavos)
      : null;
  const promocaoAte = info ? formatarDataCurta(info.promocaoFim) : null;
  return { efetivoCentavos, precoDe, promocaoAte };
}

export default async function QuantosMouroesPara100MetrosPage() {
  const [catalogo, conteudo] = await Promise.all([
    buscarCatalogo(),
    buscarConteudoPagina('quantos-mouroes-para-100-metros-de-cerca'),
  ]);
  const secExemplo = secaoPorId(conteudo, 'exemplo-100m');
  const secEspacamentos = secaoPorId(conteudo, 'outros-espacamentos');
  const secMais = secaoPorId(conteudo, 'o-que-mais-entra');
  const secFormula = secaoPorId(conteudo, 'formula-metragem');
  const secErros = secaoPorId(conteudo, 'erros-comuns');
  const secContinue = secaoPorId(conteudo, 'continue-lendo');
  const mourao = precoExibido(catalogo, MOURAO);
  const escora = precoExibido(catalogo, ESCORA);

  // Subtotal parcial calculado dos valores exibidos: só mourões
  // intermediários + escoras. Esticadores (sob encomenda) e
  // arame (cotação) ficam fora.
  const subtotalMouroesCentavos = MOURAO.quantidade * mourao.efetivoCentavos;
  const subtotalEscorasCentavos = ESCORA.quantidade * escora.efetivoCentavos;
  const subtotalParcialCentavos = subtotalMouroesCentavos + subtotalEscorasCentavos;

  const whatsappCotacao =
    'https://wa.me/5577998060448?text=' +
    encodeURIComponent(
      'Olá, Ark Eucalipto! Simulei no site uma cerca de 100 metros ' +
        '(espaçamento de 2,5 m, 5 fios): 36 mourões BT 8-10, ' +
        '5 esticadores sob encomenda, 10 escoras de 3 m e 1 rolo de arame ' +
        `de 500 m. Subtotal parcial da loja: ${formatarCentavos(subtotalParcialCentavos)} ` +
        '(esticadores e arame fora). Quero cotar os esticadores, o arame e o frete.'
    );

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: conteudo.faq.map((item) => ({
      '@type': 'Question',
      name: item.pergunta,
      acceptedAnswer: { '@type': 'Answer', text: item.resposta },
    })),
  };

  const linhasExemplo = [
    {
      produto: MOURAO,
      preco: mourao,
      subtotalCentavos: subtotalMouroesCentavos,
    },
    {
      produto: ESCORA,
      preco: escora,
      subtotalCentavos: subtotalEscorasCentavos,
    },
  ];

  return (
    <div className="ark-pagina min-h-screen text-zinc-800 antialiased">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializarJsonLd(jsonLd) }}
      />
      {/* 🌲 BANNER PARALLAX PADRÃO DO SITE (mesmo de /produtos, /diferenciais e /faq) */}
      <div
        className="relative h-[280px] md:h-[340px] bg-fixed bg-cover flex items-center justify-center overflow-hidden transition-all duration-500"
        style={{ backgroundImage: `url('${conteudo.banner.imagemUrl}')`, backgroundPosition: 'center' }}
      >
        {/* ⚡ Acelera o LCP forçando o pre-load prioritário no celular */}
        <img
          src={conteudo.banner.imagemUrl}
          alt={conteudo.banner.imagemAlt}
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

        <div className="relative text-center space-y-2.5 max-w-3xl px-4 pt-12 md:pt-0 animate-fadeIn">
          <span className="inline-flex items-center gap-1.5 bg-emerald-800/80 text-emerald-200 border border-emerald-600 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-widest shadow-sm">
            <Ruler className="w-3.5 h-3.5" aria-hidden="true" /> {conteudo.banner.selo}
          </span>
          <h1 className="text-2xl md:text-4xl font-serif font-black text-white uppercase tracking-tight leading-none drop-shadow-sm">
            {conteudo.banner.titulo}
          </h1>
          <p className="text-xs md:text-sm text-zinc-200/90 font-medium tracking-wide drop-shadow-sm max-w-xl mx-auto leading-relaxed">
            {conteudo.banner.subtitulo}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1.5">
            <a
              href="/?origem=google#calculadora"
              className="inline-flex min-h-[44px] items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
            >
              <Calculator className="w-4 h-4" aria-hidden="true" /> Calcular a minha cerca
            </a>
            <a
              href={whatsappCotacao}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-2 bg-zinc-900/80 hover:bg-zinc-900 text-stone-100 border border-stone-600/60 px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" /> WhatsApp (77) 99806-0448
            </a>
          </div>
        </div>
      </div>

      <div className="ark-conteudo max-w-5xl mx-auto px-4 sm:px-6 py-10 md:py-14">
        <p className="text-base text-zinc-600 mt-3 leading-relaxed">
          {conteudo.intro.respostaEditada ? (
            conteudo.intro.respostaDireta
          ) : (
            <>
              Resposta direta: com mourões a cada <strong>2,5 m</strong>, uma cerca
              de <strong>100 metros</strong> leva <strong>41 postes no total</strong>{' '}
              — <strong>36 mourões intermediários BT 8-10</strong> e{' '}
              <strong>5 esticadores</strong> — mais <strong>10 escoras de 3 m</strong>.
              Com <strong>5 fios</strong> de arame, são 500 m de arame:{' '}
              <strong>1 rolo de 500 m</strong>. É a mesma conta da calculadora do
              site, detalhada abaixo.
            </>
          )}
        </p>
        {conteudo.intro.paragrafos.map((paragrafo) => (
          <p key={paragrafo} className="text-base text-zinc-600 mt-3 leading-relaxed">{paragrafo}</p>
        ))}

        {/* Exemplo fechado de 100 m */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-10 mb-4">
          {secExemplo.titulo}
        </h2>
        <div className="space-y-3">
          {linhasExemplo.map(({ produto, preco, subtotalCentavos }) => (
            <div
              key={produto.href}
              className="border border-stone-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center gap-4"
            >
              <div className="flex-1">
                <p className="text-xs font-black uppercase tracking-wider text-emerald-800">
                  {produto.quantidade} peças
                </p>
                <p className="text-lg font-serif font-black text-zinc-900 mt-1">
                  {produto.nome}
                </p>
                <p className="text-sm text-zinc-600 mt-1 leading-relaxed">
                  {preco.precoDe ? (
                    <>
                      de <span className="line-through">{preco.precoDe}</span> por{' '}
                    </>
                  ) : null}
                  {formatarCentavos(preco.efetivoCentavos)} a peça
                  {preco.precoDe ? (
                    <span className="font-black uppercase tracking-wider text-amber-700">
                      {' '}
                      · Promoção{preco.promocaoAte ? ` até ${preco.promocaoAte}` : ''}
                    </span>
                  ) : null}
                </p>
              </div>
              <div className="shrink-0 text-left sm:text-right">
                <p className="text-2xl font-black text-emerald-800 leading-none">
                  {formatarCentavos(subtotalCentavos)}
                </p>
                <Link
                  href={produto.href}
                  className="inline-flex items-center justify-center mt-3 bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-colors"
                >
                  Ver produto
                </Link>
              </div>
            </div>
          ))}

          <div className="border border-stone-200 rounded-2xl p-5">
            <p className="text-sm text-zinc-600 leading-relaxed">
              {secExemplo.paragrafos[0] !== secExemplo.paragrafosPadrao[0] ? (
                secExemplo.paragrafos[0]
              ) : (
                <>
                  <strong className="text-zinc-900">5 esticadores</strong> — peça
                  mais grossa dos pontos onde o arame é esticado,{' '}
                  <strong>sob encomenda</strong>, cotados no WhatsApp.{' '}
                  <strong className="text-zinc-900">1 rolo de arame de 500 m</strong>{' '}
                  (100 m × 5 fios) — também <strong>cotação no WhatsApp</strong>.
                </>
              )}
            </p>
            {secExemplo.paragrafos.slice(secExemplo.paragrafosPadrao.length).map((paragrafo) => (
              <p key={paragrafo} className="text-sm text-zinc-600 mt-3 leading-relaxed">{paragrafo}</p>
            ))}
            <p className="text-base text-zinc-900 mt-3">
              Subtotal parcial da loja:{' '}
              <strong className="text-emerald-800">
                {formatarCentavos(subtotalParcialCentavos)}
              </strong>{' '}
              <span className="text-sm text-zinc-500">
                (mourões intermediários + escoras; esticadores e arame fora,
                porque são sob encomenda/cotação)
              </span>
            </p>
          </div>
        </div>

        {/* Tabela por espaçamento */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          {secEspacamentos.titulo}
        </h2>
        <p className="text-sm text-zinc-600 leading-relaxed mb-4">
          {secEspacamentos.paragrafos[0]}
        </p>
        <div className="overflow-x-auto border border-stone-200 rounded-2xl">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="bg-stone-50 text-zinc-900">
                <th className="px-4 py-3 font-black">Espaçamento</th>
                <th className="px-4 py-3 font-black">Postes no total</th>
                <th className="px-4 py-3 font-black">Mourões intermediários</th>
                <th className="px-4 py-3 font-black">Esticadores</th>
                <th className="px-4 py-3 font-black">Escoras</th>
              </tr>
            </thead>
            <tbody>
              {ESPACAMENTOS.map((linha) => (
                <tr
                  key={linha.espacamento}
                  className={
                    linha.espacamento === '2,5 m'
                      ? 'bg-emerald-50 font-bold text-zinc-900'
                      : 'text-zinc-600'
                  }
                >
                  <td className="px-4 py-3 border-t border-stone-200">
                    {linha.espacamento}
                    {linha.espacamento === '2,5 m' ? ' (exemplo acima)' : ''}
                  </td>
                  <td className="px-4 py-3 border-t border-stone-200">{linha.total}</td>
                  <td className="px-4 py-3 border-t border-stone-200">
                    {linha.intermediarios}
                  </td>
                  <td className="px-4 py-3 border-t border-stone-200">
                    {linha.esticadores}
                  </td>
                  <td className="px-4 py-3 border-t border-stone-200">{linha.escoras}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-zinc-500 mt-3">
          {secEspacamentos.paragrafos[1] !== secEspacamentos.paragrafosPadrao[1] ? (
            secEspacamentos.paragrafos[1]
          ) : (
            <>
              Intermediários no exemplo são o mourão BT 8-10 de 2,20 m, a bitola do
              dia a dia para cerca de gado. Para cerca leve/divisa existe o{' '}
              <Link
                href="/produtos/prod_1796525583031"
                className="font-bold text-emerald-800 underline"
              >
                BT 6-8
              </Link>{' '}
              e, para os pontos principais, o{' '}
              <Link
                href="/produtos/prod_1796525523985"
                className="font-bold text-emerald-800 underline"
              >
                BT 10-12 in natura
              </Link>{' '}
              e o{' '}
              <Link href="/produtos/p2" className="font-bold text-emerald-800 underline">
                autoclavado BT 10-12
              </Link>
              . Veja qual bitola usar em cada ponto no{' '}
              <Link href="/guia-de-bitolas" className="font-bold text-emerald-800 underline">
                guia de bitolas
              </Link>
              .
            </>
          )}
        </p>
        {secEspacamentos.paragrafos.slice(secEspacamentos.paragrafosPadrao.length).map((paragrafo) => (
          <p key={paragrafo} className="text-xs text-zinc-500 mt-3">{paragrafo}</p>
        ))}

        {/* O que mais entra na conta */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          {secMais.titulo}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-stone-200 rounded-2xl p-6">
            <p className="text-xs font-black uppercase tracking-wider text-emerald-800">
              Esticadores
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              {secMais.paragrafos[0]}
            </p>
          </div>
          <div className="border border-stone-200 rounded-2xl p-6">
            <p className="text-xs font-black uppercase tracking-wider text-emerald-800">
              Escoras
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              {secMais.paragrafos[1]}
            </p>
          </div>
          <div className="border border-stone-200 rounded-2xl p-6">
            <p className="text-xs font-black uppercase tracking-wider text-emerald-800">
              Arame
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              {secMais.paragrafos[2]}
            </p>
          </div>
          <div className="border border-stone-200 rounded-2xl p-6">
            <p className="text-xs font-black uppercase tracking-wider text-emerald-800">
              Porteira e cantos
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              {secMais.paragrafos[3]}
            </p>
          </div>
        </div>

        {secMais.paragrafos.slice(secMais.paragrafosPadrao.length).map((paragrafo) => (
          <p key={paragrafo} className="text-sm text-zinc-600 mt-4 leading-relaxed">{paragrafo}</p>
        ))}

        {/* Fórmula geral */}
        {/* Faixa de foto larga em parallax, igual à home */}
        <div
          className="ark-faixa-parallax"
          style={{ backgroundImage: `url('${conteudo.faixas[0].imagemUrl}')`, backgroundPosition: 'center 38%' }}
        >
          <p className="ark-faixa-frase">{conteudo.faixas[0].frase}</p>
        </div>

        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          {secFormula.titulo}
        </h2>
        <div className="border border-stone-200 rounded-2xl p-6">
          <ol className="space-y-2 text-sm text-zinc-600 leading-relaxed list-decimal pl-5">
            <li>
              {secFormula.paragrafos[0] !== secFormula.paragrafosPadrao[0] ? (
                secFormula.paragrafos[0]
              ) : (
                <>
              <strong>Esticadores</strong> = metros ÷ 25, arredondado para cima,
              mais 1 — com mínimo de 2. Ex.: 100 ÷ 25 = 4, + 1 ={' '}
              <strong>5 esticadores</strong>.
                </>
              )}
            </li>
            <li>
              {secFormula.paragrafos[1] !== secFormula.paragrafosPadrao[1] ? (
                secFormula.paragrafos[1]
              ) : (
                <>
              <strong>Postes no total</strong> = metros ÷ espaçamento,
              arredondado para cima, mais 1 (o poste do início do trecho). Ex.:
              100 ÷ 2,5 = 40, + 1 = <strong>41 postes</strong>.
                </>
              )}
            </li>
            <li>
              {secFormula.paragrafos[2] !== secFormula.paragrafosPadrao[2] ? (
                secFormula.paragrafos[2]
              ) : (
                <>
              <strong>Mourões intermediários</strong> = total − esticadores. Ex.:
              41 − 5 = <strong>36 mourões</strong>.
                </>
              )}
            </li>
            <li>
              {secFormula.paragrafos[3] !== secFormula.paragrafosPadrao[3] ? (
                secFormula.paragrafos[3]
              ) : (
                <>
              <strong>Escoras</strong> = esticadores × 2. Ex.: 5 × 2 ={' '}
              <strong>10 escoras</strong>.
                </>
              )}
            </li>
            <li>
              {secFormula.paragrafos[4] !== secFormula.paragrafosPadrao[4] ? (
                secFormula.paragrafos[4]
              ) : (
                <>
              <strong>Arame</strong> = metros × fios; rolos de 500 m = arame ÷
              500, arredondado para cima. Ex.: 100 × 5 = 500 m ={' '}
              <strong>1 rolo</strong>.
                </>
              )}
            </li>
          </ol>
          <p className="text-sm text-zinc-600 mt-4 leading-relaxed">
            {secFormula.paragrafos[5]}
          </p>
        </div>
        <Link
          href="/?origem=google#calculadora"
          className="inline-flex items-center gap-2 mt-5 bg-zinc-900 hover:bg-emerald-700 text-white px-6 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors"
        >
          <Calculator className="w-4 h-4" /> Calcular a minha cerca
        </Link>

        {/* Erros comuns */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          {secErros.titulo}
        </h2>
        <ul className="space-y-2 text-sm text-zinc-600 leading-relaxed list-disc pl-5">
          <li>
            {secErros.paragrafos[0] !== secErros.paragrafosPadrao[0] ? (
              secErros.paragrafos[0]
            ) : (
              <>
            <strong>Esquecer o poste do início:</strong> 100 m a cada 2,5 m são
            40 vãos, mas 41 postes — quem compra 40 fica faltando um.
              </>
            )}
          </li>
          <li>
            {secErros.paragrafos[1] !== secErros.paragrafosPadrao[1] ? (
              secErros.paragrafos[1]
            ) : (
              <>
            <strong>Contar só os intermediários:</strong> sem esticadores e
            escoras, a cerca não tem onde esticar nem reforçar o arame.
              </>
            )}
          </li>
          <li>
            {secErros.paragrafos[2] !== secErros.paragrafosPadrao[2] ? (
              secErros.paragrafos[2]
            ) : (
              <>
            <strong>Arame por um fio só:</strong> o rolo rende pela metragem
            total dos fios — 100 m com 5 fios consome 500 m de arame, não 100 m.
              </>
            )}
          </li>
          <li>
            {secErros.paragrafos[3] !== secErros.paragrafosPadrao[3] ? (
              secErros.paragrafos[3]
            ) : (
              <>
            <strong>Espaçamento largo demais para economizar:</strong> usa menos
            mourões, mas a cerca fica frouxa e o gado força entre as peças.
              </>
            )}
          </li>
          <li>
            {secErros.paragrafos[4] !== secErros.paragrafosPadrao[4] ? (
              secErros.paragrafos[4]
            ) : (
              <>
            <strong>Comprar sem combinar o frete antes:</strong> o frete depende
            da quantidade, da distância e da rota — combine no WhatsApp antes de
            fechar o pedido.
              </>
            )}
          </li>
        </ul>

        {secErros.paragrafos.slice(secErros.paragrafosPadrao.length).map((paragrafo) => (
          <p key={paragrafo} className="text-sm text-zinc-600 mt-4 leading-relaxed">{paragrafo}</p>
        ))}

        {/* Leituras relacionadas */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          {secContinue.titulo}
        </h2>
        <ul className="space-y-2 text-sm text-zinc-600 leading-relaxed list-disc pl-5">
          <li>
            <Link href="/guia-de-bitolas" className="font-bold text-emerald-800 underline">
              Guia de bitolas
            </Link>{' '}
            — qual grossura de mourão para divisa, gado, curral e porteira.
          </li>
          <li>
            <Link
              href="/mourao-in-natura-ou-tratado"
              className="font-bold text-emerald-800 underline"
            >
              Mourão in natura ou tratado?
            </Link>{' '}
            — como escolher entre a madeira sem tratamento e a autoclavada.
          </li>
          <li>
            <Link
              href="/mourao-de-eucalipto-em-vitoria-da-conquista"
              className="font-bold text-emerald-800 underline"
            >
              Mourão de eucalipto em Vitória da Conquista
            </Link>{' '}
            — retirada no pátio e entrega para todo o Brasil.
          </li>
          <li>
            <Link href="/produtos" className="font-bold text-emerald-800 underline">
              Produtos e preços
            </Link>{' '}
            — mourões, escoras e poste da vitrine.
          </li>
        </ul>

        {/* Faixa de foto larga em parallax, igual à home */}
        <div
          className="ark-faixa-parallax"
          style={{ backgroundImage: `url('${conteudo.faixas[1].imagemUrl}')` }}
        >
          <p className="ark-faixa-frase">{conteudo.faixas[1].frase}</p>
        </div>

        {/* FAQ */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          Perguntas frequentes
        </h2>
        <div className="space-y-4">
          {conteudo.faq.map((item) => (
            <div key={item.pergunta} className="border border-stone-200 rounded-2xl p-5">
              <h3 className="text-base font-serif font-black text-zinc-900">
                {item.pergunta}
              </h3>
              <p className="text-sm text-zinc-600 mt-2 leading-relaxed">{item.resposta}</p>
            </div>
          ))}
        </div>

        {/* CTA final */}
        <div className="bg-emerald-950 text-white rounded-2xl p-6 md:p-8 mt-12">
          <h2 className="text-2xl font-serif font-black">
            {conteudo.ctaFinal.titulo}
          </h2>
          <p className="text-sm text-emerald-200/90 mt-2 leading-relaxed">
            {conteudo.ctaFinal.texto}
          </p>
          <div className="flex flex-col sm:flex-row gap-3 mt-5">
            <a
              href={whatsappCotacao}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-6 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors"
            >
              <MessageCircle className="w-4 h-4" /> Cotar no WhatsApp
            </a>
            <Link
              href="/produtos"
              className="inline-flex items-center justify-center gap-2 bg-white hover:bg-zinc-200 text-zinc-950 px-6 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors"
            >
              Ver produtos e preços
            </Link>
          </div>
        </div>

        {/* 📬 Isca: tabela de bitolas e preços por e-mail (opt-in) */}
        <CapturaEmail origem="guia" variante="guia" className="mt-12" />
      </div>
    </div>
  );
}
