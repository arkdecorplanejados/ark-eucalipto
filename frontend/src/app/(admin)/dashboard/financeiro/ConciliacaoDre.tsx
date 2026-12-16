'use client';

// ============================================================
// 🧾 F1 + F3 — Conciliação Pix e DRE simples do mês
// (Pacote Admin 9)
//
// F3 DRE: receita de pedidos pagos do mês − despesas lançadas
// do mês (competência) = resultado. NÃO entra custo da madeira
// (depende do lançamento de custo, ideia C3) nem taxa de Pix
// no resultado — a taxa aparece separada na conciliação.
// F1 Conciliação: cada pagamento confirmado do mês com valor,
// taxa e líquido gravados no pedido (pagamento.conciliacao).
// Pedido antigo, sem esse registro, mostra "não registrada".
//
// Somente leitura: busca /api/pedidos (admin) e recebe as
// despesas já carregadas pela tela do financeiro.
// ============================================================

import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/services/api';

const STATUS_PAGO = ['PAGAMENTO_CONFIRMADO', 'EM_PREPARO', 'PRONTO_RETIRADA', 'EM_ENTREGA', 'ENTREGUE'];

interface DespesaResumo {
  id: string;
  description: string;
  value: number;
  categoryId: string;
  dueDate: string;
}

interface Props {
  /** Mês de referência "YYYY-MM", o mesmo filtro da tela. */
  mesFiltro: string;
  despesas: DespesaResumo[];
  nomeCategoria: (despesa: DespesaResumo) => string;
}

