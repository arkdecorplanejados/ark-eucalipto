// ============================================================
// 📍 Mourão de eucalipto em Vitória da Conquista —
//    /mourao-de-eucalipto-em-vitoria-da-conquista
// ============================================================
// Página local (Google+IA): onde comprar mourão de eucalipto
// em Vitória da Conquista (BA), endereço do pátio, horário,
// retirada x entrega, produtos com preço e FAQ local.
//
// Fatos confirmados: pátio na Rua B, quadra A, lote 06,
// Ibirapuera (CEP 45075-375); horário seg–sex 08h–18h e
// sáb 08h–12h (perfil do Google); WhatsApp (77) 99806-0448;
// retirada gratuita em qualquer quantidade; entrega para
// todo o Brasil a partir de uma carga de caminhão truck,
// com frete combinado no WhatsApp antes da compra e
// descarga por conta do comprador. Sem promessa de
// durabilidade nem garantia, e sem nota/avaliação no
// JSON-LD (ainda não há avaliações no Google).
//
// Os preços vêm do catálogo do servidor (mesma fonte da
// vitrine, promoção vigente incluída) — mudar o preço no
// painel muda aqui sem deploy. Os valores em PRODUTOS são
// só a reserva quando a API não responde.
import type { Metadata } from 'next';
import '../../../components/paginas/pagina-conteudo.css';
import Link from 'next/link';
import {
  ArrowLeft,
  Calculator,
  Clock,
  MapPin,
  MessageCircle,
  PackageCheck,
  Ruler,
  Truck,
} from 'lucide-react';
import { OG_IMAGE, OG_IMAGE_ALT, SITE_URL, serializarJsonLd } from '@/lib/seo';
import { formatarCentavos } from '@/lib/precos';
import { infoPrecoProduto, formatarDataCurta } from '@/lib/promocao';
import CapturaEmail from '@/components/CapturaEmail';

// Preço da página acompanha o painel: página dinâmica com
// fetch de cache curto (5 min), como /guia-de-bitolas.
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

