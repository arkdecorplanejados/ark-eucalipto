// 🟢 NOVO — SEO (A1/A2): metadados próprios da página /diferenciais.
// A página é 'use client' e não pode exportar metadados; por isso
// eles vivem neste layout da rota (Server Component), que só
// repassa os filhos sem mudar nada no visual.
import type { Metadata } from 'next';
import { OG_IMAGE, OG_IMAGE_ALT, SITE_URL } from '@/lib/seo';

const TITLE =
  'Eucalipto tratado em autoclave (CCA) | Diferenciais Ark Eucalipto';
const DESCRIPTION =
  'Madeira tratada em autoclave com CCA, imune a cupins, brocas e fungos, com durabilidade de décadas. Eucalipto in natura e tratado em Vitória da Conquista (BA), com entrega para todo o Brasil.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/diferenciais' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/diferenciais`,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: OG_IMAGE_ALT }],
  },
};

export default function DiferenciaisLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
