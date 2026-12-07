import { Metadata } from 'next';
import PublicLayoutClient from './layout-client';
import {
  OG_IMAGE,
  OG_IMAGE_ALT,
  SITE_URL,
  jsonLdLocalBusiness,
  serializarJsonLd,
} from '@/lib/seo';

// 🚀 Metadados padronizados com o 'www' oficial do Search Console
// 🟢 SEO (A1/A2/A6/A7): o canonical '/' FOI REMOVIDO daqui — ele valia
// para TODAS as páginas públicas e dizia ao Google que /produtos,
// /diferenciais, /contato etc. eram cópias da home. Cada página
// agora tem o seu próprio canonical no seu layout (ex.:
// (public)/produtos/layout.tsx). A home fica sem canonical
// explícito (o Google usa a própria URL), porque esta página é
// 'use client' e não pode exportar metadados próprios.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Ark Eucalipto | Eucalipto In Natura, Mourões e Lenha Premium',
  description:
    'Especialistas em eucalipto in natura de alta durabilidade para cercas, mourões rurais e fornecimento de lenha selecionada em Vitória da Conquista - BA.',
  keywords: [
    'Ark',
    'Eucalipto',
    'Lenha',
    'Ark Eucalipto',
    'Eucalipto tratado',
    'Mourões de eucalipto',
    'Lenha para pizzaria',
    'Lenha para lareira',
    'Madeira tratada',
    'Madeireira Vitória da Conquista',
  ],
  // 🟢 SEO (A7): imagem de compartilhamento 1200x630 — sem ela o
  // cartão do site no WhatsApp/Instagram/Facebook saía sem imagem.
  openGraph: {
    title: 'Ark Eucalipto | Eucalipto In Natura, Mourões e Lenha Premium',
    description:
      'Especialistas em eucalipto in natura de alta durabilidade para cercas, mourões rurais e fornecimento de lenha selecionada em Vitória da Conquista - BA.',
    url: SITE_URL,
    siteName: 'Ark Eucalipto',
    locale: 'pt_BR',
    type: 'website',
    images: [
      {
        url: OG_IMAGE,
        width: 1200,
        height: 630,
        alt: OG_IMAGE_ALT,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ark Eucalipto | Eucalipto In Natura, Mourões e Lenha Premium',
    description:
      'Especialistas em eucalipto in natura de alta durabilidade para cercas, mourões rurais e fornecimento de lenha selecionada em Vitória da Conquista - BA.',
    images: [OG_IMAGE],
  },
};

interface PublicLayoutProps {
  children: React.ReactNode;
}

export default function RootPublicLayout({ children }: PublicLayoutProps) {
  return (
    <>
      {/* 🟢 SEO (A6): dados da empresa (endereço, telefone, horários)
          em todas as páginas públicas — reforço para o SEO local. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializarJsonLd(jsonLdLocalBusiness()),
        }}
      />
      <PublicLayoutClient>{children}</PublicLayoutClient>
    </>
  );
}
