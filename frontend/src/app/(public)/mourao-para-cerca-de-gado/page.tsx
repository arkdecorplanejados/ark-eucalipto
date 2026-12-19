// ============================================================
// Mourão para cerca de gado — /mourao-para-cerca-de-gado
// Página B2B (etapa 4 do plano de páginas B2B, 18/12/2026):
// produtor rural de gado e canais que indicam fornecedor.
//
// Preços: catálogo do servidor (produtosVitrine), com a
// promoção vigente de @/lib/promocao. Os valores de reserva
// abaixo só valem quando a API não responde. O subtotal
// parcial dos 100 m é calculado dos preços exibidos.
//
// Conta dos 100 m: a já publicada no guia de 100 m (espaçamento
// de 2,5 m = 36 intermediários + 5 esticadores + 10 escoras +
// 1 rolo de arame de 500 m para 5 fios). Esticador sob
// encomenda e arame por cotação no WhatsApp, sem preço aqui.
//
// Conteúdo conservador: sem desconto por volume, sem prazo,
// sem estoque/pronta entrega e sem garantia/durabilidade
// prometidos. Tratado somente o autoclavado BT 10-12 2,20 m.
// ============================================================
import type { Metadata } from 'next';
import '../../../components/paginas/pagina-conteudo.css';
import Link from 'next/link';
import {
  ArrowLeft,
  Calculator,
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
import { buscarConteudoPagina, secaoPorId } from '@/lib/paginasConteudo';

export const dynamic = 'force-dynamic';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'https://ark-eucalipto-backend.onrender.com';

const ROTA = '/mourao-para-cerca-de-gado';
const TITLE =
  'Mourão de Eucalipto para Cerca de Gado | Ark Eucalipto — Vitória da Conquista/BA';
const DESCRIPTION =
  'Mourões de eucalipto in natura e autoclavado para cerca de pasto, com a conta de material para 100 m, orçamento formal, NF-e e entrega combinada.';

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
        alt: 'Ark Eucalipto — mourões para cerca de gado em Vitória da Conquista (BA)',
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

export default async function MouraoParaCercaDeGadoPage() {
  const [catalogo, conteudo] = await Promise.all([
    buscarCatalogo(),
    buscarConteudoPagina('mourao-para-cerca-de-gado'),
  ]);
  const secConta = secaoPorId(conteudo, 'conta-100m');
  const secTabela = secaoPorId(conteudo, 'tabela-gado');
  const secCompra = secaoPorId(conteudo, 'compra-volume');
  const secPatio = secaoPorId(conteudo, 'patio-entrega');

  const itens = [
    {
      produtoId: 'prod_1796525583031',
      nome: 'Mourão in natura BT 6-8 · 2,20 m',
      uso: 'Intermediário de cerca de pasto',
      preco: resolverPreco(catalogo, 'prod_1796525583031', 700),
    },
    {
      produtoId: 'prod_1796525553699',
      nome: 'Mourão in natura BT 8-10 · 2,20 m',
      uso: 'Intermediário de cerca de pasto',
      preco: resolverPreco(catalogo, 'prod_1796525553699', 900),
    },
    {
      produtoId: 'prod_1796525523985',
      nome: 'Mourão in natura BT 10-12 · 2,20 m',
      uso: 'Intermediário reforçado e pontos de maior esforço',
      preco: resolverPreco(catalogo, 'prod_1796525523985', 1200),
    },
    {
      produtoId: 'p2',
      nome: 'Mourão autoclavado BT 10-12 · 2,20 m',
      uso: 'Opção tratada para a cerca de pasto',
      preco: resolverPreco(catalogo, 'p2', 3500),
    },
    {
      produtoId: 'p1',
      nome: 'Escora in natura BT 8-10 · 3 m',
      uso: 'Escora dos esticadores da cerca',
      preco: resolverPreco(catalogo, 'p1', 1250),
    },
  ];

  const escora = itens[4];
  const intermediarios = itens.slice(0, 4);

  // Conta já publicada no guia de 100 m: espaçamento de 2,5 m.
  const QTD_INTERMEDIARIOS = 36;
  const QTD_ESTICADORES = 5;
  const QTD_ESCORAS = 10;

  // Subtotal parcial calculado dos preços exibidos acima
  // (intermediários + escoras; esticador sob encomenda e
  // arame por cotação ficam fora).
  const cenarios100m = intermediarios.map((item) => ({
    nome: item.nome,
    precoUnitarioCentavos: item.preco.centavos,
    intermediariosCentavos: QTD_INTERMEDIARIOS * item.preco.centavos,
    escorasCentavos: QTD_ESCORAS * escora.preco.centavos,
    subtotalParcialCentavos:
      QTD_INTERMEDIARIOS * item.preco.centavos +
      QTD_ESCORAS * escora.preco.centavos,
  }));

  // As mesmas opções (com o mesmo preço exibido na tabela) vão
  // para o formulário e para a mensagem de WhatsApp.
  const produtoOpcoes = [
    ...itens.map(
      (item) => `${item.nome} — ${formatarCentavos(item.preco.centavos)}/peça`,
    ),
    'Esticador (sob encomenda — cotação)',
    'Arame para cerca (cotação no WhatsApp)',
    'Outro item para a fazenda (descrever na mensagem)',
  ];

  const whatsappMensagem =
    'Olá! Quero orçamento de mourões de eucalipto para cerca de gado. ' +
    `Vi na página: ${produtoOpcoes.slice(0, -1).join('; ')}. ` +
    'Vou informar a cidade/UF da fazenda e a quantidade estimada.';

  const whatsappUrl = `https://wa.me/5577998060448?text=${encodeURIComponent(whatsappMensagem)}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: conteudo.faq.map((item) => ({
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
        style={{ backgroundImage: `url('${conteudo.banner.imagemUrl}')`, backgroundPosition: 'center 38%' }}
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
            <Trees className="w-3.5 h-3.5" aria-hidden="true" /> {conteudo.banner.selo}
          </span>
          <h1 className="text-2xl md:text-4xl font-serif font-black text-white uppercase tracking-tight leading-none drop-shadow-sm">
            {conteudo.banner.titulo}
          </h1>
          <p className="text-xs md:text-sm text-zinc-200/90 font-medium tracking-wide drop-shadow-sm max-w-xl mx-auto leading-relaxed">
            {conteudo.banner.subtitulo}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1.5">
            <a
              href="#orcamento"
              className="inline-flex min-h-[44px] items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
            >
              <ClipboardList className="w-4 h-4" aria-hidden="true" /> Pedir orçamento da cerca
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
          {conteudo.intro.respostaEditada ? (
            conteudo.intro.respostaDireta
          ) : (
            <>
              Mourões de eucalipto <strong>in natura</strong> e{' '}
              <strong>autoclavado</strong> para cerca de pasto, com os preços do
              catálogo, a conta de material para 100 m de cerca e{' '}
              <strong>orçamento formal com NF-e</strong>. Retirada gratuita no
              pátio em Vitória da Conquista (BA), em qualquer quantidade, ou
              entrega com frete combinado antes da compra.
            </>
          )}
        </p>
        {conteudo.intro.paragrafos.map((paragrafo) => (
          <p key={paragrafo} className="mt-4 max-w-3xl text-lg leading-relaxed text-stone-600">{paragrafo}</p>
        ))}

        <section aria-labelledby="conta-100m" className="ark-secao mt-12">
          <h2
            id="conta-100m"
            className="flex items-center gap-2 font-serif text-3xl font-bold text-emerald-950"
          >
            <Calculator className="h-7 w-7 text-emerald-800" aria-hidden="true" />
            {secConta.titulo}
          </h2>
          <p className="mt-3 max-w-3xl leading-relaxed text-stone-600">
            {secConta.paragrafos[0] !== secConta.paragrafosPadrao[0] ? (
              secConta.paragrafos[0]
            ) : (
              <>
                Na conta já publicada no guia da Ark, com espaçamento de{' '}
                <strong>2,5 m</strong> entre mourões, 100 m de cerca de 5 fios
                levam:
              </>
            )}
          </p>

          <ul className="mt-5 grid gap-4 sm:grid-cols-2">
            {[
              `${QTD_INTERMEDIARIOS} mourões intermediários`,
              `${QTD_ESTICADORES} esticadores (sob encomenda)`,
              `${QTD_ESCORAS} escoras BT 8-10 de 3 m`,
              '1 rolo de arame de 500 m para os 5 fios (cotação no WhatsApp)',
            ].map((linha) => (
              <li
                key={linha}
                className="rounded-2xl border border-stone-200 bg-white p-5 font-semibold text-stone-800"
              >
                {linha}
              </li>
            ))}
          </ul>

          <div className="mt-5 overflow-x-auto rounded-2xl border border-stone-200">
            <table className="w-full min-w-[640px] text-left text-sm sm:text-base">
              <thead className="bg-emerald-50 text-emerald-950">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Intermediário escolhido
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    {QTD_INTERMEDIARIOS} intermediários
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    {QTD_ESCORAS} escoras
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Subtotal parcial
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {cenarios100m.map((cenario) => (
                  <tr key={cenario.nome}>
                    <td className="px-4 py-3 font-semibold text-stone-800">
                      {cenario.nome}
                      <span className="block text-sm font-normal text-stone-500">
                        {formatarCentavos(cenario.precoUnitarioCentavos)}/peça
                      </span>
                    </td>
                    <td className="px-4 py-3 text-stone-600">
                      {formatarCentavos(cenario.intermediariosCentavos)}
                    </td>
                    <td className="px-4 py-3 text-stone-600">
                      {formatarCentavos(cenario.escorasCentavos)}
                    </td>
                    <td className="px-4 py-3">
                      <strong className="text-emerald-900">
                        {formatarCentavos(cenario.subtotalParcialCentavos)}
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-stone-500">
            Subtotal parcial calculado dos preços exibidos nesta página:
            intermediários + escoras. Ficam fora os {QTD_ESTICADORES}{' '}
            esticadores, vendidos sob encomenda, o rolo de arame, cotado no
            WhatsApp, e o frete, combinado antes da compra. Para outra metragem,
            use a{' '}
            <Link href="/#calculadora" className="font-semibold text-emerald-900 underline">
              calculadora de cerca
            </Link>{' '}
            ou veja a conta completa em{' '}
            <Link
              href="/quantos-mouroes-para-100-metros-de-cerca"
              className="font-semibold text-emerald-900 underline"
            >
              quantos mourões para 100 metros de cerca
            </Link>
            .
          </p>
          {secConta.paragrafos.slice(secConta.paragrafosPadrao.length).map((paragrafo) => (
            <p key={paragrafo} className="mt-3 text-sm leading-relaxed text-stone-500">{paragrafo}</p>
          ))}
        </section>

        <section aria-labelledby="tabela-gado" className="ark-secao mt-12">
          <h2
            id="tabela-gado"
            className="flex items-center gap-2 font-serif text-3xl font-bold text-emerald-950"
          >
            <Ruler className="h-7 w-7 text-emerald-800" aria-hidden="true" />
            {secTabela.titulo}
          </h2>
          <p className="mt-3 max-w-3xl leading-relaxed text-stone-600">
            {secTabela.paragrafos[0]}
          </p>

          <div className="mt-5 overflow-x-auto rounded-2xl border border-stone-200">
            <table className="w-full min-w-[560px] text-left text-sm sm:text-base">
              <thead className="bg-emerald-50 text-emerald-950">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Produto</th>
                  <th scope="col" className="px-4 py-3 font-bold">Uso na cerca</th>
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
                <tr>
                  <td className="px-4 py-3 font-semibold text-stone-800">Esticador</td>
                  <td className="px-4 py-3 text-stone-600">Pontos de esticamento da cerca</td>
                  <td className="px-4 py-3 text-stone-600">Sob encomenda</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-semibold text-stone-800">
                    Arame para cerca · rolo de 500 m
                  </td>
                  <td className="px-4 py-3 text-stone-600">5 fios nos 100 m da conta acima</td>
                  <td className="px-4 py-3 text-stone-600">Cotação no WhatsApp</td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-sm text-stone-500">
            {secTabela.paragrafos[1] !== secTabela.paragrafosPadrao[1] ? (
              secTabela.paragrafos[1]
            ) : (
              <>
                Para escolher a bitola, veja o{' '}
                <Link href="/guia-de-bitolas" className="font-semibold text-emerald-900 underline">
                  guia de bitolas
                </Link>{' '}
                e{' '}
                <Link
                  href="/mourao-in-natura-ou-tratado"
                  className="font-semibold text-emerald-900 underline"
                >
                  mourão in natura ou tratado
                </Link>
                . Todos os itens estão também em{' '}
                <Link href="/produtos" className="font-semibold text-emerald-900 underline">
                  produtos
                </Link>
                .
              </>
            )}
          </p>
          {secTabela.paragrafos.slice(secTabela.paragrafosPadrao.length).map((paragrafo) => (
            <p key={paragrafo} className="mt-3 text-sm text-stone-500">{paragrafo}</p>
          ))}
        </section>

        <section aria-labelledby="compra-volume" className="ark-secao mt-12">
          <h2
            id="compra-volume"
            className="flex items-center gap-2 font-serif text-3xl font-bold text-emerald-950"
          >
            <FileText className="h-7 w-7 text-emerald-800" aria-hidden="true" />
            {secCompra.titulo}
          </h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {[
              {
                titulo: 'Orçamento formal',
                texto: secCompra.paragrafos[0],
              },
              {
                titulo: 'NF-e',
                texto: secCompra.paragrafos[1],
              },
              {
                titulo: 'Frete combinado antes',
                texto: secCompra.paragrafos[2],
              },
            ].map((card) => (
              <div key={card.titulo} className="rounded-2xl border border-stone-200 bg-white p-5">
                <h3 className="font-bold text-emerald-950">{card.titulo}</h3>
                <p className="mt-2 leading-relaxed text-stone-600">{card.texto}</p>
              </div>
            ))}
          </div>
          {secCompra.paragrafos.slice(secCompra.paragrafosPadrao.length).map((paragrafo) => (
            <p key={paragrafo} className="mt-5 leading-relaxed text-stone-600">{paragrafo}</p>
          ))}
        </section>

        {/* Faixa de foto larga em parallax, igual à home */}
        <div
          className="ark-faixa-parallax"
          style={{ backgroundImage: `url('${conteudo.faixas[0].imagemUrl}')` }}
        >
          <p className="ark-faixa-frase">{conteudo.faixas[0].frase}</p>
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
            {secPatio.titulo}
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
          <p className="mt-3 flex items-start gap-2 leading-relaxed text-stone-600">
            <ShieldCheck className="mt-1 h-5 w-5 shrink-0 text-emerald-800" aria-hidden="true" />
            <span>Orçamento formal e NF-e para registrar a compra da fazenda.</span>
          </p>
        </section>

        <section aria-labelledby="faq-gado" className="ark-secao mt-12">
          <h2 id="faq-gado" className="font-serif text-3xl font-bold text-emerald-950">
            Perguntas frequentes
          </h2>
          <div className="mt-5 space-y-4">
            {conteudo.faq.map((item) => (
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
          style={{ backgroundImage: `url('${conteudo.faixas[1].imagemUrl}')` }}
        >
          <p className="ark-faixa-frase">{conteudo.faixas[1].frase}</p>
        </div>

        <section id="orcamento" aria-labelledby="orcamento-gado" className="ark-secao mt-12 scroll-mt-24">
          <h2 id="orcamento-gado" className="sr-only">
            Pedir orçamento de mourões para cerca de gado
          </h2>
          <FormularioOrcamentoB2B
            segmento="b2b-pecuaria"
            origemVenda="b2b-pecuaria"
            produtoOpcoes={produtoOpcoes}
            whatsappMensagem={whatsappMensagem}
            titulo={conteudo.ctaFinal.titulo}
          />
        </section>
      </div>
    </main>
  );
}