const moeda = (centavos: number | null | undefined): string =>
  centavos === null || centavos === undefined
    ? 'não registrada'
    : (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const moedaReais = (valor: number): string =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function mesDaData(iso: unknown): string | null {
  if (!iso) return null;
  const d = new Date(String(iso));
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const ROTULO_PROVEDOR: Record<string, string> = {
  mercado_pago: 'Mercado Pago',
  c6: 'C6 Bank',
  manual: 'Manual (painel)',
};

export default function ConciliacaoDre({ mesFiltro, despesas, nomeCategoria }: Props) {
  const [pedidos, setPedidos] = useState<any[]>([]);
  const [erro, setErro] = useState(false);
  const [abrirReceita, setAbrirReceita] = useState(false);
  const [abrirDespesas, setAbrirDespesas] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const res = await apiFetch('/api/pedidos');
        if (!res.ok) throw new Error('pedidos');
        const dados = await res.json();
        if (vivo) setPedidos(Array.isArray(dados) ? dados : []);
      } catch {
        if (vivo) setErro(true);
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  const pagosDoMes = useMemo(
    () =>
      pedidos
        .filter((p) => STATUS_PAGO.includes(p.status))
        .filter((p) => mesDaData(p.pagoEm || p.criadoEm) === mesFiltro)
        .sort((a, b) => String(b.pagoEm || b.criadoEm).localeCompare(String(a.pagoEm || a.criadoEm))),
    [pedidos, mesFiltro]
  );

  const receitaCentavos = pagosDoMes.reduce((s, p) => s + (Number(p.totalCentavos) || 0), 0);
  const despesasReais = despesas.reduce((s, d) => s + (Number(d.value) || 0), 0);
  const resultadoReais = receitaCentavos / 100 - despesasReais;

  const comTaxa = pagosDoMes.filter((p) => p.pagamento?.conciliacao?.taxaCentavos != null);
  const totalTaxasCentavos = comTaxa.reduce(
    (s, p) => s + (Number(p.pagamento.conciliacao.taxaCentavos) || 0),
    0
  );
  const totalLiquidoCentavos = pagosDoMes.reduce((s, p) => {
    const l = p.pagamento?.conciliacao?.liquidoCentavos;
    return l != null ? s + Number(l) : s;
  }, 0);
  const semRegistro = pagosDoMes.length - comTaxa.length;

  return (
    <div className="space-y-6">
      {/* ---------- F3: DRE simples do mês ---------- */}
      <div className="bg-white border border-zinc-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-6 border-b border-zinc-100">
          <h3 className="text-lg font-serif font-bold text-zinc-900">DRE simples do mês</h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Entra: receita dos pedidos pagos (produtos + frete) e despesas lançadas no mês de
            competência. Não entra: custo da madeira (ainda sem lançamento de custo) e taxa do Pix
            (mostrada na conciliação abaixo).
          </p>
        </div>
        {erro ? (
          <p className="p-6 text-xs font-medium text-zinc-400">
            Não foi possível carregar os pedidos agora — o DRE volta quando o servidor responder.
          </p>
        ) : (
          <div className="divide-y divide-zinc-100 text-sm">
            <button
              type="button"
              onClick={() => setAbrirReceita((v) => !v)}
              className="w-full flex items-center justify-between px-6 py-4 hover:bg-zinc-50/50 text-left"
            >
              <span className="font-medium text-zinc-900">
                Receita de pedidos pagos ({pagosDoMes.length}) {abrirReceita ? '▾' : '▸'}
              </span>
              <span className="font-bold font-mono text-emerald-800">{moeda(receitaCentavos)}</span>
            </button>
            {abrirReceita &&
              (pagosDoMes.length === 0 ? (
                <p className="px-6 py-3 text-xs text-zinc-400">Nenhum pedido pago neste mês.</p>
              ) : (
                pagosDoMes.map((p) => (
                  <div key={p.id} className="flex items-center justify-between px-6 py-2.5 text-xs">
                    <span className="text-zinc-500">
                      {p.numero} · {p.comprador?.nome || 'Cliente'}
                    </span>
                    <span className="font-mono font-semibold text-zinc-800">{moeda(p.totalCentavos)}</span>
                  </div>
                ))
              ))}
            <button
              type="button"
              onClick={() => setAbrirDespesas((v) => !v)}
              className="w-full flex items-center justify-between px-6 py-4 hover:bg-zinc-50/50 text-left"
            >
              <span className="font-medium text-zinc-900">
                Despesas lançadas ({despesas.length}) {abrirDespesas ? '▾' : '▸'}
              </span>
              <span className="font-bold font-mono text-rose-700">− {moedaReais(despesasReais)}</span>
            </button>
            {abrirDespesas &&
              (despesas.length === 0 ? (
                <p className="px-6 py-3 text-xs text-zinc-400">Nenhuma despesa lançada neste mês.</p>
              ) : (
                despesas.map((d) => (
                  <div key={d.id} className="flex items-center justify-between px-6 py-2.5 text-xs">
                    <span className="text-zinc-500">
                      {d.description} · {nomeCategoria(d)}
                    </span>
                    <span className="font-mono font-semibold text-zinc-800">{moedaReais(Number(d.value) || 0)}</span>
                  </div>
                ))
              ))}
            <div className="flex items-center justify-between px-6 py-4 bg-zinc-50">
              <span className="font-bold text-zinc-900">Resultado do mês (sem custo da madeira)</span>
              <span
                className={`font-bold font-mono text-base ${resultadoReais >= 0 ? 'text-emerald-800' : 'text-rose-700'}`}
              >
                {moedaReais(resultadoReais)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ---------- F1: Conciliação Pix ---------- */}
      <div className="bg-white border border-zinc-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-6 border-b border-zinc-100">
          <h3 className="text-lg font-serif font-bold text-zinc-900">Conciliação Pix do mês</h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Valor, taxa do provedor e líquido de cada pagamento confirmado. Pagamentos anteriores a
            este registro mostram “não registrada” — sem número inventado.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-zinc-50 text-zinc-400 text-[10px] font-bold uppercase tracking-wider border-b border-zinc-100">
                <th className="py-3.5 px-6">Pedido</th>
                <th className="py-3.5 px-6">Provedor</th>
                <th className="py-3.5 px-6 text-right">Valor</th>
                <th className="py-3.5 px-6 text-right">Taxa</th>
                <th className="py-3.5 px-6 text-right">Líquido</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-sm">
              {pagosDoMes.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-zinc-400 text-xs font-medium">
                    Nenhum pagamento confirmado neste mês.
                  </td>
                </tr>
              ) : (
                pagosDoMes.map((p) => {
                  const c = p.pagamento?.conciliacao;
                  return (
                    <tr key={p.id} className="hover:bg-zinc-50/50">
                      <td className="py-3.5 px-6 font-medium text-zinc-900">{p.numero}</td>
                      <td className="py-3.5 px-6 text-zinc-500">
                        {c ? ROTULO_PROVEDOR[c.provedor] || c.provedor : p.pagamento?.provedor ? ROTULO_PROVEDOR[p.pagamento.provedor] || p.pagamento.provedor : 'não registrado'}
                      </td>
                      <td className="py-3.5 px-6 text-right font-mono font-semibold text-zinc-900">
                        {moeda(c?.valorCentavos ?? p.totalCentavos)}
                      </td>
                      <td className="py-3.5 px-6 text-right font-mono text-rose-700">
                        {c?.taxaCentavos != null ? `− ${moeda(c.taxaCentavos)}` : 'não registrada'}
                      </td>
                      <td className="py-3.5 px-6 text-right font-mono font-semibold text-emerald-800">
                        {moeda(c?.liquidoCentavos)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {pagosDoMes.length > 0 && (
              <tfoot>
                <tr className="bg-zinc-50 text-sm font-bold">
                  <td className="py-3.5 px-6 text-zinc-900" colSpan={2}>
                    Totais do mês
                    {semRegistro > 0 && (
                      <span className="block text-[11px] font-medium text-zinc-400">
                        {semRegistro} pagamento(s) sem taxa registrada — fora do total de taxas
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-6 text-right font-mono">{moeda(receitaCentavos)}</td>
                  <td className="py-3.5 px-6 text-right font-mono text-rose-700">
                    {comTaxa.length > 0 ? `− ${moeda(totalTaxasCentavos)}` : 'não registrada'}
                  </td>
                  <td className="py-3.5 px-6 text-right font-mono text-emerald-800">
                    {comTaxa.length > 0 ? moeda(totalLiquidoCentavos) : 'não registrado'}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
