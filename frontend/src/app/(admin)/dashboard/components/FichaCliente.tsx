'use client';

// ============================================================
// 👤 Ficha do cliente (Pacote Admin 6 — E1)
// ============================================================
// Botão + modal reutilizável (Pedidos e Leads): junta, pelo
// telefone, leads/simulações, cotações de frete e pedidos do
// cliente, com total comprado e última compra. Os dados vêm de
// GET /api/clientes/:telefone (somente admin, somente leitura).

import { useEffect, useState } from 'react';
import { X, UserRound, MessageCircle } from 'lucide-react';
import { apiFetch } from '@/services/api';

function formatarReais(centavos: number): string {
  return ((centavos || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isFinite(d.getTime())
    ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '—';
}

function formatarTelefone(digitos: string): string {
  if (digitos.length === 11) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
  if (digitos.length === 10) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  return digitos;
}

const STATUS_PEDIDO: Record<string, string> = {
  AGUARDANDO_PAGAMENTO: 'Aguardando pagamento',
  PAGAMENTO_CONFIRMADO: 'Pagamento confirmado',
  EM_PREPARO: 'Em preparo',
  PRONTO_RETIRADA: 'Pronto para retirada',
  EM_ENTREGA: 'A caminho',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
};

export default function FichaClienteBotao({
  telefone,
  nome,
  className,
}: {
  telefone?: string | null;
  nome?: string | null;
  className?: string;
}) {
  const [aberta, setAberta] = useState(false);
  const digitos = String(telefone || '').replace(/\D/g, '');
  const nacional =
    (digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')
      ? digitos.slice(2)
      : digitos;
  if (nacional.length !== 10 && nacional.length !== 11) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setAberta(true)}
        title="Ver tudo deste cliente: simulações, cotações e pedidos"
        className={
          className ||
          'inline-flex items-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold px-4 py-2.5 rounded-xl transition-all'
        }
      >
        <UserRound className="w-3.5 h-3.5" /> Ficha do cliente
      </button>
      {aberta && (
        <FichaClienteModal telefone={nacional} nomeInicial={nome || null} onClose={() => setAberta(false)} />
      )}
    </>
  );
}

function FichaClienteModal({
  telefone,
  nomeInicial,
  onClose,
}: {
  telefone: string;
  nomeInicial: string | null;
  onClose: () => void;
}) {
  const [ficha, setFicha] = useState<any>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    apiFetch(`/api/clientes/${telefone}`)
      .then(async (res) => {
        const dados = await res.json().catch(() => null);
        if (!res.ok) throw new Error(dados?.error || 'Não foi possível carregar a ficha.');
        return dados;
      })
      .then((dados) => { if (vivo) setFicha(dados); })
      .catch((e) => { if (vivo) setErro(e?.message || 'Não foi possível carregar a ficha.'); });
    return () => { vivo = false; };
  }, [telefone]);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [onClose]);

  const resumo = ficha?.resumo;

  return (
    <div
      className="fixed inset-0 z-[70] bg-zinc-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ficha do cliente"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white border-b border-zinc-100 px-5 py-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-700">Ficha do cliente</p>
            <h3 className="font-serif font-black text-lg text-zinc-900 truncate">
              {ficha?.nome || nomeInicial || 'Cliente'}
            </h3>
            <p className="text-xs text-zinc-500">
              {formatarTelefone(telefone)}
              {ficha?.email ? ` · ${ficha.email}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={`https://wa.me/55${telefone}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-3 py-2 rounded-xl transition-all"
            >
              <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar ficha do cliente"
              className="p-2 rounded-xl border border-zinc-200 text-zinc-500 hover:bg-zinc-100 transition-all"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-5 py-4 space-y-5 text-sm">
          {erro && (
            <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-100 rounded-xl px-3 py-2.5">{erro}</p>
          )}
          {!ficha && !erro && (
            <p className="text-xs text-zinc-400 animate-pulse py-8 text-center">Juntando simulações, cotações e pedidos…</p>
          )}

          {ficha && resumo && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-3">
                  <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">Total comprado</p>
                  <p className="font-serif font-black text-emerald-900">{formatarReais(resumo.totalCompradoCentavos)}</p>
                </div>
                <div className="bg-zinc-50 border border-zinc-100 rounded-2xl p-3">
                  <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Pedidos pagos</p>
                  <p className="font-serif font-black text-zinc-900">{resumo.pedidosPagos} de {resumo.pedidos}</p>
                </div>
                <div className="bg-zinc-50 border border-zinc-100 rounded-2xl p-3">
                  <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Última compra</p>
                  <p className="font-serif font-black text-zinc-900">{formatarData(resumo.ultimaCompraEm)}</p>
                </div>
                <div className="bg-zinc-50 border border-zinc-100 rounded-2xl p-3">
                  <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Cotações · Leads</p>
                  <p className="font-serif font-black text-zinc-900">{resumo.cotacoes} · {resumo.leads}</p>
                </div>
              </div>

              <Secao titulo="Pedidos">
                {ficha.pedidos.length === 0 ? (
                  <Vazio texto="Nenhum pedido com este telefone." />
                ) : (
                  ficha.pedidos.map((p: any) => (
                    <div key={p.id} className="border border-zinc-100 rounded-2xl px-3.5 py-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-zinc-900">{p.numero || p.id}</span>
                        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
                          {STATUS_PEDIDO[p.status] || p.status || '—'} · {formatarData(p.criadoEm)}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500">
                        {p.entrega === 'RETIRADA' ? 'Retirada no pátio' : 'Entrega'}
                        {p.itens?.length
                          ? ` · ${p.itens.map((i: any) => `${i.quantidade}× ${i.nome || 'item'}`).join(', ')}`
                          : ''}
                      </p>
                      <p className="text-xs font-bold text-zinc-800">{formatarReais(p.totalCentavos)}</p>
                    </div>
                  ))
                )}
              </Secao>

              <Secao titulo="Cotações de frete">
                {ficha.cotacoes.length === 0 ? (
                  <Vazio texto="Nenhuma cotação de frete com este telefone." />
                ) : (
                  ficha.cotacoes.map((c: any) => (
                    <div key={c.codigo} className="border border-zinc-100 rounded-2xl px-3.5 py-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-zinc-900">{c.codigo}</span>
                        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
                          {c.status || '—'} · {formatarData(c.criadoEm)}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500">
                        {c.destino ? `Destino: ${c.destino} · ` : ''}
                        Frete: <span className="font-bold text-zinc-800">{formatarReais(c.valorCentavos)}</span>
                        {c.expiraEm ? ` · válido até ${formatarData(c.expiraEm)}` : ''}
                      </p>
                      {c.itensResumo && <p className="text-xs text-zinc-500">{c.itensResumo}</p>}
                    </div>
                  ))
                )}
              </Secao>

              <Secao titulo="Simulações e leads">
                {ficha.leads.length === 0 ? (
                  <Vazio texto="Nenhuma simulação ou lead com este telefone." />
                ) : (
                  ficha.leads.map((l: any) => (
                    <div key={l.id} className="border border-zinc-100 rounded-2xl px-3.5 py-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-zinc-900">{l.nome || 'Lead do site'}</span>
                        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
                          {l.status || '—'} · {formatarData(l.criadoEm)}
                        </span>
                      </div>
                      {(l.localidade || l.segmento) && (
                        <p className="text-xs text-zinc-500">{[l.segmento, l.localidade].filter(Boolean).join(' · ')}</p>
                      )}
                      {l.simulacao && <p className="text-xs text-zinc-600 whitespace-pre-line">{l.simulacao}</p>}
                    </div>
                  ))
                )}
              </Secao>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h4 className="text-[10px] font-black uppercase tracking-widest text-zinc-400">{titulo}</h4>
      {children}
    </section>
  );
}

function Vazio({ texto }: { texto: string }) {
  return <p className="text-xs text-zinc-400 italic border border-dashed border-zinc-200 rounded-2xl px-3.5 py-3">{texto}</p>;
}
