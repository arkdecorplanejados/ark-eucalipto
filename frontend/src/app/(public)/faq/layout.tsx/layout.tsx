// 🟢 NOVO — SEO (A1/A2/A6): metadados próprios da página /faq +
// JSON-LD FAQPage (as mesmas 4 perguntas exibidas na página).
// A página é 'use client' e não pode exportar metadados; por isso
// tudo vive neste layout da rota (Server Component), que só
// repassa os filhos sem mudar nada no visual.
import type { Metadata } from 'next';
import {
  OG_IMAGE,
  OG_IMAGE_ALT,
  SITE_URL,
  jsonLdFaq,
  serializarJsonLd,
} from '@/lib/seo';

const TITLE = 'Dúvidas frequentes sobre eucalipto | Ark Eucalipto';
const DESCRIPTION =
  'Durabilidade do eucalipto tratado, diferença entre in natura e tratado, entrega, DOF e formas de pagamento. Tire suas dúvidas antes de fechar a cotação na Ark Eucalipto, em Vitória da Conquista (BA).';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/faq' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/faq`,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: OG_IMAGE_ALT }],
  },
};

export default function FaqLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* 🟢 SEO (A6): FAQPage com as perguntas da página — se mudar
          a lista na página, atualizar FAQ_ITENS em @/lib/seo. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializarJsonLd(jsonLdFaq()) }}
      />
      {children}
    </>
  );
}
