'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Plus, Minus, Loader2, RefreshCw, Package } from 'lucide-react';
import { apiFetch } from '@/services/api';

export type TipoMovimentacao = 'ENTRADA' | 'SAIDA' | 'AJUSTE';

export interface ResumoEstoque {
  produtoId: string;
  titulo: string;
  categoria: string;
  preco: string;
  visivel: boolean;
  estoqueAtual: number | null;
  estoqueMinimo: number;
  abaixoDoMinimo: boolean;
  temMovimentacao: boolean;
}

export interface AbrirFormulario {
  produtoId: string;
  tipo: 'ENTRADA' | 'SAIDA';
}

export interface Movimentacao {
  id: string;
  produtoId: string;
  produtoTitulo: string;
  tipo: TipoMovimentacao;
  quantidade: number;
  delta: number;
  saldoApos: number;
  motivo: string;
  observacao?: string;
  origem: 'MANUAL' | 'VENDA_SITE' | 'ESTORNO';
  pedidoId?: string;
  pedidoNumero?: string;
  data: string | null;
  criadoEm: string | null;
}

// Listas fixas — idênticas às do backend (lib/estoque.ts). O servidor
// valida o motivo contra elas; o select só oferece motivos válidos.
const MOTIVOS_ENTRADA = ['Chegada de carga', 'Estoque inicial', 'Devolução de cliente', 'Ajuste de contagem', 'Outro'];
const MOTIVOS_SAIDA = ['Venda no balcão / WhatsApp', 'Perda / quebra', 'Uso próprio / obra', 'Ajuste de contagem', 'Outro'];
const MOTIVOS_AJUSTE = ['Ajuste de contagem'];

function motivosDoTipo(tipo: TipoMovimentacao): string[] {
  if (tipo === 'ENTRADA') return MOTIVOS_ENTRADA;
  if (tipo === 'SAIDA') return MOTIVOS_SAIDA;
  return MOTIVOS_AJUSTE;
}

