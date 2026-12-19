// ============================================================
// 📏 Guia de bitolas — /guia-de-bitolas (2026-12-15)
// ============================================================
// Página de conteúdo/SEO aprovada pelo Fabiano: qual bitola de
// mourão para cada cerca, in natura x tratado, espaçamento e
// conta para 100 m, erros comuns e FAQ — ligando para os
// produtos, para a calculadora e para o WhatsApp.
//
// Indicações confirmadas em 15/12/2026. Sem promessa de anos
// de durabilidade nem garantia.
//
// 🏷️ G1 (Pacote Admin 10): os preços vêm do catálogo do
// servidor (mesma fonte da vitrine, promoção vigente incluída)
// — mudar o preço no painel muda aqui sem deploy. Os valores
// em USOS são só a reserva quando a API não responde.
import type { Metadata } from 'next';
import '../../../components/paginas/pagina-conteudo.css';
import Link from 'next/link';
import { ArrowLeft, Calculator, MessageCircle, Ruler, ShieldCheck, Trees } from 'lucide-react';
import { OG_IMAGE, OG_IMAGE_ALT, SITE_URL, serializarJsonLd } from '@/lib/seo';
import { formatarCentavos } from '@/lib/precos';
import { infoPrecoProduto, formatarDataCurta } from '@/lib/promocao';
import CapturaEmail from '@/components/CapturaEmail';

// Preço do guia acompanha o painel: página dinâmica com fetch
// de cache curto (5 min), como /produtos já faz com 1h.
export const dynamic = 'force-dynamic';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'https://ark-eucalipto-backend.onrender.com';

// Catálogo cru do servidor por id; {} quando a API não responde
// (aí valem os preços de reserva de USOS).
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

