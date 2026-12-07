// 🟢 NOVO — SEO (A1/A2): metadados próprios da página /rodovias.
// A página é 'use client' e não pode exportar metadados; por isso
// eles vivem neste layout da rota (Server Component), que só
// repassa os filhos sem mudar nada no visual.
import type { Metadata } from 'next';
import { OG_IMAGE, OG_IMAGE_ALT, SITE_URL } from '@/lib/seo';

const TITLE =
  'Eucalipto para rodovias, obras e indústria | Ark Eucalipto';
const DESCRIPTION =
  'Fornecimento de eucalipto in natura e tratado para rodovias, canteiros de obra e indústrias, com faturamento direto e entrega programada a partir de Vitória da Conquista (BA).';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/rodovias' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/rodovias`,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: OG_IMAGE_ALT }],
  },
};

export default function RodoviasLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
