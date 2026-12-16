// 🟢 NOVO — SEO (A1/A2): metadados próprios da página /produtos.
// A página é 'use client' e não pode exportar metadados; por isso
// eles vivem neste layout da rota (Server Component), que só
// repassa os filhos sem mudar nada no visual.
import type { Metadata } from 'next';
import { OG_IMAGE, OG_IMAGE_ALT, SITE_URL } from '@/lib/seo';

// Título/descrição curtos (<= 60/160 caracteres) para não cortar
// no resultado de busca. Preços confirmados em 15/12/2026 — se a
// vitrine mudar, atualizar aqui também.
const TITLE =
  'Mourões de eucalipto em Vitória da Conquista | Ark Eucalipto';
const DESCRIPTION =
  'Mourão in natura 2,20m a partir de R$ 7,00, autoclavado R$ 35,00, escora 3m R$ 12,50 e poste rural R$ 150,00. Retirada no pátio ou entrega no Brasil.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/produtos' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/produtos`,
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

export default function ProdutosLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
