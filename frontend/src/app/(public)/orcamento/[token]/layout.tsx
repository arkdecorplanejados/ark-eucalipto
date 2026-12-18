// Orçamento público por link com token (Módulo Comercial —
// Etapa 2): página do cliente, fora do índice do Google.
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Seu orçamento | Ark Eucalipto',
  description: 'Veja o orçamento da Ark Eucalipto enviado para você.',
  robots: { index: false, follow: false },
};

export default function OrcamentoPublicoLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
