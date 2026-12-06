'use client';

// ============================================================
// 🔄 Política de Devolução e Troca — /politica-de-devolucao
// ============================================================
// ETAPA 4: página exigida pela Meta para aprovar a loja do
// Instagram (política de devolução fácil de encontrar no site).
// Os trechos marcados "A confirmar pelo dono" são decisões do
// Fabiano que ainda não foram definidas — ver
// politica-de-devolucao.md no pacote da etapa 4.

import Link from 'next/link';
import { ArrowLeft, RefreshCcw, ShieldCheck, Package, Truck, Wallet, MessageCircle } from 'lucide-react';

export default function PoliticaDevolucaoPage() {
  const dataAtual = new Date().toLocaleDateString('pt-BR', { year: 'numeric', month: 'long' });

  return (
    <div className="min-h-screen bg-stone-50 text-zinc-800 py-16 px-6 antialiased selection:bg-emerald-50 selection:text-emerald-900">
      <div className="max-w-3xl mx-auto space-y-12">

        {/* Voltar */}
        <div>
          <Link
            href="/"
            className="text-xs font-black uppercase tracking-wider text-emerald-800 hover:text-emerald-900 inline-flex items-center gap-1 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Voltar para o Início
          </Link>
        </div>

        {/* Cabeçalho */}
        <div className="space-y-4 border-b border-stone-200 pb-8">
          <div className="flex items-center gap-3 text-emerald-800">
            <RefreshCcw className="w-8 h-8 shrink-0" />
            <h1 className="text-3xl md:text-4xl font-serif font-black text-zinc-950 tracking-tight leading-tight">
              Política de Devolução e Troca
            </h1>
          </div>
          <p className="text-xs text-zinc-400 font-medium uppercase tracking-wider">
            Atualizado em: {dataAtual}
          </p>
        </div>

        {/* Conteúdo */}
        <div className="space-y-8 text-sm md:text-base leading-relaxed font-normal text-zinc-600">

          <section className="space-y-3">
            <h2 className="text-xl font-serif font-black text-zinc-900 tracking-tight flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700" /> 1. Arrependimento (compra feita pelo site)
            </h2>
            <p>
              Você tem <strong>7 dias corridos</strong> a partir do recebimento para desistir da
              compra feita pelo site, conforme o art. 49 do Código de Defesa do Consumidor (CDC).
              Nesse caso, o valor pago é devolvido integralmente.
            </p>
            <p className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
              <strong>A confirmar pelo dono:</strong> em até quantos dias úteis o valor é devolvido
              após o recebimento do produto de volta.
            </p>
            <p>
              Para desistir, fale com a Ark no WhatsApp <strong>(77) 99806-0448</strong> informando
              o número do pedido. O produto precisa ser devolvido nas mesmas condições em que foi
              entregue, sem uso e sem avarias.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-serif font-black text-zinc-900 tracking-tight flex items-center gap-2">
              <Package className="w-4 h-4 text-emerald-700" /> 2. Produto com defeito
            </h2>
            <p>
              Madeira com defeito de fabricação ou de tratamento (por exemplo, apodrecimento precoce
              do mourão tratado ou trinca estrutural que comprometa o uso) pode ser trocada ou
              devolvida. A garantia legal para defeitos é de <strong>30 dias</strong> a partir do
              recebimento, conforme o art. 26 do CDC.
            </p>
            <p className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
              <strong>A confirmar pelo dono:</strong> prazo de análise do defeito após receber a
              foto ou o produto de volta, e se a troca é por produto igual, crédito na loja ou
              devolução do valor.
            </p>
            <p>
              Envie foto do defeito no WhatsApp <strong>(77) 99806-0448</strong> com o número do
              pedido. Não é preciso devolver o produto antes da análise, salvo orientação da equipe.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-serif font-black text-zinc-900 tracking-tight flex items-center gap-2">
              <RefreshCcw className="w-4 h-4 text-emerald-700" /> 3. O que não pode ser trocado ou devolvido
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-xs md:text-sm">
              <li>
                Produtos cortados ou preparados sob medida a pedido do cliente.{' '}
                <strong>A confirmar pelo dono:</strong> confirmar se a Ark corta sob medida e se
                essa regra se aplica.
              </li>
              <li>Produtos danificados por uso inadequado, armazenamento incorreto ou instalação errada após a entrega.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-serif font-black text-zinc-900 tracking-tight flex items-center gap-2">
              🌲 4. A madeira é um produto natural
            </h2>
            <p>
              O eucalipto é madeira natural: pequenas variações de tonalidade, veios, nós e diâmetro
              fazem parte do material e não são defeito. As medidas (bitola e comprimento) seguem a
              faixa informada em cada produto (ex.: BT 10-12 cm), com a variação natural da madeira.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-serif font-black text-zinc-900 tracking-tight flex items-center gap-2">
              <Truck className="w-4 h-4 text-emerald-700" /> 5. Quem paga o frete da devolução
            </h2>
            <p className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
              <strong>A confirmar pelo dono:</strong> definir quem arca com o frete de devolução —
              a Ark paga o retorno em caso de defeito ou arrependimento, ou o cliente paga. Também
              definir como funciona a devolução de quem retirou no pátio.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-serif font-black text-zinc-900 tracking-tight flex items-center gap-2">
              <Wallet className="w-4 h-4 text-emerald-700" /> 6. Como o reembolso é feito
            </h2>
            <p>
              O reembolso é feito via Pix, preferencialmente para a mesma conta que pagou o pedido.
            </p>
            <p className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
              <strong>A confirmar pelo dono:</strong> prazo do reembolso após a confirmação da
              devolução.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-serif font-black text-zinc-900 tracking-tight flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-emerald-700" /> 7. Como pedir uma devolução ou troca
            </h2>
            <ol className="list-decimal pl-5 space-y-1.5 text-xs md:text-sm">
              <li>Chame no WhatsApp <strong>(77) 99806-0448</strong> com o número do pedido e o motivo (arrependimento ou defeito).</li>
              <li>Envie foto do produto, se houver defeito.</li>
              <li>A equipe confirma se a devolução foi aprovada e combina a coleta ou a entrega do produto no pátio.</li>
            </ol>
          </section>

        </div>

        {/* Nota Rodapé */}
        <div className="bg-white p-6 rounded-2xl border border-stone-200/60 text-center text-xs text-zinc-400">
          Ark Eucalipto — Vitória da Conquista (BA) · WhatsApp (77) 99806-0448 · Entrega para todo o Brasil.
        </div>

      </div>
    </div>
  );
}
