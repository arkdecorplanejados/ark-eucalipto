'use client';

// ============================================================
// 🛒 SELEÇÃO DE PRODUTO(S) — modal no padrão SG (Etapa 6)
// ------------------------------------------------------------
// O dono pediu igual ao SG: nada de catálogo visível na tela;
// clica em selecionar, abre o modal em tela cheia com busca,
// tabela com checkbox múltiplo e barra inferior com contador
// + FECHAR/ADICIONAR. Adaptado à nossa escala (6 produtos do
// catálogo + item livre): sem GTIN/referência/RTC.
// Reutilizável: editor de orçamentos e edição de itens da NF-e.
// Etapa 16 — camada: z-[80], acima do modal da NF-e (z-50) e
// da gaveta de etapas (z-50), para abrir POR CIMA quando é
// chamado de dentro do modal de cadastro/edição da nota.
// Antes era z-50 igual ao modal da NF, que vem depois no DOM
// e cobria a seleção — parecia que o clique não fazia nada.
// ============================================================

import { useEffect, useMemo, useState } from 'react';
import { Check, Package, Plus, Search, X } from 'lucide-react';

export interface ProdutoSelecionavel {
  id: string;
  titulo: string;
  precoCentavos: number | null;
  estoqueAtual?: number | null; // null/undefined = sem cadastro de estoque
  situacao?: string; // ex.: Ativo, Sem preço
}

interface Props {
  aberto: boolean;
  produtos: ProdutoSelecionavel[];
  aoFechar: () => void;
  aoAdicionar: (selecionados: ProdutoSelecionavel[]) => void;
  // Item livre (esticador, arame...): botão dentro do modal.
  aoAdicionarLivre?: () => void;
}

