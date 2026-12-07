// 🟢 NOVO — SEO (A1/A2): metadados próprios da página /contato.
// A página é 'use client' e não pode exportar metadados; por isso
// eles vivem neste layout da rota (Server Component), que só
// repassa os filhos sem mudar nada no visual.
import type { Metadata } from 'next';
import { OG_IMAGE, OG_IMAGE_ALT, SITE_URL } from '@/lib/seo';

const TITLE =
  'Cotação de eucalipto em Vitória da Conquista (BA) | Ark Eucalipto';
const DESCRIPTION =
  'Solicite orçamento de mourões, escoras e postes de eucalipto in natura e tratado. Atendimento direto do pátio em Vitória da Conquista (BA) — WhatsApp (77) 99806-0448.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/contato' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/contato`,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: OG_IMAGE_ALT }],
  },
};

export default function ContatoLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
