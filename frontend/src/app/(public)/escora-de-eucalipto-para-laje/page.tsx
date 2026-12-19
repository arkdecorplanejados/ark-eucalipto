// ============================================================
// Escora de eucalipto para laje — /escora-de-eucalipto-para-laje
// Página B2B (etapa 2 do plano de páginas B2B, 18/12/2026):
// construtoras que compram escora para obra e mourão para
// tapume/canteiro.
//
// Preços: catálogo do servidor (produtosVitrine), com a
// promoção vigente de @/lib/promocao. Os valores de reserva
// abaixo só valem quando a API não responde.
//
// Conteúdo conservador: sem desconto por volume, sem prazo,
// sem estoque/pronta entrega e sem garantia/durabilidade
// prometidos. Escora somente BT 8-10 de 3 m.
// ============================================================
import type { Metadata } from 'next';
import '../../../components/paginas/pagina-conteudo.css';
import Link from 'next/link';
import {
  ArrowLeft,
  ClipboardList,
  FileText,
  MapPin,
  MessageCircle,
  Ruler,
  ShieldCheck,
  Trees,
  Truck,
} from 'lucide-react';
import { OG_IMAGE, SITE_URL, serializarJsonLd } from '@/lib/seo';
import { formatarCentavos } from '@/lib/precos';
import { infoPrecoProduto } from '@/lib/promocao';
import FormularioOrcamentoB2B from '@/components/b2b/FormularioOrcamentoB2B';

export const dynamic = 'force-dynamic';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'https://ark-eucalipto-backend.onrender.com';

const ROTA = '/escora-de-eucalipto-para-laje';
const TITLE =
  'Escora de Eucalipto para Laje em Vitória da Conquista | Ark Eucalipto';
const DESCRIPTION =
  'Escora de eucalipto BT 8-10 de 3 m para laje e mourões para tapume de obra, com orçamento formal, NF-e, retirada no pátio ou entrega combinada.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: ROTA },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}${ROTA}`,
    siteName: 'Ark Eucalipto',
    locale: 'pt_BR',
    type: 'website',
    images: [
      {
        url: OG_IMAGE,
        width: 1200,
        height: 630,
        alt: 'Ark Eucalipto — eucalipto para obras em Vitória da Conquista (BA)',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: [OG_IMAGE],
  },
};

type ProdutoCatalogo = {
  id?: unknown;
  visivel?: unknown;
  preco?: unknown;
  precoPromocional?: unknown;
  promocaoInicio?: unknown;
  promocaoFim?: unknown;
};