function formatarReais(centavos: number): string {
  return (Number(centavos || 0) / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export default function SelecaoProdutoModal({
  aberto,
  produtos,
  aoFechar,
  aoAdicionar,
  aoAdicionarLivre,
}: Props) {
  const [busca, setBusca] = useState('');
  const [marcados, setMarcados] = useState<Set<string>>(new Set());

  // Cada abertura começa limpa, como no SG.
  useEffect(() => {
    if (aberto) {
      setBusca('');
      setMarcados(new Set());
    }
  }, [aberto]);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return produtos;
    return produtos.filter((p) =>
      `${p.id} ${p.titulo}`.toLowerCase().includes(termo)
    );
  }, [produtos, busca]);

  if (!aberto) return null;

  const alternar = (id: string) =>
    setMarcados((atuais) => {
      const proximo = new Set(atuais);
      if (proximo.has(id)) proximo.delete(id);
      else proximo.add(id);
      return proximo;
    });

  const confirmar = () => {
    const selecionados = produtos.filter((p) => marcados.has(p.id));
    if (selecionados.length === 0) return;
    aoAdicionar(selecionados);
    aoFechar();
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-zinc-950/60 flex flex-col p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Seleção de produto(s)"
    >
      <div className="bg-white rounded-2xl w-full max-w-4xl mx-auto shadow-xl flex flex-col min-h-0 flex-1">
        {/* Cabeçalho */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-zinc-100">
          <Package className="w-5 h-5 text-emerald-700" />
          <h3 className="font-serif font-black text-lg text-emerald-950 flex-1">
            Seleção de produto(s)
          </h3>
          <button
            type="button"
            aria-label="Fechar seleção de produtos"
            onClick={aoFechar}
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl border border-zinc-200 hover:bg-zinc-100 text-zinc-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Busca */}
        <div className="px-5 py-3 border-b border-zinc-100">
          <label className="relative block">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              autoFocus
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Pesquisar registro (nome ou código do produto)"
              className="w-full min-h-11 rounded-xl border border-zinc-200 pl-9 pr-3 text-base sm:text-sm font-medium text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
            />
          </label>
        </div>

        {/* Tabela */}
        <div className="flex-1 overflow-y-auto min-h-0">
          {filtrados.length === 0 ? (
            <p className="text-sm text-zinc-500 text-center py-10">
              Nenhum produto encontrado para “{busca}”.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white">
                <tr className="text-left text-[11px] font-black uppercase tracking-wider text-zinc-500 border-b border-zinc-200">
                  <th className="py-2.5 pl-5 pr-2 w-10">
                    <span className="sr-only">Selecionar</span>
                  </th>
                  <th className="py-2.5 pr-2">Produto</th>
                  <th className="py-2.5 pr-2 text-right">Preço de venda</th>
                  <th className="py-2.5 pr-2 text-right hidden sm:table-cell">Estoque</th>
                  <th className="py-2.5 pr-5 hidden md:table-cell">Situação</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((produto) => {
                  const marcado = marcados.has(produto.id);
                  return (
                    <tr
                      key={produto.id}
                      onClick={() => alternar(produto.id)}
                      className={`border-b border-zinc-100 cursor-pointer transition-colors ${
                        marcado ? 'bg-emerald-50' : 'hover:bg-zinc-50'
                      }`}
                    >
                      <td className="py-3 pl-5 pr-2">
                        <span
                          className={`w-6 h-6 rounded-lg border flex items-center justify-center ${
                            marcado
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'border-zinc-300 bg-white text-transparent'
                          }`}
                          aria-hidden="true"
                        >
                          <Check className="w-4 h-4" />
                        </span>
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={marcado}
                          onChange={() => alternar(produto.id)}
                          aria-label={`Selecionar ${produto.titulo}`}
                        />
                      </td>
                      <td className="py-3 pr-2">
                        <span className="font-bold text-zinc-900">{produto.titulo}</span>
                        <span className="block text-[11px] font-medium text-zinc-400">
                          Código {produto.id}
                        </span>
                      </td>
                      <td className="py-3 pr-2 text-right font-bold text-zinc-800 whitespace-nowrap">
                        {produto.precoCentavos !== null && produto.precoCentavos !== undefined
                          ? formatarReais(produto.precoCentavos)
                          : 'sem preço'}
                      </td>
                      <td className="py-3 pr-2 text-right text-zinc-600 hidden sm:table-cell">
                        {produto.estoqueAtual === null || produto.estoqueAtual === undefined
                          ? '—'
                          : produto.estoqueAtual.toLocaleString('pt-BR')}
                      </td>
                      <td className="py-3 pr-5 hidden md:table-cell">
                        <span className="text-[11px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
                          {produto.situacao || 'Ativo'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Barra inferior — contador + ações, padrão SG */}
        <div className="flex flex-wrap items-center gap-2 px-5 py-3.5 border-t border-zinc-100 bg-zinc-50 rounded-b-2xl">
          <p className="text-sm font-bold text-zinc-700 flex-1 min-w-40">
            {marcados.size} registro(s) selecionado(s)
          </p>
          {aoAdicionarLivre && (
            <button
              type="button"
              onClick={() => {
                aoAdicionarLivre();
                aoFechar();
              }}
              className="min-h-11 inline-flex items-center justify-center gap-1.5 bg-white border border-emerald-200 hover:bg-emerald-50 text-emerald-800 text-xs font-bold px-4 rounded-xl transition-all"
            >
              <Plus className="w-4 h-4" /> Item livre
            </button>
          )}
          <button
            type="button"
            onClick={aoFechar}
            className="min-h-11 inline-flex items-center justify-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-black uppercase tracking-wider px-4 rounded-xl transition-all"
          >
            Fechar
          </button>
          <button
            type="button"
            onClick={confirmar}
            disabled={marcados.size === 0}
            className="min-h-11 inline-flex items-center justify-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider px-5 rounded-xl transition-all shadow-sm"
          >
            <Check className="w-4 h-4" /> Adicionar
          </button>
        </div>
      </div>
    </div>
  );
}
