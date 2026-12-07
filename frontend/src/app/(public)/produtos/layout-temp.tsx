// 🟢 NOVO — SEO (A1/A2): metadados próprios da página /produtos.
// A página é 'use client' e não pode exportar metadados; por isso
// eles vivem neste layout da rota (Server Component), que só
// repassa os filhos sem mudar nada no visual.
import type { Metadata } from 'next';
import { OG_IMAGE, OG_IMAGE_ALT, SITE_URL } from '@/lib/seo';

const TITLE =
  'Mourões, escoras e postes de eucalipto em Vitória da Conquista (BA) | Ark Eucalipto';
const DESCRIPTION =
  'Mourão in natura 2,20m a partir de R$ 7,00 a peça, mourão tratado autoclavado R$ 35,00, escora 3m R$ 12,50 e poste rural R$ 150,00. Retirada no pátio em Vitória da Conquista (BA) ou entrega para todo o Brasil.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/produtos' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/produtos`,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: OG_IMAGE_ALT }],
  },
};

export default function ProdutosLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
