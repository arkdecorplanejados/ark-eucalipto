'use client';

// ============================================================
// 📦 Confirmação do pedido — /pedido/[id]
// ============================================================
// Mostra o status do pedido, os itens, o total e, enquanto o
// pagamento estiver pendente, o QR code do Pix novamente.
// Atualiza o status sozinha a cada 10 segundos enquanto o pedido
// aguarda pagamento (o webhook confirma quando o Pix cai).

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Check, Clock, Copy, QrCode, Store, Truck } from 'lucide-react';
import { formatarCentavos } from '@/lib/precos';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const STATUS_LABEL: Record<string, { texto: string; classe: string }> = {
  AGUARDANDO_PAGAMENTO: { texto: 'Aguardando pagamento', classe: 'bg-amber-50 text-amber-800 border-amber-100' },
  PAGAMENTO_CONFIRMADO: { texto: 'Pagamento confirmado', classe: 'bg-emerald-50 text-emerald-800 border-emerald-100' },
  EM_PREPARO: { texto: 'Em preparo', classe: 'bg-sky-50 text-sky-800 border-sky-100' },
  PRONTO_RETIRADA: { texto: 'Pronto para retirada', classe: 'bg-violet-50 text-violet-800 border-violet-100' },
  EM_ENTREGA: { texto: 'A caminho', classe: 'bg-sky-50 text-sky-800 border-sky-100' },
  ENTREGUE: { texto: 'Entregue', classe: 'bg-emerald-50 text-emerald-800 border-emerald-100' },
  CANCELADO: { texto: 'Cancelado', classe: 'bg-rose-50 text-rose-800 border-rose-100' },
};

