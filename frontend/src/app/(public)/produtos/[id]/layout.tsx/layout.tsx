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

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  const produto = await buscarProdutoPorId(params.id);
  const canonical = `/produtos/${params.id}`;

  if (!produto) {
    return {
      title: 'Produto não encontrado | Ark Eucalipto',
      description:
        'Este produto pode ter sido removido da vitrine. Veja o catálogo completo de mourões, escoras e postes de eucalipto da Ark Eucalipto, em Vitória da Conquista (BA).',
      alternates: { canonical },
    };
  }

  const title = tituloProduto(produto.titulo, produto.precoFormatado);
  const description = produto.descricao
    ? `${produto.titulo}. ${produto.descricao.slice(0, 120)}${
        produto.descricao.length > 120 ? '…' : ''
      } Preço pátio ${produto.precoFormatado || 'sob consulta'} a peça. Retirada em Vitória da Conquista (BA) ou entrega para todo o Brasil.`
    : `${produto.titulo} — Ark Eucalipto, Vitória da Conquista (BA). Preço pátio ${
        produto.precoFormatado || 'sob consulta'
      } a peça. Retirada no pátio ou entrega para todo o Brasil.`;

  const imagemOg =
    produto.imagemUrl && produto.imagemUrl.startsWith('http')
      ? produto.imagemUrl
      : OG_IMAGE;

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}${canonical}`,
      images: [{ url: imagemOg, alt: produto.titulo }],
    },
  };
}

export default async function ProdutoLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { id: string };
}) {
  const produto = await buscarProdutoPorId(params.id);

  return (
    <>
      {/* 🟢 SEO (A6): Product + Offer com preço e disponibilidade.
          Só existe quando o produto foi encontrado no servidor. */}
      {produto && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializarJsonLd(jsonLdProduto(produto)),
          }}
        />
      )}
      {children}
    </>
  );
}
