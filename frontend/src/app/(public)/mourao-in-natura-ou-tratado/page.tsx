// ============================================================
// 🪵 Mourão in natura ou tratado — /mourao-in-natura-ou-tratado
// ============================================================
// Página de conteúdo/SEO (pacote Google+IA): comparação de
// compra entre mourão in natura e autoclavado na mesma bitola
// (BT 10-12 · 2,20 m), conta de exemplo com os preços exibidos,
// estratégia mista, erros comuns e FAQ — ligando para o guia de
// bitolas, a calculadora, os produtos e o WhatsApp.
//
// Sem promessa de durabilidade nem garantia.
//
// 🏷️ Os preços vêm do catálogo do servidor (mesma fonte da
// vitrine, promoção vigente incluída) — mudar o preço no painel
// muda aqui sem deploy. Os valores em reservaCentavos são só a
// reserva quando a API não responde.
import type { Metadata } from 'next';
import '../../../components/paginas/pagina-conteudo.css';
import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  AlertTriangle,
  Calculator,
  MessageCircle,
  Scale,
  ShieldCheck,
  Trees,
} from 'lucide-react';
import { OG_IMAGE, OG_IMAGE_ALT, SITE_URL, serializarJsonLd } from '@/lib/seo';
import { formatarCentavos } from '@/lib/precos';
import { infoPrecoProduto, formatarDataCurta } from '@/lib/promocao';
import CapturaEmail from '@/components/CapturaEmail';

// Preço da página acompanha o painel: página dinâmica com fetch
// de cache curto (5 min), como /guia-de-bitolas já faz.
export const dynamic = 'force-dynamic';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'https://ark-eucalipto-backend.onrender.com';

// Catálogo cru do servidor por id; {} quando a API não responde
// (aí valem os preços de reserva de PRODUTOS).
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