export default function PedidoPage() {
  const params = useParams();
  const id = String(params?.id || '');
  const [pedido, setPedido] = useState<any | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [naoEncontrado, setNaoEncontrado] = useState(false);
  const [copiado, setCopiado] = useState(false);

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
      // Pedido pago: não precisa mais do atalho guardado no checkout
      if (dados?.status && dados.status !== 'AGUARDANDO_PAGAMENTO') {
        try {
          localStorage.removeItem('ark_eucalipto_ultimo_pedido');
        } catch {
          // Sem localStorage, nada a limpar.
        }
      }
    } catch {
      setCarregando(false);
    }
  }, [id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Atualiza sozinha enquanto aguarda pagamento
  useEffect(() => {
    if (!pedido || pedido.status !== 'AGUARDANDO_PAGAMENTO') return;
    const t = setInterval(carregar, 10000);
    return () => clearInterval(t);
  }, [pedido, carregar]);

  const handleCopiarCodigo = async () => {
    const codigo = pedido?.pagamento?.qrCode;
    if (!codigo) return;
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 3000);
    } catch {
      setCopiado(false);
    }
  };

  if (carregando) {
    return (
      <div className="bg-white min-h-screen text-zinc-800 flex items-center justify-center">
        <p className="text-sm text-zinc-400 font-medium">Carregando pedido...</p>
      </div>
    );
  }

  if (naoEncontrado || !pedido) {
    return (
      <div className="bg-white min-h-screen text-zinc-800 flex flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-xl font-serif font-black text-zinc-900">Pedido não encontrado</h1>
        <p className="text-sm text-zinc-500">Confira o link ou fale com a Ark no WhatsApp.</p>
        <Link href="/produtos" className="inline-flex items-center gap-1.5 text-xs font-black text-white uppercase tracking-wider bg-zinc-900 px-4 py-3 rounded-xl">
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar para o catálogo
        </Link>
      </div>
    );
  }

  const status = STATUS_LABEL[pedido.status] || { texto: pedido.status, classe: 'bg-zinc-50 text-zinc-700 border-zinc-200' };
  const pago = pedido.status !== 'AGUARDANDO_PAGAMENTO' && pedido.status !== 'CANCELADO';
  const pix = pedido.pagamento || {};
  const pixValido = pix.qrCode && pix.dataExpiracao && new Date(pix.dataExpiracao).getTime() > Date.now();

  return (
    <div className="bg-white min-h-screen text-zinc-800 antialiased selection:bg-emerald-50 selection:text-emerald-800">
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        <Link
          href="/produtos"
          className="inline-flex items-center gap-1.5 text-xs font-black text-zinc-500 uppercase tracking-wider hover:text-emerald-700 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar para o catálogo
        </Link>

        <div className="text-center space-y-3">
          {pago ? (
            <span className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-emerald-100 text-emerald-700">
              <Check className="w-7 h-7" />
            </span>
          ) : (
            <span className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-amber-100 text-amber-700">
              <Clock className="w-7 h-7" />
            </span>
          )}
          <h1 className="text-2xl md:text-3xl font-serif font-black text-zinc-900 leading-tight">
            {pago ? 'Pagamento confirmado!' : 'Pedido criado'}
          </h1>
          <p className="text-sm text-zinc-500">
            Pedido <strong className="text-zinc-900">{pedido.numero}</strong>
            {pedido.criadoEm ? ` · ${new Date(pedido.criadoEm).toLocaleDateString('pt-BR')}` : ''}
          </p>
          <span className={`text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full border inline-flex items-center gap-1 ${status.classe}`}>
            {status.texto}
          </span>
          {pago && (
            <p className="text-sm text-zinc-500 leading-relaxed">
              {/* 🚚 Frete primeiro (C6): retirada mantém o texto atual;
                  entrega não fala mais em "combinar" — o frete já está pago. */}
              {pedido.entrega === 'RETIRADA' ? (
                <>
                  Recebemos seu pagamento. A Ark vai preparar seu pedido e falar com você no WhatsApp
                  para combinar a retirada ou a entrega.
                </>
              ) : (
                <>
                  Recebemos seu pagamento <strong className="text-zinc-700">(produtos + frete)</strong>.
                  A Ark vai preparar seu pedido e avisar quando sair para entrega.
                </>
              )}
            </p>
          )}
        </div>

        {/* Pix pendente */}
        {pedido.status === 'AGUARDANDO_PAGAMENTO' && pixValido && (
          <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-6 space-y-4 text-center">
            <p className="text-sm font-bold text-zinc-700">Falta só o pagamento via Pix</p>
            {pix.qrCodeBase64 ? (
              <img
                src={`data:image/png;base64,${pix.qrCodeBase64}`}
                alt="QR code do Pix"
                className="w-48 h-48 mx-auto bg-white border border-zinc-200 rounded-2xl p-2"
              />
            ) : (
              <QrCode className="w-16 h-16 text-zinc-300 mx-auto" />
            )}
            <p className="text-2xl font-black text-emerald-800">{formatarCentavos(pedido.totalCentavos || 0)}</p>
            <button
              type="button"
              onClick={handleCopiarCodigo}
              className="w-full sm:w-auto bg-zinc-900 text-white hover:bg-emerald-700 px-6 py-3.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors inline-flex items-center justify-center gap-2"
            >
              {copiado ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiado ? 'Código copiado!' : 'Copiar código Pix'}
            </button>
            <p className="text-[11px] text-zinc-400">
              Esta página atualiza sozinha quando o pagamento cair.
            </p>
          </div>
        )}

        {/* Itens */}
        <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-black uppercase tracking-wider text-zinc-700">Itens do pedido</h2>
          {(pedido.itens || []).map((item: any, i: number) => (
            <div key={i} className="flex justify-between text-sm gap-3">
              <span className="text-zinc-600">
                {item.quantidade}x {item.titulo}
              </span>
              <span className="font-bold text-zinc-900 whitespace-nowrap">
                {formatarCentavos(item.subtotalCentavos || item.precoCentavos * item.quantidade)}
              </span>
            </div>
          ))}
          <div className="flex justify-between text-sm border-t border-zinc-200 pt-3">
            <span className="text-zinc-500">Subtotal</span>
            <span className="font-black text-zinc-900">{formatarCentavos(pedido.subtotalCentavos || 0)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-zinc-500 flex items-center gap-1.5">
              {pedido.entrega === 'RETIRADA' ? <Store className="w-4 h-4" /> : <Truck className="w-4 h-4" />}
              {pedido.entrega === 'RETIRADA' ? 'Retirada no pátio' : 'Entrega'}
            </span>
            <span className="font-bold text-zinc-700">
              {pedido.entrega === 'RETIRADA' ? 'Grátis' : pedido.freteACombinar ? 'Frete a combinar' : formatarCentavos(pedido.freteCentavos || 0)}
            </span>
          </div>
          <div className="flex justify-between text-base border-t border-zinc-200 pt-3">
            <span className="font-black text-zinc-900">Total</span>
            <span className="font-black text-emerald-800 text-lg">{formatarCentavos(pedido.totalCentavos || 0)}</span>
          </div>
        </div>

        {/* Dados do pedido */}
        <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-6 space-y-2 text-sm">
          <h2 className="text-sm font-black uppercase tracking-wider text-zinc-700 mb-3">Seus dados</h2>
          <p><span className="text-zinc-400">Nome:</span> <strong>{pedido.comprador?.nome}</strong></p>
          <p><span className="text-zinc-400">WhatsApp:</span> <strong>{pedido.comprador?.telefone}</strong></p>
          <p><span className="text-zinc-400">E-mail:</span> <strong>{pedido.comprador?.email}</strong></p>
          {pedido.entrega === 'ENTREGA' && pedido.endereco && (
            <p>
              <span className="text-zinc-400">Entrega:</span>{' '}
              <strong>
                {pedido.endereco.logradouro}, {pedido.endereco.numero}
                {pedido.endereco.complemento ? ` - ${pedido.endereco.complemento}` : ''} · {pedido.endereco.bairro} ·{' '}
                {pedido.endereco.cidade}/{pedido.endereco.uf} · CEP {pedido.endereco.cep}
              </strong>
            </p>
          )}
          {pedido.entrega === 'RETIRADA' && (
            <p><span className="text-zinc-400">Retirada:</span> <strong>Pátio Ark Eucalipto — Vitória da Conquista (BA)</strong></p>
          )}
          {pedido.observacoes && (
            <p><span className="text-zinc-400">Observações:</span> {pedido.observacoes}</p>
          )}
        </div>

        <p className="text-xs text-zinc-400 leading-relaxed text-center">
          Dúvidas sobre o pedido?{' '}
          <a
            href={`https://wa.me/5577998060448?text=${encodeURIComponent(`Olá! Preciso de ajuda com o pedido ${pedido.numero}.`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 text-emerald-700"
          >
            Chama no WhatsApp (77) 99806-0448
          </a>
          . Veja também a{' '}
          <Link href="/politica-de-devolucao" className="underline underline-offset-2 text-emerald-700">
            Política de Devolução e Troca
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
