// 🟢 NOVO — SEO (A1/A2/A6): metadados próprios de cada página de
// produto (/produtos/[id]) + JSON-LD Product/Offer com o preço
// real do servidor.
// A página é 'use client' e não pode exportar metadados; por isso
// tudo vive neste layout da rota (Server Component), que só
// repassa os filhos sem mudar nada no visual.
//
// Custo: o layout busca o produto no backend (Render) no servidor,
// com cache de 1h e timeout de 5s. Se o backend não responder, a
// página usa metadados genéricos e nenhum JSON-LD é emitido — a
// loja continua funcionando normalmente.
import type { Metadata } from 'next';
import {
  OG_IMAGE,
  OG_IMAGE_ALT,
  SITE_URL,
  buscarProdutoPorId,
  jsonLdProduto,
  serializarJsonLd,
} from '@/lib/seo';

function tituloProduto(titulo: string, precoFormatado: string | null): string {
  return precoFormatado
    ? `${titulo} — ${precoFormatado} | Ark Eucalipto`
    : `${titulo} | Ark Eucalipto`;
}

// 🟢 SEO (15/12/2026): foto do produto no Cloudinary é quadrada e
// pesada (1600x1600). Para o cartão de compartilhamento, pede a
// versão 1200x630 recortada direto na URL de transformação.
// URL fora do Cloudinary (ou já transformada) passa sem mexer.
function imagemOgProduto(imagemUrl: string | null | undefined): {
  url: string;
  width?: number;
  height?: number;
} {
  if (!imagemUrl || !imagemUrl.startsWith('http')) {
    return { url: OG_IMAGE, width: 1200, height: 630 };
  }
  const marcador = '/image/upload/';
  const pos = imagemUrl.indexOf(marcador);
  if (imagemUrl.includes('res.cloudinary.com') && pos >= 0) {
    const resto = imagemUrl.slice(pos + marcador.length);
    // Só transforma se o próximo trecho for a versão (v123...) ou o
    // arquivo — se já houver transformação, não empilha outra.
    if (/^v\d+\//.test(resto) || !resto.includes(',')) {
      return {
        url:
          imagemUrl.slice(0, pos + marcador.length) +
          'w_1200,h_630,c_fill,f_auto,q_auto/' +
          resto,
        width: 1200,
        height: 630,
      };
    }
  }
  return { url: imagemUrl };
}

// 🟢 CORREÇÃO 15/12/2026 (erro 500 na página de produto): busca
// com rede de segurança total. Qualquer exceção — backend fora,
// formato inesperado, o que for — vira null e a rota usa
// metadados genéricos. Metadado nunca pode derrubar a loja.
async function buscarProdutoSeguro(id: string) {
  try {
    return await buscarProdutoPorId(id);
  } catch {
    return null;
  }
}

function metadadosGenericos(canonical: string): Metadata {
  const title = 'Produto | Ark Eucalipto';
  const description =
    'Mourões, escoras e postes de eucalipto da Ark Eucalipto, em Vitória da Conquista (BA). Retirada no pátio ou entrega para todo o Brasil.';
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}${canonical}`,
      siteName: 'Ark Eucalipto',
      locale: 'pt_BR',
      type: 'website',
      images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: OG_IMAGE_ALT }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [OG_IMAGE],
    },
  };
}

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  const canonical = `/produtos/${params.id}`;
  try {
    const produto = await buscarProdutoSeguro(params.id);

    if (!produto) {
      return {
        title: 'Produto não encontrado | Ark Eucalipto',
        description:
          'Este produto pode ter sido removido da vitrine. Veja o catálogo completo de mourões, escoras e postes de eucalipto da Ark Eucalipto, em Vitória da Conquista (BA).',
        alternates: { canonical },
      };
    }

  const title = tituloProduto(produto.titulo, produto.precoFormatado);
  // 🟢 SEO (15/12/2026): descrição curta (<= ~160 caracteres) com
  // preço e local. Antes ela embutia o começo da descrição do
  // produto cortado com reticências e passava de 260 caracteres.
  const description = produto.precoFormatado
    ? `${produto.titulo} por ${produto.precoFormatado} a peça na Ark Eucalipto, Vitória da Conquista (BA). Retirada no pátio ou entrega para todo o Brasil.`
    : `${produto.titulo} na Ark Eucalipto, Vitória da Conquista (BA). Preço sob consulta no WhatsApp. Retirada no pátio ou entrega para todo o Brasil.`;

  const imagemOg = imagemOgProduto(produto.imagemUrl);

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}${canonical}`,
      siteName: 'Ark Eucalipto',
      locale: 'pt_BR',
      // 🟢 CORREÇÃO 15/12/2026: NÃO usar type 'product' com cast.
      // O Next 14.2 não suporta esse og:type na resolução de
      // metadados e a página de produto passou a retornar 500
      // após essa mudança (commit 9429a2f). O erro acontece na
      // resolução interna do Next, fora do nosso try/catch, por
      // isso o tipo seguro é 'website' — o JSON-LD Product/Offer
      // continua carregando preço e disponibilidade para o Google.
      type: 'website',
      images: [{ ...imagemOg, alt: produto.titulo }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [imagemOg.url],
    },
    };
  } catch {
    return metadadosGenericos(canonical);
  }
}

export default async function ProdutoLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { id: string };
}) {
  const produto = await buscarProdutoSeguro(params.id);

  // 🟢 CORREÇÃO 15/12/2026: JSON-LD com rede de segurança — se
  // qualquer coisa falhar ao montar/serializar, a página abre sem
  // o script em vez de retornar 500.
  let jsonLd: string | null = null;
  if (produto) {
    try {
      jsonLd = serializarJsonLd(jsonLdProduto(produto));
    } catch {
      jsonLd = null;
    }
  }

  return (
    <>
      {/* 🟢 SEO (A6): Product + Offer com preço e disponibilidade.
          Só existe quando o produto foi encontrado no servidor. */}
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd }}
        />
      )}
      {children}
    </>
  );
}
