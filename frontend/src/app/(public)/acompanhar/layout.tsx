// Metadados da página /acompanhar. É uma página utilitária do
// cliente (consulta de pedido), por isso fora do índice do
// Google — o caminho até ela é o menu/rodapé do site.
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Acompanhar pedido | Ark Eucalipto',
  description:
    'Consulte o status do seu pedido na Ark Eucalipto com o número do pedido e o telefone usado na compra.',
  alternates: { canonical: '/acompanhar' },
  robots: { index: false, follow: false },
};

export default function AcompanharLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