const TITLE = 'Mourão in natura ou tratado? Qual compensa | Ark Eucalipto';
const DESCRIPTION =
  'Compare mourão in natura e autoclavado na mesma bitola BT 10-12: preço por peça, onde usar cada um, estratégia mista e conta para 40 peças. Entrega para todo o Brasil.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/mourao-in-natura-ou-tratado' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/mourao-in-natura-ou-tratado`,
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

const WHATSAPP_COTACAO =
  'https://wa.me/5577998060448?text=' +
  encodeURIComponent(
    'Olá, Ark Eucalipto! Estou em dúvida entre mourão in natura ou tratado (autoclavado) para a minha cerca. Pode me ajudar a escolher e cotar as peças e o frete?'
  );

// Produtos citados na página — `reservaCentavos` é a reserva
// confirmada; o valor exibido vem do catálogo pelo produtoId.
const PRODUTOS = [
  {
    nome: 'Mourão in natura BT 6-8 · 2,20 m',
    uso: 'Cerca leve e divisa',
    href: '/produtos/prod_1796525583031',
    produtoId: 'prod_1796525583031',
    reservaCentavos: 700,
  },
  {
    nome: 'Mourão in natura BT 8-10 · 2,20 m',
    uso: 'Cerca de gado (uso geral)',
    href: '/produtos/prod_1796525553699',
    produtoId: 'prod_1796525553699',
    reservaCentavos: 900,
  },
  {
    nome: 'Mourão in natura BT 10-12 · 2,20 m',
    uso: 'Curral, canto e porteira',
    href: '/produtos/prod_1796525523985',
    produtoId: 'prod_1796525523985',
    reservaCentavos: 1200,
  },
  {
    nome: 'Escora in natura BT 8-10 · 3 m',
    uso: 'Escora / apoio do canto e do esticador',
    href: '/produtos/p1',
    produtoId: 'p1',
    reservaCentavos: 1250,
  },
  {
    nome: 'Mourão autoclavado BT 10-12 · 2,20 m',
    uso: 'Opção tratada nos pontos principais',
    href: '/produtos/p2',
    produtoId: 'p2',
    reservaCentavos: 3500,
  },
  {
    nome: 'Poste duplo B rural',
    uso: 'Poste mais robusto da vitrine',
    href: '/produtos/p3',
    produtoId: 'p3',
    reservaCentavos: 15000,
  },
];

type PrecoExibido = {
  centavos: number;
  exibido: string;
  de: string | null;
  promocaoAte: string | null;
};

// Preço efetivo do catálogo (promoção incluída) ou a reserva.
function obterPreco(
  catalogo: Record<string, any>,
  produtoId: string,
  reservaCentavos: number
): PrecoExibido {
  const info = catalogo[produtoId] ? infoPrecoProduto(catalogo[produtoId]) : null;
  const temPrecoCatalogo = Boolean(info && info.efetivoCentavos !== null);
  const centavos =
    info && info.efetivoCentavos !== null ? info.efetivoCentavos : reservaCentavos;
  const de =
    temPrecoCatalogo && info && info.emPromocao && info.originalCentavos !== null
      ? formatarCentavos(info.originalCentavos)
      : null;
  return {
    centavos,
    exibido: formatarCentavos(centavos),
    de,
    promocaoAte: de && info ? formatarDataCurta(info.promocaoFim) : null,
  };
}

// Preço com "de/por" e validade da promoção, quando houver.
function Preco({ preco, grande = false }: { preco: PrecoExibido; grande?: boolean }) {
  return (
    <span className="block">
      {preco.de ? (
        <span className="block text-sm font-bold text-zinc-400 line-through leading-none mb-1">
          de {preco.de}
        </span>
      ) : null}
      <span
        className={`block font-black text-emerald-800 leading-none ${
          grande ? 'text-2xl' : 'text-xl'
        }`}
      >
        {preco.de ? 'por ' : ''}
        {preco.exibido}{' '}
        <span className="text-sm font-bold text-zinc-500">a peça</span>
      </span>
      {preco.de ? (
        <span className="block text-xs font-black uppercase tracking-wider text-amber-700 mt-1">
          Promoção{preco.promocaoAte ? ` até ${preco.promocaoAte}` : ''}
        </span>
      ) : null}
    </span>
  );
}

const FAQ = [
  {
    pergunta: 'Mourão in natura ou tratado: qual compensa mais?',
    resposta:
      'Depende da prioridade. O in natura tem o menor preço por peça e resolve bem a maioria das cercas de divisa e de gado, principalmente quando a quantidade é grande. O autoclavado é a madeira tratada em autoclave, com preço maior por peça, e compensa avaliar quando o projeto pede a opção tratada ou nos pontos principais da cerca, como cantos, porteira e curral.',
  },
  {
    pergunta: 'Qual é a diferença de preço entre o in natura e o autoclavado?',
    resposta:
      'A comparação justa é na mesma bitola e no mesmo comprimento: mourão BT 10-12 de 2,20 m dos dois lados. Nesta página os dois preços vêm do catálogo da loja, com a conta da diferença por peça e em um exemplo de 40 peças. Essa conta é só dos mourões — não inclui arame, escora, esticador, frete nem mão de obra.',
  },
  {
    pergunta: 'Posso misturar mourão tratado nos cantos e in natura no trecho?',
    resposta:
      'Pode avaliar essa estratégia mista: peças autoclavadas nos cantos, na porteira e nos pontos onde o arame é esticado, e mourões in natura ao longo do trecho. Assim a opção tratada fica concentrada onde a cerca mais exige, sem pagar o preço do tratado em todas as peças. A bitola de cada ponto continua importando: canto pede peça mais grossa e escora.',
  },
  {
    pergunta: 'Qual bitola devo comparar antes de decidir entre in natura e tratado?',
    resposta:
      'Primeiro defina a bitola pelo uso: BT 6-8 para cerca leve e divisa, BT 8-10 para cerca de gado no dia a dia e BT 10-12 para curral, canto e porteira. Só depois compare in natura e tratado dentro da mesma bitola, para não comparar uma peça fina com uma grossa achando que a diferença é só do tratamento.',
  },
  {
    pergunta: 'Vocês entregam para todo o Brasil? Como funciona o frete?',
    resposta:
      'Sim, a entrega é para todo o Brasil, a partir de uma carga de caminhão truck. O frete é combinado no WhatsApp (77) 99806-0448 antes da compra, porque depende da quantidade, da distância e da rota. A descarga é por conta do comprador.',
  },
  {
    pergunta: 'Posso retirar os mourões no pátio?',
    resposta:
      'Pode. A retirada é gratuita no pátio em Vitória da Conquista (BA) — Rua B, quadra A, lote 06, Ibirapuera — em qualquer quantidade. Esticador é sob encomenda e arame é cotado no WhatsApp.',
  },
];

export default async function MouraoInNaturaOuTratadoPage() {
  const catalogo = await buscarCatalogo();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ.map((item) => ({
      '@type': 'Question',
      name: item.pergunta,
      acceptedAnswer: { '@type': 'Answer', text: item.resposta },
    })),
  };

  // Peça comparável dos dois lados: BT 10-12 · 2,20 m.
  const precoInNatura = obterPreco(catalogo, 'prod_1796525523985', 1200);
  const precoAutoclavado = obterPreco(catalogo, 'p2', 3500);

  // Conta de exemplo a partir dos preços exibidos (só mourões).
  const diferencaPecaCentavos = precoAutoclavado.centavos - precoInNatura.centavos;
  const total40InNaturaCentavos = precoInNatura.centavos * 40;
  const total40AutoclavadoCentavos = precoAutoclavado.centavos * 40;
  const diferenca40Centavos = diferencaPecaCentavos * 40;

  const linhasComparacao: {
    criterio: string;
    inNatura: ReactNode;
    autoclavado: ReactNode;
  }[] = [
    {
      criterio: 'O que é',
      inNatura: 'Madeira de eucalipto sem tratamento químico.',
      autoclavado: 'Madeira de eucalipto tratada em autoclave.',
    },
    {
      criterio: 'Peça comparável',
      inNatura: 'Mourão BT 10-12 · 2,20 m',
      autoclavado: 'Mourão BT 10-12 · 2,20 m',
    },
    {
      criterio: 'Preço da peça',
      inNatura: <Preco preco={precoInNatura} grande />,
      autoclavado: <Preco preco={precoAutoclavado} grande />,
    },
    {
      criterio: 'Onde usar',
      inNatura:
        'Divisa, cerca de gado e ao longo do trecho; na bitola BT 10-12, também curral, canto e porteira.',
      autoclavado:
        'Pontos principais da cerca — cantos, porteira e curral — ou a cerca toda, quando o projeto pede a opção tratada.',
    },
    {
      criterio: 'Quando compensa',
      inNatura:
        'Quando a prioridade é o menor custo por peça, principalmente em cercas longas e com muitas peças.',
      autoclavado:
        'Quando a prioridade é usar a madeira tratada, mesmo pagando mais por peça — ou só nos pontos principais, na estratégia mista.',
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
        style={{ backgroundImage: `url('https://images.unsplash.com/photo-1448375240586-882707db888b?w=1600&auto=format&fit=crop&q=80')`, backgroundPosition: 'center' }}
      >
        {/* ⚡ Acelera o LCP forçando o pre-load prioritário no celular */}
        <img
          src="https://images.unsplash.com/photo-1448375240586-882707db888b?w=1600&auto=format&fit=crop&q=80"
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

        <div className="relative text-center space-y-2.5 max-w-3xl px-4 pt-12 md:pt-0 animate-fadeIn">
          <span className="inline-flex items-center gap-1.5 bg-emerald-800/80 text-emerald-200 border border-emerald-600 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-widest shadow-sm">
            <Scale className="w-3.5 h-3.5" aria-hidden="true" /> Guia Ark Eucalipto
          </span>
          <h1 className="text-2xl md:text-4xl font-serif font-black text-white uppercase tracking-tight leading-none drop-shadow-sm">
            Mourão in natura ou tratado: qual compensa?
          </h1>
          <p className="text-xs md:text-sm text-zinc-200/90 font-medium tracking-wide drop-shadow-sm max-w-xl mx-auto leading-relaxed">
            Comparação na mesma bitola
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1.5">
            <a
              href="/?origem=google#calculadora"
              className="inline-flex min-h-[44px] items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
            >
              <Calculator className="w-4 h-4" aria-hidden="true" /> Calcular a minha cerca
            </a>
            <a
              href={WHATSAPP_COTACAO}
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

        {/* Resposta direta / resumo decisório */}
        <div className="border border-emerald-900/20 bg-emerald-900/5 rounded-2xl p-6 mt-6">
          <p className="text-xs font-black uppercase tracking-wider text-emerald-800">
            Resposta rápida
          </p>
          <p className="text-base text-zinc-700 mt-2 leading-relaxed">
            Para a maioria das cercas de divisa e de gado, o{' '}
            <strong>mourão in natura</strong> compensa pelo menor preço por peça
            — na bitola BT 10-12 de 2,20 m, são{' '}
            <strong>{precoInNatura.exibido} a peça</strong>. O{' '}
            <strong>autoclavado</strong>, na mesma bitola, custa{' '}
            <strong>{precoAutoclavado.exibido} a peça</strong> e vale avaliar
            quando o projeto pede a madeira tratada ou nos pontos principais da
            cerca. Uma terceira opção é a <strong>estratégia mista</strong>:
            cantos e porteira tratados, trecho in natura.
          </p>
          <p className="text-sm text-zinc-600 mt-3 leading-relaxed">
            Não existe resposta única: a escolha depende do uso, da quantidade de
            peças e do orçamento. Abaixo, a comparação na mesma bitola, a conta
            em 40 peças e os erros que encarecem a decisão.
          </p>
        </div>

        {/* Tabela comparativa */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          In natura x autoclavado na mesma bitola
        </h2>
        <div className="overflow-x-auto border border-stone-200 rounded-2xl">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="bg-stone-50">
                <th scope="col" className="p-5 font-black uppercase tracking-wider text-xs text-zinc-500">
                  Critério
                </th>
                <th scope="col" className="p-5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-teal-700">
                    <Trees className="w-4 h-4" /> In natura
                  </span>
                </th>
                <th scope="col" className="p-5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-800">
                    <ShieldCheck className="w-4 h-4" /> Tratado (autoclavado)
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {linhasComparacao.map((linha) => (
                <tr key={linha.criterio} className="border-t border-stone-200 align-top">
                  <th
                    scope="row"
                    className="p-5 font-serif font-black text-zinc-900 whitespace-nowrap"
                  >
                    {linha.criterio}
                  </th>
                  <td className="p-5 text-zinc-600 leading-relaxed">{linha.inNatura}</td>
                  <td className="p-5 text-zinc-600 leading-relaxed">{linha.autoclavado}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-zinc-500 mt-3">
          Preços do catálogo da loja, com promoção vigente incluída quando
          houver. Comparar na mesma bitola e no mesmo comprimento é o que torna
          a conta justa: a diferença aí é do tratamento, não da grossura da peça.
        </p>

        {/* Conta de exemplo */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          A conta em 40 peças (exemplo)
        </h2>
        <p className="text-sm text-zinc-600 leading-relaxed">
          Usando os preços exibidos acima para o mourão BT 10-12 de 2,20 m, a
          diferença é de{' '}
          <strong>{formatarCentavos(diferencaPecaCentavos)} por peça</strong>.
          Em 40 peças dessa bitola, a conta dos mourões fica assim:
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5">
          <div className="border border-stone-200 rounded-2xl p-6">
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-teal-700">
              <Trees className="w-4 h-4" /> 40 in natura
            </p>
            <p className="text-2xl font-black text-emerald-800 mt-3 leading-none">
              {formatarCentavos(total40InNaturaCentavos)}
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              40 × {precoInNatura.exibido} (BT 10-12 · 2,20 m)
            </p>
          </div>
          <div className="border border-stone-200 rounded-2xl p-6">
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-800">
              <ShieldCheck className="w-4 h-4" /> 40 autoclavados
            </p>
            <p className="text-2xl font-black text-emerald-800 mt-3 leading-none">
              {formatarCentavos(total40AutoclavadoCentavos)}
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              40 × {precoAutoclavado.exibido} (BT 10-12 · 2,20 m)
            </p>
          </div>
          <div className="border border-emerald-900/20 bg-emerald-900/5 rounded-2xl p-6">
            <p className="text-xs font-black uppercase tracking-wider text-emerald-800">
              Diferença no exemplo
            </p>
            <p className="text-2xl font-black text-emerald-800 mt-3 leading-none">
              {formatarCentavos(diferenca40Centavos)}
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              {formatarCentavos(diferencaPecaCentavos)} por peça × 40 peças
            </p>
          </div>
        </div>
        <p className="text-sm text-zinc-600 mt-4 leading-relaxed">
          Essa é a diferença <strong>só dos mourões</strong> nesse exemplo — não
          é uma promessa de economia total da obra. Arame, escoras, esticador,
          frete e mão de obra entram à parte e podem mudar o peso da decisão.
          Para a conta da sua cerca, com a bitola e a quantidade reais, use a{' '}
          <Link
            href="/?origem=google#calculadora"
            className="font-bold text-emerald-800 underline underline-offset-2"
          >
            calculadora de mourões
          </Link>{' '}
          e confirme o frete no WhatsApp antes de comprar.
        </p>

        {/* Estratégia mista */}
        {/* Faixa de foto larga em parallax, igual à home */}
        <div
          className="ark-faixa-parallax"
          style={{ backgroundImage: `url('/images/produtos/escora-in-natura.jpg')`, backgroundPosition: 'center 45%' }}
        >
          <p className="ark-faixa-frase">Alta qualidade e rigidez estrutural</p>
        </div>

        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          Estratégia mista: cantos tratados, trecho in natura
        </h2>
        <div className="border border-stone-200 rounded-2xl p-6">
          <p className="text-sm text-zinc-600 leading-relaxed">
            Quem quer a opção tratada sem pagar o preço do autoclavado em todas
            as peças pode avaliar a estratégia mista:{' '}
            <strong>
              mourões autoclavados nos cantos, na porteira e nos pontos onde o
              arame é esticado
            </strong>
            , e <strong>mourões in natura ao longo do trecho</strong>. A peça
            tratada fica concentrada onde a cerca mais exige, e o trecho — onde
            está a maioria das peças — fica no menor preço por peça.
          </p>
          <p className="text-sm text-zinc-600 mt-3 leading-relaxed">
            A bitola continua mandando em cada ponto: canto e porteira pedem
            peça mais grossa (BT 10-12) e escora de apoio, seja in natura ou
            tratada. Se a dúvida é a bitola de cada trecho, veja o{' '}
            <Link
              href="/guia-de-bitolas?origem=google"
              className="font-bold text-emerald-800 underline underline-offset-2"
            >
              guia de bitolas
            </Link>{' '}
            e a conta de{' '}
            <Link
              href="/quantos-mouroes-para-100-metros-de-cerca?origem=google"
              className="font-bold text-emerald-800 underline underline-offset-2"
            >
              quantos mourões para 100 metros de cerca
            </Link>
            .
          </p>
        </div>

        {/* Preços de referência */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          Preços de referência na Ark Eucalipto
        </h2>
        <div className="space-y-3">
          {PRODUTOS.map((item) => {
            const preco = obterPreco(catalogo, item.produtoId, item.reservaCentavos);
            return (
              <div
                key={item.href}
                className="border border-stone-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center gap-4"
              >
                <div className="flex-1">
                  <p className="text-xs font-black uppercase tracking-wider text-emerald-800">
                    {item.uso}
                  </p>
                  <p className="text-lg font-serif font-black text-zinc-900 mt-1">
                    {item.nome}
                  </p>
                </div>
                <div className="shrink-0 text-left sm:text-right">
                  <Preco preco={preco} grande />
                  <Link
                    href={item.href}
                    className="inline-flex items-center justify-center mt-3 bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-colors"
                  >
                    Ver produto
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-zinc-500 mt-3">
          Esticador é sob encomenda e arame é só cotação no WhatsApp — nenhum dos
          dois entra nos preços acima. Retirada gratuita no pátio em Vitória da
          Conquista (BA), em qualquer quantidade; entrega para todo o Brasil a
          partir de uma carga de caminhão truck, com o frete combinado antes da
          compra e a descarga por conta do comprador. Quem compra na região pode
          ver também{' '}
          <Link
            href="/mourao-de-eucalipto-em-vitoria-da-conquista?origem=google"
            className="font-bold text-emerald-800 underline underline-offset-2"
          >
            mourão de eucalipto em Vitória da Conquista
          </Link>
          .
        </p>

        {/* Erros comuns */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          Erros comuns nessa decisão
        </h2>
        <ul className="space-y-2 text-sm text-zinc-600 leading-relaxed list-disc pl-5">
          <li>
            <strong>Comparar bitolas diferentes:</strong> um in natura fino
            contra um tratado grosso mistura duas diferenças — grossura e
            tratamento. Compare BT 10-12 com BT 10-12, no mesmo comprimento.
          </li>
          <li>
            <strong>Decidir só pelo preço da peça:</strong> quantidade, frete,
            escoras, esticador e arame pesam na conta final; a diferença por
            peça não é a economia total da obra.
          </li>
          <li>
            <strong>Economizar justamente no canto:</strong> é no canto e na
            porteira que o arame puxa; ali a peça precisa ser mais grossa e
            escorada, in natura ou tratada.
          </li>
          <li>
            <strong>Esquecer escora, esticador e arame:</strong> a cerca não é
            só mourão. Escora reforça o canto, esticador é sob encomenda e
            arame é cotado no WhatsApp.
          </li>
          <li>
            <strong>Comprar sem combinar o frete antes:</strong> para entrega,
            o frete depende da quantidade, da distância e da rota — combine no
            WhatsApp antes de fechar o pedido.
          </li>
        </ul>
        <p className="inline-flex items-start gap-2 text-sm text-zinc-600 mt-5 leading-relaxed">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" />
          <span>
            Se ficar na dúvida entre in natura, tratado ou a estratégia mista,
            chama no WhatsApp que a gente ajuda a escolher pelo uso da sua cerca,
            sem empurrar a peça mais cara.
          </span>
        </p>

        <Link
          href="/?origem=google#calculadora"
          className="inline-flex items-center gap-2 mt-5 bg-zinc-900 hover:bg-emerald-700 text-white px-6 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors"
        >
          <Calculator className="w-4 h-4" /> Calcular quantos mourões preciso
        </Link>

        {/* Faixa de foto larga em parallax, igual à home */}
        <div
          className="ark-faixa-parallax"
          style={{ backgroundImage: `url('https://images.unsplash.com/photo-1542601906990-b4d3fb778b09?w=1600&auto=format&fit=crop&q=80')` }}
        >
          <p className="ark-faixa-frase">Direto do produtor</p>
        </div>

        {/* FAQ */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          Perguntas frequentes
        </h2>
        <div className="space-y-4">
          {FAQ.map((item) => (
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
            Ainda em dúvida: in natura ou tratado?
          </h2>
          <p className="text-sm text-emerald-200/90 mt-2 leading-relaxed">
            Chama no WhatsApp (77) 99806-0448 contando o uso da cerca e a
            quantidade aproximada: a gente ajuda a escolher e cota as peças e o
            frete antes da compra. Entrega para todo o Brasil a partir de uma
            carga de caminhão truck, ou retirada gratuita no pátio: Rua B, quadra
            A, lote 06 — Ibirapuera, Vitória da Conquista (BA).
          </p>
          <div className="flex flex-col sm:flex-row gap-3 mt-5">
            <a
              href={WHATSAPP_COTACAO}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-6 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors"
            >
              <MessageCircle className="w-4 h-4" /> Tirar a dúvida no WhatsApp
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
