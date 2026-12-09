// 🟢 SEO: metadados próprios da página /politica-de-privacidade.
// A página é 'use client' e não pode exportar metadados; por isso
// eles vivem neste layout da rota (Server Component), que só
// repassa os filhos sem mudar nada no visual.
import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/seo';

const TITLE = 'Política de Privacidade | Ark Eucalipto';
const DESCRIPTION =
  'Leia a Política de Privacidade da Ark Eucalipto, empresa de mourões de eucalipto in natura e tratado em Vitória da Conquista (BA).';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/politica-de-privacidade' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/politica-de-privacidade`,
  },
};

export default function PoliticaDePrivacidadeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
