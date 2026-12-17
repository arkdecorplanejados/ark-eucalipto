'use client';

// ============================================================
// 🚪 Descadastro do e-mail marketing — /descadastrar?token=...
// ============================================================
// O link de "descadastrar" de todo e-mail de campanha aponta
// para cá com o token da pessoa.
//
// IMPORTANTE: abrir a página NÃO descadastra ninguém. Robôs de
// e-mail (antivírus, pré-visualização) abrem links sozinhos e
// cancelariam a inscrição sem a pessoa pedir. O descadastro só
// acontece no clique do botão — inclusive se a URL vier com
// ?confirmar=1, que é ignorado de propósito.
//
// Contrato com o backend:
//   POST /api/email-marketing/descadastrar  { token }
// (o token também vai na query, para a rota aceitar os dois
// jeitos; quem valida é o servidor.)

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, MailX } from 'lucide-react';
import { API_URL } from '@/services/api';

type Estado = 'confirmacao' | 'enviando' | 'sucesso' | 'erro' | 'sem-token';

function Descadastro() {
  const parametros = useSearchParams();
  const token = parametros.get('token')?.trim() || '';

  const [estado, setEstado] = useState<Estado>(token ? 'confirmacao' : 'sem-token');

  const handleDescadastrar = async () => {
    if (!token) {
      setEstado('sem-token');
      return;
    }
    setEstado('enviando');
    try {
      const resposta = await fetch(
        `${API_URL}/api/email-marketing/descadastrar?token=${encodeURIComponent(token)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        },
      );
      if (!resposta.ok) {
        throw new Error(`Servidor respondeu ${resposta.status}.`);
      }
      setEstado('sucesso');
    } catch (err) {
      console.error('❌ Falha no descadastro:', err);
      setEstado('erro');
    }
  };

  return (
    <div className="min-h-[60vh] bg-stone-50 text-zinc-800 py-16 px-6 antialiased">
      <div className="max-w-md mx-auto bg-white border border-stone-200 rounded-2xl p-8 shadow-sm text-center space-y-4">
        {estado === 'sucesso' ? (
          <>
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h1 className="text-2xl font-serif font-black text-zinc-900">
              Você saiu da lista
            </h1>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Pronto: seu e-mail foi descadastrado e você não recebe mais a tabela de
              preços nem as dicas de cerca da Ark Eucalipto. E-mails de pedido (como a
              confirmação de uma compra) continuam chegando normalmente.
            </p>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Se foi engano, é só se cadastrar de novo no site quando quiser.
            </p>
            <Link
              href="/"
              className="inline-block bg-emerald-800 hover:bg-emerald-900 text-white font-black text-xs uppercase tracking-wider px-6 py-3.5 rounded-xl transition-colors"
            >
              Voltar para o site
            </Link>
          </>
        ) : estado === 'sem-token' ? (
          <>
            <MailX className="w-10 h-10 text-zinc-400 mx-auto" />
            <h1 className="text-2xl font-serif font-black text-zinc-900">
              Link incompleto
            </h1>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Este link de descadastro está incompleto ou inválido. Abra o e-mail mais
              recente da Ark Eucalipto e clique no link &quot;descadastrar&quot; no fim
              da mensagem — ou fale com a gente no WhatsApp (77) 99806-0448 que
              retiramos seu e-mail na hora.
            </p>
            <Link
              href="/"
              className="inline-block bg-emerald-800 hover:bg-emerald-900 text-white font-black text-xs uppercase tracking-wider px-6 py-3.5 rounded-xl transition-colors"
            >
              Voltar para o site
            </Link>
          </>
        ) : (
          <>
            <MailX className="w-10 h-10 text-zinc-400 mx-auto" />
            <h1 className="text-2xl font-serif font-black text-zinc-900">
              Sair da lista de e-mails?
            </h1>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Ao confirmar, você deixa de receber a tabela de bitolas e preços e as
              dicas de cerca da Ark Eucalipto por e-mail. Sem ressentimentos — e você
              pode voltar quando quiser.
            </p>

            {estado === 'erro' && (
              <p
                role="alert"
                className="text-sm font-bold text-rose-600 bg-rose-50 border border-rose-100 rounded-xl p-4"
              >
                Não foi possível descadastrar agora. Tente de novo em instantes ou fale
                com a gente no WhatsApp (77) 99806-0448.
              </p>
            )}

            <button
              type="button"
              onClick={handleDescadastrar}
              disabled={estado === 'enviando'}
              className="w-full bg-zinc-950 hover:bg-zinc-800 text-white font-black text-xs uppercase tracking-wider px-6 py-4 rounded-xl transition-colors disabled:opacity-50"
            >
              {estado === 'enviando' ? 'Descadastrando...' : 'Descadastrar meu e-mail'}
            </button>
            <Link
              href="/"
              className="block text-xs font-bold text-emerald-800 hover:text-emerald-900 underline underline-offset-2"
            >
              Mudei de ideia, quero continuar recebendo
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function DescadastrarPage() {
  // useSearchParams pede um limite de Suspense no Next.js.
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] bg-stone-50 py-16 px-6 text-center text-sm text-zinc-500">
          Carregando...
        </div>
      }
    >
      <Descadastro />
    </Suspense>
  );
}
