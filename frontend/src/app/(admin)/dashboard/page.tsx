'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type { ReactNode } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { apiFetch } from '@/services/api';
import PainelVendasPendencias from './components/PainelVendasPendencias'; // 🧭 PACOTE ADMIN 1: vendas + pendências + ranking

// ============================================================
// 🎨 DESIGN v3 (06/12/2026) — tela inicial DO PAINEL, desenho
// APROVADO pelo dono na prévia "previa-do-painel-ark"
// ============================================================
// O dono rejeitou as v1 e v2 por parecerem "básicas" e aprovou
// a prévia em tela cheia ("É disso que estou falando"): fundo
// verde bem profundo sobre preto, dourado (do logo oficial da
// Ark) como contraste, sensação de MUNDO TRIDIMENSIONAL real e
// minimalista. Esta versão leva esse desenho para o código real:
//   1. FOLHA ESCURA de borda a borda: a tela inicial vira um
//      painel verde-escuro profundo (#050D08) dentro do layout
//      claro — brilho esmeralda no topo, cartões com camadas,
//      sombras profundas e leve inclinação 3D ao passar o mouse.
//   2. GRÁFICO FINANCEIRO 3D (SVG próprio, sem biblioteca 3D):
//      faturamento em área com gradiente verde; saídas em BLOCOS
//      ISOMÉTRICOS dourados (frente + topo + lateral), com
//      tooltip próprio (faturamento, saídas e saldo do balde) e
//      animação de crescimento dos blocos.
//   3. ROSCA 3D (SVG próprio): espessura (extrusão deslocada),
//      sombra no chão, brilho em gradiente e legenda CLICÁVEL que
//      destaca o segmento (como na prévia).
//   4. VITRINE DO PÁTIO em blocos 3D: os 6 produtos REAIS do
//      catálogo (nome + preço por peça vindos de /api/site/config),
//      altura proporcional ao preço (escala raiz quadrada), Poste
//      Duplo B em dourado (o mais caro). NÃO é estoque: o sistema
//      não guarda quantidade — a altura representa o PREÇO.
//   5. PERÍODO 7 dias / Mês atual / 12 meses, funcional de
//      verdade (muda as janelas buscadas nas 3 fontes).
//   6. CONTADORES ANIMADOS nos KPIs ao trocar de período.
//   7. MARCAÇÃO SUAVE (pedido do dono, aprovado na prévia):
//      seletor de período e alternador Leads/Faturamento com
//      ativo em verde bem translúcido, sem sombra e sem fundo
//      sólido; hover quase invisível. A barra lateral continua
//      no layout.tsx — o estado suave dela NÃO está neste
//      arquivo (é uma troca pequena em layout.tsx, arquivo
//      separado, fora do escopo deste pacote).
// O QUE NÃO MUDOU: fontes de dados (pedidos pagos via
// /api/pedidos, /api/finance?month=, /api/leads — nunca
// /api/financeiro, que não existe), auth via apiFetch, Recharts
// ^3.8.1 (já instalado, nenhuma dependência nova), skeleton
// elegante (nunca zero falso) e erro com "Tentar novamente".
// NENHUM número inventado: tendências e percentuais só de dados
// reais; sem base, mostra "—".

const STATUS_PAGO = ['PAGAMENTO_CONFIRMADO', 'EM_PREPARO', 'PRONTO_RETIRADA', 'EM_ENTREGA', 'ENTREGUE'];

// Paleta v3 — verde profundo + dourado do logo (uso moderado).
// (Os dourados vivem nos literais CORES_BLOCO_OURO e nos
// gradientes dos SVGs; aqui ficam só os verdes usados no código.)
const COR = {
  verdeVivo: '#1A7A3A',
  verdeClaro: '#2FD67A',
};

// Balde do gráfico (um por dia / semana / mês).
type Balde = {
  rotulo: string;
  faturamento: number;
  saidas: number;
  leads: number;
  saldo: number;
  detalhe: string;
  inicio: Date;
  fim: Date;
};

// Tooltip da visão de leads (1 série) — versão escura.
function TooltipGrafico({ active, payload, label, modo, formatar }: any) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  const valor = payload[0]?.value ?? 0;
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0E2418] px-4 py-3 text-white shadow-2xl">
      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">{label}</p>
      <p className="text-sm font-bold">
        {modo === 'leads' ? `${valor} lead${valor === 1 ? '' : 's'}` : formatar(valor)}
      </p>
      {item?.detalhe && item.detalhe !== 'Sem registros' && (
        <p className="max-w-[200px] truncate text-[11px] text-zinc-400">{item.detalhe}</p>
      )}
    </div>
  );
}

