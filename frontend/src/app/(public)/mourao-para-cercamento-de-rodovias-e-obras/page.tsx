// ============================================================
// Mourão para cercamento de rodovias e obras
// /mourao-para-cercamento-de-rodovias-e-obras
// Página B2B (etapa 3 do plano de páginas B2B, 18/12/2026):
// compras/suprimentos de construtora rodoviária, concessionária
// e consórcio.
//
// Preços: catálogo do servidor (produtosVitrine), com a
// promoção vigente de @/lib/promocao. Os valores de reserva
// abaixo só valem quando a API não responde.
//
// Conteúdo conservador: sem desconto por volume, sem prazo,
// sem estoque/pronta entrega, sem garantia/durabilidade e sem
// certidões ou capacidade inventadas. Tratado somente o
// mourão autoclavado BT 10-12 de 2,20 m.
// ============================================================
import type { Metadata } from 'next';
import '../../../components/paginas/pagina-conteudo.css';
import Link from 'next/link';
import {
  ArrowLeft,
  Building2,
  ClipboardList,
  FileText,
  MapPin,
  MessageCircle,
  Ruler,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { OG_IMAGE, SITE_URL, serializarJsonLd } from '@/lib/seo';
import { formatarCentavos } from '@/lib/precos';
import { infoPrecoProduto } from '@/lib/promocao';
import FormularioOrcamentoB2B from '@/components/b2b/FormularioOrcamentoB2B';

export const dynamic = 'force-dynamic';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'https://ark-eucalipto-backend.onrender.com';

const ROTA = '/mourao-para-cercamento-de-rodovias-e-obras';
const TITLE =
  'Mourão e Estaca de Eucalipto para Cercamento de Rodovias e Obras | Ark Eucalipto';
const DESCRIPTION =
  'Mourões de eucalipto in natura e autoclavado para cerca de faixa de domínio e canteiro de obra, com orçamento formal, NF-e e entrega combinada para todo o Brasil.';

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
        alt: 'Ark Eucalipto — mourões para cercamento de rodovias e obras',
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
    pergunta: 'Vocês entregam fora de Vitória da Conquista?',
    resposta:
      'Sim, a entrega é para todo o Brasil a partir de um caminhão truck, com o frete combinado antes da compra e calculado por tonelada. A descarga no local é responsabilidade do comprador. Também é possível retirar no pátio em Vitória da Conquista (BA), sem custo de retirada, em qualquer quantidade.',
  },
  {
    pergunta: 'Qual é a quantidade mínima para entrega?',
    resposta:
      'Para entrega, o mínimo é um caminhão truck. Para retirada no pátio, qualquer quantidade. A cotação por trecho informa a quantidade estimada para a Ark montar o orçamento da carga.',
  },
  {
    pergunta: 'Mourão in natura ou tratado para o cercamento?',
    resposta:
      'Depende da especificação do projeto. Nesta página, o tratado oferecido é o mourão autoclavado BT 10-12 de 2,20 m; as demais bitolas são in natura. O guia in natura ou tratado, no site da Ark, ajuda a comparar as duas opções.',
  },
  {
    pergunta: 'A Ark emite NF-e e orçamento formal?',
    resposta:
      'Sim. A venda para empresa é feita com orçamento formal para aprovação e NF-e emitida para a sua empresa, com os dados cadastrais da Ark enviados para o cadastro de fornecedor.',
  },
  {
    pergunta: 'Como peço a cotação de um trecho?',
    resposta:
      'Preencha o formulário desta página ou chame no WhatsApp (77) 99806-0448 informando a cidade/UF da obra, a extensão do trecho, a bitola, se é in natura ou autoclavado e a quantidade estimada. As condições daquela carga são confirmadas no orçamento formal, antes da aprovação.',
  },
];

