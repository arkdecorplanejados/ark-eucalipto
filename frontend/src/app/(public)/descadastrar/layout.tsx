// Metadados da página /descadastrar. É uma página utilitária
// (sair da lista de e-mails), fora do índice do Google — o
// caminho até ela é o link no fim de cada e-mail de campanha.
// Mesmo padrão de /acompanhar.
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Descadastrar e-mail | Ark Eucalipto',
  description:
    'Saia da lista de e-mails da Ark Eucalipto com um clique.',
  robots: { index: false, follow: false },
};

export default function DescadastrarLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
