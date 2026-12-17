'use client';

// ============================================================
// 📬 Isca de captura de e-mail — tabela de bitolas e preços
// ============================================================
// Bloco reutilizável de opt-in do e-mail marketing da Ark
// (plano em workspace/ark-melhorias/email-marketing/plano.md).
//
// Regras que este componente garante:
//  - checkbox de aceite DESMARCADO, com o texto do plano;
//  - sem aceite marcado, nada é enviado;
//  - o texto aceito vai junto no payload (prova do
//    consentimento que a LGPD pede: data/hora e origem são
//    registrados pelo servidor);
//  - nenhuma promessa de desconto.
//
// Contrato com o backend:
//   POST /api/email-marketing/captura
//   { email, origem, aceite: true, textoAceite, nome? }
// Origens: 'guia' | 'calculadora' | 'checkout' | 'rodape' |
// 'popup'. A base da API é a mesma da newsletter antiga
// (NEXT_PUBLIC_API_URL, via services/api.ts).
//
// Rodapé, pop-up e checkout reaproveitam `capturarEmail` e
// `TEXTO_ACEITE_EMAIL` daqui, para o texto do aceite ser
// idêntico em todos os pontos de captura.

import { useId, useState } from 'react';
import { CheckCircle2, Mail } from 'lucide-react';
import { API_URL } from '@/services/api';

export type OrigemCapturaEmail =
  | 'guia'
  | 'calculadora'
  | 'checkout'
  | 'rodape'
  | 'popup';

// Texto de aceite do plano — usar em TODOS os formulários.
// Se um dia mudar, muda aqui e vale para o site inteiro; quem
// já se cadastrou continua com o texto antigo registrado.
export const TEXTO_ACEITE_EMAIL =
  'Receba a tabela de bitolas e preços e dicas de cerca da Ark Eucalipto por e-mail. Sem spam: no máximo 2 e-mails por mês, e você cancela quando quiser com 1 clique.';

interface DadosCaptura {
  email: string;
  origem: OrigemCapturaEmail;
  nome?: string;
}

// Envia a captura para a rota nova. Lança erro se o servidor
// recusar — quem chama decide como mostrar (no checkout, a
// falha é ignorada e nunca bloqueia a compra).
export async function capturarEmail({ email, origem, nome }: DadosCaptura): Promise<void> {
  const resposta = await fetch(`${API_URL}/api/email-marketing/captura`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      origem,
      aceite: true,
      textoAceite: TEXTO_ACEITE_EMAIL,
      ...(nome?.trim() ? { nome: nome.trim() } : {}),
    }),
  });

  if (!resposta.ok) {
    const dados = await resposta.json().catch(() => null);
    throw new Error(dados?.error || 'Não foi possível cadastrar o e-mail agora.');
  }
}

interface CapturaEmailProps {
  origem: OrigemCapturaEmail;
  // Variante de texto: 'guia' (padrão) ou 'calculadora'.
  variante?: 'guia' | 'calculadora';
  // Nome já conhecido (ex.: preenchido na calculadora) —
  // opcional, só acompanha a captura se estiver preenchido.
  nome?: string;
  className?: string;
}

const TEXTOS = {
  guia: {
    titulo: 'Receba a tabela de bitolas e preços por e-mail',
    descricao:
      'Deixe seu e-mail e receba a tabela de bitolas e preços da Ark, com dicas práticas para montar e manter a sua cerca.',
  },
  calculadora: {
    titulo: 'Quer receber essa simulação e a tabela de preços por e-mail?',
    descricao:
      'Deixe seu e-mail para guardar a referência da simulação e receber a tabela de bitolas e preços da Ark.',
  },
} as const;

export default function CapturaEmail({
  origem,
  variante = 'guia',
  nome,
  className = '',
}: CapturaEmailProps) {
  const [email, setEmail] = useState('');
  const [aceite, setAceite] = useState(false);
  const [status, setStatus] = useState<'ocioso' | 'enviando' | 'sucesso' | 'erro'>('ocioso');
  const [mensagemErro, setMensagemErro] = useState('');

  const idBase = useId().replace(/[^a-zA-Z0-9]/g, '');
  const idEmail = `captura-email-${idBase}`;
  const idAceite = `captura-aceite-${idBase}`;

  const texto = TEXTOS[variante];

  const handleEnviar = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setStatus('erro');
      setMensagemErro('Informe um e-mail válido para receber a tabela.');
      return;
    }
    if (!aceite) {
      setStatus('erro');
      setMensagemErro('Marque a caixinha de aceite para confirmar que quer receber os e-mails.');
      return;
    }

    setStatus('enviando');
    setMensagemErro('');
    try {
      await capturarEmail({ email, origem, nome });
      setStatus('sucesso');
      setEmail('');
      setAceite(false);
    } catch (err) {
      console.error('❌ Falha na captura de e-mail:', err);
      setStatus('erro');
      setMensagemErro(
        'Não foi possível cadastrar agora. Confira o e-mail e tente de novo em instantes.',
      );
    }
  };

  return (
    <section
      aria-label={texto.titulo}
      className={`bg-white border border-stone-200 rounded-2xl p-6 md:p-8 shadow-sm ${className}`}
    >
      {status === 'sucesso' ? (
        <div className="text-center space-y-2 py-2" role="status">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <h2 className="text-xl font-serif font-black text-zinc-900">
            Pronto, você entrou para a lista!
          </h2>
          <p className="text-sm text-zinc-600 leading-relaxed max-w-md mx-auto">
            Você vai receber a tabela de bitolas e preços e as dicas de cerca da Ark
            Eucalipto por e-mail — no máximo 2 por mês, e você cancela quando quiser
            com 1 clique.
          </p>
        </div>
      ) : (
        <form onSubmit={handleEnviar} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg text-[11px] font-black uppercase tracking-wider">
              <Mail className="w-3.5 h-3.5" /> Tabela de bitolas e preços
            </span>
            <h2 className="text-xl md:text-2xl font-serif font-black text-zinc-900 tracking-tight">
              {texto.titulo}
            </h2>
            <p className="text-sm text-zinc-600 leading-relaxed">{texto.descricao}</p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <label htmlFor={idEmail} className="sr-only">
              Seu e-mail
            </label>
            <input
              id={idEmail}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Seu melhor e-mail"
              className="flex-1 bg-white border border-stone-300 rounded-xl px-4 py-3 text-sm text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10 font-medium transition-all"
            />
            <button
              type="submit"
              disabled={status === 'enviando'}
              className="bg-emerald-800 hover:bg-emerald-900 text-white font-black text-xs uppercase tracking-wider px-6 py-3.5 rounded-xl transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {status === 'enviando' ? 'Enviando...' : 'Quero receber'}
            </button>
          </div>

          <label htmlFor={idAceite} className="flex items-start gap-2.5 cursor-pointer">
            <input
              id={idAceite}
              type="checkbox"
              checked={aceite}
              onChange={(e) => setAceite(e.target.checked)}
              className="mt-0.5 w-4 h-4 shrink-0 accent-emerald-800"
            />
            <span className="text-xs text-zinc-600 leading-relaxed">{TEXTO_ACEITE_EMAIL}</span>
          </label>

          {status === 'erro' && (
            <p role="alert" className="text-xs font-bold text-rose-600">
              {mensagemErro}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
