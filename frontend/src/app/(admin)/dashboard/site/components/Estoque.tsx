'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Plus, Minus, Loader2, RefreshCw, Package, ClipboardList, X } from 'lucide-react';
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
  // 📉 C2 (Pacote Admin 7): saídas de 30 dias e previsão de
  // ruptura em dias (null = sem ritmo/sem saldo, sem previsão).
  saidasUltimos30Dias?: number;
  previsaoRupturaDias?: number | null;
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
// 📋 C4 (Pacote Admin 7): 'Inventário' é o motivo do inventário guiado.
const MOTIVOS_AJUSTE = ['Ajuste de contagem', 'Inventário'];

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

  // --- Inventário guiado (C4) ---
  const [inventarioAberto, setInventarioAberto] = useState(false);
  const [inventarioEtapa, setInventarioEtapa] = useState<'contagem' | 'revisao'>('contagem');
  const [contagens, setContagens] = useState<Record<string, string>>({});
  const [gravandoInventario, setGravandoInventario] = useState(false);
  const [erroInventario, setErroInventario] = useState<string | null>(null);
  const [resultadoInventario, setResultadoInventario] = useState<string | null>(null);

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
    // Campo vazio não vira zero (Number('') === 0).
    if (quantidade.trim() === '') { setErro('Informe a quantidade.'); return; }
    const qtd = Number(quantidade);
    if (!Number.isInteger(qtd)) { setErro('A quantidade deve ser um número inteiro.'); return; }
    if (tipo === 'AJUSTE') {
      if (qtd === 0 || qtd < -9999 || qtd > 9999) { setErro('O ajuste deve ser um número inteiro entre -9999 e 9999, diferente de zero.'); return; }
    } else if (qtd === 0 && tipo === 'ENTRADA' && motivo === 'Estoque inicial') {
      // 📦 Cadastro inicial zerado: saldo 0 cadastrado, pronto
      // para lançar as quantidades reais depois.
    } else if (qtd < 1 || qtd > 9999) {
      setErro('A quantidade deve ser um número inteiro entre 1 e 9999 (zero só no estoque inicial).'); return;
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

  // 📋 C4: só produtos COM saldo cadastrado entram no inventário;
  // sem cadastro é "Estoque inicial", não ajuste.
  const itensInventario = (resumo || []).filter((r) => r.estoqueAtual !== null);
  const diferencasInventario = itensInventario
    .map((item) => {
      const texto = (contagens[item.produtoId] ?? '').trim();
      if (texto === '') return null;
      const contado = Number(texto);
      if (!Number.isInteger(contado) || contado < 0) return null;
      const delta = contado - (item.estoqueAtual as number);
      return delta === 0 ? null : { item, contado, delta };
    })
    .filter((d): d is NonNullable<typeof d> => d !== null);
  const contagemInvalida = itensInventario.some((item) => {
    const texto = (contagens[item.produtoId] ?? '').trim();
    if (texto === '') return false;
    const contado = Number(texto);
    return !Number.isInteger(contado) || contado < 0 || contado > 99999;
  });

  const abrirInventario = () => {
    setContagens({});
    setInventarioEtapa('contagem');
    setErroInventario(null);
    setResultadoInventario(null);
    setInventarioAberto(true);
  };

  const gravarInventario = async () => {
    setGravandoInventario(true);
    setErroInventario(null);
    let gravados = 0;
    const falhas: string[] = [];
    for (const d of diferencasInventario) {
      try {
        const res = await apiFetch('/api/estoque/movimentacoes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            produtoId: d.item.produtoId,
            tipo: 'AJUSTE',
            quantidade: d.delta,
            motivo: 'Inventário',
            observacao: `Inventário guiado — contado ${d.contado} un. no pátio (sistema tinha ${d.item.estoqueAtual} un.)`,
            data: hojeLocal(),
          }),
        });
        if (!res.ok) {
          const corpo = await res.json().catch(() => null);
          throw new Error(corpo?.error || 'Falha ao gravar o ajuste.');
        }
        gravados++;
      } catch (e: any) {
        falhas.push(`${d.item.titulo}: ${e?.message || 'erro'}`);
      }
    }
    setGravandoInventario(false);
    if (falhas.length > 0) {
      setErroInventario(
        `${gravados} ajuste(s) gravado(s). Falhou: ${falhas.join(' · ')} — confira o saldo antes de tentar de novo, para não ajustar duas vezes.`
      );
      await aoAtualizar();
      await carregarHistorico();
      return;
    }
    setInventarioAberto(false);
    setSucesso(`Inventário gravado: ${gravados} ajuste(s) com motivo "Inventário". Histórico preservado.`);
    await aoAtualizar();
    await carregarHistorico();
  };

  return (
    <div className="space-y-6">
      {/* RESUMO DO ESTOQUE */}
      <div className="border border-zinc-200 rounded-2xl p-5 space-y-4 bg-zinc-50">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-black uppercase text-zinc-700 tracking-wide flex items-center gap-1.5">
            <Package className="w-4 h-4 text-emerald-700" /> Estoque do Pátio
          </h4>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={abrirInventario}
              disabled={!resumo || itensInventario.length === 0}
              className="text-[10px] bg-zinc-900 hover:bg-emerald-800 text-white font-bold uppercase tracking-wider min-h-11 px-3 py-1.5 rounded-lg flex items-center gap-1 disabled:opacity-50"
            >
              <ClipboardList className="w-3 h-3" /> Inventário
            </button>
            <button
              type="button"
              onClick={() => aoAtualizar()}
              className="text-[10px] bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 font-bold uppercase tracking-wider min-h-11 px-3 py-1.5 rounded-lg flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" /> Atualizar
            </button>
          </div>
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
                    {typeof item.previsaoRupturaDias === 'number' && (
                      <p className={`text-[11px] font-bold ${item.previsaoRupturaDias <= 15 ? 'text-rose-600' : item.previsaoRupturaDias <= 45 ? 'text-amber-700' : 'text-zinc-500'}`}>
                        📉 No ritmo dos últimos 30 dias ({item.saidasUltimos30Dias} saídas), acaba em ~{item.previsaoRupturaDias} {item.previsaoRupturaDias === 1 ? 'dia' : 'dias'} (estimativa)
                      </p>
                    )}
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
                    className="bg-zinc-900 text-white hover:bg-emerald-800 min-h-11 px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50"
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
            Primeiro lançamento deste produto: entra como “Estoque inicial”. Nenhuma quantidade é pré-preenchida — é você quem informa quanto tem no pátio (pode ser 0, para cadastrar zerado e lançar depois).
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
              min={tipo === 'AJUSTE' ? -9999 : tipo === 'ENTRADA' && motivo === 'Estoque inicial' ? 0 : 1}
              max={9999}
              placeholder={tipo === 'AJUSTE' ? 'Ex: -5 ou 10' : 'Ex: 100'}
              value={quantidade}
              onChange={(e) => setQuantidade(e.target.value)}
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-bold"
            />
            <p className="text-[10px] text-zinc-400 font-medium">
              {tipo === 'AJUSTE' ? 'Negativo tira, positivo põe.' : tipo === 'ENTRADA' && motivo === 'Estoque inicial' ? 'De 0 a 9999 unidades (0 cadastra o produto zerado).' : 'De 1 a 9999 unidades.'}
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
            className="text-[10px] bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 font-bold uppercase tracking-wider min-h-11 px-3 py-2 rounded-xl flex items-center gap-1"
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

      {/* 📋 C4 — INVENTÁRIO GUIADO */}
      {inventarioAberto && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true" aria-label="Inventário guiado">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-black uppercase text-zinc-800 flex items-center gap-1.5">
                  <ClipboardList className="w-4 h-4 text-emerald-700" /> Inventário do pátio
                </h4>
                <p className="text-[11px] text-zinc-500 mt-1">
                  {inventarioEtapa === 'contagem'
                    ? 'Conte no pátio e digite a quantidade real de cada produto. Campo vazio = não contado, fica como está.'
                    : 'Confira as diferenças. Nada foi gravado ainda — só grava ao confirmar.'}
                </p>
              </div>
              <button type="button" onClick={() => setInventarioAberto(false)} disabled={gravandoInventario} className="text-zinc-400 hover:text-zinc-700 shrink-0" aria-label="Fechar inventário">
                <X className="w-5 h-5" />
              </button>
            </div>

            {inventarioEtapa === 'contagem' ? (
              <>
                <div className="space-y-2">
                  {itensInventario.map((item) => (
                    <div key={item.produtoId} className="flex items-center gap-3 bg-zinc-50 border border-zinc-200 rounded-xl px-3.5 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-zinc-800 truncate">{item.titulo}</p>
                        <p className="text-[11px] text-zinc-500">Sistema: {item.estoqueAtual} un.</p>
                      </div>
                      <label className="flex items-center gap-1.5 text-[10px] font-black uppercase text-zinc-400">
                        Contado
                        <input
                          type="number" min={0} max={99999} step={1} inputMode="numeric"
                          placeholder={String(item.estoqueAtual)}
                          value={contagens[item.produtoId] ?? ''}
                          onChange={(e) => setContagens((prev) => ({ ...prev, [item.produtoId]: e.target.value }))}
                          className="w-24 p-2 bg-white border border-zinc-200 rounded-lg text-sm font-bold text-zinc-800"
                        />
                      </label>
                    </div>
                  ))}
                </div>
                {semCadastroCount > 0 && (
                  <p className="text-[11px] text-zinc-500">
                    {semCadastroCount} produto(s) sem estoque cadastrado não entram aqui — cadastre pelo “Estoque inicial” no formulário de movimentação.
                  </p>
                )}
                {contagemInvalida && <p className="text-xs font-bold text-rose-600">A contagem deve ser um número inteiro entre 0 e 99999.</p>}
                <div className="flex gap-2 justify-end">
                  <button type="button" onClick={() => setInventarioAberto(false)} className="bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-wider">Cancelar</button>
                  <button
                    type="button"
                    disabled={contagemInvalida}
                    onClick={() => { setErroInventario(null); setInventarioEtapa('revisao'); }}
                    className="bg-zinc-900 hover:bg-emerald-800 text-white px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-wider disabled:opacity-50"
                  >
                    Revisar diferenças ({diferencasInventario.length})
                  </button>
                </div>
              </>
            ) : (
              <>
                {diferencasInventario.length === 0 ? (
                  <p className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                    Nenhuma diferença: o que foi contado bate com o sistema. Nada para gravar.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {diferencasInventario.map((d) => (
                      <div key={d.item.produtoId} className="flex items-center gap-3 bg-zinc-50 border border-zinc-200 rounded-xl px-3.5 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-zinc-800 truncate">{d.item.titulo}</p>
                          <p className="text-[11px] text-zinc-500">Sistema {d.item.estoqueAtual} un. → contado {d.contado} un.</p>
                        </div>
                        <span className={`text-[11px] font-black px-2 py-0.5 rounded shrink-0 ${d.delta > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                          {d.delta > 0 ? `+${d.delta}` : d.delta}
                        </span>
                      </div>
                    ))}
                    <p className="text-[11px] text-zinc-500">
                      Ao confirmar, cada diferença vira uma movimentação de ajuste com motivo “Inventário”. O histórico anterior não é apagado.
                    </p>
                  </div>
                )}
                {erroInventario && <p className="text-xs font-bold text-rose-600">{erroInventario}</p>}
                {resultadoInventario && <p className="text-xs font-bold text-emerald-700">{resultadoInventario}</p>}
                <div className="flex gap-2 justify-end">
                  <button type="button" disabled={gravandoInventario} onClick={() => setInventarioEtapa('contagem')} className="bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-wider disabled:opacity-50">Voltar e corrigir</button>
                  {diferencasInventario.length > 0 && (
                    <button
                      type="button"
                      disabled={gravandoInventario}
                      onClick={gravarInventario}
                      className="bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-wider disabled:opacity-50 flex items-center gap-2"
                    >
                      {gravandoInventario && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      {gravandoInventario ? 'Gravando...' : `Confirmar e gravar ${diferencasInventario.length} ajuste(s)`}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
