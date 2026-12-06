'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import type { ReactNode } from 'react';
import {
  AreaChart, Area, ComposedChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from 'recharts';
import { apiFetch } from '@/services/api';

// ============================================================
// 🎨 DESIGN MODERNO v2 (06/12/2026) — tela inicial DO PAINEL
// ============================================================
// Por que uma segunda versão: a reescrita anterior (pacote
// ark-eucalipto-fix-painel-design) deixou os gráficos interativos
// e corrigiu as fontes de dados, mas manteve a mesma estrutura
// visual — por fora, a tela parecia quase igual à antiga. Esta
// versão muda a APARÊNCIA à primeira vista:
//   1. CARTÕES KPI redesenhados: números bem maiores, ícone,
//      tendência real vs. período anterior (seta + %, calculada
//      dos mesmos dados — sem inventar nada), barra de destaque
//      em gradiente no topo, mini-gráfico (sparkline) de cada
//      métrica e elevação ao passar o mouse.
//   2. GRÁFICOS maiores e com cara de modernos: gráfico combinado
//      (área com gradiente verde = faturamento + barras escuras =
//      saídas) na visão financeira; gráfico de área com gradiente
//      na visão de leads. Animação de entrada do Recharts, tooltip
//      escuro estilizado, rosca maior com total no centro.
//   3. CABEÇALHO com faixa de datas do período e "Atualizado às
//      HH:MM"; animações suaves de entrada; skeleton elegante
//      espelhando o novo layout (nunca zero falso) e erro com
//      "Tentar novamente" (mantidos da v1).
// O QUE NÃO MUDOU: fontes de dados (pedidos pagos, /api/finance,
// /api/leads — nunca /api/financeiro, que não existe), auth via
// apiFetch, Recharts ^3.8.1 (já instalado, nenhuma dependência
// nova) e a paleta exata (verde-escuro #0A2E1F, verde vivo #1A7A3A,
// preto, branco, fundo cinza-claro). Vermelho aparece SÓ como
// acento pequeno de despesa/saída, como já era na v1.

const STATUS_PAGO = ['PAGAMENTO_CONFIRMADO', 'EM_PREPARO', 'PRONTO_RETIRADA', 'EM_ENTREGA', 'ENTREGUE'];

// Tooltip da visão de leads (1 série) — igual ao da v1.
function TooltipGrafico({ active, payload, label, modo, formatar }: any) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  const valor = payload[0]?.value ?? 0;
  return (
    <div className="rounded-2xl bg-zinc-900 px-4 py-3 text-white shadow-2xl">
      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">{label}</p>
      <p className="text-sm font-bold">
        {modo === 'leads' ? `${valor} lead${valor === 1 ? '' : 's'}` : formatar(valor)}
      </p>
      {item?.detalhe && item.detalhe !== 'Sem registros' && (
        <p className="max-w-[200px] truncate text-[11px] text-zinc-300">{item.detalhe}</p>
      )}
    </div>
  );
}

// Tooltip do gráfico combinado (faturamento + saídas): mostra as
// duas séries e o saldo do balde, com bolinhas coloridas.
function TooltipCombinado({ active, payload, label, formatar }: any) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  const fat = item?.faturamento ?? 0;
  const sai = item?.saidas ?? 0;
  return (
    <div className="rounded-2xl bg-zinc-900 px-4 py-3 text-white shadow-2xl">
      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">{label}</p>
      <div className="mt-2 space-y-1.5 text-xs font-bold">
        <p className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shrink-0" />
          Faturamento · {formatar(fat)}
        </p>
        <p className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-500 shrink-0" />
          Saídas · {formatar(sai)}
        </p>
        <p className="flex items-center gap-2 border-t border-zinc-700 pt-1.5 text-zinc-200">
          <span className="h-2.5 w-2.5 rounded-full bg-white shrink-0" />
          Saldo · {formatar(fat - sai)}
        </p>
      </div>
    </div>
  );
}

