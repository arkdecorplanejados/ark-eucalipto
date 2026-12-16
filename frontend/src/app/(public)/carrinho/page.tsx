'use client';

// ============================================================
// 🛒 Página do carrinho — /carrinho
// ============================================================
// Lista os itens do carrinho (navegador), permite mudar a
// quantidade ou remover, mostra o subtotal e leva ao checkout.
// O frete aparece aqui como informação: retirada no pátio é
// grátis; entrega tem frete combinado no WhatsApp antes da compra.

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ShoppingCart, Trash2, Truck } from 'lucide-react';
import { useCarrinho } from '@/contexts/CarrinhoContext';
import { formatarCentavos } from '@/lib/precos';

export default function CarrinhoPage() {
  const { itens, totalCentavos, totalItens, alterarQuantidade, remover, limpar } = useCarrinho();
  const [confirmandoLimpeza, setConfirmandoLimpeza] = useState(false);

  if (itens.length === 0) {
    return (
      <div className="bg-white min-h-screen text-zinc-800 antialiased">
        <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-6">
          <ShoppingCart className="w-12 h-12 text-zinc-300 mx-auto" />
          <h1 className="text-2xl font-serif font-black text-zinc-900">Seu carrinho está vazio</h1>
          <p className="text-sm text-zinc-500">
            Escolha os produtos no catálogo e adicione ao carrinho para comprar com Pix.
          </p>
          <Link
            href="/produtos"
            className="inline-flex items-center gap-1.5 text-xs font-black text-white uppercase tracking-wider bg-zinc-900 px-5 py-3.5 rounded-xl hover:bg-emerald-700 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Ver produtos
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white min-h-screen text-zinc-800 antialiased selection:bg-emerald-50 selection:text-emerald-800">
      <div className="max-w-7xl mx-auto px-4 py-8">
        <Link
          href="/produtos"
          className="inline-flex items-center gap-1.5 text-xs font-black text-zinc-500 uppercase tracking-wider hover:text-emerald-700 transition-colors mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Continuar comprando
        </Link>

        <h1 className="text-2xl md:text-3xl font-serif font-black text-zinc-900 leading-tight mb-8">
          Seu carrinho ({totalItens} {totalItens === 1 ? 'item' : 'itens'})
        </h1>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Lista de itens */}
          <div className="lg:col-span-2 space-y-4">
            {itens.map((item) => (
              <div
                key={item.id}
                className="bg-white border border-zinc-200 rounded-2xl p-4 flex gap-4 shadow-sm"
              >
                <Link href={`/produtos/${item.id}`} className="w-24 h-24 bg-zinc-50 rounded-xl overflow-hidden shrink-0 border border-zinc-100">
                  {item.imagemUrl ? (
                    <img src={item.imagemUrl} alt={item.titulo} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-zinc-300 text-[10px] font-black uppercase">
                      Ark
                    </div>
                  )}
                </Link>

                <div className="flex-1 min-w-0 space-y-2">
                  <Link href={`/produtos/${item.id}`}>
                    <h2 className="text-sm font-serif font-black text-zinc-900 leading-tight hover:text-emerald-800 transition-colors">
                      {item.titulo}
                    </h2>
                  </Link>
                  <p className="text-xs text-zinc-500">
                    {formatarCentavos(item.precoCentavos)} a peça
                  </p>
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="flex items-center border border-zinc-200 rounded-xl overflow-hidden">
                      <button
                        type="button"
                        aria-label={`Diminuir quantidade de ${item.titulo}`}
                        onClick={() => alterarQuantidade(item.id, item.quantidade - 1)}
                        className="px-3 py-2 text-base font-black text-zinc-600 hover:bg-zinc-100 transition-colors"
                      >
                        −
                      </button>
                      <span className="w-10 text-center text-sm font-black text-zinc-900">
                        {item.quantidade}
                      </span>
                      <button
                        type="button"
                        aria-label={`Aumentar quantidade de ${item.titulo}`}
                        onClick={() => alterarQuantidade(item.id, item.quantidade + 1)}
                        className="px-3 py-2 text-base font-black text-zinc-600 hover:bg-zinc-100 transition-colors"
                      >
                        +
                      </button>
                    </div>
                    <p className="text-base font-black text-emerald-800">
                      {formatarCentavos(item.precoCentavos * item.quantidade)}
                    </p>
                    <button
                      type="button"
                      aria-label={`Remover ${item.titulo} do carrinho`}
                      onClick={() => remover(item.id)}
                      className="p-2 text-zinc-300 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-all"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {confirmandoLimpeza ? (
              <span className="inline-flex items-center gap-3 text-xs font-bold text-zinc-500">
                Esvaziar o carrinho?
                <button
                  type="button"
                  onClick={() => {
                    limpar();
                    setConfirmandoLimpeza(false);
                  }}
                  className="text-rose-600 underline underline-offset-2"
                >
                  Sim, esvaziar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmandoLimpeza(false)}
                  className="text-zinc-500 underline underline-offset-2"
                >
                  Cancelar
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmandoLimpeza(true)}
                className="text-xs font-bold text-zinc-400 hover:text-rose-500 underline underline-offset-2"
              >
                Esvaziar carrinho
              </button>
            )}
          </div>

          {/* Resumo */}
          <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-6 space-y-4 h-fit lg:sticky lg:top-32">
            <h2 className="text-sm font-black uppercase tracking-wider text-zinc-700">Resumo do pedido</h2>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500">Subtotal</span>
              <span className="font-black text-zinc-900">{formatarCentavos(totalCentavos)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500 flex items-center gap-1.5">
                <Truck className="w-4 h-4" /> Frete
              </span>
              <span className="font-bold text-zinc-700 text-right">
                Retirada no pátio: grátis
                <br />
                <span className="text-xs font-normal text-zinc-500">Entrega: combine o frete no WhatsApp antes de comprar</span>
              </span>
            </div>
            <div className="flex justify-between text-base border-t border-zinc-200 pt-4">
              <span className="font-black text-zinc-900">Total</span>
              <span className="font-black text-emerald-800 text-lg">{formatarCentavos(totalCentavos)}</span>
            </div>
            <Link
              href="/checkout"
              className="w-full bg-emerald-700 text-white hover:bg-emerald-800 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-2 shadow-sm"
            >
              Finalizar compra com Pix
            </Link>
            <p className="text-[11px] text-zinc-400 leading-relaxed text-center">
              Pagamento via Pix (Mercado Pago). Prefere cotar antes?{' '}
              <a
                href="https://wa.me/5577998060448?text=Olá!%20Gostaria%20de%20uma%20cotação."
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 text-emerald-700"
              >
                Chama no WhatsApp
              </a>
              .
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
