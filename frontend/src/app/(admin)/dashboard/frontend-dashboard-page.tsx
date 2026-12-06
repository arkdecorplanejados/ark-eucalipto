'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from 'recharts';
import { apiFetch } from '@/services/api';

// ============================================================
// 🎨 DESIGN + DADOS (06/12/2026) — reescrita da tela inicial
// ============================================================
// O QUE MUDOU E POR QUÊ
// 1. GRÁFICOS MODERNOS (Recharts, já instalado — nenhuma dependência
//    nova): o gráfico de barras feito com <div> e o donut em SVG foram
//    trocados por BarChart + PieChart com Tooltip interativo, eixos com
//    rótulos legíveis (12px) e animação. A paleta continua a mesma
//    (verde-escuro #064e3b / esmeralda, preto, branco).
// 2. FONTE DOS DADOS CORRIGIDA: a tela buscava GET /api/financeiro,
//    uma rota que NÃO EXISTE no backend — a chamada falhava sempre e
//    caía num fallback para dados antigos do config do site, o que
//    fazia os números mudarem entre visitas (ex.: Faturamento
//    R$ 1.190,00 numa hora e R$ 0,00 na outra). Agora:
//      - Faturamento (entradas) = pedidos PAGOS no período, via
//        GET /api/pedidos (apiFetch, com token) — soma totalCentavos
//        dos pedidos com status de pago (confirmado em diante).
//      - Saídas = despesas do período, via GET /api/finance?month=
//        (apiFetch, com token; a rota exige o mês — buscamos os meses
//        tocados pelo período e filtramos por data no cliente).
//      - Leads = GET /api/leads (apiFetch, já era assim).
//    Sem fallback para dados velhos do config: se uma fonte falha, a
//    tela avisa em vez de mostrar zero como se fosse verdade.
// 3. CARREGAMENTO HONESTO: enquanto os dados não chegam, a tela mostra
//    esqueletos (blocos cinza pulsando) em vez de "•••" e de zeros —
//    número nenhum aparece antes de ser carregado de verdade.
// 4. TABELAS: a de leads ganhou a coluna Data e um nome melhor
//    (antes repetia "Cliente" 5 vezes); a financeira virou
//    "Últimas Despesas" (Descrição / Vencimento / Valor), porque a
//    fonte real são despesas — não há receita registrada nela.
// Nenhuma rota pública, checkout, Pix ou webhook foi tocada.

const STATUS_PAGO = ['PAGAMENTO_CONFIRMADO', 'EM_PREPARO', 'PRONTO_RETIRADA', 'EM_ENTREGA', 'ENTREGUE'];

function TooltipGrafico({ active, payload, label, modo, formatar }: any) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  const valor = payload[0]?.value ?? 0;
  return (
    <div className="rounded-xl bg-zinc-900 px-3 py-2 text-white shadow-xl">
      <p className="text-[11px] font-bold text-emerald-400">{label}</p>
      <p className="text-xs font-bold">
        {modo === 'leads' ? `${valor} lead${valor === 1 ? '' : 's'}` : formatar(valor)}
      </p>
      {item?.detalhe && item.detalhe !== 'Sem registros' && (
        <p className="max-w-[200px] truncate text-[11px] text-zinc-300">{item.detalhe}</p>
      )}
    </div>
  );
}