function TooltipDonut({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const item = payload[0];
  return (
    <div className="rounded-2xl bg-zinc-900 px-4 py-3 text-white shadow-2xl">
      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">{item.name}</p>
      <p className="text-sm font-bold">{item.value}%</p>
    </div>
  );
}

// Mini-gráfico (sparkline) dos cartões KPI — área com gradiente,
// sem eixos, sem tooltip. Só visual, sem números novos.
function MiniGrafico({ dados, cor, id }: { dados: number[]; cor: string; id: string }) {
  const pontos = dados.map((v, i) => ({ i, v }));
  return (
    <div className="h-11 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={pontos} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={cor} stopOpacity={0.28} />
              <stop offset="100%" stopColor={cor} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="v"
            stroke={cor}
            strokeWidth={2}
            fill={`url(#${id})`}
            isAnimationActive={false}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// Variação percentual vs. período anterior. Sem base real (anterior
// = 0) retorna null — quem chama mostra "—", nunca inventa %.
function variacaoPercentual(atual: number, anterior: number): number | null {
  if (!anterior || anterior <= 0) return null;
  return ((atual - anterior) / anterior) * 100;
}

// Selo de tendência: seta + %. "invertido" = subir é ruim (saídas:
// gastar mais é pior — então alta fica vermelha e queda, verde).
function ChipTendencia({
  atual,
  anterior,
  invertido = false,
  carregando,
  indisponivel,
}: {
  atual: number;
  anterior: number;
  invertido?: boolean;
  carregando: boolean;
  indisponivel: boolean;
}) {
  if (carregando) {
    return <span className="h-6 w-16 animate-pulse rounded-full bg-zinc-200/70" />;
  }
  if (indisponivel) {
    return (
      <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-bold text-zinc-400">
        —
      </span>
    );
  }
  const pct = variacaoPercentual(atual, anterior);
  if (pct === null) {
    return (
      <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-bold text-zinc-400">
        sem base
      </span>
    );
  }
  const subiu = pct >= 0;
  const bom = invertido ? !subiu : subiu;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap ${
        bom
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
          : 'border-red-200 bg-red-50 text-red-600'
      }`}
    >
      {subiu ? '▲' : '▼'} {Math.abs(pct).toFixed(0)}%
    </span>
  );
}

// Ícones (SVG, traço fino — sem emoji, sem imagem externa).
function IconeDinheiro() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="3" />
      <path d="M6 12h.01M18 12h.01" />
    </svg>
  );
}
function IconeSaida() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7l6 6 4-4 8 8" />
      <path d="M21 13v4h-4" />
    </svg>
  );
}
function IconeSaldo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
      <path d="M16 12h5v4h-5a2 2 0 010-4z" />
    </svg>
  );
}
function IconeLeads() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 00-3-3.87" />
      <path d="M16 3.13a4 4 0 010 7.75" />
    </svg>
  );
}

// Cartão KPI moderno: barra de destaque em gradiente no topo,
// ícone em quadrado colorido, número grande, selo de tendência,
// mini-gráfico e elevação ao passar o mouse.
function CartaoKpi({
  titulo,
  icone,
  iconeFundo,
  barra,
  valor,
  chip,
  subtitulo,
  spark,
  carregando,
  atraso,
}: {
  titulo: string;
  icone: ReactNode;
  iconeFundo: string;
  barra: string;
  valor: ReactNode;
  chip: ReactNode;
  subtitulo: string;
  spark: ReactNode;
  carregando: boolean;
  atraso: string;
}) {
  return (
    <div
      className="animacao-entrada group relative h-full overflow-hidden rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-emerald-200 hover:shadow-xl sm:p-6"
      style={{ animationDelay: atraso }}
    >
      <div className={`absolute inset-x-0 top-0 h-1.5 ${barra}`} />
      <div className="flex items-start justify-between gap-2 pt-1">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white shadow-md ${iconeFundo}`}>
          {icone}
        </span>
        {chip}
      </div>
      <p className="mt-4 text-[11px] font-bold uppercase tracking-wider text-zinc-400">{titulo}</p>
      <div className="mt-1 min-h-[2.75rem]">
        {carregando ? (
          <span className="block h-9 w-3/4 animate-pulse rounded-xl bg-zinc-200/70" />
        ) : (
          <span className="block break-words text-3xl font-extrabold leading-tight tracking-tight text-zinc-900 sm:text-4xl">
            {valor}
          </span>
        )}
      </div>
      <div className="mt-2">
        {carregando ? (
          <div className="h-11 w-full animate-pulse rounded-xl bg-zinc-100" />
        ) : (
          spark
        )}
      </div>
      <p className="mt-2 text-[11px] text-zinc-400">{subtitulo}</p>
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
  // Hora da última sincronização bem-sucedida (mostrada no cabeçalho).
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);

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
      // pelo período atual E pelo período anterior (a tendência dos
      // cartões KPI compara com o período anterior, então as despesas
      // dele também precisam estar carregadas).
      const agora = new Date();
      const meses = new Set<string>();
      const incluirMes = (d: Date) =>
        meses.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      incluirMes(agora);
      if (periodo === '7d') {
        incluirMes(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 6));
        incluirMes(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 13));
      } else {
        incluirMes(new Date(agora.getFullYear(), agora.getMonth() - 1, 1));
        incluirMes(new Date(agora.getFullYear(), agora.getMonth() - 1, 28));
      }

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
      setAtualizadoEm(new Date());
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

  // 📉 Métricas do PERÍODO ANTERIOR (mesma duração, imediatamente
  // antes da janela atual) — só para os selos de tendência dos
  // cartões KPI. Tudo calculado dos dados reais já buscados; se
  // não houver base, o selo mostra "—" (nunca inventa %).
  const metricasAnteriores = useMemo(() => {
    const duracao = janela.fim.getTime() - janela.inicio.getTime();
    const fimAnt = new Date(janela.inicio.getTime() - 1);
    const inicioAnt = new Date(janela.inicio.getTime() - duracao);
    const noPeriodoAnt = (item: any) => {
      const d = extrairData(item);
      return d >= inicioAnt && d <= fimAnt;
    };
    const entradas = pedidos
      .filter((p) => STATUS_PAGO.includes(p.status) && noPeriodoAnt(p))
      .reduce((acc, p) => acc + (p.totalCentavos || 0) / 100, 0);
    const saidas = despesas
      .filter(noPeriodoAnt)
      .reduce((acc, d) => acc + Math.abs(extrairValor(d)), 0);
    return {
      entradas,
      saidas,
      saldo: entradas - saidas,
      leads: leads.filter(noPeriodoAnt).length,
    };
  }, [pedidos, despesas, leads, janela]);

  // 📈 Série completa do gráfico: um balde por dia (7d) ou por semana
  // (mês), com faturamento, saídas, leads e saldo — alimenta o
  // gráfico principal e os sparklines dos cartões KPI.
  const serieCompleta = useMemo(() => {
    const nomesDias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const mesesCurtos = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const baldes: {
      rotulo: string;
      faturamento: number;
      saidas: number;
      leads: number;
      saldo: number;
      detalhe: string;
      inicio: Date;
      fim: Date;
    }[] = [];

    if (periodo === '7d') {
      for (let i = 0; i < 7; i++) {
        const d = new Date(janela.inicio.getFullYear(), janela.inicio.getMonth(), janela.inicio.getDate() + i);
        baldes.push({
          rotulo: `${nomesDias[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}`,
          faturamento: 0,
          saidas: 0,
          leads: 0,
          saldo: 0,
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
          faturamento: 0,
          saidas: 0,
          leads: 0,
          saldo: 0,
          detalhe: 'Sem registros',
          inicio: new Date(janela.inicio.getFullYear(), mes, dia),
          fim: new Date(janela.inicio.getFullYear(), mes, fimDia, 23, 59, 59, 999),
        });
        dia = fimDia + 1;
      }
    }

    pedidosPagosFiltrados.forEach((item: any) => {
      const data = extrairData(item);
      const balde = baldes.find((b) => data >= b.inicio && data <= b.fim);
      if (!balde) return;
      const valorPedido = (item.totalCentavos || 0) / 100;
      balde.faturamento += valorPedido;
      balde.detalhe = `${item.numero || 'Pedido'} · ${formatarMoeda(valorPedido)}`;
    });

    despesasFiltradas.forEach((item: any) => {
      const data = extrairData(item);
      const balde = baldes.find((b) => data >= b.inicio && data <= b.fim);
      if (!balde) return;
      balde.saidas += Math.abs(extrairValor(item));
    });

    leadsFiltrados.forEach((item: any) => {
      const data = extrairData(item);
      const balde = baldes.find((b) => data >= b.inicio && data <= b.fim);
      if (!balde) return;
      balde.leads += 1;
      if (balde.detalhe === 'Sem registros') {
        balde.detalhe = item.interesse || item.produto || item.nome || 'Orçamento solicitado';
      }
    });

    baldes.forEach((b) => {
      b.saldo = b.faturamento - b.saidas;
    });

    return baldes;
  }, [periodo, janela, leadsFiltrados, pedidosPagosFiltrados, despesasFiltradas]);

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

  // Rótulo da faixa de datas do período, ex.: "30 nov – 06 dez".
  const rotuloPeriodo = useMemo(() => {
    const fmt = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
    return `${fmt(janela.inicio)} – ${fmt(janela.fim)}`;
  }, [janela]);

  // Séries dos sparklines dos cartões KPI.
  const sparkFaturamento = useMemo(() => serieCompleta.map((b) => b.faturamento), [serieCompleta]);
  const sparkSaidas = useMemo(() => serieCompleta.map((b) => b.saidas), [serieCompleta]);
  const sparkSaldo = useMemo(() => serieCompleta.map((b) => Math.max(0, b.saldo)), [serieCompleta]);
  const sparkLeads = useMemo(() => serieCompleta.map((b) => b.leads), [serieCompleta]);

  return (
    <div className="max-w-7xl mx-auto space-y-8 min-w-0">
      {/* Animação suave de entrada das seções (só CSS, sem dependência). */}
      <style>{`
        @keyframes subirSuave { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
        .animacao-entrada { animation: subirSuave 0.5s ease both; }
      `}</style>

      {/* 1. CABEÇALHO — título maior, faixa de datas e hora da atualização */}
      <div
        className="animacao-entrada flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
        style={{ animationDelay: '0ms' }}
      >
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-700">
            Ark Eucalipto · Gestão
          </p>
          <h1 className="mt-1 text-4xl font-extrabold tracking-tight text-zinc-900 break-words">
            Painel de Controle
          </h1>
          <p className="mt-1.5 text-sm text-zinc-500">
            Visão integrada de conversão comercial e fluxo de caixa ·{' '}
            <span className="font-semibold text-zinc-700">{rotuloPeriodo}</span>
            {atualizadoEm && !carregando && (
              <span className="text-zinc-400">
                {' '}· Atualizado às{' '}
                {atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </p>
          <div className="mt-3 h-1 w-24 rounded-full bg-gradient-to-r from-[#0A2E1F] via-emerald-600 to-emerald-300" />
        </div>

        <div className="flex shrink-0 rounded-2xl border border-zinc-200 bg-zinc-100/80 p-1.5 shadow-sm self-start sm:self-center">
          <button
            onClick={() => setPeriodo('7d')}
            className={`px-4 py-2 text-xs font-bold rounded-xl transition-all ${
              periodo === '7d'
                ? 'bg-[#0A2E1F] text-white shadow-md'
                : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            Últimos 7 dias
          </button>
          <button
            onClick={() => setPeriodo('30d')}
            className={`px-4 py-2 text-xs font-bold rounded-xl transition-all ${
              periodo === '30d'
                ? 'bg-[#0A2E1F] text-white shadow-md'
                : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            Mês Atual
          </button>
        </div>
      </div>

      {/* Aviso quando alguma fonte não carregou — nunca mostrar zero falso */}
      {falhas.length > 0 && !carregando && (
        <div className="animacao-entrada rounded-3xl border border-amber-200 bg-amber-50 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs font-medium text-amber-800">
            Não foi possível carregar: {falhas.join(', ')}. Os números dessas fontes aparecem como "—" até a próxima tentativa.
          </p>
          <button
            type="button"
            onClick={carregarDados}
            className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-800 shrink-0"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* 2. CARTÕES KPI — redesenhados: número grande, ícone, tendência
          real vs. período anterior, mini-gráfico e elevação no hover */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 items-stretch">
        <CartaoKpi
          titulo={`Faturamento (${periodo === '7d' ? '7d' : 'Mês'})`}
          icone={<IconeDinheiro />}
          iconeFundo="bg-emerald-700"
          barra="bg-gradient-to-r from-[#0A2E1F] via-emerald-600 to-emerald-400"
          valor={falhou('pedidos') ? '—' : formatarMoeda(metricasFinanceiras.entradas)}
          chip={
            <ChipTendencia
              atual={metricasFinanceiras.entradas}
              anterior={metricasAnteriores.entradas}
              carregando={carregando}
              indisponivel={falhou('pedidos')}
            />
          }
          subtitulo="Pedidos pagos no período · vs. período anterior"
          spark={<MiniGrafico dados={sparkFaturamento} cor="#047857" id="gradSparkFat" />}
          carregando={carregando}
          atraso="60ms"
        />

        <CartaoKpi
          titulo={`Saídas / Custos (${periodo === '7d' ? '7d' : 'Mês'})`}
          icone={<IconeSaida />}
          iconeFundo="bg-zinc-900"
          barra="bg-gradient-to-r from-red-700 via-red-500 to-red-300"
          valor={falhou('financeiro') ? '—' : formatarMoeda(metricasFinanceiras.saidas)}
          chip={
            <ChipTendencia
              atual={metricasFinanceiras.saidas}
              anterior={metricasAnteriores.saidas}
              invertido
              carregando={carregando}
              indisponivel={falhou('financeiro')}
            />
          }
          subtitulo="Despesas lançadas no financeiro · vs. período anterior"
          spark={<MiniGrafico dados={sparkSaidas} cor="#b91c1c" id="gradSparkSai" />}
          carregando={carregando}
          atraso="120ms"
        />

        <CartaoKpi
          titulo={`Saldo Líquido (${periodo === '7d' ? '7d' : 'Mês'})`}
          icone={<IconeSaldo />}
          iconeFundo="bg-[#0A2E1F]"
          barra="bg-gradient-to-r from-[#0A2E1F] via-emerald-700 to-emerald-500"
          valor={
            falhou('pedidos') || falhou('financeiro') ? (
              '—'
            ) : (
              <span className={metricasFinanceiras.saldo >= 0 ? 'text-zinc-900' : 'text-red-600'}>
                {formatarMoeda(metricasFinanceiras.saldo)}
              </span>
            )
          }
          chip={
            <ChipTendencia
              atual={metricasFinanceiras.saldo}
              anterior={metricasAnteriores.saldo}
              carregando={carregando}
              indisponivel={falhou('pedidos') || falhou('financeiro')}
            />
          }
          subtitulo={`Margem ${falhou('pedidos') ? '—' : `${metricasFinanceiras.margem}%`} sobre as entradas · vs. período anterior`}
          spark={<MiniGrafico dados={sparkSaldo} cor="#0A2E1F" id="gradSparkSal" />}
          carregando={carregando}
          atraso="180ms"
        />

        <CartaoKpi
          titulo={`Entrada de Leads (${periodo === '7d' ? '7d' : 'Mês'})`}
          icone={<IconeLeads />}
          iconeFundo="bg-emerald-600"
          barra="bg-gradient-to-r from-emerald-800 via-emerald-500 to-emerald-300"
          valor={falhou('leads') ? '—' : metricasLeads.total}
          chip={
            <ChipTendencia
              atual={metricasLeads.total}
              anterior={metricasAnteriores.leads}
              carregando={carregando}
              indisponivel={falhou('leads')}
            />
          }
          subtitulo={falhou('leads') ? 'Contatos recebidos no período' : `${metricasLeads.concluidos} fechados no período · vs. período anterior`}
          spark={<MiniGrafico dados={sparkLeads} cor="#059669" id="gradSparkLead" />}
          carregando={carregando}
          atraso="240ms"
        />
      </div>

      {/* 3. GRÁFICOS — maiores, com gradiente, animação e tooltip escuro */}
      <div
        className="animacao-entrada grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch"
        style={{ animationDelay: '300ms' }}
      >
        {/* Gráfico principal (8 colunas) */}
        <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm transition-shadow duration-300 hover:shadow-lg lg:col-span-8 flex flex-col min-w-0 sm:p-7">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h3 className="text-xl font-extrabold tracking-tight text-zinc-900">
                {visaoGrafico === 'leads'
                  ? 'Fluxo de Contatos'
                  : 'Faturamento × Saídas'}
              </h3>
              <p className="mt-0.5 text-xs text-zinc-400">
                {visaoGrafico === 'leads'
                  ? 'Leads recebidos por dia — passe o mouse para ver o detalhe.'
                  : 'Área verde: faturamento · Barras escuras: saídas — passe o mouse para ver os valores.'}
              </p>
              {/* Totais do gráfico — resumo visual imediato */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {visaoGrafico === 'financeiro' ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-800">
                      <span className="h-2 w-2 rounded-full bg-emerald-600" />
                      Faturamento {carregando ? '…' : falhou('pedidos') ? '—' : formatarMoeda(metricasFinanceiras.entradas)}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 border border-zinc-200 px-3 py-1 text-[11px] font-bold text-zinc-700">
                      <span className="h-2 w-2 rounded-full bg-zinc-900" />
                      Saídas {carregando ? '…' : falhou('financeiro') ? '—' : formatarMoeda(metricasFinanceiras.saidas)}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0A2E1F] px-3 py-1 text-[11px] font-bold text-white">
                      Saldo {carregando ? '…' : falhou('pedidos') || falhou('financeiro') ? '—' : formatarMoeda(metricasFinanceiras.saldo)}
                    </span>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-800">
                    <span className="h-2 w-2 rounded-full bg-emerald-600" />
                    {carregando ? '…' : falhou('leads') ? '—' : `${metricasLeads.total} leads no período · ${metricasLeads.concluidos} fechados`}
                  </span>
                )}
              </div>
            </div>

            {/* Alternador Leads vs Financeiro */}
            <div className="flex shrink-0 rounded-xl bg-zinc-100 p-1 self-start">
              <button
                onClick={() => setVisaoGrafico('leads')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all ${
                  visaoGrafico === 'leads'
                    ? 'bg-[#0A2E1F] text-white shadow-md'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                Leads
              </button>
              <button
                onClick={() => setVisaoGrafico('financeiro')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all ${
                  visaoGrafico === 'financeiro'
                    ? 'bg-[#0A2E1F] text-white shadow-md'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                Faturamento (R$)
              </button>
            </div>
          </div>

          {/* Área do gráfico */}
          <div className="mt-5 h-80 w-full min-w-0">
            {carregando ? (
              <div className="h-full w-full animate-pulse rounded-3xl bg-gradient-to-br from-zinc-100 via-zinc-50 to-emerald-50/60" />
            ) : (visaoGrafico === 'leads' && falhou('leads')) || (visaoGrafico === 'financeiro' && falhou('pedidos')) ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-zinc-200 text-center">
                <p className="text-xs font-medium text-zinc-400">Não foi possível carregar este gráfico.</p>
                <button
                  type="button"
                  onClick={carregarDados}
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-800"
                >
                  Tentar novamente
                </button>
              </div>
            ) : visaoGrafico === 'financeiro' ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={serieCompleta} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradFaturamento" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#059669" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#059669" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#f4f4f5" strokeDasharray="3 3" />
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
                    width={64}
                    tick={{ fontSize: 12, fill: '#a1a1aa' }}
                    tickFormatter={formatarEixoReais}
                  />
                  <Tooltip
                    cursor={{ fill: '#ecfdf5' }}
                    content={<TooltipCombinado formatar={formatarMoeda} />}
                  />
                  <Area
                    type="monotone"
                    dataKey="faturamento"
                    name="Faturamento"
                    stroke="#047857"
                    strokeWidth={3}
                    fill="url(#gradFaturamento)"
                    animationDuration={900}
                    animationEasing="ease-out"
                  />
                  <Bar
                    dataKey="saidas"
                    name="Saídas"
                    fill="#0A2E1F"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={26}
                    animationDuration={900}
                    animationEasing="ease-out"
                  />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={serieCompleta} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradLeads" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#059669" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#059669" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#f4f4f5" strokeDasharray="3 3" />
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
                    width={48}
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: '#a1a1aa' }}
                  />
                  <Tooltip
                    cursor={{ fill: '#ecfdf5' }}
                    content={<TooltipGrafico modo="leads" formatar={formatarMoeda} />}
                  />
                  <Area
                    type="monotone"
                    dataKey="leads"
                    name="Leads"
                    stroke="#047857"
                    strokeWidth={3}
                    fill="url(#gradLeads)"
                    animationDuration={900}
                    animationEasing="ease-out"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Rosca (4 colunas) — maior, com legenda e valores */}
        <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm transition-shadow duration-300 hover:shadow-lg lg:col-span-4 flex flex-col min-w-0 sm:p-7">
          <div className="min-w-0">
            <h3 className="text-xl font-extrabold tracking-tight text-zinc-900">
              {visaoGrafico === 'leads' ? 'Taxa de Atendimento' : 'Margem Operacional'}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-400">
              {visaoGrafico === 'leads'
                ? 'Proporção de contatos atendidos no período.'
                : 'Percentual líquido sobre as receitas do período.'}
            </p>
          </div>

          <div className="relative mx-auto my-6 flex items-center justify-center">
            {carregando ? (
              <div className="h-52 w-52 animate-pulse rounded-full bg-gradient-to-br from-zinc-100 to-emerald-50/60" />
            ) : (
              <>
                <div className="h-56 w-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Tooltip content={<TooltipDonut />} />
                      <Pie
                        data={dadosDonut}
                        dataKey="valor"
                        nameKey="nome"
                        innerRadius={76}
                        outerRadius={104}
                        paddingAngle={4}
                        cornerRadius={6}
                        strokeWidth={0}
                        animationDuration={900}
                        animationEasing="ease-out"
                      >
                        <Cell fill="#047857" />
                        <Cell fill="#e4e4e7" />
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="pointer-events-none absolute text-center">
                  <span className="block text-4xl font-extrabold tracking-tight text-zinc-900">
                    {percentualDonut}%
                  </span>
                  <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    {visaoGrafico === 'leads' ? 'Atendidos' : 'Margem'}
                  </p>
                </div>
              </>
            )}
          </div>

          {/* Legenda com valores — sem inventar: vem das métricas reais */}
          <div className="space-y-2.5 border-t border-zinc-100 pt-5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-zinc-500">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-700" />
                <span className="truncate">{visaoGrafico === 'leads' ? 'Contatos atendidos' : 'Margem operacional'}</span>
              </span>
              <span className="font-extrabold text-zinc-900 whitespace-nowrap">
                {carregando ? '…' : `${percentualDonut}%`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-zinc-500">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-zinc-300" />
                <span className="truncate">{visaoGrafico === 'leads' ? 'Aguardando atendimento' : 'Saídas sobre entradas'}</span>
              </span>
              <span className="font-extrabold text-zinc-900 whitespace-nowrap">
                {carregando ? '…' : `${Math.max(0, 100 - percentualDonut)}%`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-50/70 px-3 py-2.5">
              <span className="text-xs font-semibold text-emerald-800">
                {visaoGrafico === 'leads' ? 'Total no período' : 'Saldo no período'}
              </span>
              <span className="text-sm font-extrabold text-emerald-900 whitespace-nowrap">
                {carregando
                  ? '…'
                  : visaoGrafico === 'leads'
                    ? `${metricasLeads.total} leads`
                    : falhou('pedidos') || falhou('financeiro')
                      ? '—'
                      : formatarMoeda(metricasFinanceiras.saldo)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. TABELAS RÁPIDAS: ÚLTIMOS LEADS E ÚLTIMAS DESPESAS */}
      <div
        className="animacao-entrada grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch"
        style={{ animationDelay: '360ms' }}
      >
        {/* Tabela de Leads */}
        <div className="overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-sm transition-shadow duration-300 hover:shadow-lg min-w-0 flex flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-zinc-100 bg-gradient-to-r from-emerald-50/60 to-transparent p-6">
            <h3 className="text-lg font-extrabold tracking-tight text-zinc-900">Últimos Contatos Recebidos</h3>
            <a
              href="/dashboard/leads"
              className="shrink-0 whitespace-nowrap rounded-full bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-800"
            >
              Ver leads →
            </a>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-100 bg-zinc-50 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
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
                      <div className="mt-3 h-4 w-1/2 animate-pulse rounded bg-zinc-200/70" />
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
                    <tr key={lead.id || idx} className="transition-colors hover:bg-emerald-50/40">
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
        <div className="overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-sm transition-shadow duration-300 hover:shadow-lg min-w-0 flex flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-zinc-100 bg-gradient-to-r from-zinc-100/70 to-transparent p-6">
            <h3 className="text-lg font-extrabold tracking-tight text-zinc-900">Últimas Despesas</h3>
            <a
              href="/dashboard/financeiro"
              className="shrink-0 whitespace-nowrap rounded-full bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-zinc-700"
            >
              Ver financeiro →
            </a>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-100 bg-zinc-50 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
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
                      <div className="mt-3 h-4 w-1/2 animate-pulse rounded bg-zinc-200/70" />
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
                    <tr key={item.id || idx} className="transition-colors hover:bg-zinc-50">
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