const TITLE = 'Mourão de eucalipto em Vitória da Conquista (BA) | Ark Eucalipto';
const DESCRIPTION =
  'Compre mourão de eucalipto in natura e tratado em Vitória da Conquista: pátio no Ibirapuera, retirada gratuita em qualquer quantidade e entrega para todo o Brasil. Cote no WhatsApp (77) 99806-0448.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/mourao-de-eucalipto-em-vitoria-da-conquista' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/mourao-de-eucalipto-em-vitoria-da-conquista`,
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

const ENDERECO = 'Rua B, quadra A, lote 06, Ibirapuera, Vitória da Conquista - BA, CEP 45075-375';

const MAPS_URL =
  'https://www.google.com/maps/search/?api=1&query=' +
  encodeURIComponent(`Ark Eucalipto, ${ENDERECO}`);

const WHATSAPP_COTACAO =
  'https://wa.me/5577998060448?text=' +
  encodeURIComponent(
    'Olá, Ark Eucalipto! Estou em Vitória da Conquista e quero cotar mourões de eucalipto.'
  );

// Produtos da vitrine — `preco` é a reserva; o valor exibido
// vem do catálogo pelo produtoId.
const PRODUTOS = [
  {
    uso: 'Cerca leve / divisa',
    nome: 'Mourão in natura BT 6-8 · 2,20 m',
    preco: 'R$ 7,00',
    href: '/produtos/prod_1796525583031',
    produtoId: 'prod_1796525583031',
    detalhe: 'A opção mais econômica por peça, para divisa e cerca leve.',
  },
  {
    uso: 'Cerca de gado (uso geral)',
    nome: 'Mourão in natura BT 8-10 · 2,20 m',
    preco: 'R$ 9,00',
    href: '/produtos/prod_1796525553699',
    produtoId: 'prod_1796525553699',
    detalhe: 'A bitola do dia a dia para cerca de gado ao longo do trecho.',
  },
  {
    uso: 'Curral, canto e porteira',
    nome: 'Mourão in natura BT 10-12 · 2,20 m',
    preco: 'R$ 12,00',
    href: '/produtos/prod_1796525523985',
    produtoId: 'prod_1796525523985',
    detalhe: 'Peça mais grossa para os pontos onde o arame é esticado.',
  },
  {
    uso: 'Escora / apoio',
    nome: 'Escora in natura BT 8-10 · 3 m',
    preco: 'R$ 12,50',
    href: '/produtos/p1',
    produtoId: 'p1',
    detalhe: 'Reforça o esticador/canto e também serve de escoramento em obra.',
  },
  {
    uso: 'Opção tratada',
    nome: 'Mourão autoclavado BT 10-12 · 2,20 m',
    preco: 'R$ 35,00',
    href: '/produtos/p2',
    produtoId: 'p2',
    detalhe: 'Madeira tratada em autoclave, para quem prefere a opção tratada.',
  },
  {
    uso: 'Poste mais robusto',
    nome: 'Poste duplo B rural',
    preco: 'R$ 150,00',
    href: '/produtos/p3',
    produtoId: 'p3',
    detalhe: 'A peça mais robusta da vitrine, para os pontos que pedem um poste reforçado.',
  },
];

const FAQ = [
  {
    pergunta: 'Onde comprar mourão de eucalipto em Vitória da Conquista?',
    resposta:
      'Na Ark Eucalipto. O pátio fica na Rua B, quadra A, lote 06, Ibirapuera, Vitória da Conquista - BA, CEP 45075-375. Para cotar antes de ir, chama no WhatsApp (77) 99806-0448.',
  },
  {
    pergunta: 'Qual o horário de atendimento do pátio?',
    resposta:
      'De segunda a sexta, das 08h às 18h, e aos sábados, das 08h às 12h. Domingo o pátio fica fechado.',
  },
  {
    pergunta: 'Posso retirar os mourões no pátio? Tem quantidade mínima?',
    resposta:
      'Pode, e a retirada é gratuita em qualquer quantidade — de poucas peças para um reparo até a carga completa da sua cerca. É só combinar pelo WhatsApp (77) 99806-0448 e passar no pátio no Ibirapuera.',
  },
  {
    pergunta: 'Vocês entregam em Vitória da Conquista, na região e em outros estados?',
    resposta:
      'A entrega é para todo o Brasil, a partir de uma carga de caminhão truck — vale para a região de Vitória da Conquista e para os outros estados. Para quantidades menores, o caminho é a retirada gratuita no pátio.',
  },
  {
    pergunta: 'Como funciona o frete da entrega?',
    resposta:
      'O frete é combinado no WhatsApp antes da compra, porque depende da quantidade, da distância e da rota. Com o frete combinado, você fecha o pedido no site já com produtos + frete. A descarga no destino é por conta do comprador.',
  },
  {
    pergunta: 'Como faço o pagamento? Aceita Pix?',
    resposta:
      'Sim. A compra pelo site é paga via Pix: ao fechar o pedido, o site gera o código Pix do seu pedido para você pagar. Se for entrega, combine o frete no WhatsApp antes, para o Pix já incluir produtos e frete.',
  },
];

export default async function MouraoEmVitoriaDaConquistaPage() {
  const catalogo = await buscarCatalogo();

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ.map((item) => ({
      '@type': 'Question',
      name: item.pergunta,
      acceptedAnswer: { '@type': 'Answer', text: item.resposta },
    })),
  };

  // Loja local sem nota declarada: ainda não há avaliações
  // no Google, então nenhum rating entra no JSON-LD.
  const lojaJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: 'Ark Eucalipto',
    description:
      'Mourões de eucalipto in natura e tratado em Vitória da Conquista (BA), com retirada gratuita no pátio e entrega para todo o Brasil.',
    url: `${SITE_URL}/?origem=google`,
    telephone: '+55 77 99806-0448',
    image: OG_IMAGE,
    hasMap: MAPS_URL,
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Rua B, quadra A, lote 06, Ibirapuera',
      addressLocality: 'Vitória da Conquista',
      addressRegion: 'BA',
      postalCode: '45075-375',
      addressCountry: 'BR',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: -14.847438,
      longitude: -40.866328,
    },
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        opens: '08:00',
        closes: '18:00',
      },
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: 'Saturday',
        opens: '08:00',
        closes: '12:00',
      },
    ],
    areaServed: {
      '@type': 'Country',
      name: 'Brasil',
    },
  };

  return (
    <div className="ark-pagina min-h-screen text-zinc-800 antialiased">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializarJsonLd(faqJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializarJsonLd(lojaJsonLd) }}
      />
      {/* 🌲 BANNER PARALLAX PADRÃO DO SITE (mesmo de /produtos, /diferenciais e /faq) */}
      <div
        className="relative h-[280px] md:h-[340px] bg-fixed bg-cover flex items-center justify-center overflow-hidden transition-all duration-500"
        style={{ backgroundImage: `url('https://images.unsplash.com/photo-1513836279014-a89f7a76ae86?auto=format&fit=crop&q=80&w=1600')`, backgroundPosition: 'center' }}
      >
        {/* ⚡ Acelera o LCP forçando o pre-load prioritário no celular */}
        <img
          src="https://images.unsplash.com/photo-1513836279014-a89f7a76ae86?auto=format&fit=crop&q=80&w=1600"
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
            <MapPin className="w-3.5 h-3.5" aria-hidden="true" /> Vitória da Conquista · BA
          </span>
          <h1 className="text-2xl md:text-4xl font-serif font-black text-white uppercase tracking-tight leading-none drop-shadow-sm">
            Mourão de eucalipto em Vitória da Conquista
          </h1>
          <p className="text-xs md:text-sm text-zinc-200/90 font-medium tracking-wide drop-shadow-sm max-w-xl mx-auto leading-relaxed">
            Retirada gratuita no pátio · Entrega para todo o Brasil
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
        <p className="text-base text-zinc-600 mt-3 leading-relaxed">
          Resposta direta: você compra mourão de eucalipto in natura e tratado
          na <strong>Ark Eucalipto</strong>, no pátio da{' '}
          <strong>Rua B, quadra A, lote 06, Ibirapuera</strong>, em Vitória da
          Conquista (BA). A <strong>retirada no pátio é gratuita</strong>, em
          qualquer quantidade, e a <strong>entrega é para todo o Brasil</strong>{' '}
          a partir de uma carga de caminhão truck. Para cotar, chama no
          WhatsApp <strong>(77) 99806-0448</strong>.
        </p>

        {/* Informações práticas */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-8">
          <div className="border border-stone-200 rounded-2xl p-5">
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-800">
              <MapPin className="w-4 h-4" /> Onde fica
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">{ENDERECO}</p>
            <a
              href={MAPS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-black text-emerald-800 hover:text-emerald-600 mt-3"
            >
              Como chegar no Google Maps →
            </a>
          </div>
          <div className="border border-stone-200 rounded-2xl p-5">
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-800">
              <Clock className="w-4 h-4" /> Horário
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              Segunda a sexta, das 08h às 18h.
              <br />
              Sábado, das 08h às 12h.
              <br />
              Domingo, fechado.
            </p>
          </div>
          <div className="border border-stone-200 rounded-2xl p-5">
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-800">
              <MessageCircle className="w-4 h-4" /> Cotação
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              WhatsApp <strong>(77) 99806-0448</strong> para cotar mourões,
              frete e itens sob encomenda antes de comprar.
            </p>
            <a
              href={WHATSAPP_COTACAO}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-black text-emerald-800 hover:text-emerald-600 mt-3"
            >
              Cotar no WhatsApp →
            </a>
          </div>
        </div>

        {/* Produtos e preços */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          Mourões e preços no pátio
        </h2>
        <div className="space-y-3">
          {PRODUTOS.map((item) => {
            const info = catalogo[item.produtoId]
              ? infoPrecoProduto(catalogo[item.produtoId])
              : null;
            const precoExibido =
              info && info.efetivoCentavos !== null
                ? formatarCentavos(info.efetivoCentavos)
                : item.preco;
            const precoDe =
              info && info.emPromocao && info.originalCentavos !== null
                ? formatarCentavos(info.originalCentavos)
                : null;
            const promocaoAte = info ? formatarDataCurta(info.promocaoFim) : null;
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
                  <p className="text-sm text-zinc-600 mt-1 leading-relaxed">
                    {item.detalhe}
                  </p>
                </div>
                <div className="shrink-0 text-left sm:text-right">
                  {precoDe ? (
                    <p className="text-sm font-bold text-zinc-400 line-through leading-none mb-1">
                      de {precoDe}
                    </p>
                  ) : null}
                  <p className="text-2xl font-black text-emerald-800 leading-none">
                    {precoDe ? 'por ' : ''}
                    {precoExibido}{' '}
                    <span className="text-sm font-bold text-zinc-500">a peça</span>
                  </p>
                  {precoDe ? (
                    <p className="text-xs font-black uppercase tracking-wider text-amber-700 mt-1">
                      Promoção{promocaoAte ? ` até ${promocaoAte}` : ''}
                    </p>
                  ) : null}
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
        <p className="text-xs text-zinc-500 mt-3 leading-relaxed">
          Esticador é vendido sob encomenda e arame é só por cotação no
          WhatsApp. A Ark também vende lenha — o padrão de venda ainda está em
          definição, então a cotação é pelo WhatsApp (77) 99806-0448. Veja a
          vitrine completa em{' '}
          <Link href="/produtos" className="font-black text-emerald-800 hover:text-emerald-600">
            produtos
          </Link>
          .
        </p>

        {/* Retirar x entregar */}
        {/* Faixa de foto larga em parallax, igual à home */}
        <div
          className="ark-faixa-parallax"
          style={{ backgroundImage: `url('/images/produtos/poste-duplo-b-rural.jpg')`, backgroundPosition: 'center 35%' }}
        >
          <p className="ark-faixa-frase">Direto do produtor</p>
        </div>

        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          Como funciona: retirar ou receber
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-stone-200 rounded-2xl p-6">
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-teal-700">
              <PackageCheck className="w-4 h-4" /> Retirar no pátio (grátis)
            </p>
            <ol className="space-y-2 text-sm text-zinc-600 mt-3 leading-relaxed list-decimal pl-5">
              <li>Escolha as bitolas e quantidades — no site ou cotando no WhatsApp.</li>
              <li>Combine a retirada pelo WhatsApp (77) 99806-0448.</li>
              <li>
                Passe no pátio (Rua B, quadra A, lote 06, Ibirapuera) no horário
                de atendimento e carregue. Vale para qualquer quantidade, sem
                custo de retirada.
              </li>
            </ol>
          </div>
          <div className="border border-stone-200 rounded-2xl p-6">
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-800">
              <Truck className="w-4 h-4" /> Receber por entrega
            </p>
            <ol className="space-y-2 text-sm text-zinc-600 mt-3 leading-relaxed list-decimal pl-5">
              <li>
                A entrega é para todo o Brasil, a partir de uma carga de
                caminhão truck.
              </li>
              <li>
                Combine o frete no WhatsApp <strong>antes</strong> de comprar —
                ele depende da quantidade, da distância e da rota.
              </li>
              <li>
                Com o frete combinado, feche o pedido no site e pague via Pix,
                já com produtos + frete. A descarga no destino é por conta do
                comprador.
              </li>
            </ol>
          </div>
        </div>

        {/* Guias relacionados */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          Antes de comprar, vale ler
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Link
            href="/guia-de-bitolas"
            className="border border-stone-200 rounded-2xl p-5 hover:border-emerald-700 transition-colors"
          >
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-800">
              <Ruler className="w-4 h-4" /> Guia de bitolas
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              BT 6-8, 8-10 ou 10-12? Qual mourão usar para divisa, gado, curral
              e porteira.
            </p>
          </Link>
          <Link
            href="/mourao-in-natura-ou-tratado"
            className="border border-stone-200 rounded-2xl p-5 hover:border-emerald-700 transition-colors"
          >
            <p className="text-xs font-black uppercase tracking-wider text-emerald-800">
              In natura ou tratado?
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              As diferenças entre o mourão in natura e o autoclavado, e quando
              cada um compensa.
            </p>
          </Link>
          <Link
            href="/quantos-mouroes-para-100-metros-de-cerca"
            className="border border-stone-200 rounded-2xl p-5 hover:border-emerald-700 transition-colors"
          >
            <p className="text-xs font-black uppercase tracking-wider text-emerald-800">
              Quantos mourões para 100 m?
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              A conta pronta por espaçamento, com cantos reforçados e escoras.
            </p>
          </Link>
          <Link
            href="/?origem=google#calculadora"
            className="border border-stone-200 rounded-2xl p-5 hover:border-emerald-700 transition-colors"
          >
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-800">
              <Calculator className="w-4 h-4" /> Calculadora de cerca
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              Calcule quantos mourões a sua cerca pede e mande a simulação para
              o WhatsApp.
            </p>
          </Link>
        </div>

        {/* Faixa de foto larga em parallax, igual à home */}
        <div
          className="ark-faixa-parallax"
          style={{ backgroundImage: `url('https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&q=80&w=1600')` }}
        >
          <p className="ark-faixa-frase">Entrega para todo o Brasil</p>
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
            Precisa de mourão em Vitória da Conquista?
          </h2>
          <p className="text-sm text-emerald-200/90 mt-2 leading-relaxed">
            Chama no WhatsApp (77) 99806-0448 para cotar os mourões e, se for
            entrega, o frete antes de comprar. Ou passe no pátio: Rua B, quadra
            A, lote 06 — Ibirapuera, Vitória da Conquista (BA), de segunda a
            sexta das 08h às 18h e sábado das 08h às 12h.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 mt-5">
            <a
              href={WHATSAPP_COTACAO}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-6 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors"
            >
              <MessageCircle className="w-4 h-4" /> Cotar no WhatsApp
            </a>
            <a
              href={MAPS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 bg-white hover:bg-zinc-200 text-zinc-950 px-6 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors"
            >
              <MapPin className="w-4 h-4" /> Como chegar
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