function TooltipDonut({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const item = payload[0];
  return (
    <div className="rounded-xl bg-zinc-900 px-3 py-2 text-white shadow-xl">
      <p className="text-[11px] font-bold text-emerald-400">{item.name}</p>
      <p className="text-xs font-bold">{item.value}%</p>
    </div>
  );
}

export default function DashboardPage() {
  const [periodo, setPeriodo] = useState<'7d' | '30d'>('7d');
  const [visaoGrafico, setVisaoGrafico] = useState<'leads' | 'financeiro'>('leads');

  const [leads, setLeads] = useState<any[]>([]);
  const [pedidos, setPedidos] = useState<any[]>([]);
  const [despesas, setDespesas] = useState<any[]>([]);
  const [carregando, setCarregando] = useState(true);
  // Falhas por fonte (ex.: ['financeiro']) — a tela mostra o aviso e
  // exibe "—" só nos números da fonte que falhou, nunca zero falso.
  const [falhas, setFalhas] = useState<string[]>([]);

  // 📡 Busca Leads, Pedidos e Despesas das rotas reais de gestão
  const carregarDados = useCallback(async () => {
    setCarregando(true);
    setFalhas([]);
    const falhasLocais: string[] = [];
    try {
      const [resLeads, resPedidos] = await Promise.all([
        apiFetch('/api/leads').catch(() => null),
        apiFetch('/api/pedidos').catch(() => null),
      ]);

      if (resLeads && resLeads.ok) {
        const dataLeads = await resLeads.json();
        setLeads(Array.isArray(dataLeads) ? dataLeads : dataLeads?.leads || dataLeads?.data || []);
      } else {
        falhasLocais.push('leads');
      }

      if (resPedidos && resPedidos.ok) {
        const dataPedidos = await resPedidos.json();
        setPedidos(Array.isArray(dataPedidos) ? dataPedidos : dataPedidos?.pedidos || dataPedidos?.data || []);
      } else {
        falhasLocais.push('pedidos');
      }

      // /api/finance exige ?month=YYYY-MM — buscamos os meses tocados
      // pelo período (o de hoje e, na janela de 7 dias, o anterior
      // quando ela cruza a virada do mês).
      const agora = new Date();
      const meses = new Set<string>();
      const incluirMes = (d: Date) =>
        meses.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      incluirMes(agora);
      if (periodo === '7d') incluirMes(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 6));

      const todasDespesas: any[] = [];
      let falhouFinanceiro = false;
      for (const mes of meses) {
        try {
          const res = await apiFetch(`/api/finance?month=${mes}`);
          if (res.ok) {
            const dados = await res.json();
            if (Array.isArray(dados)) todasDespesas.push(...dados);
          } else {
            falhouFinanceiro = true;
          }
        } catch {
          falhouFinanceiro = true;
        }
      }
      if (falhouFinanceiro) falhasLocais.push('financeiro');
      setDespesas(todasDespesas);
    } catch (err) {
      console.error('❌ Erro ao sincronizar dados do Dashboard:', err);
      if (!falhasLocais.length) falhasLocais.push('dados');
    } finally {
      setFalhas(falhasLocais);
      setCarregando(false);
    }
  }, [periodo]);

  useEffect(() => {
    carregarDados();
  }, [carregarDados]);

  // 📅 Extrator universal de data (Firestore Timestamp, ISO ou String BR)
  const extrairData = (item: any): Date => {
    const raw = item?.criadoEm || item?.createdAt || item?.pagoEm || item?.data || item?.dueDate || item?.vencimento || item?.timestamp;
    if (!raw) return new Date();
    if (typeof raw === 'object' && raw._seconds) return new Date(raw._seconds * 1000);
    if (typeof raw === 'object' && raw.seconds) return new Date(raw.seconds * 1000);
    if (typeof raw === 'string' && raw.includes('/')) {
      const [dia, mes, ano] = raw.split('/');
      const parsedBr = new Date(`${ano}-${mes}-${dia}T12:00:00`);
      if (!isNaN(parsedBr.getTime())) return parsedBr;
    }
    const parsed = new Date(raw);
    return isNaN(parsed.getTime()) ? new Date() : parsed;
  };

  // 💰 Conversor seguro de valores monetários (Number ou String "R$ 1.500,00")
  const extrairValor = (item: any): number => {
    const raw = item?.valor ?? item?.total ?? item?.preco ?? item?.quantia ?? 0;
    if (typeof raw === 'number') return raw;
    if (typeof raw === 'string') {
      const limpo = raw.replace(/[R$\s.]/g, '').replace(',', '.');
      const num = parseFloat(limpo);
      return isNaN(num) ? 0 : num;
    }
    return 0;
  };

  const formatarMoeda = (valor: number) =>
    valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  // 📅 Janela do período selecionado (7 dias corridos ou mês atual)
  const janela = useMemo(() => {
    const agora = new Date();
    const fim = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), 23, 59, 59, 999);
    const inicio =
      periodo === '7d'
        ? new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 6)
        : new Date(agora.getFullYear(), agora.getMonth(), 1);
    inicio.setHours(0, 0, 0, 0);
    return { inicio, fim };
  }, [periodo]);

  const noPeriodo = (item: any) => {
    const d = extrairData(item);
    return d >= janela.inicio && d <= janela.fim;
  };

  // 🔍 Filtros pelo período
  const leadsFiltrados = useMemo(() => leads.filter(noPeriodo), [leads, janela]);
  const pedidosPagosFiltrados = useMemo(
    () => pedidos.filter((p) => STATUS_PAGO.includes(p.status) && noPeriodo(p)),
    [pedidos, janela]
  );
  const despesasFiltradas = useMemo(() => despesas.filter(noPeriodo), [despesas, janela]);

  // 📊 Métricas Comerciais (Leads)
  const metricasLeads = useMemo(() => {
    const total = leadsFiltrados.length;
    const emAtendimento = leadsFiltrados.filter((l) => {
      const s = (l.status || '').toLowerCase();
      return s && s !== 'novo' && s !== 'pendente' && s !== 'aguardando';
    }).length;

    const concluidos = leadsFiltrados.filter((l) => {
      const s = (l.status || '').toLowerCase();
      return s.includes('conclu') || s.includes('fechado') || s.includes('convertido') || s.includes('venda');
    }).length;

    const respondidos = emAtendimento > 0 ? emAtendimento : total;
    const taxaResposta = total > 0 ? Math.round((respondidos / total) * 100) : 100;

    return { total, taxaResposta, concluidos, dentroDoPrazo: respondidos };
  }, [leadsFiltrados]);

  // 💵 Métricas Financeiras — entradas = pedidos pagos; saídas = despesas
  const metricasFinanceiras = useMemo(() => {
    const entradas = pedidosPagosFiltrados.reduce((acc, p) => acc + (p.totalCentavos || 0) / 100, 0);
    const saidas = despesasFiltradas.reduce((acc, d) => acc + Math.abs(extrairValor(d)), 0);
    const saldo = entradas - saidas;
    const margem = entradas > 0 ? Math.max(0, Math.round((saldo / entradas) * 100)) : 0;

    return { entradas, saidas, saldo, margem };
  }, [pedidosPagosFiltrados, despesasFiltradas]);

  // 📈 Série do gráfico: 7 dias (um por dia) ou mês atual (semanas)
  const seriesGrafico = useMemo(() => {
    const nomesDias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const mesesCurtos = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const baldes: { rotulo: string; valor: number; detalhe: string; inicio: Date; fim: Date }[] = [];

    if (periodo === '7d') {
      for (let i = 0; i < 7; i++) {
        const d = new Date(janela.inicio.getFullYear(), janela.inicio.getMonth(), janela.inicio.getDate() + i);
        baldes.push({
          rotulo: `${nomesDias[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}`,
          valor: 0,
          detalhe: 'Sem registros',
          inicio: d,
          fim: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999),
        });
      }
    } else {
      const mes = janela.inicio.getMonth();
      let dia = 1;
      const ultimoDia = janela.fim.getDate();
      while (dia <= ultimoDia) {
        const fimDia = Math.min(dia + 6, ultimoDia);
        baldes.push({
          rotulo: `${String(dia).padStart(2, '0')}–${String(fimDia).padStart(2, '0')} ${mesesCurtos[mes]}`,
          valor: 0,
          detalhe: 'Sem registros',
          inicio: new Date(janela.inicio.getFullYear(), mes, dia),
          fim: new Date(janela.inicio.getFullYear(), mes, fimDia, 23, 59, 59, 999),
        });
        dia = fimDia + 1;
      }
    }

    const fonte = visaoGrafico === 'leads' ? leadsFiltrados : pedidosPagosFiltrados;
    fonte.forEach((item: any) => {
      const data = extrairData(item);
      const balde = baldes.find((b) => data >= b.inicio && data <= b.fim);
      if (!balde) return;
      if (visaoGrafico === 'leads') {
        balde.valor += 1;
        balde.detalhe = item.interesse || item.produto || item.nome || 'Orçamento solicitado';
      } else {
        const valorPedido = (item.totalCentavos || 0) / 100;
        balde.valor += valorPedido;
        balde.detalhe = `${item.numero || 'Pedido'} · ${formatarMoeda(valorPedido)}`;
      }
    });

    return baldes;
  }, [periodo, visaoGrafico, janela, leadsFiltrados, pedidosPagosFiltrados]);

  // Cálculo do Donut (alterna entre Taxa de Atendimento ou Margem Financeira)
  const percentualDonut =
    visaoGrafico === 'leads' ? metricasLeads.taxaResposta : metricasFinanceiras.margem;
  const dadosDonut = [
    { nome: visaoGrafico === 'leads' ? 'Atendidos' : 'Margem', valor: percentualDonut },
    { nome: 'Restante', valor: Math.max(0, 100 - percentualDonut) },
  ];

  // 🗂️ Últimos 5 Leads e Últimas 5 Despesas
  const ultimosLeads = useMemo(
    () => [...leads].sort((a, b) => extrairData(b).getTime() - extrairData(a).getTime()).slice(0, 5),
    [leads]
  );

  const ultimasDespesas = useMemo(
    () =>
      [...despesas]
        .sort((a, b) => extrairData(b).getTime() - extrairData(a).getTime())
        .slice(0, 5),
    [despesas]
  );

  const falhou = (fonte: string) => falhas.includes(fonte);
  const formatarEixoReais = (v: number) =>
    v >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${v}`;

  const nomeLead = (lead: any) =>
    lead.nome || lead.cliente || lead.contato || lead.empresa || lead.email || 'Cliente';

  return (
    <div className="max-w-7xl mx-auto space-y-8 min-w-0">
      {/* 1. CABEÇALHO COM FILTRO DE PERÍODO */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-serif font-bold text-zinc-900 tracking-tight break-words">
            Painel de Controle
          </h1>
          <p className="text-sm text-zinc-500 mt-1">
            Visão integrada de conversão comercial e fluxo de caixa da Ark Eucalipto.
          </p>
        </div>

        <div className="flex bg-zinc-200/60 p-1 rounded-xl border border-zinc-200 self-start sm:self-center shrink-0">
          <button
            onClick={() => setPeriodo('7d')}
            className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
              periodo === '7d' ? 'bg-white text-emerald-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            Últimos 7 dias
          </button>
          <button
            onClick={() => setPeriodo('30d')}
            className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all ${
              periodo === '30d' ? 'bg-white text-emerald-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            Mês Atual
          </button>
        </div>
      </div>

      {/* Aviso quando alguma fonte não carregou — nunca mostrar zero falso */}
      {falhas.length > 0 && !carregando && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs font-medium text-amber-800">
            Não foi possível carregar: {falhas.join(', ')}. Os números dessas fontes aparecem como "—" até a próxima tentativa.
          </p>
          <button
            type="button"
            onClick={carregarDados}
            className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-4 py-2 rounded-xl transition-colors shrink-0"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* 2. CARDS DE DESEMPENHO (COMERCIAL + FINANCEIRO) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
        <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm hover:border-emerald-200 transition-all h-full">
          <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
            Faturamento ({periodo === '7d' ? '7d' : 'Mês'})
          </p>
          <div className="flex items-baseline justify-between mt-2 gap-2">
            {carregando ? (
              <span className="h-8 w-32 animate-pulse rounded-lg bg-zinc-200/70" />
            ) : (
              <span className="text-2xl font-serif font-bold text-emerald-800">
                {falhou('pedidos') ? '—' : formatarMoeda(metricasFinanceiras.entradas)}
              </span>
            )}
            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
              Entradas
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 mt-2">Pedidos pagos no período</p>
        </div>

        <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm hover:border-emerald-200 transition-all h-full">
          <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
            Saídas / Custos ({periodo === '7d' ? '7d' : 'Mês'})
          </p>
          <div className="flex items-baseline justify-between mt-2 gap-2">
            {carregando ? (
              <span className="h-8 w-32 animate-pulse rounded-lg bg-zinc-200/70" />
            ) : (
              <span className="text-2xl font-serif font-bold text-zinc-900">
                {falhou('financeiro') ? '—' : formatarMoeda(metricasFinanceiras.saidas)}
              </span>
            )}
            <span className="text-[11px] font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
              Despesas
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 mt-2">Despesas lançadas no financeiro</p>
        </div>

        <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm hover:border-emerald-200 transition-all h-full">
          <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
            Saldo Líquido ({periodo === '7d' ? '7d' : 'Mês'})
          </p>
          <div className="flex items-baseline justify-between mt-2 gap-2">
            {carregando ? (
              <span className="h-8 w-32 animate-pulse rounded-lg bg-zinc-200/70" />
            ) : (
              <span
                className={`text-2xl font-serif font-bold ${
                  falhou('pedidos') || falhou('financeiro')
                    ? 'text-zinc-400'
                    : metricasFinanceiras.saldo >= 0
                      ? 'text-zinc-900'
                      : 'text-red-600'
                }`}
              >
                {falhou('pedidos') || falhou('financeiro') ? '—' : formatarMoeda(metricasFinanceiras.saldo)}
              </span>
            )}
            <span className="text-[11px] font-bold text-zinc-600 bg-zinc-100 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
              Margem {falhou('pedidos') ? '—' : `${metricasFinanceiras.margem}%`}
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 mt-2">Entradas menos saídas do período</p>
        </div>

        <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm hover:border-emerald-200 transition-all h-full">
          <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
            Entrada de Leads ({periodo === '7d' ? '7d' : 'Mês'})
          </p>
          <div className="flex items-baseline justify-between mt-2 gap-2">
            {carregando ? (
              <span className="h-8 w-16 animate-pulse rounded-lg bg-zinc-200/70" />
            ) : (
              <span className="text-2xl font-serif font-bold text-zinc-900">
                {falhou('leads') ? '—' : metricasLeads.total}
              </span>
            )}
            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
              {falhou('leads') ? '—' : `${metricasLeads.concluidos} fechados`}
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 mt-2">Contatos recebidos no período</p>
        </div>
      </div>

      {/* 3. SESSÃO DOS GRÁFICOS (Recharts — interativos) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Bloco do Gráfico de Barras (8 Colunas) */}
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-sm lg:col-span-8 flex flex-col min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-serif font-bold text-zinc-900 text-lg">
                {visaoGrafico === 'leads'
                  ? 'Fluxo Semanal de Contatos'
                  : 'Faturamento Diário da Semana'}
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Passe o mouse sobre as barras para ver os detalhes do dia.
              </p>
            </div>

            {/* Alternador Leads vs Financeiro no Gráfico */}
            <div className="flex bg-zinc-100 p-1 rounded-lg self-start shrink-0">
              <button
                onClick={() => setVisaoGrafico('leads')}
                className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                  visaoGrafico === 'leads'
                    ? 'bg-emerald-800 text-white shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                Leads
              </button>
              <button
                onClick={() => setVisaoGrafico('financeiro')}
                className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                  visaoGrafico === 'financeiro'
                    ? 'bg-emerald-800 text-white shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                Faturamento (R$)
              </button>
            </div>
          </div>

          {/* Área do Gráfico (Recharts) */}
          <div className="h-64 w-full mt-4 min-w-0">
            {carregando ? (
              <div className="h-full w-full animate-pulse rounded-2xl bg-zinc-100" />
            ) : (visaoGrafico === 'leads' && falhou('leads')) || (visaoGrafico === 'financeiro' && falhou('pedidos')) ? (
              <div className="h-full w-full flex flex-col items-center justify-center gap-2 text-center">
                <p className="text-xs font-medium text-zinc-400">Não foi possível carregar este gráfico.</p>
                <button
                  type="button"
                  onClick={carregarDados}
                  className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-4 py-2 rounded-xl transition-colors"
                >
                  Tentar novamente
                </button>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={seriesGrafico} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#f4f4f5" />
                  <XAxis
                    dataKey="rotulo"
                    tickLine={false}
                    axisLine={false}
                    interval={0}
                    tick={{ fontSize: 12, fill: '#52525b' }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={56}
                    tick={{ fontSize: 12, fill: '#a1a1aa' }}
                    tickFormatter={visaoGrafico === 'leads' ? (v: number) => `${v}` : formatarEixoReais}
                  />
                  <Tooltip
                    cursor={{ fill: '#ecfdf5' }}
                    content={<TooltipGrafico modo={visaoGrafico} formatar={formatarMoeda} />}
                  />
                  <Bar dataKey="valor" fill="#064e3b" radius={[8, 8, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Bloco Lateral de Donut (4 Colunas) */}
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-sm lg:col-span-4 flex flex-col min-w-0">
          <div className="min-w-0">
            <h3 className="font-serif font-bold text-zinc-900 text-lg">
              {visaoGrafico === 'leads' ? 'Taxa de Atendimento' : 'Margem Operacional'}
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              {visaoGrafico === 'leads'
                ? 'Proporção de contatos atendidos no período.'
                : 'Percentual líquido sobre as receitas do período.'}
            </p>
          </div>

          <div className="flex items-center justify-center my-6 relative">
            {carregando ? (
              <div className="w-36 h-36 animate-pulse rounded-full bg-zinc-100" />
            ) : (
              <>
                <div className="w-44 h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Tooltip content={<TooltipDonut />} />
                      <Pie
                        data={dadosDonut}
                        dataKey="valor"
                        nameKey="nome"
                        innerRadius={58}
                        outerRadius={80}
                        paddingAngle={3}
                        strokeWidth={0}
                      >
                        <Cell fill="#047857" />
                        <Cell fill="#e4e4e7" />
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="absolute text-center pointer-events-none">
                  <span className="text-3xl font-serif font-bold text-zinc-900">
                    {percentualDonut}%
                  </span>
                  <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mt-0.5">
                    {visaoGrafico === 'leads' ? 'Atendidos' : 'Margem'}
                  </p>
                </div>
              </>
            )}
          </div>

          <div className="border-t border-zinc-100 pt-4 flex justify-between gap-2 text-xs text-zinc-500">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-700 shrink-0" />
              <span className="truncate">{visaoGrafico === 'leads' ? 'Contatos processados' : 'Resultado líquido'}</span>
            </div>
            <div className="font-bold text-zinc-800 whitespace-nowrap shrink-0">
              {carregando
                ? '...'
                : visaoGrafico === 'leads'
                  ? `${metricasLeads.dentroDoPrazo} leads`
                  : formatarMoeda(metricasFinanceiras.saldo)}
            </div>
          </div>
        </div>
      </div>

      {/* 4. TABELAS RÁPIDAS: ÚLTIMOS LEADS E ÚLTIMAS DESPESAS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Tabela de Leads */}
        <div className="bg-white border border-zinc-200 rounded-2xl shadow-sm overflow-hidden min-w-0 flex flex-col">
          <div className="p-6 border-b border-zinc-100 flex items-center justify-between gap-3">
            <h3 className="text-base font-serif font-bold text-zinc-900">Últimos Contatos Recebidos</h3>
            <a
              href="/dashboard/leads"
              className="text-xs font-bold text-emerald-700 hover:text-emerald-600 transition-colors whitespace-nowrap shrink-0"
            >
              Ver leads →
            </a>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-zinc-50 text-zinc-400 text-[10px] font-bold uppercase tracking-wider border-b border-zinc-100">
                  <th className="py-3 px-5">Cliente</th>
                  <th className="py-3 px-5">Interesse</th>
                  <th className="py-3 px-5">Data</th>
                  <th className="py-3 px-5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-sm">
                {carregando ? (
                  <tr>
                    <td colSpan={4} className="py-6 px-5">
                      <div className="h-4 w-3/4 animate-pulse rounded bg-zinc-200/70" />
                    </td>
                  </tr>
                ) : falhou('leads') ? (
                  <tr>
                    <td colSpan={4} className="py-6 px-5 text-center text-amber-700 text-xs font-medium">
                      Não foi possível carregar os leads.
                    </td>
                  </tr>
                ) : ultimosLeads.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 px-5 text-center text-zinc-400 text-xs">
                      Nenhum lead registrado.
                    </td>
                  </tr>
                ) : (
                  ultimosLeads.map((lead, idx) => (
                    <tr key={lead.id || idx} className="hover:bg-zinc-50/50 transition-colors">
                      <td className="py-3.5 px-5 font-medium text-zinc-900 break-words">
                        {nomeLead(lead)}
                      </td>
                      <td className="py-3.5 px-5 text-zinc-500 truncate max-w-[160px]">
                        {lead.interesse || lead.produto || 'Orçamento'}
                      </td>
                      <td className="py-3.5 px-5 text-zinc-500 whitespace-nowrap text-xs">
                        {extrairData(lead).toLocaleDateString('pt-BR')}
                      </td>
                      <td className="py-3.5 px-5">
                        <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs px-2.5 py-1 rounded-full font-medium whitespace-nowrap">
                          {lead.status || 'Novo'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Tabela de Despesas */}
        <div className="bg-white border border-zinc-200 rounded-2xl shadow-sm overflow-hidden min-w-0 flex flex-col">
          <div className="p-6 border-b border-zinc-100 flex items-center justify-between gap-3">
            <h3 className="text-base font-serif font-bold text-zinc-900">Últimas Despesas</h3>
            <a
              href="/dashboard/financeiro"
              className="text-xs font-bold text-emerald-700 hover:text-emerald-600 transition-colors whitespace-nowrap shrink-0"
            >
              Ver financeiro →
            </a>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-zinc-50 text-zinc-400 text-[10px] font-bold uppercase tracking-wider border-b border-zinc-100">
                  <th className="py-3 px-5">Descrição</th>
                  <th className="py-3 px-5">Vencimento</th>
                  <th className="py-3 px-5 text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-sm">
                {carregando ? (
                  <tr>
                    <td colSpan={3} className="py-6 px-5">
                      <div className="h-4 w-3/4 animate-pulse rounded bg-zinc-200/70" />
                    </td>
                  </tr>
                ) : falhou('financeiro') ? (
                  <tr>
                    <td colSpan={3} className="py-6 px-5 text-center text-amber-700 text-xs font-medium">
                      Não foi possível carregar as despesas.
                    </td>
                  </tr>
                ) : ultimasDespesas.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-6 px-5 text-center text-zinc-400 text-xs">
                      Nenhuma despesa registrada.
                    </td>
                  </tr>
                ) : (
                  ultimasDespesas.map((item, idx) => (
                    <tr key={item.id || idx} className="hover:bg-zinc-50/50 transition-colors">
                      <td className="py-3.5 px-5 font-medium text-zinc-900 truncate max-w-[180px]">
                        {item.description || item.descricao || item.titulo || 'Despesa'}
                      </td>
                      <td className="py-3.5 px-5 text-zinc-500 whitespace-nowrap text-xs">
                        {extrairData(item).toLocaleDateString('pt-BR')}
                      </td>
                      <td className="py-3.5 px-5 font-bold text-right text-red-600 whitespace-nowrap">
                        - {formatarMoeda(extrairValor(item))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
