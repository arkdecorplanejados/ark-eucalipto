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
// 🟢 SEO: o canonical '/' aqui é o PADRÃO das páginas públicas —
// ele vale só para a home e para páginas sem layout próprio.
// Cada página com layout próprio tem o seu canonical e o do layout
// mais específico vence (ex.: (public)/produtos/layout.tsx).
// A home fica com este canonical porque a sua page.tsx é
// 'use client' e não pode exportar metadados próprios.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  alternates: { canonical: '/' },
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