const TITLE = 'Qual bitola de mourão usar? Guia completo | Ark Eucalipto';
const DESCRIPTION =
  'BT 6-8, 8-10 ou 10-12? Veja qual mourão usar para divisa, gado, curral e porteira, quantos por 100 m e in natura x tratado. Entrega para todo o Brasil.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/guia-de-bitolas' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/guia-de-bitolas`,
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
    'Olá, Ark Eucalipto! Vi o guia de bitolas no site e quero cotar mourões e o frete para a minha cerca.'
  );

// Tabela por uso — `preco` é a reserva (confirmada em
// 15/12/2026); o valor exibido vem do catálogo pelo produtoId.
const USOS = [
  {
    uso: 'Cerca leve / divisa',
    bitola: 'BT 6-8',
    produto: 'Mourão in natura 2,20 m',
    preco: 'R$ 7,00',
    href: '/produtos/prod_1796525583031',
    produtoId: 'prod_1796525583031',
    porque:
      'Para divisa e cerca leve, com arame farpado ou liso, é a opção mais econômica por peça.',
  },
  {
    uso: 'Cerca de gado (uso geral)',
    bitola: 'BT 8-10',
    produto: 'Mourão in natura 2,20 m',
    preco: 'R$ 9,00',
    href: '/produtos/prod_1796525553699',
    produtoId: 'prod_1796525553699',
    porque:
      'É a bitola do dia a dia para cerca de gado: sustenta os fios ao longo do trecho com bom custo por metro de cerca.',
  },
  {
    uso: 'Curral, canto e porteira',
    bitola: 'BT 10-12',
    produto: 'Mourão in natura 2,20 m',
    preco: 'R$ 12,00',
    href: '/produtos/prod_1796525523985',
    produtoId: 'prod_1796525523985',
    porque:
      'Nos cantos, na porteira e nos pontos onde o arame é esticado, a peça mais grossa segura a força da cerca.',
  },
  {
    uso: 'Escora / apoio',
    bitola: 'BT 8-10 · 3 m',
    produto: 'Escora in natura 3 m',
    preco: 'R$ 12,50',
    href: '/produtos/p1',
    produtoId: 'p1',
    porque:
      'Peça de apoio que reforça o esticador/canto e também serve de escoramento em obra.',
  },
  {
    uso: 'Opção tratada',
    bitola: 'BT 10-12 autoclavado',
    produto: 'Mourão autoclavado 2,20 m',
    preco: 'R$ 35,00',
    href: '/produtos/p2',
    produtoId: 'p2',
    porque:
      'Para quem prefere a madeira tratada em autoclave nos pontos principais da cerca.',
  },
  {
    uso: 'Poste mais robusto',
    bitola: 'Duplo B rural',
    produto: 'Poste duplo B rural',
    preco: 'R$ 150,00',
    href: '/produtos/p3',
    produtoId: 'p3',
    porque: 'A peça mais robusta da vitrine, para os pontos que pedem um poste reforçado.',
  },
];

const FAQ = [
  {
    pergunta: 'Qual bitola de mourão para cerca de gado?',
    resposta:
      'Para a cerca de gado do dia a dia, a indicação é o mourão BT 8-10 de 2,20 m ao longo do trecho, com peças mais grossas (BT 10-12) nos cantos, na porteira e nos pontos onde o arame é esticado.',
  },
  {
    pergunta: 'Quantos mourões para 100 metros de cerca?',
    resposta:
      'Com espaçamento de 2,5 m entre mourões, são 41 postes para 100 m (40 vãos + 1 poste da ponta); a cada 3 m, são 35 postes. Some os cantos reforçados e as escoras. Na calculadora do site você faz a conta exata da sua cerca.',
  },
  {
    pergunta: 'Mourão in natura ou tratado: qual escolher?',
    resposta:
      'O in natura é a madeira sem tratamento químico e resolve bem a maioria das cercas, com preço menor por peça. O autoclavado é tratado em autoclave e é a escolha de quem quer a opção tratada, principalmente nos pontos principais. A decisão depende do uso e do orçamento da obra.',
  },
  {
    pergunta: 'Qual o espaçamento entre mourões?',
    resposta:
      'O espaçamento usual fica entre 2,5 m e 3 m. Espaçamento menor deixa a cerca mais reforçada, mas usa mais mourões; espaçamento maior usa menos peças.',
  },
  {
    pergunta: 'Vocês entregam para todo o Brasil? Como funciona o frete?',
    resposta:
      'Sim, a entrega é para todo o Brasil, a partir de uma carga de caminhão truck. O frete é combinado no WhatsApp antes da compra, porque depende da quantidade, da distância e da rota. A descarga é por conta do comprador.',
  },
  {
    pergunta: 'Posso retirar no pátio?',
    resposta:
      'Pode. A retirada é gratuita no pátio em Vitória da Conquista (BA) — Rua B, quadra A, lote 06, Ibirapuera — em qualquer quantidade.',
  },
];

export default async function GuiaDeBitolasPage() {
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

  return (
    <div className="ark-pagina min-h-screen text-zinc-800 antialiased">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializarJsonLd(jsonLd) }}
      />
      {/* 🌲 BANNER PARALLAX PADRÃO DO SITE (mesmo de /produtos, /diferenciais e /faq) */}
      <div
        className="relative h-[280px] md:h-[340px] bg-fixed bg-cover flex items-center justify-center overflow-hidden transition-all duration-500"
        style={{ backgroundImage: `url('https://images.unsplash.com/photo-1601597111158-2fceff292cdc?w=1600&auto=format&fit=crop&q=80')`, backgroundPosition: 'center' }}
      >
        {/* ⚡ Acelera o LCP forçando o pre-load prioritário no celular */}
        <img
          src="https://images.unsplash.com/photo-1601597111158-2fceff292cdc?w=1600&auto=format&fit=crop&q=80"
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
            <Ruler className="w-3.5 h-3.5" aria-hidden="true" /> Guia Ark Eucalipto
          </span>
          <h1 className="text-2xl md:text-4xl font-serif font-black text-white uppercase tracking-tight leading-none drop-shadow-sm">
            Qual bitola de mourão para cada cerca?
          </h1>
          <p className="text-xs md:text-sm text-zinc-200/90 font-medium tracking-wide drop-shadow-sm max-w-xl mx-auto leading-relaxed">
            Bitola indicada para cada uso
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
          Resposta rápida: <strong>BT 6-8</strong> para cerca leve e divisa,{' '}
          <strong>BT 8-10</strong> para cerca de gado no dia a dia e{' '}
          <strong>BT 10-12</strong> nos cantos, curral e porteira, onde a força
          do arame se concentra. Bitola é a grossura aproximada da peça: quanto
          maior, mais grossa e forte ela é.
        </p>

        {/* Tabela por uso */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-10 mb-4">
          Bitola indicada para cada uso
        </h2>
        <div className="space-y-3">
          {USOS.map((item) => {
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
                  {item.bitola} · {item.produto}
                </p>
                <p className="text-sm text-zinc-600 mt-1 leading-relaxed">{item.porque}</p>
              </div>
              <div className="shrink-0 text-left sm:text-right">
                {precoDe ? (
                  <p className="text-sm font-bold text-zinc-400 line-through leading-none mb-1">
                    de {precoDe}
                  </p>
                ) : null}
                <p className="text-2xl font-black text-emerald-800 leading-none">
                  {precoDe ? 'por ' : ''}{precoExibido}{' '}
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
        <p className="text-xs text-zinc-500 mt-3">
          Esticadores mais grossos e outros itens sob encomenda são cotados no
          WhatsApp. Retirada gratuita no pátio em Vitória da Conquista (BA), em
          qualquer quantidade.
        </p>

        {/* In natura x tratado */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          Mourão in natura ou tratado?
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-stone-200 rounded-2xl p-6">
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-teal-700">
              <Trees className="w-4 h-4" /> In natura
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              Madeira sem tratamento químico, com o menor preço por peça. É a
              escolha da maioria das cercas de divisa e de gado, principalmente
              quando a quantidade de mourões é grande.
            </p>
          </div>
          <div className="border border-stone-200 rounded-2xl p-6">
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-800">
              <ShieldCheck className="w-4 h-4" /> Tratado (autoclavado)
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              Madeira tratada em autoclave, com preço maior por peça. Vale
              considerar nos pontos principais da cerca — cantos, porteira e
              curral — ou quando o projeto pede a opção tratada.
            </p>
          </div>
        </div>
        <p className="text-sm text-zinc-600 mt-4 leading-relaxed">
          Não existe resposta única: depende do uso, do terreno e do orçamento.
          Se ficar na dúvida, chama no WhatsApp que a gente ajuda a escolher sem
          empurrar a peça mais cara.
        </p>

        {/* Espaçamento e quantidade */}
        {/* Faixa de foto larga em parallax, igual à home */}
        <div
          className="ark-faixa-parallax"
          style={{ backgroundImage: `url('https://images.unsplash.com/photo-1513836279014-a89f7a76ae86?auto=format&fit=crop&q=80&w=1600')` }}
        >
          <p className="ark-faixa-frase">Mourões in natura e tratado</p>
        </div>

        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          Espaçamento e quantos mourões por 100 m
        </h2>
        <p className="text-sm text-zinc-600 leading-relaxed">
          O espaçamento usual entre mourões fica entre <strong>2,5 m</strong> e{' '}
          <strong>3 m</strong>. Para 100 m de cerca, a conta pronta é: a cada
          2,5 m, são <strong>41 postes</strong> (40 vãos + 1 poste da ponta); a
          cada 3 m, <strong>35 postes</strong> — mais os cantos reforçados e as
          escoras. É a mesma conta da calculadora: metragem ÷ espaçamento,
          arredondando para cima, + 1.
          Espaçamento menor deixa a cerca mais reforçada, mas usa mais mourões.
        </p>
        <Link
          href="/#calculadora"
          className="inline-flex items-center gap-2 mt-5 bg-zinc-900 hover:bg-emerald-700 text-white px-6 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors"
        >
          <Calculator className="w-4 h-4" /> Calcular quantos mourões preciso
        </Link>

        {/* Erros comuns */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          Erros comuns na hora de comprar
        </h2>
        <ul className="space-y-2 text-sm text-zinc-600 leading-relaxed list-disc pl-5">
          <li>
            <strong>Bitola fina no canto:</strong> é no canto e na porteira que o
            arame puxa; ali a peça precisa ser mais grossa e escorada.
          </li>
          <li>
            <strong>Espaçamento largo demais:</strong> economiza mourão, mas a
            cerca fica frouxa e o gado força entre as peças.
          </li>
          <li>
            <strong>Esquecer o reforço da porteira:</strong> porteira sem mourão
            reforçado e escora entorta com o uso.
          </li>
          <li>
            <strong>Comprar sem combinar o frete antes:</strong> o frete depende
            da quantidade, da distância e da rota — combine no WhatsApp antes de
            fechar o pedido.
          </li>
        </ul>

        {/* Faixa de foto larga em parallax, igual à home */}
        <div
          className="ark-faixa-parallax"
          style={{ backgroundImage: `url('https://images.unsplash.com/photo-1448375240586-882707db888b?w=1600&auto=format&fit=crop&q=80')` }}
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
          <h2 className="text-2xl font-serif font-black">Pronto para cotar sua cerca?</h2>
          <p className="text-sm text-emerald-200/90 mt-2 leading-relaxed">
            Chama no WhatsApp (77) 99806-0448 para cotar os mourões e o frete
            antes de comprar. Entrega para todo o Brasil a partir de uma carga de
            caminhão truck, ou retirada gratuita no pátio: Rua B, quadra A, lote
            06 — Ibirapuera, Vitória da Conquista (BA).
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