function dataLocal(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function hojeLocal(): string {
  return dataLocal(new Date());
}

function amanhaLocal(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return dataLocal(d);
}

function formatarData(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  // Partes UTC: a data de negócio é gravada à meia-noite UTC, então
  // as partes UTC reproduzem o dia escolhido no formulário.
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}

interface EstoqueProps {
  resumo: ResumoEstoque[] | null;
  erroResumo: string | null;
  aoAtualizar: () => Promise<void>;
  abrirPara: AbrirFormulario | null;
  aoAbrirConsumido: () => void;
}

export default function Estoque({ resumo, erroResumo, aoAtualizar, abrirPara, aoAbrirConsumido }: EstoqueProps) {
  const formRef = useRef<HTMLDivElement>(null);

  // --- Formulário "Nova movimentação" ---
  const [produtoId, setProdutoId] = useState('');
  const [tipo, setTipo] = useState<TipoMovimentacao>('ENTRADA');
  const [quantidade, setQuantidade] = useState('');
  const [data, setData] = useState(hojeLocal());
  const [motivo, setMotivo] = useState('Chegada de carga');
  const [observacao, setObservacao] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);

  // --- Histórico ---
  const [filtroProduto, setFiltroProduto] = useState('todos');
  const [filtroTipo, setFiltroTipo] = useState('todos');
  const [limite, setLimite] = useState(50);
  const [movimentacoes, setMovimentacoes] = useState<Movimentacao[]>([]);
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);
  const [erroHistorico, setErroHistorico] = useState<string | null>(null);

  // --- Mínimo por produto (valor digitado, por produtoId) ---
  const [minimoEditando, setMinimoEditando] = useState<Record<string, string>>({});
  const [salvandoMinimo, setSalvandoMinimo] = useState<string | null>(null);
  const [erroMinimo, setErroMinimo] = useState<string | null>(null);

  const produtoSelecionado = (resumo || []).find((r) => r.produtoId === produtoId) || null;
  const semCadastro = produtoSelecionado !== null && produtoSelecionado.estoqueAtual === null;

  const motivoPadrao = (t: TipoMovimentacao, pid: string): string => {
    if (t === 'ENTRADA') {
      const item = (resumo || []).find((r) => r.produtoId === pid);
      return item && item.estoqueAtual === null ? 'Estoque inicial' : 'Chegada de carga';
    }
    return motivosDoTipo(t)[0];
  };

  const carregarHistorico = useCallback(async () => {
    setCarregandoHistorico(true);
    setErroHistorico(null);
    try {
      const params = new URLSearchParams({ limite: String(limite) });
      if (filtroProduto !== 'todos') params.set('produtoId', filtroProduto);
      const res = await apiFetch(`/api/estoque/movimentacoes?${params.toString()}`);
      if (!res.ok) {
        const corpo = await res.json().catch(() => null);
        throw new Error(corpo?.error || 'Falha ao carregar o histórico.');
      }
      const dados = await res.json();
      setMovimentacoes(Array.isArray(dados) ? dados : []);
    } catch (e: any) {
      console.error('Erro ao carregar histórico de estoque:', e);
      setErroHistorico(e?.message || 'Não foi possível carregar o histórico.');
    } finally {
      setCarregandoHistorico(false);
    }
  }, [filtroProduto, limite]);

  useEffect(() => {
    carregarHistorico();
  }, [carregarHistorico]);

  // Abrir o formulário a pedido do cartão do produto (botões
  // "Cadastrar estoque", "+ Entrada" e "− Saída" em Produtos.tsx).
  useEffect(() => {
    if (!abrirPara) return;
    setProdutoId(abrirPara.produtoId);
    setTipo(abrirPara.tipo);
    setMotivo(motivoPadrao(abrirPara.tipo, abrirPara.produtoId));
    setErro(null);
    setSucesso(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    aoAbrirConsumido();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirPara]);

  // Produto padrão do formulário: o primeiro da lista, quando o resumo chega.
  useEffect(() => {
    if (!resumo || resumo.length === 0) return;
    if (!produtoId) {
      const primeiro = resumo[0];
      setProdutoId(primeiro.produtoId);
      setMotivo(motivoPadrao('ENTRADA', primeiro.produtoId));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumo]);

  const handleTrocarProduto = (pid: string) => {
    setProdutoId(pid);
    if (tipo === 'ENTRADA') setMotivo(motivoPadrao('ENTRADA', pid));
    setErro(null);
    setSucesso(null);
  };

  const handleTrocarTipo = (t: TipoMovimentacao) => {
    setTipo(t);
    setMotivo(motivoPadrao(t, produtoId));
    setErro(null);
    setSucesso(null);
  };

  const handleSalvarMovimentacao = async () => {
    if (!produtoId) { setErro('Escolha o produto.'); return; }
    const qtd = Number(quantidade);
    if (!Number.isInteger(qtd)) { setErro('A quantidade deve ser um número inteiro.'); return; }
    if (tipo === 'AJUSTE') {
      if (qtd === 0 || qtd < -9999 || qtd > 9999) { setErro('O ajuste deve ser um número inteiro entre -9999 e 9999, diferente de zero.'); return; }
    } else if (qtd < 1 || qtd > 9999) {
      setErro('A quantidade deve ser um número inteiro entre 1 e 9999.'); return;
    }
    if (!motivosDoTipo(tipo).includes(motivo)) { setErro('Escolha um motivo válido para este tipo.'); return; }
    if (observacao.trim().length > 200) { setErro('A observação deve ter no máximo 200 caracteres.'); return; }
    if (!data) { setErro('Informe a data da movimentação.'); return; }
    setSalvando(true);
    setErro(null);
    setSucesso(null);
    try {
      const res = await apiFetch('/api/estoque/movimentacoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ produtoId, tipo, quantidade: qtd, motivo, observacao: observacao.trim() || undefined, data }),
      });
      const corpo = await res.json().catch(() => null);
      if (!res.ok) throw new Error(corpo?.error || 'Falha ao registrar a movimentação.');
      const saldo = corpo?.saldoApos;
      setSucesso(`Movimentação registrada. Saldo atual: ${typeof saldo === 'number' ? `${saldo} un.` : 'atualizado'}.`);
      setQuantidade('');
      setObservacao('');
      setTipo('ENTRADA');
      // O produto agora tem movimentação — o próximo motivo padrão
      // de entrada é "Chegada de carga", não mais "Estoque inicial".
      setMotivo('Chegada de carga');
      setData(hojeLocal());
      await aoAtualizar();
      await carregarHistorico();
    } catch (e: any) {
      setErro(e?.message || 'Falha ao registrar a movimentação.');
    } finally {
      setSalvando(false);
    }
  };

  const handleSalvarMinimo = async (pid: string) => {
    const texto = (minimoEditando[pid] ?? '').trim();
    const valor = Number(texto);
    if (texto === '' || !Number.isInteger(valor) || valor < 0 || valor > 99999) {
      setErroMinimo('O mínimo deve ser um número inteiro entre 0 e 99999.');
      return;
    }
    setSalvandoMinimo(pid);
    setErroMinimo(null);
    try {
      const res = await apiFetch(`/api/estoque/produtos/${pid}/minimo`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estoqueMinimo: valor }),
      });
      const corpo = await res.json().catch(() => null);
      if (!res.ok) throw new Error(corpo?.error || 'Falha ao salvar o mínimo.');
      setMinimoEditando((prev) => {
        const copia = { ...prev };
        delete copia[pid];
        return copia;
      });
      await aoAtualizar();
    } catch (e: any) {
      setErroMinimo(e?.message || 'Falha ao salvar o mínimo.');
    } finally {
      setSalvandoMinimo(null);
    }
  };

  const totalUnidades = (resumo || []).reduce((s, r) => s + (r.estoqueAtual ?? 0), 0);
  const abaixoDoMinimo = (resumo || []).filter((r) => r.abaixoDoMinimo).length;
  const semCadastroCount = (resumo || []).filter((r) => r.estoqueAtual === null).length;
  const historicoFiltrado = movimentacoes.filter((m) => filtroTipo === 'todos' || m.tipo === filtroTipo);

  return (
    <div className="space-y-6">
      {/* RESUMO DO ESTOQUE */}
      <div className="border border-zinc-200 rounded-2xl p-5 space-y-4 bg-zinc-50">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-black uppercase text-zinc-700 tracking-wide flex items-center gap-1.5">
            <Package className="w-4 h-4 text-emerald-700" /> Estoque do Pátio
          </h4>
          <button
            type="button"
            onClick={() => aoAtualizar()}
            className="text-[10px] bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 font-bold uppercase tracking-wider px-2.5 py-1.5 rounded-lg flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" /> Atualizar
          </button>
        </div>

        {resumo === null ? (
          <p className="text-xs text-zinc-500 font-medium">
            {erroResumo || 'Carregando estoque...'}
            {erroResumo && (
              <button type="button" onClick={() => aoAtualizar()} className="ml-2 text-emerald-700 underline">Tentar novamente</button>
            )}
          </p>
        ) : (
          <>
            <p className="text-xs text-zinc-600">
              <span className="font-black text-zinc-800">{totalUnidades} unidades no pátio</span>
              {' · '}{abaixoDoMinimo} {abaixoDoMinimo === 1 ? 'produto abaixo do mínimo' : 'produtos abaixo do mínimo'}
              {' · '}{semCadastroCount} sem estoque cadastrado
            </p>
            <div className="space-y-2">
              {resumo.map((item) => (
                <div key={item.produtoId} className="flex flex-wrap items-center gap-3 bg-white border border-zinc-200 rounded-xl px-3.5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-zinc-800 truncate">{item.titulo}</p>
                    <p className="text-[11px] text-zinc-500">
                      {item.estoqueAtual === null
                        ? 'Sem cadastro — use "Cadastrar estoque" no cartão do produto.'
                        : `${item.estoqueAtual} un. em estoque`}
                      {item.estoqueAtual !== null && item.estoqueAtual < 0 && ' — saldo negativo, conferir'}
                    </p>
                  </div>
                  {item.estoqueAtual !== null && item.estoqueAtual >= 0 && item.abaixoDoMinimo && (
                    <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded border bg-amber-100 text-amber-800 border-amber-200">Abaixo do mínimo</span>
                  )}
                  <label className="flex items-center gap-1.5 text-[10px] font-black uppercase text-zinc-400">
                    Mín.
                    <input
                      type="number"
                      min={0}
                      max={99999}
                      step={1}
                      value={minimoEditando[item.produtoId] ?? String(item.estoqueMinimo)}
                      onChange={(e) => setMinimoEditando((prev) => ({ ...prev, [item.produtoId]: e.target.value }))}
                      className="w-20 p-2 bg-white border border-zinc-200 rounded-lg text-xs font-bold text-zinc-700"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={salvandoMinimo === item.produtoId}
                    onClick={() => handleSalvarMinimo(item.produtoId)}
                    className="bg-zinc-900 text-white hover:bg-emerald-800 px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50"
                  >
                    {salvandoMinimo === item.produtoId ? 'Salvando...' : 'Salvar'}
                  </button>
                </div>
              ))}
            </div>
            {erroMinimo && <p className="text-xs font-bold text-rose-600">{erroMinimo}</p>}
          </>
        )}
      </div>

      {/* FORMULÁRIO "NOVA MOVIMENTAÇÃO" */}
      <div ref={formRef} className="border rounded-2xl p-5 space-y-4 bg-zinc-50 border-zinc-200">
        <h4 className="text-xs font-black uppercase text-zinc-700 tracking-wide flex items-center gap-1.5">
          {semCadastro ? (
            <>
              <Plus className="w-4 h-4 text-emerald-700" />
              <span>Cadastrar estoque inicial</span>
            </>
          ) : (
            <>
              <Plus className="w-4 h-4 text-emerald-700" />
              <span>Nova movimentação</span>
            </>
          )}
        </h4>
        {semCadastro && (
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Primeiro lançamento deste produto: entra como “Estoque inicial”. Nenhuma quantidade é pré-preenchida — é você quem informa quanto tem no pátio.
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Produto</label>
            <select
              value={produtoId}
              disabled={!resumo || resumo.length === 0}
              onChange={(e) => handleTrocarProduto(e.target.value)}
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-bold text-zinc-700 disabled:opacity-50"
            >
              {(resumo || []).map((r) => (
                <option key={r.produtoId} value={r.produtoId}>{r.titulo}</option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Tipo</label>
            <div className="flex gap-2">
              {(['ENTRADA', 'SAIDA', 'AJUSTE'] as TipoMovimentacao[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleTrocarTipo(t)}
                  className={`flex-1 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-colors border ${
                    tipo === t
                      ? t === 'ENTRADA'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : t === 'SAIDA'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-amber-500 text-white border-amber-500'
                      : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-300'
                  }`}
                >
                  {t === 'ENTRADA' ? '+ Entrada' : t === 'SAIDA' ? '− Saída' : '± Ajuste'}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-2 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Quantidade</label>
            <input
              type="number"
              step={1}
              min={tipo === 'AJUSTE' ? -9999 : 1}
              max={9999}
              placeholder={tipo === 'AJUSTE' ? 'Ex: -5 ou 10' : 'Ex: 100'}
              value={quantidade}
              onChange={(e) => setQuantidade(e.target.value)}
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-bold"
            />
            <p className="text-[10px] text-zinc-400 font-medium">
              {tipo === 'AJUSTE' ? 'Negativo tira, positivo põe.' : 'De 1 a 9999 unidades.'}
            </p>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Data</label>
            <input
              type="date"
              value={data}
              max={amanhaLocal()}
              onChange={(e) => setData(e.target.value)}
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-bold"
            />
            <p className="text-[10px] text-zinc-400 font-medium">Dia em que a carga chegou ou saiu.</p>
          </div>

          <div className="md:col-span-4 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Motivo</label>
            <select
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-bold text-zinc-700"
            >
              {motivosDoTipo(tipo).map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div className="md:col-span-8 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Observação (opcional)</label>
            <input
              type="text"
              maxLength={200}
              placeholder="Ex: caminhão do Seu Zé, cliente retirou 20"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-medium"
            />
          </div>
        </div>

        {erro && <p className="text-xs font-bold text-rose-600">{erro}</p>}
        {sucesso && <p className="text-xs font-bold text-emerald-700">{sucesso}</p>}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={handleSalvarMovimentacao}
            disabled={salvando || !resumo || resumo.length === 0}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-2 shadow-sm text-white disabled:opacity-50 bg-zinc-900 hover:bg-emerald-800"
          >
            {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {salvando ? 'Registrando...' : tipo === 'ENTRADA' ? 'Registrar entrada' : tipo === 'SAIDA' ? 'Registrar saída' : 'Registrar ajuste'}
          </button>
        </div>
      </div>

      {/* HISTÓRICO DE MOVIMENTAÇÕES */}
      <div className="space-y-3">
        <h4 className="text-xs font-black uppercase text-zinc-400 tracking-wider border-b pb-2 flex items-center gap-2">
          Histórico de movimentações
          {carregandoHistorico && <span className="text-amber-600 normal-case">Carregando...</span>}
        </h4>

        <div className="flex flex-wrap gap-2">
          <select
            value={filtroProduto}
            onChange={(e) => { setFiltroProduto(e.target.value); setLimite(50); }}
            className="p-2.5 bg-white border border-zinc-200 rounded-xl text-xs font-bold text-zinc-700"
          >
            <option value="todos">Todos os produtos</option>
            {(resumo || []).map((r) => (
              <option key={r.produtoId} value={r.produtoId}>{r.titulo}</option>
            ))}
          </select>
          <select
            value={filtroTipo}
            onChange={(e) => setFiltroTipo(e.target.value)}
            className="p-2.5 bg-white border border-zinc-200 rounded-xl text-xs font-bold text-zinc-700"
          >
            <option value="todos">Todos os tipos</option>
            <option value="ENTRADA">Entradas</option>
            <option value="SAIDA">Saídas</option>
            <option value="AJUSTE">Ajustes</option>
          </select>
          <button
            type="button"
            onClick={() => carregarHistorico()}
            className="text-[10px] bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 font-bold uppercase tracking-wider px-2.5 py-2 rounded-xl flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" /> Atualizar
          </button>
        </div>

        {erroHistorico && (
          <div className="text-center py-8 text-rose-600 text-xs font-medium border border-dashed border-rose-200 rounded-2xl bg-rose-50/50 space-y-3">
            <p>{erroHistorico}</p>
            <button type="button" onClick={() => carregarHistorico()} className="bg-zinc-900 text-white px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider hover:bg-emerald-800 transition-colors">
              Tentar novamente
            </button>
          </div>
        )}

        {!erroHistorico && historicoFiltrado.length === 0 && !carregandoHistorico && (
          <div className="text-center py-12 text-zinc-400 text-xs font-medium border border-dashed rounded-2xl bg-zinc-50/50">
            Nenhuma movimentação registrada ainda.
          </div>
        )}

        <div className="space-y-2">
          {historicoFiltrado.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center gap-3 bg-white border border-zinc-200 rounded-xl px-3.5 py-2.5">
              <span className="text-[11px] font-bold text-zinc-500 w-[74px] shrink-0">{formatarData(m.data)}</span>
              <span className={`text-[11px] font-black px-2 py-0.5 rounded shrink-0 ${
                m.tipo === 'ENTRADA' ? 'bg-emerald-100 text-emerald-800' :
                m.tipo === 'SAIDA' ? 'bg-rose-100 text-rose-800' :
                'bg-amber-100 text-amber-800'
              }`}>
                {m.tipo === 'ENTRADA' ? `+${m.quantidade}` : m.tipo === 'SAIDA' ? `−${m.quantidade}` : m.delta >= 0 ? `+${m.delta}` : `${m.delta}`}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-zinc-800 truncate">{m.produtoTitulo}</p>
                <p className="text-[11px] text-zinc-500 truncate">
                  {m.motivo}{m.observacao ? ` — ${m.observacao}` : ''}
                </p>
              </div>
              {(m.origem === 'VENDA_SITE' || m.origem === 'ESTORNO') && m.pedidoNumero && (
                <span className="text-[10px] font-bold text-zinc-500 bg-zinc-100 px-2 py-0.5 rounded shrink-0">Pedido {m.pedidoNumero}</span>
              )}
              <span className="text-[11px] font-bold text-zinc-600 whitespace-nowrap shrink-0">Saldo: {m.saldoApos} un.</span>
            </div>
          ))}
        </div>

        {!carregandoHistorico && movimentacoes.length >= limite && (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={() => setLimite((l) => l + 50)}
              className="bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-wider transition-colors"
            >
              Carregar mais
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