// Catálogo do servidor por id; {} quando a API não responde
// (aí valem os preços de reserva confirmados).
async function buscarCatalogo(): Promise<Record<string, ProdutoCatalogo>> {
  try {
    const res = await fetch(`${API_URL}/api/site/config`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return {};
    const config = await res.json();
    const lista = Array.isArray(config?.produtosVitrine)
      ? config.produtosVitrine
      : [];
    const mapa: Record<string, ProdutoCatalogo> = {};
    lista.forEach((produto: ProdutoCatalogo) => {
      if (produto?.id && produto.visivel !== false) {
        mapa[String(produto.id)] = produto;
      }
    });
    return mapa;
  } catch {
    return {};
  }
}

type PrecoResolvido = {
  centavos: number;
  originalCentavos: number | null;
  emPromocao: boolean;
};

function resolverPreco(
  catalogo: Record<string, ProdutoCatalogo>,
  produtoId: string,
  reservaCentavos: number,
): PrecoResolvido {
  const produto = catalogo[produtoId];
  if (!produto) {
    return { centavos: reservaCentavos, originalCentavos: null, emPromocao: false };
  }
  const info = infoPrecoProduto(produto);
  return {
    centavos: info.efetivoCentavos ?? reservaCentavos,
    originalCentavos: info.originalCentavos,
    emPromocao: info.emPromocao,
  };
}

function Preco({ preco }: { preco: PrecoResolvido }) {
  return (
    <span className="whitespace-nowrap">
      {preco.emPromocao && preco.originalCentavos !== null ? (
        <span className="mr-2 text-sm text-stone-400 line-through">
          {formatarCentavos(preco.originalCentavos)}
        </span>
      ) : null}
      <strong className="text-emerald-900">{formatarCentavos(preco.centavos)}</strong>
      <span className="text-sm text-stone-500"> /peça</span>
    </span>
  );
}

const FAQ = [
  {
    pergunta: 'A Ark emite NF-e para a construtora?',
    resposta:
      'Sim. A venda para empresa é feita com orçamento formal e NF-e, para o seu setor de compras aprovar e registrar a compra.',
  },
  {
    pergunta: 'Vocês entregam a escora na obra?',
    resposta:
      'A entrega é feita para todo o Brasil a partir de um caminhão truck, com o frete combinado antes da compra e calculado por tonelada. A descarga no local é responsabilidade do comprador. Para quantidades menores, a retirada no pátio em Vitória da Conquista é gratuita, em qualquer quantidade.',
  },
  {
    pergunta: 'Qual é a quantidade mínima de compra?',
    resposta:
      'Para retirada no pátio, qualquer quantidade. Para entrega, o mínimo é um caminhão truck, com o frete combinado antes da compra.',
  },
  {
    pergunta: 'A escora é de qual bitola e comprimento?',
    resposta:
      'Nesta página, a escora oferecida é a BT 8-10 de 3 m. Se a sua obra precisa de outra medida, descreva no formulário de orçamento para a Ark avaliar o pedido.',
  },
  {
    pergunta: 'Como peço o orçamento para a minha obra?',
    resposta:
      'Preencha o formulário desta página ou chame no WhatsApp (77) 99806-0448 informando a cidade da obra, a quantidade estimada e o que precisa. A Ark responde com o orçamento formal para aprovação.',
  },
];

export default async function EscoraDeEucaliptoParaLajePage() {
  const catalogo = await buscarCatalogo();

  const itens = [
    {
      produtoId: 'p1',
      nome: 'Escora in natura BT 8-10 · 3 m',
      uso: 'Escoramento de laje',
      preco: resolverPreco(catalogo, 'p1', 1250),
    },
    {
      produtoId: 'prod_1796525583031',
      nome: 'Mourão in natura BT 6-8 · 2,20 m',
      uso: 'Tapume e cercamento de canteiro',
      preco: resolverPreco(catalogo, 'prod_1796525583031', 700),
    },
    {
      produtoId: 'prod_1796525553699',
      nome: 'Mourão in natura BT 8-10 · 2,20 m',
      uso: 'Tapume e cercamento de canteiro',
      preco: resolverPreco(catalogo, 'prod_1796525553699', 900),
    },
    {
      produtoId: 'prod_1796525523985',
      nome: 'Mourão in natura BT 10-12 · 2,20 m',
      uso: 'Tapume e cercamento de canteiro',
      preco: resolverPreco(catalogo, 'prod_1796525523985', 1200),
    },
  ];

  const escora = itens[0];

  // As mesmas opções (com o mesmo preço exibido na tabela) vão
  // para o formulário e para a mensagem de WhatsApp.
  const produtoOpcoes = [
    ...itens.map(
      (item) => `${item.nome} — ${formatarCentavos(item.preco.centavos)}/peça`,
    ),
    'Outro item para a obra (descrever na mensagem)',
  ];

  const whatsappMensagem =
    'Olá! Sou de uma construtora e quero orçamento de escora de eucalipto para laje. ' +
    `Vi na página: ${produtoOpcoes.slice(0, -1).join('; ')}. ` +
    'Vou informar a cidade da obra e a quantidade estimada.';

  const whatsappUrl = `https://wa.me/5577998060448?text=${encodeURIComponent(whatsappMensagem)}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ.map((item) => ({
      '@type': 'Question',
      name: item.pergunta,
      acceptedAnswer: { '@type': 'Answer', text: item.resposta },
    })),
  };

  return (
    <main className="ark-pagina text-stone-800">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializarJsonLd(jsonLd) }}
      />
      {/* 🌲 BANNER PARALLAX PADRÃO DO SITE (mesmo de /produtos, /diferenciais e /faq) */}
      <div
        className="relative h-[280px] md:h-[340px] bg-fixed bg-cover flex items-center justify-center overflow-hidden transition-all duration-500"
        style={{ backgroundImage: `url('/images/produtos/escora-in-natura.jpg')`, backgroundPosition: 'center 45%' }}
      >
        {/* ⚡ Acelera o LCP forçando o pre-load prioritário no celular */}
        <img
          src="/images/produtos/escora-in-natura.jpg"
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
            <Trees className="w-3.5 h-3.5" aria-hidden="true" /> Para construtoras e obras
          </span>
          <h1 className="text-2xl md:text-4xl font-serif font-black text-white uppercase tracking-tight leading-none drop-shadow-sm">
            Escora de eucalipto para laje
          </h1>
          <p className="text-xs md:text-sm text-zinc-200/90 font-medium tracking-wide drop-shadow-sm max-w-xl mx-auto leading-relaxed">
            Orçamento formal e NF-e · Vitória da Conquista (BA)
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1.5">
            <a
              href="#orcamento"
              className="inline-flex min-h-[44px] items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
            >
              <ClipboardList className="w-4 h-4" aria-hidden="true" /> Pedir orçamento da obra
            </a>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-2 bg-zinc-900/80 hover:bg-zinc-900 text-stone-100 border border-stone-600/60 px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" /> WhatsApp (77) 99806-0448
            </a>
          </div>
        </div>
      </div>

      <div className="ark-conteudo mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <p className="mt-4 max-w-3xl text-lg leading-relaxed text-stone-600">
          A Ark Eucalipto fornece escora in natura <strong>BT 8-10 de 3 m</strong>{' '}
          por <Preco preco={escora.preco} /> e mourões para tapume e cercamento
          de canteiro, com <strong>orçamento formal e NF-e</strong> para o setor
          de compras da sua construtora. Retirada gratuita no pátio em Vitória
          da Conquista (BA), em qualquer quantidade, ou entrega com frete
          combinado antes da compra.
        </p>

        <section aria-labelledby="tabela-escora" className="ark-secao mt-12">
          <h2
            id="tabela-escora"
            className="flex items-center gap-2 font-serif text-3xl font-bold text-emerald-950"
          >
            <Ruler className="h-7 w-7 text-emerald-800" aria-hidden="true" />
            Escora e mourões para a obra
          </h2>
          <p className="mt-3 max-w-3xl leading-relaxed text-stone-600">
            Preços por peça do catálogo da Ark. O orçamento formal confirma os
            valores, a quantidade e as condições da sua obra antes da aprovação.
          </p>

          <div className="mt-5 overflow-x-auto rounded-2xl border border-stone-200">
            <table className="w-full min-w-[560px] text-left text-sm sm:text-base">
              <thead className="bg-emerald-50 text-emerald-950">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Produto</th>
                  <th scope="col" className="px-4 py-3 font-bold">Uso na obra</th>
                  <th scope="col" className="px-4 py-3 font-bold">Preço</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {itens.map((item) => (
                  <tr key={item.produtoId}>
                    <td className="px-4 py-3 font-semibold text-stone-800">{item.nome}</td>
                    <td className="px-4 py-3 text-stone-600">{item.uso}</td>
                    <td className="px-4 py-3">
                      <Preco preco={item.preco} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-sm text-stone-500">
            Não sabe qual bitola de mourão usar no tapume? Veja o{' '}
            <Link href="/guia-de-bitolas" className="font-semibold text-emerald-900 underline">
              guia de bitolas
            </Link>{' '}
            ou a página de{' '}
            <Link
              href="/mourao-de-eucalipto-em-vitoria-da-conquista"
              className="font-semibold text-emerald-900 underline"
            >
              mourão de eucalipto em Vitória da Conquista
            </Link>
            . Todos os itens estão também em{' '}
            <Link href="/produtos" className="font-semibold text-emerald-900 underline">
              produtos
            </Link>
            .
          </p>
        </section>

        <section aria-labelledby="como-comprar" className="ark-secao mt-12">
          <h2
            id="como-comprar"
            className="flex items-center gap-2 font-serif text-3xl font-bold text-emerald-950"
          >
            <FileText className="h-7 w-7 text-emerald-800" aria-hidden="true" />
            Como comprar por obra
          </h2>

          <ol className="mt-5 grid gap-4 sm:grid-cols-2">
            {[
              {
                titulo: '1. Peça o orçamento',
                texto:
                  'Preencha o formulário desta página ou chame no WhatsApp (77) 99806-0448 com a cidade da obra, a quantidade estimada de escoras e mourões e o que mais a obra precisa.',
              },
              {
                titulo: '2. Receba o orçamento formal',
                texto:
                  'A Ark responde com o orçamento formal para aprovação do seu setor de compras, com itens, quantidades e valores confirmados para aquela obra.',
              },
              {
                titulo: '3. Combine retirada ou entrega',
                texto:
                  'Retirada gratuita no pátio, em qualquer quantidade. Entrega para todo o Brasil a partir de um caminhão truck, com o frete combinado antes da compra e calculado por tonelada; a descarga é responsabilidade do comprador.',
              },
              {
                titulo: '4. Aprove e receba com NF-e',
                texto:
                  'Com o orçamento aprovado, a compra é registrada e a NF-e é emitida para a sua empresa.',
              },
            ].map((passo) => (
              <li
                key={passo.titulo}
                className="rounded-2xl border border-stone-200 bg-white p-5"
              >
                <h3 className="font-bold text-emerald-950">{passo.titulo}</h3>
                <p className="mt-2 leading-relaxed text-stone-600">{passo.texto}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Faixa de foto larga em parallax, igual à home */}
        <div
          className="ark-faixa-parallax"
          style={{ backgroundImage: `url('https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&q=80&w=1600')` }}
        >
          <p className="ark-faixa-frase">Logística pesada e entrega programada</p>
        </div>

        <section
          aria-labelledby="patio"
          className="ark-secao mt-12 rounded-2xl border border-stone-200 bg-stone-50 p-5 sm:p-6"
        >
          <h2
            id="patio"
            className="flex items-center gap-2 font-serif text-2xl font-bold text-emerald-950"
          >
            <MapPin className="h-6 w-6 text-emerald-800" aria-hidden="true" />
            Pátio em Vitória da Conquista
          </h2>
          <p className="mt-3 leading-relaxed text-stone-600">
            Rua B, quadra A, lote 06, Ibirapuera, Vitória da Conquista/BA, CEP
            45075-375. Horário comercial: segunda a sexta, das 8h às 18h; sábado,
            das 8h às 12h. A retirada no pátio é gratuita, em qualquer
            quantidade — combine pelo WhatsApp (77) 99806-0448 antes de ir.
          </p>
          <p className="mt-3 flex items-start gap-2 leading-relaxed text-stone-600">
            <Truck className="mt-1 h-5 w-5 shrink-0 text-emerald-800" aria-hidden="true" />
            <span>
              Para entrega, o frete é combinado antes da compra, por tonelada,
              a partir de um caminhão truck, para todo o Brasil. A descarga no
              local é responsabilidade do comprador.
            </span>
          </p>
          <p className="mt-3 flex items-start gap-2 leading-relaxed text-stone-600">
            <ShieldCheck className="mt-1 h-5 w-5 shrink-0 text-emerald-800" aria-hidden="true" />
            <span>Orçamento formal e NF-e para a sua empresa aprovar e registrar a compra.</span>
          </p>
        </section>

        <section aria-labelledby="faq-escora" className="ark-secao mt-12">
          <h2 id="faq-escora" className="font-serif text-3xl font-bold text-emerald-950">
            Perguntas frequentes
          </h2>
          <div className="mt-5 space-y-4">
            {FAQ.map((item) => (
              <div key={item.pergunta} className="rounded-2xl border border-stone-200 p-5">
                <h3 className="font-bold text-emerald-950">{item.pergunta}</h3>
                <p className="mt-2 leading-relaxed text-stone-600">{item.resposta}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Faixa de foto larga em parallax, igual à home */}
        <div
          className="ark-faixa-parallax"
          style={{ backgroundImage: `url('https://images.unsplash.com/photo-1448375240586-882707db888b?w=1600&auto=format&fit=crop&q=80')` }}
        >
          <p className="ark-faixa-frase">Orçamento formal e NF-e</p>
        </div>

        <section id="orcamento" aria-labelledby="orcamento-escora" className="ark-secao mt-12 scroll-mt-24">
          <h2 id="orcamento-escora" className="sr-only">
            Pedir orçamento de escora para laje
          </h2>
          <FormularioOrcamentoB2B
            segmento="b2b-escora"
            origemVenda="b2b-escora"
            produtoOpcoes={produtoOpcoes}
            whatsappMensagem={whatsappMensagem}
            titulo="Peça o orçamento de escora para a sua obra"
          />
        </section>
      </div>
    </main>
  );
}
