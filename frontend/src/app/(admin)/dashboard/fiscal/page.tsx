'use client';

// Etapa 9 (modelo SG): a configuração fiscal virou aba dentro
// de Notas Fiscais. Esta rota antiga só redireciona, para não
// quebrar links e favoritos.

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

export default function FiscalRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/dashboard/notas-fiscais?aba=configuracao');
  }, [router]);

  return (
    <div className="max-w-5xl mx-auto px-4 py-10">
      <p className="bg-white border border-zinc-200 rounded-2xl shadow-sm text-sm text-zinc-500 flex items-center gap-2 py-10 justify-center">
        <Loader2 className="w-5 h-5 animate-spin" /> Abrindo a configuração fiscal em Notas
        Fiscais...
      </p>
    </div>
  );
}
