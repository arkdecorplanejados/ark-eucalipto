'use client';

// ============================================================
// 📦 Acompanhar pedido — /acompanhar (2026-12-15)
// ============================================================
// O cliente digita o número do pedido (ARK-AAAAMMDD-NNNN) e o
// telefone usado na compra. Se conferir, cai na página do
// pedido que já existe (/pedido/[id]). Se não conferir, a
// mensagem é única e genérica — nunca diz se o número existe
// ou se o telefone é que está errado (proteção contra
// enumeração; o limite de tentativas fica no backend).
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { MessageCircle, PackageSearch } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const ERRO_GENERICO =
  'Não encontramos um pedido com esses dados. Confira o número e o telefone e tente de novo.';

// Aceita "ARK-20261209-6898", "ark202612096898" ou com espaços.
function normalizarNumero(valor: string): string {
  const limpo = valor.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = limpo.match(/^ARK(\d{8})(\d{4})$/);
  return m ? `ARK-${m[1]}-${m[2]}` : valor.trim().toUpperCase();
}

export default function AcompanharPage() {
  const router = useRouter();
  const [numero, setNumero] = useState('');
  const [telefone, setTelefone] = useState('');
  const [erro, setErro] = useState('');
  const [consultando, setConsultando] = useState(false);

  const handleConsultar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    setConsultando(true);
    try {
      const res = await fetch(`${API_URL}/api/pedidos/acompanhar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          numeroPedido: normalizarNumero(numero),
          telefone: telefone.replace(/\D/g, ''),
        }),
      });
      if (res.status === 429) {
        setErro('Muitas tentativas. Aguarde alguns minutos e tente novamente.');
        return;
      }
      if (!res.ok) {
        setErro(ERRO_GENERICO);
        return;
      }
      const dados = await res.json();
      if (dados?.id) {
        router.push(`/pedido/${dados.id}`);
        return;
      }
      setErro(ERRO_GENERICO);
    } catch {
      setErro('Não foi possível consultar agora. Confira sua conexão e tente de novo.');
    } finally {
      setConsultando(false);
    }
  };

  return (
    <div className="bg-white min-h-screen text-zinc-800 antialiased">
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-10 md:py-14">
        <span className="inline-flex items-center gap-1.5 bg-emerald-900/10 text-emerald-900 text-xs font-black uppercase tracking-widest px-3 py-1 rounded-full">
          <PackageSearch className="w-3.5 h-3.5" /> Seu pedido
        </span>
        <h1 className="text-3xl font-serif font-black text-zinc-900 mt-4 tracking-tight">
          Acompanhar pedido
        </h1>
        <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
          Informe o número do pedido e o telefone usado na compra para ver o
          status, os itens e, se ainda estiver aguardando pagamento, o Pix para
          pagar.
        </p>

        <form
          onSubmit={handleConsultar}
          className="mt-8 border border-stone-200 rounded-2xl p-6 space-y-4 shadow-sm"
        >
          <div>
            <label htmlFor="numero-pedido" className="block text-xs font-bold text-zinc-700 mb-1.5">
              Número do pedido
            </label>
            <input
              id="numero-pedido"
              type="text"
              required
              autoComplete="off"
              placeholder="Ex: ARK-20261209-6898"
              value={numero}
              onChange={(e) => setNumero(e.target.value)}
              className="w-full px-4 py-3.5 border border-stone-300 rounded-xl text-base font-bold text-zinc-900 uppercase placeholder:normal-case placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>
          <div>
            <label htmlFor="telefone-compra" className="block text-xs font-bold text-zinc-700 mb-1.5">
              Telefone usado na compra (com DDD)
            </label>
            <input
              id="telefone-compra"
              type="tel"
              required
              autoComplete="tel"
              placeholder="Ex: (77) 99999-9999"
              value={telefone}
              onChange={(e) => setTelefone(e.target.value)}
              className="w-full px-4 py-3.5 border border-stone-300 rounded-xl text-base font-bold text-zinc-900 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          {erro && (
            <p role="alert" className="text-sm font-bold text-rose-700 bg-rose-50 border border-rose-100 rounded-xl px-4 py-3">
              {erro}
            </p>
          )}

          <button
            type="submit"
            disabled={consultando}
            className="w-full bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white px-6 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-2"
          >
            <PackageSearch className="w-4 h-4" />
            {consultando ? 'Consultando...' : 'Consultar pedido'}
          </button>
        </form>

        <p className="text-xs text-zinc-500 mt-6 leading-relaxed">
          Não achou o número? Ele está no e-mail de confirmação e na tela final
          da compra. Se ainda precisar de ajuda, chama no WhatsApp{' '}
          <a
            href="https://wa.me/5577998060448"
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-emerald-800 underline underline-offset-2 inline-flex items-center gap-1"
          >
            <MessageCircle className="w-3.5 h-3.5" /> (77) 99806-0448
          </a>
          .
        </p>
        <p className="text-xs text-zinc-500 mt-3">
          <Link href="/produtos" className="font-bold text-emerald-800 underline underline-offset-2">
            Voltar para os produtos
          </Link>
        </p>
      </div>
    </div>
  );
}
