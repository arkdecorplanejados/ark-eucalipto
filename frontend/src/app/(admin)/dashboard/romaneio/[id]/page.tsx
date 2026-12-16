'use client';

// ============================================================
// 📋 Romaneio de separação — /dashboard/romaneio/[id]
// ============================================================
// PACOTE ADMIN 4 (B5): lista simples de separação do pátio —
// itens, quantidades e caixinha de conferência, com número do
// pedido, cliente e retirada/entrega. Mesmo padrão de
// impressão do recibo (/dashboard/recibo/[id]): só o romaneio
// sai no papel. Carrega o pedido por GET /api/pedidos/:id.
// Sem valores: é folha de trabalho do pátio, não documento
// comercial (o recibo continua sendo o documento da entrega).

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Printer } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const STATUS_TEXTO: Record<string, string> = {
  AGUARDANDO_PAGAMENTO: 'Aguardando pagamento',
  PAGAMENTO_CONFIRMADO: 'Pagamento confirmado',
  EM_PREPARO: 'Em preparo',
  PRONTO_RETIRADA: 'Pronto para retirada',
  EM_ENTREGA: 'A caminho',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
};

function formatarDataCurta(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('pt-BR');
  } catch {
    return '—';
  }
}

export default function RomaneioPage() {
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
          href="/dashboard/site?aba=pedidos"
          className="inline-flex items-center gap-1.5 text-xs font-black text-white uppercase tracking-wider bg-zinc-900 px-4 py-3 rounded-xl"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar aos pedidos
        </Link>
      </div>
    );
  }

  const itens = pedido.itens || [];
  const totalPecas = itens.reduce((soma: number, item: any) => soma + (item.quantidade || 0), 0);
  const impressoEm = new Date().toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  const aviso =
    pedido.status === 'CANCELADO'
      ? 'Pedido cancelado — não separar.'
      : pedido.status === 'AGUARDANDO_PAGAMENTO'
        ? 'Pedido ainda aguardando pagamento — separar só após a confirmação.'
        : '';

  return (
    <div className="space-y-4">
      {/* Ações — só na tela, fora da impressão */}
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link
          href="/dashboard/site?aba=pedidos"
          className="inline-flex items-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold px-4 py-2.5 rounded-xl transition-all"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar aos pedidos
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 bg-zinc-900 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider px-4 py-2.5 rounded-xl transition-all"
        >
          <Printer className="w-3.5 h-3.5" /> Imprimir romaneio
        </button>
      </div>

      {aviso && (
        <p className="text-sm font-bold text-amber-700 bg-amber-50 border border-amber-100 rounded-xl p-4 print:hidden">
          {aviso}
        </p>
      )}

      {/* Romaneio — é só isto que sai na impressão */}
      <div id="romaneio" className="bg-white border border-zinc-200 rounded-2xl shadow-sm max-w-3xl mx-auto p-6 sm:p-10 text-zinc-800">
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
          </div>
        </div>

        {/* Título */}
        <div className="text-center py-6 space-y-1">
          <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wider text-zinc-900">
            Romaneio de separação
          </h1>
          <p className="text-sm text-zinc-500">
            Pedido <strong className="text-zinc-900">{pedido.numero}</strong>
            {' · '}feito em {formatarDataCurta(pedido.criadoEm)}
            {' · '}{STATUS_TEXTO[pedido.status] || pedido.status}
          </p>
        </div>

        {/* Cliente e retirada/entrega */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
          <div className="space-y-1">
            <h2 className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Cliente</h2>
            <p className="font-bold text-zinc-900">{pedido.comprador?.nome || '—'}</p>
            <p className="text-zinc-600">Telefone: {pedido.comprador?.telefone || '—'}</p>
          </div>
          <div className="space-y-1">
            <h2 className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
              {pedido.entrega === 'RETIRADA' ? 'Retirada' : 'Entrega'}
            </h2>
            {pedido.entrega === 'RETIRADA' ? (
              <p className="text-zinc-600">Retirada no pátio pelo cliente</p>
            ) : pedido.endereco ? (
              <p className="text-zinc-600">
                {pedido.endereco.logradouro}, {pedido.endereco.numero}
                {pedido.endereco.complemento ? ` - ${pedido.endereco.complemento}` : ''} · {pedido.endereco.bairro} ·{' '}
                {pedido.endereco.cidade}/{pedido.endereco.uf} · CEP {pedido.endereco.cep}
              </p>
            ) : (
              <p className="text-zinc-600">Endereço não informado.</p>
            )}
            {pedido.freteCodigo && <p className="text-zinc-600">Código do frete: {pedido.freteCodigo}</p>}
            {pedido.observacoes && <p className="text-zinc-600">Obs.: {pedido.observacoes}</p>}
          </div>
        </div>

        {/* Itens para separar */}
        <div className="mt-6">
          <h2 className="text-[10px] font-black uppercase tracking-wider text-zinc-400 mb-2">Separar e conferir</h2>
          <table className="w-full text-base">
            <thead>
              <tr className="border-b-2 border-zinc-300 text-left text-zinc-500 text-sm">
                <th className="py-2 pr-2 font-bold w-16">Qtd.</th>
                <th className="py-2 pr-2 font-bold">Item</th>
                <th className="py-2 font-bold text-center w-24">Conferido</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((item: any, i: number) => (
                <tr key={i} className="border-b border-zinc-200">
                  <td className="py-3 pr-2 font-black text-zinc-900 whitespace-nowrap">{item.quantidade}x</td>
                  <td className="py-3 pr-2 text-zinc-800">{item.titulo}</td>
                  <td className="py-3 text-center text-2xl leading-none text-zinc-400" aria-hidden="true">☐</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-between mt-3 text-base border-t border-zinc-200 pt-2">
            <span className="font-black text-zinc-900">Total de peças</span>
            <span className="font-black text-emerald-800">{totalPecas}</span>
          </div>
        </div>

        {/* Assinaturas */}
        <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 gap-10 text-sm">
          <div className="border-t border-zinc-400 pt-2">
            <p className="font-bold text-zinc-900">Separado por</p>
            <p className="text-zinc-500 text-xs mt-6">Nome legível: ________________________________</p>
          </div>
          <div className="border-t border-zinc-400 pt-2">
            <p className="font-bold text-zinc-900">Conferido por</p>
            <p className="text-zinc-500 text-xs mt-6">Nome legível: ________________________________</p>
          </div>
        </div>

        <p className="text-[11px] text-zinc-400 mt-10 text-center">
          Romaneio interno gerado no painel Ark Eucalipto · Pedido {pedido.numero} · Impresso em {impressoEm}
        </p>
      </div>

      {/* CSS de impressão: só o romaneio sai no papel. */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #romaneio, #romaneio * { visibility: visible; }
          #romaneio {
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
