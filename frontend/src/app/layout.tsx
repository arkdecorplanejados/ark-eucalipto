// @ts-ignore
import './globals.css'; // Carrega os estilos globais do Tailwind
import RegistrarServiceWorker from '@/components/RegistrarServiceWorker';
import BotaoInstalarApp from '@/components/BotaoInstalarApp';

// PWA (app Ark Eucalipto): cor da marca na barra do celular/app
export const viewport = {
  themeColor: '#082b18',
};

export const metadata = {
  title: 'Ark Eucalipto | Mourões In Natura e Eucalipto Tratado',
  description: 'Mourões de eucalipto in natura a partir de R$ 7,00 e tratado autoclavado em Vitória da Conquista (BA). Retirada no pátio ou entrega para todo o Brasil.',
  keywords: [
    'eucalipto tratado', 
    'eucalipto in natura', 
    'mourões de madeira', 
    'madeira para cerca', 
    'escoras para laje', 
    'marcenaria',
    'Vitória da Conquista', 
    'Bahia'
  ],
  authors: [{ name: 'Ark Decor & Eucalipto' }],
  // PWA: manifesto, ícone e comportamento de app no iPhone
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Ark Eucalipto',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    apple: '/icons/apple-touch-icon.png',
  },
  robots: {
    index: true,
    follow: true,
    nocache: false,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  openGraph: {
    title: 'Ark Eucalipto | Madeiras Brutas e Estruturais',
    description: 'Faturamento direto e soluções sustentáveis em eucalipto in natura e mourões em Vitória da Conquista - BA.',
    url: 'https://www.arkeucalipto.com.br',
    siteName: 'Ark Eucalipto',
    locale: 'pt_BR',
    type: 'website',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        {/* Verificação de domínio Meta (Instagram Shopping) — arkeucalipto.com.br */}
        <meta name="facebook-domain-verification" content="j43il1u4qnl7ejefo9mxndahtdsk2s" />
        {/* 🟢 PRÉ-CONEXÃO COM SERVIÇOS CRÍTICOS: Faz o site carregar muito mais rápido no celular */}
        <link rel="preconnect" href="https://res.cloudinary.com" />
        <link rel="preconnect" href="https://ark-eucalipto-backend.onrender.com" />
      </head>
      <body className="antialiased selection:bg-emerald-800 selection:text-white">
        {/* O Next.js injetará os sub-layouts e páginas aqui dentro */}
        {children}
        <BotaoInstalarApp />
        <RegistrarServiceWorker />
      </body>
    </html>
  );
}