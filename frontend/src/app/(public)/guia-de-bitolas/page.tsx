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
import { buscarConteudoPagina, secaoPorId } from '@/lib/paginasConteudo';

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

export default async function GuiaDeBitolasPage() {
  const [catalogo, conteudo] = await Promise.all([
    buscarCatalogo(),
    buscarConteudoPagina('guia-de-bitolas'),
  ]);
  const secTabela = secaoPorId(conteudo, 'tabela-bitolas');
  const secInNatura = secaoPorId(conteudo, 'in-natura-ou-tratado');
  const secEspacamento = secaoPorId(conteudo, 'espacamento-100m');
  const secErros = secaoPorId(conteudo, 'erros-comuns');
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
          {conteudo.intro.respostaEditada ? (
            conteudo.intro.respostaDireta
          ) : (
            <>
              Resposta rápida: <strong>BT 6-8</strong> para cerca leve e divisa,{' '}
              <strong>BT 8-10</strong> para cerca de gado no dia a dia e{' '}
              <strong>BT 10-12</strong> nos cantos, curral e porteira, onde a força
              do arame se concentra. Bitola é a grossura aproximada da peça: quanto
              maior, mais grossa e forte ela é.
            </>
          )}
        </p>
        {conteudo.intro.paragrafos.map((paragrafo) => (
          <p key={paragrafo} className="text-base text-zinc-600 mt-3 leading-relaxed">{paragrafo}</p>
        ))}

        {/* Tabela por uso */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-10 mb-4">
          {secTabela.titulo}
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
        <p className="text-xs text-zinc-500 mt-3">{secTabela.paragrafos[0]}</p>
        {secTabela.paragrafos.slice(secTabela.paragrafosPadrao.length).map((paragrafo) => (
          <p key={paragrafo} className="text-xs text-zinc-500 mt-3">{paragrafo}</p>
        ))}

        {/* In natura x tratado */}
        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          {secInNatura.titulo}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-stone-200 rounded-2xl p-6">
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-teal-700">
              <Trees className="w-4 h-4" /> In natura
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              {secInNatura.paragrafos[0]}
            </p>
          </div>
          <div className="border border-stone-200 rounded-2xl p-6">
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-800">
              <ShieldCheck className="w-4 h-4" /> Tratado (autoclavado)
            </p>
            <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
              {secInNatura.paragrafos[1]}
            </p>
          </div>
        </div>
        <p className="text-sm text-zinc-600 mt-4 leading-relaxed">
          {secInNatura.paragrafos[2]}
        </p>
        {secInNatura.paragrafos.slice(secInNatura.paragrafosPadrao.length).map((paragrafo) => (
          <p key={paragrafo} className="text-sm text-zinc-600 mt-4 leading-relaxed">{paragrafo}</p>
        ))}

        {/* Espaçamento e quantidade */}
        {/* Faixa de foto larga em parallax, igual à home */}
        <div
          className="ark-faixa-parallax"
          style={{ backgroundImage: `url('${conteudo.faixas[0].imagemUrl}')` }}
        >
          <p className="ark-faixa-frase">{conteudo.faixas[0].frase}</p>
        </div>

        <h2 className="text-2xl font-serif font-black text-zinc-900 mt-12 mb-4">
          {secEspacamento.titulo}
        </h2>
        <p className="text-sm text-zinc-600 leading-relaxed">
          {secEspacamento.paragrafos[0] !== secEspacamento.paragrafosPadrao[0] ? (
            secEspacamento.paragrafos[0]
          ) : (
            <>
              O espaçamento usual entre mourões fica entre <strong>2,5 m</strong> e{' '}
              <strong>3 m</strong>. Para 100 m de cerca, a conta pronta é: a cada
              2,5 m, são <strong>41 postes</strong> (40 vãos + 1 poste da ponta); a
              cada 3 m, <strong>35 postes</strong> — mais os cantos reforçados e as
              escoras. É a mesma conta da calculadora: metragem ÷ espaçamento,
              arredondando para cima, + 1.
              Espaçamento menor deixa a cerca mais reforçada, mas usa mais mourões.
            </>
          )}
        </p>
        {secEspacamento.paragrafos.slice(secEspacamento.paragrafosPadrao.length).map((paragrafo) => (
          <p key={paragrafo} className="text-sm text-zinc-600 mt-4 leading-relaxed">{paragrafo}</p>
        ))}
        <Link
          href="/#calculadora"
          className="inline-flex items-center gap-2 mt-5 bg-zinc-900 hover:bg-emerald-700 text-white px-6 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors"
        >
          <Calculator className="w-4 h-4" /> Calcular quantos mourões preciso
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
            <strong>Bitola fina no canto:</strong> é no canto e na porteira que o
            arame puxa; ali a peça precisa ser mais grossa e escorada.
              </>
            )}
          </li>
          <li>
            {secErros.paragrafos[1] !== secErros.paragrafosPadrao[1] ? (
              secErros.paragrafos[1]
            ) : (
              <>
            <strong>Espaçamento largo demais:</strong> economiza mourão, mas a
            cerca fica frouxa e o gado força entre as peças.
              </>
            )}
          </li>
          <li>
            {secErros.paragrafos[2] !== secErros.paragrafosPadrao[2] ? (
              secErros.paragrafos[2]
            ) : (
              <>
            <strong>Esquecer o reforço da porteira:</strong> porteira sem mourão
            reforçado e escora entorta com o uso.
              </>
            )}
          </li>
          <li>
            {secErros.paragrafos[3] !== secErros.paragrafosPadrao[3] ? (
              secErros.paragrafos[3]
            ) : (
              <>
            <strong>Comprar sem combinar o frete antes:</strong> o frete depende
            da quantidade, da distância e da rota — combine no WhatsApp antes de
            fechar o pedido.
              </>
            )}
          </li>
          {secErros.paragrafos.slice(secErros.paragrafosPadrao.length).map((paragrafo) => (
            <li key={paragrafo}>{paragrafo}</li>
          ))}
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
          <h2 className="text-2xl font-serif font-black">{conteudo.ctaFinal.titulo}</h2>
          <p className="text-sm text-emerald-200/90 mt-2 leading-relaxed">
            {conteudo.ctaFinal.texto}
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
