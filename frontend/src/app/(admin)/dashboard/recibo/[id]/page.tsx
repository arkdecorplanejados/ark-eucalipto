'use client';

// ============================================================
// 🖨️ Recibo de entrega de mercadoria — /dashboard/recibo/[id]
// ============================================================
// Página de impressão do recibo de um pedido (painel admin).
// Carrega o pedido por GET /api/pedidos/:id (mesma rota da
// página pública do pedido) e mostra o recibo pronto para
// imprimir e assinar na entrega/retirada. Só o recibo sai na
// impressão: a barra lateral, o topo do painel e os botões
// ficam fora (CSS de impressão no fim do arquivo).
// Sem CNPJ no cabeçalho: o CNPJ da Ark não está cadastrado no
// painel — incluir depois se o dono quiser no recibo.

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Printer } from 'lucide-react';
import { formatarCentavos } from '@/lib/precos';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

function formatarDataCurta(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('pt-BR');
  } catch {
    return '—';
  }
}

export default function ReciboPage() {
  const params = useParams();
  const id = String(params?.id || '');
  const [pedido, setPedido] = useState<any | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [naoEncontrado, setNaoEncontrado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/pedidos/${id}`);
      if (!res.ok) {
        setNaoEncontrado(true);
        setCarregando(false);
        return;
      }
      const dados = await res.json();
      setPedido(dados);
      setCarregando(false);
    } catch {
      setCarregando(false);
    }
  }, [id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  if (carregando) {
    return (
      <div className="flex items-center justify-center py-16">
        <p className="text-sm text-zinc-400 font-medium">Carregando pedido...</p>
      </div>
    );
  }

  if (naoEncontrado || !pedido) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
        <h1 className="text-xl font-serif font-black text-zinc-900">Pedido não encontrado</h1>
        <p className="text-sm text-zinc-500">Confira o pedido no painel e tente de novo.</p>
        <Link
          href="/dashboard/site"
          className="inline-flex items-center gap-1.5 text-xs font-black text-white uppercase tracking-wider bg-zinc-900 px-4 py-3 rounded-xl"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar aos pedidos
        </Link>
      </div>
    );
  }

  const hoje = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  const impressoEm = new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const aviso =
    pedido.status === 'CANCELADO'
      ? 'Pedido cancelado — este recibo não tem efeito.'
      : pedido.status === 'AGUARDANDO_PAGAMENTO'
        ? 'Pedido ainda aguardando pagamento.'
        : '';

  return (
    <div className="space-y-4">
      {/* Ações — só na tela, fora da impressão */}
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link
          href="/dashboard/site"
          className="inline-flex items-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold px-4 py-2.5 rounded-xl transition-all"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar aos pedidos
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 bg-zinc-900 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider px-4 py-2.5 rounded-xl transition-all"
        >
          <Printer className="w-3.5 h-3.5" /> Imprimir recibo
        </button>
      </div>

      {aviso && (
        <p className="text-sm font-bold text-amber-700 bg-amber-50 border border-amber-100 rounded-xl p-4 print:hidden">
          {aviso}
        </p>
      )}

      {/* Recibo — é só isto que sai na impressão */}
      <div id="recibo" className="bg-white border border-zinc-200 rounded-2xl shadow-sm max-w-3xl mx-auto p-6 sm:p-10 text-zinc-800">
        {/* Cabeçalho da empresa */}
        <div className="flex items-start gap-4 border-b-2 border-emerald-800 pb-5">
          <img
            src="/images/logo-ark.jpg"
            alt="Ark Eucalipto"
            className="h-14 w-14 rounded-full object-cover ring-1 ring-zinc-200 shrink-0"
          />
          <div className="min-w-0">
            <p className="font-serif font-black text-2xl text-zinc-900 leading-tight">Ark Eucalipto</p>
            <p className="text-xs text-zinc-500">Mourões de eucalipto in natura e tratado</p>
            <p className="text-xs text-zinc-500 mt-1">
              Rua B, quadra A, lote 06 — Ibirapuera, Vitória da Conquista (BA) — CEP 45075-375
            </p>
            <p className="text-xs text-zinc-500">WhatsApp (77) 99806-0448 · www.arkeucalipto.com.br</p>
          </div>
        </div>

        {/* Título */}
        <div className="text-center py-6 space-y-1">
          <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wider text-zinc-900">
            Recibo de entrega de mercadoria
          </h1>
          <p className="text-sm text-zinc-500">
            Pedido <strong className="text-zinc-900">{pedido.numero}</strong>
            {' · '}feito em {formatarDataCurta(pedido.criadoEm)}
            {' · '}entrega em {hoje}
          </p>
        </div>

        {/* Declaração */}
        <p className="text-sm text-zinc-700 leading-relaxed">
          Declaro que recebi a(s) mercadoria(s) descrita(s) abaixo, conferi as quantidades e as condições
          dos produtos no ato do recebimento e estou de acordo com a entrega.
        </p>

        {/* Comprador e entrega */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm mt-6">
          <div className="space-y-1">
            <h2 className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Recebedor / Comprador</h2>
            <p className="font-bold text-zinc-900">{pedido.comprador?.nome || '—'}</p>
            {pedido.comprador?.cpf && <p className="text-zinc-600">CPF: {pedido.comprador.cpf}</p>}
            <p className="text-zinc-600">Telefone: {pedido.comprador?.telefone || '—'}</p>
            <p className="text-zinc-600">E-mail: {pedido.comprador?.email || '—'}</p>
          </div>
          <div className="space-y-1">
            <h2 className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
              {pedido.entrega === 'RETIRADA' ? 'Retirada' : 'Endereço de entrega'}
            </h2>
            {pedido.entrega === 'RETIRADA' ? (
              <p className="text-zinc-600">Retirada no pátio — Pátio Ark Eucalipto, Vitória da Conquista (BA)</p>
            ) : pedido.endereco ? (
              <p className="text-zinc-600">
                {pedido.endereco.logradouro}, {pedido.endereco.numero}
                {pedido.endereco.complemento ? ` - ${pedido.endereco.complemento}` : ''} · {pedido.endereco.bairro} ·{' '}
                {pedido.endereco.cidade}/{pedido.endereco.uf} · CEP {pedido.endereco.cep}
              </p>
            ) : (
              <p className="text-zinc-600">Endereço não informado.</p>
            )}
            {pedido.observacoes && <p className="text-zinc-600">Obs.: {pedido.observacoes}</p>}
          </div>
        </div>

        {/* Itens */}
        <div className="mt-6">
          <h2 className="text-[10px] font-black uppercase tracking-wider text-zinc-400 mb-2">Mercadoria entregue</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-zinc-400">
                <th className="py-2 pr-2 font-bold w-12">Qtd.</th>
                <th className="py-2 pr-2 font-bold">Descrição</th>
                <th className="py-2 pr-2 font-bold text-right whitespace-nowrap">Unitário</th>
                <th className="py-2 font-bold text-right whitespace-nowrap">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {(pedido.itens || []).map((item: any, i: number) => {
                const unitario =
                  item.precoCentavos || (item.quantidade ? Math.round((item.subtotalCentavos || 0) / item.quantidade) : 0);
                return (
                  <tr key={i} className="border-b border-zinc-100">
                    <td className="py-2 pr-2 text-zinc-600">{item.quantidade}x</td>
                    <td className="py-2 pr-2 text-zinc-700">{item.titulo}</td>
                    <td className="py-2 pr-2 text-right text-zinc-600 whitespace-nowrap">{formatarCentavos(unitario)}</td>
                    <td className="py-2 text-right font-bold text-zinc-900 whitespace-nowrap">
                      {formatarCentavos(item.subtotalCentavos || 0)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="space-y-1 mt-3 text-sm">
            <div className="flex justify-between">
              <span className="text-zinc-500">Subtotal</span>
              <span className="font-bold">{formatarCentavos(pedido.subtotalCentavos || 0)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Frete</span>
              <span className="font-bold">
                {pedido.entrega === 'RETIRADA'
                  ? 'Grátis (retirada)'
                  : pedido.freteACombinar
                    ? 'A combinar'
                    : formatarCentavos(pedido.freteCentavos || 0)}
              </span>
            </div>
            {pedido.freteCodigo && (
              <div className="flex justify-between">
                <span className="text-zinc-500">Código do frete</span>
                <span className="font-bold">{pedido.freteCodigo}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-zinc-200 pt-2 text-base">
              <span className="font-black text-zinc-900">Valor total</span>
              <span className="font-black text-emerald-800 text-lg">{formatarCentavos(pedido.totalCentavos || 0)}</span>
            </div>
          </div>
        </div>

        {/* Pagamento */}
        <div className="mt-6 text-sm space-y-1 border-t border-zinc-200 pt-4">
          <h2 className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Pagamento</h2>
          <p className="text-zinc-600">
            Pix (Mercado Pago)
            {pedido.pagamento?.pagamentoId ? ` · MP #${pedido.pagamento.pagamentoId}` : ''}
            {pedido.pagoEm ? ` · pago em ${formatarData(pedido.pagoEm)}` : ' · aguardando pagamento'}
          </p>
        </div>

        {/* Assinaturas */}
        <div className="mt-10">
          <p className="text-sm text-zinc-600 mb-8">Vitória da Conquista (BA), {hoje}.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-10 text-sm">
            <div className="space-y-6">
              <div className="border-t border-zinc-400 pt-2">
                <p className="font-bold text-zinc-900">Recebido por</p>
                <p className="text-zinc-500 text-xs mt-6">Nome legível: ________________________________</p>
              </div>
            </div>
            <div className="space-y-6">
              <div className="border-t border-zinc-400 pt-2">
                <p className="font-bold text-zinc-900">Entregue por — Ark Eucalipto</p>
                <p className="text-zinc-500 text-xs mt-6">Nome legível: ________________________________</p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-zinc-400 mt-10 text-center">
          Recibo gerado no painel Ark Eucalipto · Pedido {pedido.numero} · Impresso em {impressoEm}
        </p>
      </div>

      {/* CSS de impressão: só o recibo sai no papel. */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #recibo, #recibo * { visibility: visible; }
          #recibo {
            position: absolute;
            inset: 0;
            width: 100%;
            max-width: none;
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
          }
          @page { size: A4; margin: 12mm; }
        }
      `}</style>
    </div>
  );
}
