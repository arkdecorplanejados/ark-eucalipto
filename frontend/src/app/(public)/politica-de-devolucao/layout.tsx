// 🟢 SEO: metadados próprios da página /politica-de-devolucao.
// A página é 'use client' e não pode exportar metadados; por isso
// eles vivem neste layout da rota (Server Component), que só
// repassa os filhos sem mudar nada no visual.
import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/seo';

const TITLE = 'Política de Devolução | Ark Eucalipto';
const DESCRIPTION =
  'Conheça a Política de Devolução da Ark Eucalipto: prazos, troca por defeito e devolução de produtos em Vitória da Conquista (BA).';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/politica-de-devolucao' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/politica-de-devolucao`,
  },
};

export default function PoliticaDeDevolucaoLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