// Mini-gráfico (sparkline) dos cartões KPI — área com gradiente,
// sem eixos, sem tooltip. Só visual, sem números novos.
function MiniGrafico({ dados, cor, id }: { dados: number[]; cor: string; id: string }) {
  const pontos = dados.map((v, i) => ({ i, v }));
  return (
    <div className="h-8 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={pontos} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={cor} stopOpacity={0.3} />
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

// Selo de tendência — versão escura. "invertido" = subir é ruim
// (saídas: gastar mais é pior — então alta fica âmbar e queda,
// verde). Sem base real, mostra "—".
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
    return <span className="h-6 w-16 animate-pulse rounded-full bg-white/10" />;
  }
  if (indisponivel) {
    return (
      <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-zinc-500">
        —
      </span>
    );
  }
  const pct = variacaoPercentual(atual, anterior);
  if (pct === null) {
    return (
      <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-zinc-500">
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
          ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300'
          : 'border-amber-400/25 bg-amber-400/10 text-amber-300'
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

// Contador animado: desliza do valor anterior para o novo em ~600ms
// quando o período muda. Só anima quando "ativo" (dados carregados);
// fora disso devolve o valor direto, sem animar.
function useNumeroAnimado(valor: number, ativo: boolean): number {
  const [exibido, setExibido] = useState(valor);
  const anteriorRef = useRef(valor);
  useEffect(() => {
    if (!ativo) {
      anteriorRef.current = valor;
      setExibido(valor);
      return;
    }
    const de = anteriorRef.current;
    anteriorRef.current = valor;
    if (de === valor) {
      setExibido(valor);
      return;
    }
    const inicio = performance.now();
    const duracao = 600;
    let raf = 0;
    const passo = (t: number) => {
      const p = Math.min(1, (t - inicio) / duracao);
      const e = 1 - Math.pow(1 - p, 3);
      setExibido(de + (valor - de) * e);
      if (p < 1) raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [valor, ativo]);
  return exibido;
}

// ============================================================
// 🧱 BLOCO 3D ISOMÉTRICO (SVG puro — sem biblioteca 3D)
// ============================================================
// Um bloco é 3 polígonos: frente + topo + lateral. A profundidade
// (dx, dy) é a mesma para todos — é o que dá a sensação de mundo
// tridimensional. A animação de crescimento usa transform-box:
// fill-box com origem embaixo (classe .bloco-3d no <style>).
function Bloco3D({
  x,
  baseY,
  largura,
  altura,
  cores,
  atraso = '0ms',
  opacidade = 1,
}: {
  x: number;
  baseY: number;
  largura: number;
  altura: number;
  cores: { frente: string; topo: string; lateral: string };
  atraso?: string;
  opacidade?: number;
}) {
  const dx = 9;
  const dy = 7;
  const topoY = baseY - altura;
  return (
    <g className="bloco-3d" style={{ animationDelay: atraso, opacity: opacidade }}>
      {/* lateral direita (mais escura) */}
      <polygon
        points={`${x + largura},${topoY} ${x + largura + dx},${topoY - dy} ${x + largura + dx},${baseY - dy} ${x + largura},${baseY}`}
        fill={cores.lateral}
      />
      {/* topo (mais claro) */}
      <polygon
        points={`${x},${topoY} ${x + dx},${topoY - dy} ${x + largura + dx},${topoY - dy} ${x + largura},${topoY}`}
        fill={cores.topo}
      />
      {/* frente */}
      <rect x={x} y={topoY} width={largura} height={altura} fill={cores.frente} rx={2} />
    </g>
  );
}

const CORES_BLOCO_OURO = { frente: '#D99A2B', topo: '#F6C87A', lateral: '#8A5A17' };
const CORES_BLOCO_VERDE = { frente: '#1A7A3A', topo: '#2FD67A', lateral: '#0A2E1F' };

// ============================================================
// 📈 GRÁFICO FINANCEIRO 3D (SVG próprio)
// ============================================================
// Faturamento: área com gradiente verde + linha. Saídas: blocos
// isométricos DOURADOS por balde. Tooltip próprio ao passar o
// mouse (faturamento, saídas e saldo do balde). Sem dados no
// período, mostra o estado vazio — nunca inventa valores.
function GraficoFinanceiro3D({ dados, formatar }: { dados: Balde[]; formatar: (v: number) => string }) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const LARG = 760;
  const ALT = 320;
  const ESQ = 58;
  const DIR = 16;
  const TOPO = 20;
  const BASE = 34;
  const larguraGraf = LARG - ESQ - DIR;
  const alturaGraf = ALT - TOPO - BASE;
  const teto = Math.max(1, ...dados.map((d) => Math.max(d.faturamento, d.saidas))) * 1.12;
  const y = (v: number) => TOPO + alturaGraf - (v / teto) * alturaGraf;
  const passo = larguraGraf / Math.max(1, dados.length);
  const centro = (i: number) => ESQ + passo * i + passo / 2;
  const semDados = dados.every((d) => d.faturamento === 0 && d.saidas === 0);

  const formatarEixo = (v: number) =>
    v >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${Math.round(v)}`;

  const linhaFat =
    dados.length > 0
      ? `M ${centro(0)},${y(dados[0].faturamento)} ` +
        dados.slice(1).map((d, i) => `L ${centro(i + 1)},${y(d.faturamento)}`).join(' ')
      : '';
  const areaFat =
    dados.length > 0
      ? `${linhaFat} L ${centro(dados.length - 1)},${TOPO + alturaGraf} L ${centro(0)},${TOPO + alturaGraf} Z`
      : '';

  if (semDados) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/10 text-center">
        <p className="text-xs font-medium text-zinc-500">Sem registros financeiros neste período.</p>
        <p className="text-[11px] text-zinc-600">Pedidos pagos e despesas lançadas aparecem aqui.</p>
      </div>
    );
  }

  const baldeAtivo = ativo !== null ? dados[ativo] : null;
  const esquerdaTooltip = baldeAtivo ? Math.min(88, Math.max(8, (centro(ativo as number) / LARG) * 100)) : 0;

  return (
    <div className="relative h-full w-full">
      <svg
        viewBox={`0 0 ${LARG} ${ALT}`}
        preserveAspectRatio="none"
        className="h-full w-full"
        onMouseLeave={() => setAtivo(null)}
      >
        <defs>
          <linearGradient id="gradAreaFat3d" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={COR.verdeClaro} stopOpacity={0.38} />
            <stop offset="100%" stopColor={COR.verdeClaro} stopOpacity={0.02} />
          </linearGradient>
          <linearGradient id="gradOuroFrente" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#EFB95A" />
            <stop offset="100%" stopColor="#C98A2E" />
          </linearGradient>
        </defs>

        {/* grade horizontal + rótulos do eixo Y */}
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line
              x1={ESQ}
              x2={LARG - DIR}
              y1={TOPO + alturaGraf * (1 - f)}
              y2={TOPO + alturaGraf * (1 - f)}
              stroke="rgba(255,255,255,0.07)"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={ESQ - 8}
              y={TOPO + alturaGraf * (1 - f) + 4}
              textAnchor="end"
              fill="#6B8271"
              fontSize={11}
            >
              {formatarEixo(teto * f)}
            </text>
          </g>
        ))}

        {/* área do faturamento */}
        <path d={areaFat} fill="url(#gradAreaFat3d)" className="surgir" />
        <path
          d={linhaFat}
          fill="none"
          stroke={COR.verdeClaro}
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className="surgir"
        />

        {/* blocos dourados das saídas */}
        {dados.map((d, i) => {
          const larguraBloco = Math.min(30, passo * 0.42);
          const alturaBloco = Math.max(d.saidas > 0 ? 6 : 0, (d.saidas / teto) * alturaGraf);
          return (
            <Bloco3D
              key={i}
              x={centro(i) - larguraBloco / 2}
              baseY={TOPO + alturaGraf}
              largura={larguraBloco}
              altura={alturaBloco}
              cores={{ frente: 'url(#gradOuroFrente)', topo: CORES_BLOCO_OURO.topo, lateral: CORES_BLOCO_OURO.lateral }}
              atraso={`${i * 70}ms`}
              opacidade={ativo === null || ativo === i ? 1 : 0.45}
            />
          );
        })}

        {/* guia vertical + ponto no balde ativo */}
        {baldeAtivo && (
          <g>
            <line
              x1={centro(ativo as number)}
              x2={centro(ativo as number)}
              y1={TOPO}
              y2={TOPO + alturaGraf}
              stroke="rgba(255,255,255,0.25)"
              strokeWidth={1}
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
            <circle cx={centro(ativo as number)} cy={y(baldeAtivo.faturamento)} r={5} fill="#07130C" stroke={COR.verdeClaro} strokeWidth={2.5} />
          </g>
        )}

        {/* zonas de hover por balde */}
        {dados.map((d, i) => (
          <rect
            key={`h${i}`}
            x={ESQ + passo * i}
            y={TOPO}
            width={passo}
            height={alturaGraf}
            fill="transparent"
            onMouseEnter={() => setAtivo(i)}
          />
        ))}

        {/* rótulos do eixo X */}
        {dados.map((d, i) => (
          <text
            key={`x${i}`}
            x={centro(i)}
            y={ALT - 10}
            textAnchor="middle"
            fill="#8FB59D"
            fontSize={11}
          >
            {d.rotulo}
          </text>
        ))}
      </svg>

      {/* tooltip do balde ativo */}
      {baldeAtivo && (
        <div
          className="pointer-events-none absolute top-2 z-10 -translate-x-1/2 rounded-2xl border border-white/10 bg-[#0E2418] px-4 py-3 shadow-2xl"
          style={{ left: `${esquerdaTooltip}%` }}
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">{baldeAtivo.rotulo}</p>
          <div className="mt-2 space-y-1.5 text-xs font-bold text-white">
            <p className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400" />
              Faturamento · {formatar(baldeAtivo.faturamento)}
            </p>
            <p className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-400" />
              Saídas · {formatar(baldeAtivo.saidas)}
            </p>
            <p className="flex items-center gap-2 border-t border-white/10 pt-1.5 text-zinc-200">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-white" />
              Saldo · {formatar(baldeAtivo.saldo)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================
// 🍩 ROSCA 3D (SVG próprio)
// ============================================================
// Espessura: o mesmo arco deslocado para baixo em cor escura.
// Sombra no chão: elipse desfocada. Legenda clicável: tocar num
// segmento destaca o arco correspondente e esmaece o outro.
function Rosca3D({
  percentual,
  rotulo,
  carregando,
  legendaValor,
  legendaRestante,
  resumoRotulo,
  resumoValor,
}: {
  percentual: number;
  rotulo: string;
  carregando: boolean;
  legendaValor: string;
  legendaRestante: string;
  resumoRotulo: string;
  resumoValor: string;
}) {
  const [segmento, setSegmento] = useState<'valor' | 'restante'>('valor');
  const r = 84;
  const C = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, percentual));
  const resto = Math.max(0, 100 - pct);

  return (
    <div>
      <div className="relative mx-auto my-4 flex items-center justify-center">
        {/* sombra no chão */}
        <div aria-hidden className="absolute bottom-1 h-4 w-40 rounded-[100%] bg-black/70 blur-md" />
        {carregando ? (
          <div className="h-56 w-56 animate-pulse rounded-full bg-white/[0.04]" />
        ) : (
          <>
            <svg viewBox="0 0 220 220" className="h-56 w-56">
              <defs>
                <linearGradient id="gradRosca3d" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor={COR.verdeClaro} />
                  <stop offset="100%" stopColor={COR.verdeVivo} />
                </linearGradient>
              </defs>
              {/* extrusão: arco do valor deslocado para baixo (espessura) */}
              <circle
                cx="110"
                cy="116"
                r={r}
                fill="none"
                stroke="#04120A"
                strokeWidth={26}
                strokeDasharray={`${(C * pct) / 100} ${C}`}
                transform="rotate(-90 110 116)"
                strokeLinecap="round"
              />
              {/* trilho */}
              <circle cx="110" cy="110" r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={26} />
              {/* arco restante */}
              <circle
                cx="110"
                cy="110"
                r={r}
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth={26}
                strokeDasharray={`${(C * resto) / 100} ${C}`}
                strokeDashoffset={-(C * pct) / 100}
                transform="rotate(-90 110 110)"
                style={{ opacity: segmento === 'valor' ? 0.4 : 1, transition: 'opacity .3s ease' }}
                onMouseEnter={() => setSegmento('restante')}
              />
              {/* arco valor */}
              <circle
                cx="110"
                cy="110"
                r={r}
                fill="none"
                stroke="url(#gradRosca3d)"
                strokeWidth={26}
                strokeDasharray={`${(C * pct) / 100} ${C}`}
                transform="rotate(-90 110 110)"
                strokeLinecap="round"
                style={{
                  opacity: segmento === 'restante' ? 0.4 : 1,
                  transition: 'stroke-dasharray .9s ease, opacity .3s ease',
                }}
                onMouseEnter={() => setSegmento('valor')}
              />
            </svg>
            <div className="pointer-events-none absolute text-center">
              <span className="block text-4xl font-extrabold tracking-tight text-white">{pct}%</span>
              <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500">{rotulo}</p>
            </div>
          </>
        )}
      </div>

      {/* legenda clicável */}
      <div className="space-y-2 border-t border-white/10 pt-5 text-sm">
        <button
          type="button"
          onClick={() => setSegmento('valor')}
          className={`flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left transition-colors ${
            segmento === 'valor' ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2 text-zinc-400">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400" />
            <span className="truncate">{legendaValor}</span>
          </span>
          <span className="font-extrabold whitespace-nowrap text-white">{carregando ? '…' : `${pct}%`}</span>
        </button>
        <button
          type="button"
          onClick={() => setSegmento('restante')}
          className={`flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left transition-colors ${
            segmento === 'restante' ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2 text-zinc-400">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-zinc-500" />
            <span className="truncate">{legendaRestante}</span>
          </span>
          <span className="font-extrabold whitespace-nowrap text-white">{carregando ? '…' : `${resto}%`}</span>
        </button>
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-400/10 px-3 py-2.5">
          <span className="text-xs font-semibold text-emerald-200">{resumoRotulo}</span>
          <span className="text-sm font-extrabold whitespace-nowrap text-emerald-100">{carregando ? '…' : resumoValor}</span>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// 🪵 VITRINE DO PÁTIO em blocos 3D — produtos REAIS do catálogo
// ============================================================
// A altura do bloco representa o PREÇO por peça (escala raiz
// quadrada, para os preços pequenos não sumirem ao lado do Poste
// de R$ 150). O produto mais caro fica dourado; os demais, verdes.
// NÃO é quantidade em estoque: o sistema não guarda quantidade.
type ProdutoVitrine = {
  id?: string;
  nome: string;
  preco?: string | number;
  categoria?: string;
  visivel?: boolean;
  imagemUrl?: string;
  etiqueta?: string;
};

// Rótulo legível da categoria que vem do servidor (minúscula).
const ROTULO_CATEGORIA_VITRINE: Record<string, string> = {
  innatura: 'In Natura',
  tratado: 'Tratado',
  rural: 'Rural',
  lenha: 'Lenha / Biomassa',
};

function GraficoVitrine3D({
  produtos,
  carregando,
  falhou,
  aoTentar,
  formatar,
  extrairValor,
}: {
  produtos: ProdutoVitrine[];
  carregando: boolean;
  falhou: boolean;
  aoTentar: () => void;
  formatar: (v: number) => string;
  extrairValor: (item: any) => number;
}) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const LARG = 720;
  const ALT = 250;
  const ESQ = 10;
  const DIR = 20;
  const TOPO = 26;
  const BASE = 44;
  const alturaGraf = ALT - TOPO - BASE;

  const ordenados = useMemo(
    () =>
      [...produtos]
        .filter((p) => p.visivel !== false && p.nome)
        .sort((a, b) => extrairValor({ preco: b.preco }) - extrairValor({ preco: a.preco })),
    [produtos, extrairValor]
  );
  const maxPreco = Math.max(1, ...ordenados.map((p) => extrairValor({ preco: p.preco })));
  const passo = (LARG - ESQ - DIR) / Math.max(1, ordenados.length);
  const centro = (i: number) => ESQ + passo * i + passo / 2;

  if (carregando) {
    return (
      <div className="flex h-56 w-full items-end justify-around gap-4">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="w-12 animate-pulse rounded-t-xl bg-white/[0.06]"
            style={{ height: `${40 + ((i * 37) % 90)}px` }}
          />
        ))}
      </div>
    );
  }

  if (falhou) {
    return (
      <div className="flex h-56 w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/10 text-center">
        <p className="text-xs font-medium text-zinc-400">Não foi possível carregar os produtos da vitrine.</p>
        <button
          type="button"
          onClick={aoTentar}
          className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-xs font-bold text-emerald-100 transition-colors hover:bg-emerald-400/20"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (ordenados.length === 0) {
    return (
      <div className="flex h-56 w-full items-center justify-center rounded-2xl border border-dashed border-white/10">
        <p className="text-xs text-zinc-500">Nenhum produto visível na vitrine.</p>
      </div>
    );
  }

  const produtoAtivo = ativo !== null ? ordenados[ativo] : null;
  const esquerdaTooltip = produtoAtivo
    ? Math.min(86, Math.max(10, (centro(ativo as number) / LARG) * 100))
    : 0;

  return (
    <div className="relative h-full w-full">
      <svg viewBox={`0 0 ${LARG} ${ALT}`} preserveAspectRatio="none" className="h-full w-full">
        <defs>
          <linearGradient id="gradBlocoVerde" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2FD67A" />
            <stop offset="100%" stopColor="#1A7A3A" />
          </linearGradient>
          {/* O gradiente dourado é definido aqui também (e não só no
              gráfico financeiro), porque este SVG é independente: se
              a visão de leads estiver ativa, o outro gráfico nem
              existe no DOM e o bloco do Poste ficaria sem fill. */}
          <linearGradient id="gradOuroVitrine" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#EFB95A" />
            <stop offset="100%" stopColor="#C98A2E" />
          </linearGradient>
        </defs>
        {ordenados.map((p, i) => {
          const preco = extrairValor({ preco: p.preco });
          const alturaBloco = Math.max(18, (24 + 76 * Math.sqrt(preco / maxPreco)) * (alturaGraf / 100));
          const larguraBloco = Math.min(64, passo * 0.5);
          const dourado = i === 0; // o mais caro (Poste) fica dourado, como na prévia
          return (
            <g key={p.id || p.nome} onMouseEnter={() => setAtivo(i)} onMouseLeave={() => setAtivo(null)}>
              <Bloco3D
                x={centro(i) - larguraBloco / 2}
                baseY={TOPO + alturaGraf}
                largura={larguraBloco}
                altura={alturaBloco}
                cores={
                  dourado
                    ? { frente: 'url(#gradOuroVitrine)', topo: CORES_BLOCO_OURO.topo, lateral: CORES_BLOCO_OURO.lateral }
                    : { frente: 'url(#gradBlocoVerde)', topo: CORES_BLOCO_VERDE.topo, lateral: CORES_BLOCO_VERDE.lateral }
                }
                atraso={`${i * 80}ms`}
                opacidade={ativo === null || ativo === i ? 1 : 0.5}
              />
              <text
                x={centro(i)}
                y={TOPO + alturaGraf - alturaBloco - 12}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize={12}
                fontWeight={700}
              >
                {formatar(preco)}
              </text>
              <text x={centro(i)} y={ALT - 24} textAnchor="middle" fill="#8FB59D" fontSize={10.5}>
                {p.nome.length > 22 ? `${p.nome.slice(0, 21)}…` : p.nome}
              </text>
              <text x={centro(i)} y={ALT - 8} textAnchor="middle" fill="#6B8271" fontSize={10}>
                {ROTULO_CATEGORIA_VITRINE[(p.categoria || '').toLowerCase()] || p.categoria || 'Madeira'}
              </text>
            </g>
          );
        })}
      </svg>
      {produtoAtivo && (
        <div
          className="pointer-events-none absolute top-1 z-10 -translate-x-1/2 rounded-2xl border border-white/10 bg-[#0E2418] px-4 py-3 shadow-2xl"
          style={{ left: `${esquerdaTooltip}%` }}
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">{produtoAtivo.nome}</p>
          <p className="mt-1 text-sm font-bold text-white">{formatar(extrairValor({ preco: produtoAtivo.preco }))} a peça</p>
          <p className="text-[11px] text-zinc-400">{ROTULO_CATEGORIA_VITRINE[(produtoAtivo.categoria || '').toLowerCase()] || produtoAtivo.categoria || 'Madeira'} · retirada no pátio</p>
        </div>
      )}
    </div>
  );
}

// Cartão KPI v3: fundo verde profundo, camadas e sombra forte,
// inclinação 3D suave no hover (classe .cartao-3d), número grande
// com contador animado (o valor já chega animado pelo pai).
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
      className={`cartao-3d ${carregando ? '' : 'animacao-entrada'} group relative h-full overflow-hidden rounded-3xl border border-white/10 bg-[#0E2418] p-5 shadow-[0_18px_40px_rgba(0,0,0,0.45)]`}
      style={{ animationDelay: atraso }}
    >
      <div className={`absolute inset-x-0 top-0 h-1 ${barra}`} />
      <div className="flex items-start justify-between gap-2 pt-1">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white shadow-lg ${iconeFundo}`}>
          {icone}
        </span>
        {chip}
      </div>
      <p className="mt-3 text-[11px] font-bold uppercase tracking-wider text-zinc-500">{titulo}</p>
      <div className="mt-1">
        {carregando ? (
          <span className="block h-9 w-3/4 animate-pulse rounded-xl bg-white/10" />
        ) : (
          <span className="block break-words text-3xl font-extrabold leading-tight tracking-tight text-white">
            {valor}
          </span>
        )}
      </div>
      <div className="mt-1">
        {carregando ? (
          <div className="h-8 w-full animate-pulse rounded-xl bg-white/[0.06]" />
        ) : (
          spark
        )}
      </div>
      <p className="mt-1 text-[11px] text-zinc-500">{subtitulo}</p>
    </div>
  );
}

type Periodo = '7d' | '30d' | '12m';
const ROTULO_PERIODO: Record<Periodo, string> = { '7d': '7d', '30d': 'Mês', '12m': '12m' };


// ============================================================
// HUD CENTRO DE COMANDO (20/12/2026, pedido do dono: design
// tipo Homem de Ferro também no painel da Ark) — radar de
// raios como peça central, rosca e medidor circular, SVG
// próprio, verde/dourado luminoso. Só números reais já
// calculados na página; leitura do radar é proporcional ao
// maior valor do período (declarado na tela). Nada inventado.
// ============================================================
function RadarComando({
  eixos,
}: {
  eixos: { rotulo: string; valor: number; exibicao: string }[];
}) {
  const cx = 170;
  const cy = 160;
  const raio = 104;
  const max = Math.max(1, ...eixos.map((e) => e.valor));
  const ponto = (i: number, frac: number) => {
    const ang = (Math.PI * 2 * i) / eixos.length - Math.PI / 2;
    return [cx + Math.cos(ang) * raio * frac, cy + Math.sin(ang) * raio * frac] as const;
  };
  const poligono = (frac: number) =>
    eixos.map((_, i) => ponto(i, frac).join(',')).join(' ');
  const dados = eixos
    .map((e, i) => ponto(i, Math.max(0.04, e.valor / max)).join(','))
    .join(' ');
  return (
    <svg viewBox="0 0 340 320" className="mx-auto w-full max-w-[380px]" role="img" aria-label="Radar de raios do período">
      <g className="hud-girar" style={{ transformOrigin: '170px 160px' }}>
        <circle cx={cx} cy={cy} r={raio + 34} fill="none" stroke="rgba(212,175,55,0.4)" strokeWidth="9" strokeDasharray="64 24 16 24" />
        <circle cx={cx} cy={cy} r={raio + 18} fill="none" stroke="rgba(47,214,122,0.45)" strokeWidth="2" strokeDasharray="3 9" />
      </g>
      <g className="hud-girar-reverso" style={{ transformOrigin: '170px 160px' }}>
        <circle cx={cx} cy={cy} r={raio + 48} fill="none" stroke="rgba(232,193,90,0.28)" strokeWidth="3" strokeDasharray="110 46 18 46" />
      </g>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={poligono(f)} fill="none" stroke="rgba(47,214,122,0.22)" strokeWidth="1" />
      ))}
      {eixos.map((e, i) => {
        const [x, y] = ponto(i, 1);
        const [lx, ly] = ponto(i, 1.24);
        return (
          <g key={e.rotulo}>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(212,175,55,0.3)" strokeWidth="1" />
            <text x={lx} y={ly - 4} textAnchor="middle" fill="#e8c15a" fontSize="10" fontWeight="800" letterSpacing="1.5">
              {e.rotulo.toUpperCase()}
            </text>
            <text x={lx} y={ly + 11} textAnchor="middle" fill="#eaf5ee" fontSize="12" fontWeight="900">
              {e.exibicao}
            </text>
          </g>
        );
      })}
      <polygon points={dados} fill="rgba(47,214,122,0.20)" stroke="#2fd67a" strokeWidth="2.5" style={{ filter: 'drop-shadow(0 0 10px rgba(47,214,122,0.65))' }} />
      {eixos.map((e, i) => {
        const [x, y] = ponto(i, Math.max(0.04, e.valor / max));
        return <circle key={e.rotulo} cx={x} cy={y} r="4" fill="#e8c15a" style={{ filter: 'drop-shadow(0 0 7px rgba(232,193,90,0.9))' }} />;
      })}
      <circle cx={cx} cy={cy} r="17" fill="rgba(4,20,12,0.9)" stroke="rgba(212,175,55,0.65)" strokeWidth="1.5" />
      <circle cx={cx} cy={cy} r="6" fill="#2fd67a" style={{ filter: 'drop-shadow(0 0 9px rgba(47,214,122,1))' }} />
    </svg>
  );
}

function MedidorHud({ percentual, rotulo, detalhe }: { percentual: number; rotulo: string; detalhe: string }) {
  const pct = Math.max(0, Math.min(100, percentual));
  const arco = 2 * Math.PI * 52;
  return (
    <div className="flex flex-col items-center text-center">
      <svg viewBox="0 0 140 140" className="h-32 w-32" role="img" aria-label={rotulo}>
        <g className="hud-girar" style={{ transformOrigin: '70px 70px' }}>
          <circle cx="70" cy="70" r="64" fill="none" stroke="rgba(212,175,55,0.35)" strokeWidth="4" strokeDasharray="46 18 10 18" />
        </g>
        <circle cx="70" cy="70" r="52" fill="none" stroke="rgba(47,214,122,0.16)" strokeWidth="10" />
        <circle
          cx="70" cy="70" r="52" fill="none" stroke="#2fd67a" strokeWidth="10" strokeLinecap="butt"
          strokeDasharray={`${(pct / 100) * arco} ${arco}`}
          transform="rotate(-90 70 70)"
          style={{ filter: 'drop-shadow(0 0 9px rgba(47,214,122,0.8))' }}
        />
        <text x="70" y="76" textAnchor="middle" fill="#eaf5ee" fontSize="24" fontWeight="900">{pct}%</text>
      </svg>
      <p className="hud-rotulo mt-1">{rotulo}</p>
      <p className="mt-1 text-xs text-zinc-400">{detalhe}</p>
    </div>
  );
}

export default function DashboardPage() {
  const [periodo, setPeriodo] = useState<Periodo>('7d');
  const [visaoGrafico, setVisaoGrafico] = useState<'leads' | 'financeiro'>('leads');

  const [leads, setLeads] = useState<any[]>([]);
  const [pedidos, setPedidos] = useState<any[]>([]);
  const [despesas, setDespesas] = useState<any[]>([]);
  const [vitrine, setVitrine] = useState<ProdutoVitrine[]>([]);
  // Estoque do pátio (retrato do agora — fora do filtro de período).
  // GET /api/estoque/resumo: array na ordem da vitrine, estoqueAtual
  // null quando o produto ainda não tem movimentação.
  const [estoque, setEstoque] = useState<any[]>([]);
  const [carregando, setCarregando] = useState(true);
  // Falhas por fonte (ex.: ['financeiro']) — a tela mostra o aviso e
  // exibe "—" só nos números da fonte que falhou, nunca zero falso.
  const [falhas, setFalhas] = useState<string[]>([]);
  // Hora da última sincronização bem-sucedida (mostrada no cabeçalho).
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);

  // 📡 Busca Leads, Pedidos, Despesas e Vitrine das rotas reais.
  // v3: o financeiro busca os meses em PARALELO (Promise.allSettled)
  // porque o período de 12 meses toca até 24 meses (janela atual +
  // anterior); a busca sequencial da v2 ficaria lenta demais.
  const carregarDados = useCallback(async () => {
    setCarregando(true);
    setFalhas([]);
    const falhasLocais: string[] = [];
    try {
      const [resLeads, resPedidos, resConfig, resEstoque] = await Promise.all([
        apiFetch('/api/leads').catch(() => null),
        apiFetch('/api/pedidos').catch(() => null),
        apiFetch('/api/site/config').catch(() => null),
        apiFetch('/api/estoque/resumo').catch(() => null),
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

      // Vitrine real do catálogo (produtos + preços). GET público,
      // sem dado sensível — o apiFetch só acrescenta o token.
      if (resConfig && resConfig.ok) {
        const dataConfig = await resConfig.json();
        const lista = dataConfig?.produtosVitrine;
        setVitrine(Array.isArray(lista) ? lista : []);
      } else {
        falhasLocais.push('vitrine');
      }

      // Estoque do pátio: retrato do agora, sem filtro de período.
      // O resumo devolve o array cru (não embrulhado).
      if (resEstoque && resEstoque.ok) {
        const dataEstoque = await resEstoque.json();
        setEstoque(Array.isArray(dataEstoque) ? dataEstoque : []);
      } else {
        falhasLocais.push('estoque');
      }

      // /api/finance exige ?month=YYYY-MM — buscamos todos os meses
      // tocados pela janela atual E pela anterior (a tendência dos
      // cartões KPI compara com o período anterior).
      const agora = new Date();
      const inicioJanela =
        periodo === '7d'
          ? new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 6)
          : periodo === '30d'
            ? new Date(agora.getFullYear(), agora.getMonth(), 1)
            : new Date(agora.getFullYear(), agora.getMonth() - 11, 1);
      const duracaoMs = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), 23, 59, 59, 999).getTime() - inicioJanela.getTime();
      const inicioAnterior = new Date(inicioJanela.getTime() - duracaoMs);
      const meses = new Set<string>();
      const cursor = new Date(inicioAnterior.getFullYear(), inicioAnterior.getMonth(), 1);
      const fimMeses = new Date(agora.getFullYear(), agora.getMonth(), 1);
      while (cursor <= fimMeses) {
        meses.add(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`);
        cursor.setMonth(cursor.getMonth() + 1);
      }

      const resultados = await Promise.allSettled(
        [...meses].map(async (mes) => {
          const res = await apiFetch(`/api/finance?month=${mes}`);
          if (!res.ok) throw new Error(mes);
          const dados = await res.json();
          return Array.isArray(dados) ? dados : [];
        })
      );
      const todasDespesas: any[] = [];
      let falhouFinanceiro = false;
      for (const r of resultados) {
        if (r.status === 'fulfilled') todasDespesas.push(...r.value);
        else falhouFinanceiro = true;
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
  // useCallback: o GraficoVitrine3D ordena os produtos por ele e o
  // useMemo de ordenados depende desta referência.
  const extrairValor = useCallback((item: any): number => {
    const raw = item?.valor ?? item?.total ?? item?.preco ?? item?.quantia ?? 0;
    if (typeof raw === 'number') return raw;
    if (typeof raw === 'string') {
      const limpo = raw.replace(/[R$\s.]/g, '').replace(',', '.');
      const num = parseFloat(limpo);
      return isNaN(num) ? 0 : num;
    }
    return 0;
  }, []);

  const formatarMoeda = (valor: number) =>
    valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  // 📅 Janela do período selecionado: 7 dias corridos, mês atual
  // ou últimos 12 meses (do dia 1 do mês de 11 meses atrás até hoje).
  const janela = useMemo(() => {
    const agora = new Date();
    const fim = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), 23, 59, 59, 999);
    const inicio =
      periodo === '7d'
        ? new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 6)
        : periodo === '30d'
          ? new Date(agora.getFullYear(), agora.getMonth(), 1)
          : new Date(agora.getFullYear(), agora.getMonth() - 11, 1);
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
  }, [pedidosPagosFiltrados, despesasFiltradas, extrairValor]);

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
  }, [pedidos, despesas, leads, janela, extrairValor]);

  // 📈 Série completa do gráfico: um balde por dia (7d), por semana
  // (mês) ou por mês (12m), com faturamento, saídas, leads e saldo
  // — alimenta o gráfico principal e os sparklines dos cartões KPI.
  const serieCompleta: Balde[] = useMemo(() => {
    const nomesDias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const mesesCurtos = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const baldes: Balde[] = [];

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
    } else if (periodo === '12m') {
      for (let i = 0; i < 12; i++) {
        const ano = janela.inicio.getFullYear();
        const mes = janela.inicio.getMonth() + i;
        const primeiro = new Date(ano, mes, 1);
        const ultimo = new Date(ano, mes + 1, 0, 23, 59, 59, 999);
        baldes.push({
          rotulo: `${mesesCurtos[primeiro.getMonth()]}/${String(primeiro.getFullYear()).slice(2)}`,
          faturamento: 0,
          saidas: 0,
          leads: 0,
          saldo: 0,
          detalhe: 'Sem registros',
          inicio: primeiro,
          fim: ultimo,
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
  }, [periodo, janela, leadsFiltrados, pedidosPagosFiltrados, despesasFiltradas, extrairValor]);

  // Cálculo do Donut (alterna entre Taxa de Atendimento ou Margem Financeira)
  const percentualDonut =
    visaoGrafico === 'leads' ? metricasLeads.taxaResposta : metricasFinanceiras.margem;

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

  // Totais do estoque (retrato do agora — nunca filtrados por período).
  const totaisEstoque = useMemo(() => {
    const comSaldo = estoque.filter((p) => p.estoqueAtual !== null && p.estoqueAtual !== undefined);
    return {
      totalUnidades: comSaldo.reduce((s, p) => s + (Number(p.estoqueAtual) || 0), 0),
      abaixoDoMinimo: estoque.filter((p) => p.abaixoDoMinimo === true).length,
      semCadastro: estoque.filter((p) => p.estoqueAtual === null || p.estoqueAtual === undefined).length,
    };
  }, [estoque]);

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

  // Contadores animados dos KPIs (só animam com dados carregados).
  const fatAnimado = useNumeroAnimado(metricasFinanceiras.entradas, !carregando && !falhou('pedidos'));
  const saiAnimado = useNumeroAnimado(metricasFinanceiras.saidas, !carregando && !falhou('financeiro'));
  const salAnimado = useNumeroAnimado(metricasFinanceiras.saldo, !carregando && !falhou('pedidos') && !falhou('financeiro'));
  const leadsAnimado = useNumeroAnimado(metricasLeads.total, !carregando && !falhou('leads'));

  return (
    // Sem margem negativa: o respiro vem do <main> do layout
    // (p-4/6/8), igual em todas as telas. A margem negativa antiga
    // (-m-4/-6/-8) deixou de casar com o respiro novo do layout e
    // puxava o cabeçalho para baixo do topo fixo, colando o
    // conteúdo nas bordas (print do dono, 20/12/2026).
    <div className="relative min-w-0 w-full text-zinc-100">
      <style>{`
        @keyframes subirSuave { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
        .animacao-entrada { animation: subirSuave 0.5s ease backwards; }
        @keyframes crescerBloco { from { transform: scaleY(0); } to { transform: scaleY(1); } }
        .bloco-3d { transform-box: fill-box; transform-origin: 50% 100%; animation: crescerBloco 0.7s cubic-bezier(.22,1,.36,1) backwards; }
        @keyframes surgir { from { opacity: 0; } to { opacity: 1; } }
        .surgir { animation: surgir 0.8s ease backwards; }
        .cartao-3d { transition: transform .35s ease, box-shadow .35s ease, border-color .35s ease; }
        .cartao-3d:hover { transform: perspective(900px) rotateX(3deg) translateY(-4px); border-color: rgba(47,214,122,0.25); box-shadow: 0 26px 55px rgba(0,0,0,0.6); }
        /* MARCAÇÃO SUAVE (pedido do dono): ativo = verde bem
           translúcido, sem sombra e sem fundo sólido; hover quase
           invisível. Vale para o seletor de período e para o
           alternador Leads/Faturamento. */
        .btn-seg { color: #8A9B90; }
        .btn-seg:hover { color: #EAF5EE; background: rgba(255,255,255,0.04); }
        .btn-seg-ativo { background: rgba(47,214,122,0.13); color: #D1FAE5; }
      `}</style>

      <div className="relative min-w-0 w-full space-y-5 sm:space-y-6">
        {/* brilho esmeralda no topo — profundidade do fundo */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(26,122,58,0.28),transparent_65%)]" />

        {/* 1. CABEÇALHO */}
        <div
          className="animacao-entrada relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
          style={{ animationDelay: '0ms' }}
        >
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300">
              Ark Eucalipto · Gestão
            </p>
            <h1 className="mt-1 text-4xl font-extrabold tracking-tight text-white break-words">
              Painel de Controle
            </h1>
            <p className="mt-1.5 text-sm text-zinc-400">
              Visão integrada de conversão comercial e fluxo de caixa ·{' '}
              <span className="font-semibold text-zinc-200">{rotuloPeriodo}</span>
              {atualizadoEm && !carregando && (
                <span className="text-zinc-500">
                  {' '}· Atualizado às{' '}
                  {atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </p>
            <div className="mt-3 h-1 w-24 rounded-full bg-gradient-to-r from-[#0A2E1F] via-emerald-500 to-amber-400" />
          </div>

          {/* Seletor de período — marcação SUAVE (sem fundo sólido, sem sombra) */}
          <div className="flex shrink-0 rounded-2xl border border-white/10 bg-white/[0.04] p-1.5 self-start sm:self-center">
            <button
              onClick={() => setPeriodo('7d')}
              className={`btn-seg px-4 py-2 text-xs font-bold rounded-xl transition-all ${periodo === '7d' ? 'btn-seg-ativo' : ''}`}
            >
              Últimos 7 dias
            </button>
            <button
              onClick={() => setPeriodo('30d')}
              className={`btn-seg px-4 py-2 text-xs font-bold rounded-xl transition-all ${periodo === '30d' ? 'btn-seg-ativo' : ''}`}
            >
              Mês atual
            </button>
            <button
              onClick={() => setPeriodo('12m')}
              className={`btn-seg px-4 py-2 text-xs font-bold rounded-xl transition-all ${periodo === '12m' ? 'btn-seg-ativo' : ''}`}
            >
              12 meses
            </button>
          </div>
        </div>

        {/* ⚡ I2: atalhos de ação rápida — no celular, as tarefas do
            pátio ficam a um toque, sem abrir o menu. */}
        <nav aria-label="Ações rápidas" className="animacao-entrada relative grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { rotulo: 'Nova cotação de frete', href: '/dashboard/site?aba=frete', icone: '🚚' },
            { rotulo: 'Pedidos', href: '/dashboard/site?aba=pedidos', icone: '🛒' },
            { rotulo: 'Registrar entrada de estoque', href: '/dashboard/produtos', icone: '🪵' },
            { rotulo: 'Leads novos', href: '/dashboard/leads', icone: '🙋' },
          ].map((acao) => (
            <a
              key={acao.href + acao.rotulo}
              href={acao.href}
              className="flex min-h-[56px] items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-bold text-emerald-50 transition-colors hover:bg-emerald-400/10 active:bg-emerald-400/15"
            >
              <span aria-hidden="true" className="text-lg leading-none">{acao.icone}</span>
              <span className="min-w-0 leading-snug">{acao.rotulo}</span>
            </a>
          ))}
        </nav>

        {/* Aviso quando alguma fonte não carregou — nunca mostrar zero falso */}
        {falhas.length > 0 && !carregando && (
          <div className="animacao-entrada relative flex flex-col justify-between gap-3 rounded-3xl border border-amber-400/25 bg-amber-400/10 p-4 shadow-sm sm:flex-row sm:items-center">
            <p className="text-xs font-medium text-amber-200">
              Não foi possível carregar: {falhas.join(', ')}. Os números dessas fontes aparecem como "—" até a próxima tentativa.
            </p>
            <button
              type="button"
              onClick={carregarDados}
              className="shrink-0 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-xs font-bold text-emerald-100 transition-colors hover:bg-emerald-400/20"
            >
              Tentar novamente
            </button>
          </div>
        )}

        {/* 2. CARTÕES KPI */}
        <div className="relative grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 items-stretch">
          <CartaoKpi
            titulo={`Faturamento (${ROTULO_PERIODO[periodo]})`}
            icone={<IconeDinheiro />}
            iconeFundo="bg-emerald-600/80"
            barra="bg-gradient-to-r from-[#0A2E1F] via-emerald-500 to-emerald-300"
            valor={falhou('pedidos') ? '—' : formatarMoeda(fatAnimado)}
            chip={
              <ChipTendencia
                atual={metricasFinanceiras.entradas}
                anterior={metricasAnteriores.entradas}
                carregando={carregando}
                indisponivel={falhou('pedidos')}
              />
            }
            subtitulo="Pedidos pagos no período · vs. período anterior"
            spark={<MiniGrafico dados={sparkFaturamento} cor="#2FD67A" id="gradSparkFat3" />}
            carregando={carregando}
            atraso="60ms"
          />

          <CartaoKpi
            titulo={`Saídas / Custos (${ROTULO_PERIODO[periodo]})`}
            icone={<IconeSaida />}
            iconeFundo="bg-amber-500/80"
            barra="bg-gradient-to-r from-amber-600 via-amber-400 to-amber-200"
            valor={falhou('financeiro') ? '—' : formatarMoeda(saiAnimado)}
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
            spark={<MiniGrafico dados={sparkSaidas} cor="#E8A33D" id="gradSparkSai3" />}
            carregando={carregando}
            atraso="120ms"
          />

          <CartaoKpi
            titulo={`Saldo Líquido (${ROTULO_PERIODO[periodo]})`}
            icone={<IconeSaldo />}
            iconeFundo="bg-[#0A2E1F] border border-emerald-400/30"
            barra="bg-gradient-to-r from-[#0A2E1F] via-emerald-500 to-emerald-300"
            valor={
              falhou('pedidos') || falhou('financeiro') ? (
                '—'
              ) : (
                <span className={metricasFinanceiras.saldo >= 0 ? 'text-white' : 'text-amber-300'}>
                  {formatarMoeda(salAnimado)}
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
            spark={<MiniGrafico dados={sparkSaldo} cor="#7BE3A8" id="gradSparkSal3" />}
            carregando={carregando}
            atraso="180ms"
          />

          <CartaoKpi
            titulo={`Entrada de Leads (${ROTULO_PERIODO[periodo]})`}
            icone={<IconeLeads />}
            iconeFundo="bg-emerald-500/80"
            barra="bg-gradient-to-r from-emerald-800 via-emerald-500 to-emerald-300"
            valor={falhou('leads') ? '—' : Math.round(leadsAnimado)}
            chip={
              <ChipTendencia
                atual={metricasLeads.total}
                anterior={metricasAnteriores.leads}
                carregando={carregando}
                indisponivel={falhou('leads')}
              />
            }
            subtitulo={falhou('leads') ? 'Contatos recebidos no período' : `${metricasLeads.concluidos} fechados no período · vs. período anterior`}
            spark={<MiniGrafico dados={sparkLeads} cor="#2FD67A" id="gradSparkLead3" />}
            carregando={carregando}
            atraso="240ms"
          />
        </div>


        {/* HUD CENTRO DE COMANDO: radar de raios + medidores (números reais do período) */}
        <section aria-label="Centro de comando" className="hud-painel hud-varrer animacao-entrada relative p-5 sm:p-6" style={{ animationDelay: '240ms' }}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="hud-rotulo">Centro de comando</p>
              <h2 className="mt-1 text-2xl font-black uppercase tracking-wide text-white">Radar do período</h2>
              <p className="mt-1 text-xs text-zinc-400">Leitura proporcional ao maior valor do período · {rotuloPeriodo}</p>
            </div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-emerald-300">
              <span className="hud-pulso mr-2 inline-block h-2 w-2 rounded-full bg-emerald-400 align-middle" aria-hidden="true" />
              Sistemas online
            </p>
          </div>
          <div className="mt-4 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <RadarComando
                eixos={[
                  { rotulo: 'Faturamento', valor: Math.max(0, metricasFinanceiras.entradas), exibicao: falhou('pedidos') ? '—' : formatarMoeda(metricasFinanceiras.entradas) },
                  { rotulo: 'Leads', valor: metricasLeads.total, exibicao: falhou('leads') ? '—' : String(metricasLeads.total) },
                  { rotulo: 'Pedidos pagos', valor: pedidosPagosFiltrados.length, exibicao: falhou('pedidos') ? '—' : String(pedidosPagosFiltrados.length) },
                  { rotulo: 'Estoque', valor: totaisEstoque.totalUnidades, exibicao: falhou('estoque') ? '—' : totaisEstoque.totalUnidades.toLocaleString('pt-BR') },
                  { rotulo: 'Saldo', valor: Math.max(0, metricasFinanceiras.saldo), exibicao: falhou('pedidos') || falhou('financeiro') ? '—' : formatarMoeda(metricasFinanceiras.saldo) },
                ]}
              />
            </div>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 lg:col-span-6">
              <MedidorHud percentual={metricasFinanceiras.margem} rotulo="Margem" detalhe="Saldo sobre as entradas do período" />
              <MedidorHud percentual={metricasLeads.taxaResposta} rotulo="Resposta" detalhe="Leads em atendimento no período" />
              <div className="flex flex-col items-center justify-center text-center">
                <p className="hud-numero text-5xl text-white">{falhou('estoque') ? '—' : totaisEstoque.abaixoDoMinimo}</p>
                <p className="hud-rotulo mt-2">Abaixo do mínimo</p>
                <p className="mt-1 text-xs text-zinc-400">Produtos pedindo reposição no pátio</p>
                <a href="/dashboard/produtos" className="mt-3 inline-flex min-h-11 items-center border border-amber-400/40 bg-amber-400/10 px-4 text-xs font-extrabold uppercase tracking-widest text-amber-200 hover:bg-amber-400/20">
                  Ver estoque
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* 2b. VENDAS, PENDÊNCIAS E RANKING (Pacote Admin 1) */}
        <PainelVendasPendencias />

        {/* 3. GRÁFICOS — financeiro 3D + rosca 3D */}
        <div
          className="animacao-entrada relative grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch"
          style={{ animationDelay: '300ms' }}
        >
          {/* Gráfico principal (8 colunas) */}
          <div className="cartao-3d flex min-w-0 flex-col rounded-3xl border border-white/10 bg-[#0E2418] p-6 shadow-[0_18px_40px_rgba(0,0,0,0.45)] sm:p-7 lg:col-span-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h3 className="text-xl font-extrabold tracking-tight text-white">
                  {visaoGrafico === 'leads' ? 'Fluxo de Contatos' : 'Faturamento × Saídas'}
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  {visaoGrafico === 'leads'
                    ? 'Leads recebidos por balde — passe o mouse para ver o detalhe.'
                    : 'Área verde: faturamento · Blocos dourados: saídas — passe o mouse para ver os valores.'}
                </p>
                {/* Totais do gráfico — resumo visual imediato */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {visaoGrafico === 'financeiro' ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[11px] font-bold text-emerald-200">
                        <span className="h-2 w-2 rounded-full bg-emerald-400" />
                        Faturamento {carregando ? '…' : falhou('pedidos') ? '—' : formatarMoeda(metricasFinanceiras.entradas)}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-400/10 px-3 py-1 text-[11px] font-bold text-amber-200">
                        <span className="h-2 w-2 rounded-full bg-amber-400" />
                        Saídas {carregando ? '…' : falhou('financeiro') ? '—' : formatarMoeda(metricasFinanceiras.saidas)}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0A2E1F] border border-emerald-400/20 px-3 py-1 text-[11px] font-bold text-white">
                        Saldo {carregando ? '…' : falhou('pedidos') || falhou('financeiro') ? '—' : formatarMoeda(metricasFinanceiras.saldo)}
                      </span>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[11px] font-bold text-emerald-200">
                      <span className="h-2 w-2 rounded-full bg-emerald-400" />
                      {carregando ? '…' : falhou('leads') ? '—' : `${metricasLeads.total} leads no período · ${metricasLeads.concluidos} fechados`}
                    </span>
                  )}
                </div>
              </div>

              {/* Alternador Leads vs Financeiro — marcação SUAVE */}
              <div className="flex shrink-0 rounded-xl border border-white/10 bg-white/[0.04] p-1 self-start">
                <button
                  onClick={() => setVisaoGrafico('leads')}
                  className={`btn-seg px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all ${visaoGrafico === 'leads' ? 'btn-seg-ativo' : ''}`}
                >
                  Leads
                </button>
                <button
                  onClick={() => setVisaoGrafico('financeiro')}
                  className={`btn-seg px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all ${visaoGrafico === 'financeiro' ? 'btn-seg-ativo' : ''}`}
                >
                  Faturamento (R$)
                </button>
              </div>
            </div>

            {/* Área do gráfico */}
            <div className="mt-5 h-80 w-full min-w-0">
              {carregando ? (
                <div className="h-full w-full animate-pulse rounded-3xl bg-white/[0.04]" />
              ) : (visaoGrafico === 'leads' && falhou('leads')) || (visaoGrafico === 'financeiro' && falhou('pedidos')) ? (
                <div className="flex h-full w-full flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-white/10 text-center">
                  <p className="text-xs font-medium text-zinc-400">Não foi possível carregar este gráfico.</p>
                  <button
                    type="button"
                    onClick={carregarDados}
                    className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-xs font-bold text-emerald-100 transition-colors hover:bg-emerald-400/20"
                  >
                    Tentar novamente
                  </button>
                </div>
              ) : visaoGrafico === 'financeiro' ? (
                <GraficoFinanceiro3D dados={serieCompleta} formatar={formatarMoeda} />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={serieCompleta} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gradLeads3" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#2FD67A" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#2FD67A" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.07)" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="rotulo"
                      tickLine={false}
                      axisLine={false}
                      interval={0}
                      tick={{ fontSize: 12, fill: '#8FB59D' }}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      width={48}
                      allowDecimals={false}
                      tick={{ fontSize: 12, fill: '#6B8271' }}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(47,214,122,0.06)' }}
                      content={<TooltipGrafico modo="leads" formatar={formatarMoeda} />}
                    />
                    <Area
                      type="monotone"
                      dataKey="leads"
                      name="Leads"
                      stroke="#2FD67A"
                      strokeWidth={3}
                      fill="url(#gradLeads3)"
                      animationDuration={900}
                      animationEasing="ease-out"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Rosca 3D (4 colunas) */}
          <div className="cartao-3d flex min-w-0 flex-col rounded-3xl border border-white/10 bg-[#0E2418] p-6 shadow-[0_18px_40px_rgba(0,0,0,0.45)] sm:p-7 lg:col-span-4">
            <div className="min-w-0">
              <h3 className="text-xl font-extrabold tracking-tight text-white">
                {visaoGrafico === 'leads' ? 'Taxa de Atendimento' : 'Margem Operacional'}
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500">
                {visaoGrafico === 'leads'
                  ? 'Proporção de contatos atendidos no período. Toque na legenda para destacar.'
                  : 'Percentual líquido sobre as receitas do período. Toque na legenda para destacar.'}
              </p>
            </div>

            <Rosca3D
              percentual={percentualDonut}
              rotulo={visaoGrafico === 'leads' ? 'Atendidos' : 'Margem'}
              carregando={carregando}
              legendaValor={visaoGrafico === 'leads' ? 'Contatos atendidos' : 'Margem operacional'}
              legendaRestante={visaoGrafico === 'leads' ? 'Aguardando atendimento' : 'Saídas sobre entradas'}
              resumoRotulo={visaoGrafico === 'leads' ? 'Total no período' : 'Saldo no período'}
              resumoValor={
                visaoGrafico === 'leads'
                  ? `${metricasLeads.total} leads`
                  : falhou('pedidos') || falhou('financeiro')
                    ? '—'
                    : formatarMoeda(metricasFinanceiras.saldo)
              }
            />
          </div>
        </div>

        {/* 4. VITRINE DO PÁTIO — blocos 3D com os preços REAIS */}
        <div
          className="animacao-entrada relative rounded-3xl border border-white/10 bg-[#0E2418] p-6 shadow-[0_18px_40px_rgba(0,0,0,0.45)] sm:p-7"
          style={{ animationDelay: '330ms' }}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h3 className="text-xl font-extrabold tracking-tight text-white">Vitrine do Pátio</h3>
              <p className="mt-0.5 text-xs text-zinc-500">
                Somente leitura, direto do servidor — preço por peça dos produtos visíveis (a altura do bloco é o preço; o Poste, o mais caro, fica dourado).
                Para cadastrar, editar ou ocultar, use Madeiras e Estoque.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2 self-start">
              <a
                href="/dashboard/produtos"
                className="whitespace-nowrap rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-bold text-emerald-100 transition-colors hover:bg-emerald-400/20"
              >
                Gerenciar em Madeiras e Estoque →
              </a>
              <a
                href="/produtos"
                className="whitespace-nowrap rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-bold text-zinc-300 transition-colors hover:bg-white/10"
              >
                Ver vitrine pública →
              </a>
            </div>
          </div>
          <div className="mt-5 h-64 w-full min-w-0">
            <GraficoVitrine3D
              produtos={vitrine}
              carregando={carregando}
              falhou={falhou('vitrine')}
              aoTentar={carregarDados}
              formatar={formatarMoeda}
              extrairValor={extrairValor}
            />
          </div>

          {/* 📋 PACOTE ADMIN 3: lista somente leitura de TODOS os
              produtos do servidor (inclusive ocultos, que o gráfico
              não mostra), com foto, preço e selos. Nada aqui salva:
              a edição vive só em Madeiras e Estoque, que lê e grava
              no servidor — sem cópia no navegador. */}
          {!carregando && !falhou('vitrine') && vitrine.length > 0 && (
            <>
              <p className="mt-5 text-sm text-zinc-300">
                <span className="font-extrabold text-white">{vitrine.length} {vitrine.length === 1 ? 'produto' : 'produtos'} no catálogo</span>
                {' · '}
                {vitrine.filter((p) => p.visivel === false).length} oculto(s) do site público
              </p>
              <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {vitrine.map((p) => {
                  const preco = extrairValor({ preco: p.preco });
                  const categoria = ROTULO_CATEGORIA_VITRINE[(p.categoria || '').toLowerCase()] || p.categoria || 'Madeira';
                  return (
                    <li
                      key={p.id || p.nome}
                      className={`flex min-w-0 items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3 ${p.visivel === false ? 'opacity-60' : ''}`}
                    >
                      {p.imagemUrl ? (
                        // Foto do catálogo (Cloudinary) — <img> simples,
                        // mesmo padrão dos cartões de Madeiras e Estoque.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.imagemUrl} alt={p.nome} className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                      ) : (
                        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-[10px] font-bold uppercase text-zinc-500">
                          Sem foto
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">{p.nome}</p>
                        <p className="text-xs text-zinc-400">
                          {preco > 0 ? `${formatarMoeda(preco)} a peça` : 'Sob consulta'}
                          {' · '}
                          {categoria}
                        </p>
                        <p className="mt-1 flex flex-wrap gap-1.5">
                          {(p.categoria || '').toLowerCase() === 'tratado' && (
                            <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-200">Tratado</span>
                          )}
                          {p.visivel === false && (
                            <span className="rounded-full bg-zinc-400/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-zinc-300">Oculto</span>
                          )}
                          {p.etiqueta === 'promocao' && (
                            <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200">Promoção</span>
                          )}
                          {p.etiqueta === 'baixou-preco' && (
                            <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-200">Baixou preço</span>
                          )}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        {/* 4b. ESTOQUE DO PÁTIO — retrato do agora, fora do período */}
        <div
          className="animacao-entrada relative rounded-3xl border border-white/10 bg-[#0E2418] p-6 shadow-[0_18px_40px_rgba(0,0,0,0.45)] sm:p-7"
          style={{ animationDelay: '345ms' }}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h3 className="text-xl font-extrabold tracking-tight text-white">Estoque do Pátio</h3>
              <p className="mt-0.5 text-xs text-zinc-500">
                Quantidade atual por produto — o âmbar é estoque abaixo do mínimo e o vermelho é produto sem estoque. O saldo é a soma de todas as movimentações.
              </p>
            </div>
            <a
              href="/dashboard/produtos"
              className="shrink-0 whitespace-nowrap rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-bold text-emerald-100 transition-colors hover:bg-emerald-400/20 self-start"
            >
              Gerenciar estoque →
            </a>
          </div>
          {carregando ? (
            <div className="mt-5 space-y-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-11 w-full animate-pulse rounded-xl bg-white/[0.06]" />
              ))}
            </div>
          ) : falhou('estoque') ? (
            <div className="mt-5 flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/10 py-8 text-center">
              <p className="text-xs font-medium text-zinc-400">Não foi possível carregar o estoque.</p>
              <button
                type="button"
                onClick={carregarDados}
                className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-xs font-bold text-emerald-100 transition-colors hover:bg-emerald-400/20"
              >
                Tentar novamente
              </button>
            </div>
          ) : estoque.length === 0 ? (
            <p className="mt-5 text-xs text-zinc-500">Nenhum produto no resumo de estoque.</p>
          ) : (
            <>
              <p className="mt-5 text-sm text-zinc-300">
                <span className="font-extrabold text-white">{totaisEstoque.totalUnidades} unidades no pátio</span>
                {' · '}
                {totaisEstoque.abaixoDoMinimo} {totaisEstoque.abaixoDoMinimo === 1 ? 'produto abaixo do mínimo' : 'produtos abaixo do mínimo'}
                {' · '}
                {totaisEstoque.semCadastro} sem estoque cadastrado
              </p>
              <ul className="mt-4 divide-y divide-white/5">
                {estoque.map((p) => {
                  const semCadastro = p.estoqueAtual === null || p.estoqueAtual === undefined;
                  const semEstoque = !semCadastro && Number(p.estoqueAtual) === 0;
                  return (
                    <li key={p.produtoId} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">{p.titulo}</p>
                        <p className="text-[11px] text-zinc-500">mín. {Number(p.estoqueMinimo) || 0} un.</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        {semCadastro ? (
                          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-zinc-300">Sem cadastro</span>
                        ) : semEstoque ? (
                          <span className="rounded-full bg-red-500/15 px-2.5 py-1 text-[11px] font-bold text-red-300">Sem estoque</span>
                        ) : p.abaixoDoMinimo ? (
                          <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300">Abaixo do mínimo</span>
                        ) : null}
                        <span className={`text-xl font-extrabold tracking-tight ${semCadastro ? 'text-zinc-500' : semEstoque ? 'text-red-300' : p.abaixoDoMinimo ? 'text-amber-300' : 'text-white'}`}>
                          {semCadastro ? '—' : `${Number(p.estoqueAtual)} un.`}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        {/* 5. TABELAS RÁPIDAS: ÚLTIMOS LEADS E ÚLTIMAS DESPESAS */}
        <div
          className="animacao-entrada relative grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch"
          style={{ animationDelay: '360ms' }}
        >
          {/* Tabela de Leads */}
          <div className="cartao-3d flex min-w-0 flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#0E2418] shadow-[0_18px_40px_rgba(0,0,0,0.45)]">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] p-6">
              <h3 className="text-lg font-extrabold tracking-tight text-white">Últimos Contatos Recebidos</h3>
              <a
                href="/dashboard/leads"
                className="shrink-0 whitespace-nowrap rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-bold text-emerald-100 transition-colors hover:bg-emerald-400/20"
              >
                Ver leads →
              </a>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.03] text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    <th className="py-3 px-5">Cliente</th>
                    <th className="py-3 px-5">Interesse</th>
                    <th className="py-3 px-5">Data</th>
                    <th className="py-3 px-5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-sm">
                  {carregando ? (
                    <tr>
                      <td colSpan={4} className="py-6 px-5">
                        <div className="h-4 w-3/4 animate-pulse rounded bg-white/10" />
                        <div className="mt-3 h-4 w-1/2 animate-pulse rounded bg-white/10" />
                      </td>
                    </tr>
                  ) : falhou('leads') ? (
                    <tr>
                      <td colSpan={4} className="py-6 px-5 text-center text-amber-300 text-xs font-medium">
                        Não foi possível carregar os leads.
                      </td>
                    </tr>
                  ) : ultimosLeads.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 px-5 text-center text-zinc-500 text-xs">
                        Nenhum lead registrado.
                      </td>
                    </tr>
                  ) : (
                    ultimosLeads.map((lead, idx) => (
                      <tr key={lead.id || idx} className="transition-colors hover:bg-white/[0.03]">
                        <td className="py-3.5 px-5 font-medium text-zinc-100 break-words">
                          {nomeLead(lead)}
                        </td>
                        <td className="py-3.5 px-5 text-zinc-400 truncate max-w-[160px]">
                          {lead.interesse || lead.produto || 'Orçamento'}
                        </td>
                        <td className="py-3.5 px-5 text-zinc-400 whitespace-nowrap text-xs">
                          {extrairData(lead).toLocaleDateString('pt-BR')}
                        </td>
                        <td className="py-3.5 px-5">
                          <span className="bg-emerald-400/10 text-emerald-300 border border-emerald-400/20 text-xs px-2.5 py-1 rounded-full font-medium whitespace-nowrap">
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
          <div className="cartao-3d flex min-w-0 flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#0E2418] shadow-[0_18px_40px_rgba(0,0,0,0.45)]">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] p-6">
              <h3 className="text-lg font-extrabold tracking-tight text-white">Últimas Despesas</h3>
              <a
                href="/dashboard/financeiro"
                className="shrink-0 whitespace-nowrap rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-bold text-zinc-100 transition-colors hover:bg-white/10"
              >
                Ver financeiro →
              </a>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.03] text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    <th className="py-3 px-5">Descrição</th>
                    <th className="py-3 px-5">Vencimento</th>
                    <th className="py-3 px-5 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-sm">
                  {carregando ? (
                    <tr>
                      <td colSpan={3} className="py-6 px-5">
                        <div className="h-4 w-3/4 animate-pulse rounded bg-white/10" />
                        <div className="mt-3 h-4 w-1/2 animate-pulse rounded bg-white/10" />
                      </td>
                    </tr>
                  ) : falhou('financeiro') ? (
                    <tr>
                      <td colSpan={3} className="py-6 px-5 text-center text-amber-300 text-xs font-medium">
                        Não foi possível carregar as despesas.
                      </td>
                    </tr>
                  ) : ultimasDespesas.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-6 px-5 text-center text-zinc-500 text-xs">
                        Nenhuma despesa registrada.
                      </td>
                    </tr>
                  ) : (
                    ultimasDespesas.map((item, idx) => (
                      <tr key={item.id || idx} className="transition-colors hover:bg-white/[0.03]">
                        <td className="py-3.5 px-5 font-medium text-zinc-100 truncate max-w-[180px]">
                          {item.description || item.descricao || item.titulo || 'Despesa'}
                        </td>
                        <td className="py-3.5 px-5 text-zinc-400 whitespace-nowrap text-xs">
                          {extrairData(item).toLocaleDateString('pt-BR')}
                        </td>
                        <td className="py-3.5 px-5 font-bold text-right text-amber-300 whitespace-nowrap">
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

        {/* Rodapé da folha — lembrete honesto sobre os dados */}
        <p className="relative pb-2 text-center text-[11px] text-zinc-600">
          Ark Eucalipto · Vitória da Conquista (BA) · Cotação no WhatsApp (77) 99806-0448
        </p>
      </div>
    </div>
  );
}