export default async function MouraoParaCercamentoDeRodoviasEObrasPage() {
  const catalogo = await buscarCatalogo();

  const itens = [
    {
      produtoId: 'prod_1796525583031',
      nome: 'Mourão in natura BT 6-8 · 2,20 m',
      uso: 'Cerca de canteiro e cercamentos leves',
      preco: resolverPreco(catalogo, 'prod_1796525583031', 700),
    },
    {
      produtoId: 'prod_1796525553699',
      nome: 'Mourão in natura BT 8-10 · 2,20 m',
      uso: 'Cerca de faixa de domínio e de canteiro',
      preco: resolverPreco(catalogo, 'prod_1796525553699', 900),
    },
    {
      produtoId: 'prod_1796525523985',
      nome: 'Mourão in natura BT 10-12 · 2,20 m',
      uso: 'Cerca de faixa de domínio e pontos de maior esforço',
      preco: resolverPreco(catalogo, 'prod_1796525523985', 1200),
    },
    {
      produtoId: 'p2',
      nome: 'Mourão autoclavado BT 10-12 · 2,20 m',
      uso: 'Onde a especificação do projeto pede mourão tratado',
      preco: resolverPreco(catalogo, 'p2', 3500),
    },
  ];

  // As mesmas opções (com o mesmo preço exibido na tabela) vão
  // para o formulário e para a mensagem de WhatsApp.
  const produtoOpcoes = [
    ...itens.map(
      (item) => `${item.nome} — ${formatarCentavos(item.preco.centavos)}/peça`,
    ),
    'Outro item para a obra (descrever na mensagem)',
  ];

  const whatsappMensagem =
    'Olá! Trabalho com compras/suprimentos e quero cotação de mourões de eucalipto para cercamento de rodovia/obra. ' +
    `Vi na página: ${produtoOpcoes.slice(0, -1).join('; ')}. ` +
    'Vou informar a cidade/UF da obra, o trecho e a quantidade estimada.';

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
        style={{ backgroundImage: `url('/images/produtos/poste-duplo-b-rural.jpg')`, backgroundPosition: 'center 35%' }}
      >
        {/* ⚡ Acelera o LCP forçando o pre-load prioritário no celular */}
        <img
          src="/images/produtos/poste-duplo-b-rural.jpg"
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
            <Building2 className="w-3.5 h-3.5" aria-hidden="true" /> Para rodovias, obras e consórcios
          </span>
          <h1 className="text-2xl md:text-4xl font-serif font-black text-white uppercase tracking-tight leading-none drop-shadow-sm">
            Mourão de eucalipto para cercamento de rodovias e obras
          </h1>
          <p className="text-xs md:text-sm text-zinc-200/90 font-medium tracking-wide drop-shadow-sm max-w-xl mx-auto leading-relaxed">
            Orçamento formal e NF-e · Entrega para todo o Brasil
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1.5">
            <a
              href="#orcamento"
              className="inline-flex min-h-[44px] items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
            >
              <ClipboardList className="w-4 h-4" aria-hidden="true" /> Pedir cotação por trecho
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
          Mourões e estacas de eucalipto <strong>in natura</strong> e{' '}
          <strong>autoclavado</strong> para cerca de faixa de domínio e de
          canteiro, vendidos por carga com <strong>orçamento formal e NF-e</strong>.
          Entrega para todo o Brasil a partir de um caminhão truck, com o frete
          combinado antes da compra, ou retirada gratuita no pátio em Vitória
          da Conquista (BA).
        </p>

        <section aria-labelledby="tabela-bitolas" className="ark-secao mt-12">
          <h2
            id="tabela-bitolas"
            className="flex items-center gap-2 font-serif text-3xl font-bold text-emerald-950"
          >
            <Ruler className="h-7 w-7 text-emerald-800" aria-hidden="true" />
            Bitolas e preços do catálogo
          </h2>
          <p className="mt-3 max-w-3xl leading-relaxed text-stone-600">
            Preços por peça do catálogo da Ark. O orçamento formal confirma os
            valores, a quantidade e as condições da carga antes da aprovação. O
            mourão tratado oferecido é o autoclavado BT 10-12 de 2,20 m.
          </p>

          <div className="mt-5 overflow-x-auto rounded-2xl border border-stone-200">
            <table className="w-full min-w-[560px] text-left text-sm sm:text-base">
              <thead className="bg-emerald-50 text-emerald-950">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Produto</th>
                  <th scope="col" className="px-4 py-3 font-bold">Uso</th>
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
            Para comparar as opções, veja{' '}
            <Link
              href="/mourao-in-natura-ou-tratado"
              className="font-semibold text-emerald-900 underline"
            >
              mourão in natura ou tratado
            </Link>
            , o{' '}
            <Link href="/guia-de-bitolas" className="font-semibold text-emerald-900 underline">
              guia de bitolas
            </Link>{' '}
            e a conta de{' '}
            <Link
              href="/quantos-mouroes-para-100-metros-de-cerca"
              className="font-semibold text-emerald-900 underline"
            >
              quantos mourões para 100 metros de cerca
            </Link>
            . Todos os itens estão também em{' '}
            <Link href="/produtos" className="font-semibold text-emerald-900 underline">
              produtos
            </Link>
            .
          </p>
        </section>

        <section aria-labelledby="fornecedor" className="ark-secao mt-12">
          <h2
            id="fornecedor"
            className="flex items-center gap-2 font-serif text-3xl font-bold text-emerald-950"
          >
            <ShieldCheck className="h-7 w-7 text-emerald-800" aria-hidden="true" />
            Fornecedor cadastrável
          </h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {[
              {
                titulo: 'Orçamento formal',
                texto:
                  'Cotação por trecho ou quantidade, com itens, valores e condições confirmados para aprovação do seu setor de compras.',
              },
              {
                titulo: 'NF-e para a sua empresa',
                texto:
                  'A venda é registrada com NF-e emitida para a empresa compradora, a partir do orçamento aprovado.',
              },
              {
                titulo: 'Dados para cadastro',
                texto:
                  'Os dados cadastrais da Ark são enviados para o cadastro de fornecedor. Se o seu processo pede documentos específicos, liste no formulário e a Ark responde com o que pode apresentar.',
              },
            ].map((card) => (
              <div key={card.titulo} className="rounded-2xl border border-stone-200 bg-white p-5">
                <h3 className="font-bold text-emerald-950">{card.titulo}</h3>
                <p className="mt-2 leading-relaxed text-stone-600">{card.texto}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="cotacao-trecho" className="ark-secao mt-12">
          <h2
            id="cotacao-trecho"
            className="flex items-center gap-2 font-serif text-3xl font-bold text-emerald-950"
          >
            <FileText className="h-7 w-7 text-emerald-800" aria-hidden="true" />
            Como pedir a cotação por trecho
          </h2>
          <ol className="mt-5 grid gap-4 sm:grid-cols-2">
            {[
              {
                titulo: '1. Informe o trecho',
                texto:
                  'No formulário ou no WhatsApp (77) 99806-0448: cidade/UF da obra, extensão do trecho a cercar, bitola e se o mourão é in natura ou autoclavado.',
              },
              {
                titulo: '2. Estime a quantidade',
                texto:
                  'Informe a quantidade estimada de peças. Se ainda não tiver a conta, a página de quantos mourões para 100 metros ajuda a estimar por trecho.',
              },
              {
                titulo: '3. Combine a entrega',
                texto:
                  'Entrega para todo o Brasil a partir de um caminhão truck, com o frete combinado antes da compra e calculado por tonelada; a descarga é responsabilidade do comprador. Retirada no pátio é gratuita, em qualquer quantidade.',
              },
              {
                titulo: '4. Aprove o orçamento e receba a NF-e',
                texto:
                  'As condições da carga são confirmadas no orçamento formal. Com a aprovação, a compra é registrada e a NF-e é emitida para a sua empresa.',
              },
            ].map((passo) => (
              <li key={passo.titulo} className="rounded-2xl border border-stone-200 bg-white p-5">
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
          aria-labelledby="patio-entrega"
          className="ark-secao mt-12 rounded-2xl border border-stone-200 bg-stone-50 p-5 sm:p-6"
        >
          <h2
            id="patio-entrega"
            className="flex items-center gap-2 font-serif text-2xl font-bold text-emerald-950"
          >
            <MapPin className="h-6 w-6 text-emerald-800" aria-hidden="true" />
            Pátio e entrega
          </h2>
          <p className="mt-3 leading-relaxed text-stone-600">
            Pátio na Rua B, quadra A, lote 06, Ibirapuera, Vitória da
            Conquista/BA, CEP 45075-375, com retirada gratuita em qualquer
            quantidade.
          </p>
          <p className="mt-3 flex items-start gap-2 leading-relaxed text-stone-600">
            <Truck className="mt-1 h-5 w-5 shrink-0 text-emerald-800" aria-hidden="true" />
            <span>
              Entrega para todo o Brasil a partir de um caminhão truck. O frete
              é combinado antes da compra, por tonelada, e a descarga no local
              é responsabilidade do comprador.
            </span>
          </p>
        </section>

        <section aria-labelledby="faq-rodovias" className="ark-secao mt-12">
          <h2 id="faq-rodovias" className="font-serif text-3xl font-bold text-emerald-950">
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
          style={{ backgroundImage: `url('/images/produtos/mourao-autoclavado.jpg')`, backgroundPosition: 'center 38%' }}
        >
          <p className="ark-faixa-frase">Orçamento formal e NF-e</p>
        </div>

        <section id="orcamento" aria-labelledby="orcamento-rodovias" className="ark-secao mt-12 scroll-mt-24">
          <h2 id="orcamento-rodovias" className="sr-only">
            Pedir cotação de mourões para cercamento de rodovias e obras
          </h2>
          <FormularioOrcamentoB2B
            segmento="b2b-rodovias"
            origemVenda="b2b-rodovias"
            produtoOpcoes={produtoOpcoes}
            whatsappMensagem={whatsappMensagem}
            titulo="Peça a cotação do seu trecho"
          />
        </section>
      </div>
    </main>
  );
}
