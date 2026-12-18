'use client';

// ============================================================
// 🧭 PAINEL ADMIN — PACOTE 1 (16/12/2026, aprovado pelo dono)
// ============================================================
// Três blocos novos no Painel Geral, sem redesenhar a tela:
//   1. CARTÕES DE VENDA — hoje / semana (desde segunda) / mês
//      (pedidos pagos), ticket médio do mês, aguardando
//      pagamento, cotações de frete ativas e leads novos.
//   2. FILA "PRECISA DE VOCÊ" — pendências reais com link para
//      a tela certa: pedido pago parado, aguardando pagamento
//      antigo, cotação expirando, estoque baixo/sem cadastro e
//      lead novo sem resposta.
//   3. RANKING DE PRODUTOS DO MÊS — peças e receita por produto
//      a partir dos itens dos pedidos pagos.
//   4. FUNIL (A2, Pacote Admin 8) — contadores do período
//      (mês atual ou últimos 30 dias): leads/simulações,
//      cotações de frete geradas, códigos usados, pedidos
//      criados e pedidos pagos, com conversão entre etapas e
//      resumo de origens (A3). São contadores do período, NÃO
//      a jornada do mesmo cliente — lead, cotação e pedido não
//      têm vínculo individual garantido.
//   5. AMARRAÇÕES DE ROTINA (varredura 18/12/2026, item C3) —
//      a fila ganha orçamentos parados e pedidos pagos sem
//      NF-e autorizada; o funil ganha as etapas de orçamentos
//      (criados → aprovados → convertidos em pedido). Os
//      mesmos critérios valem no resumo diário do Telegram
//      (backend/src/controllers/resumoController.ts) — mudou
//      aqui, muda lá.
//
// Fontes (todas já existentes, somente leitura):
//   GET /api/pedidos            (auth do painel via apiFetch)
//   GET /api/leads              (auth)
//   GET /api/estoque/resumo     (auth)
//   GET /api/frete/cotacoes     (auth)
//   GET /api/orcamentos         (auth, até 500 recentes)
//   GET /api/notas-fiscais      (auth, até 200 recentes)
// Nenhum endpoint novo, nenhuma escrita, pagamento/webhook/
// estoque intocados. Fonte que falha mostra "—" e aviso, nunca
// zero falso (mesmo padrão do restante do dashboard).
//
// REGRAS DAS PENDÊNCIAS (prazos usados):
//   - Pedido pago parado: status PAGAMENTO_CONFIRMADO,
//     EM_PREPARO, PRONTO_RETIRADA ou EM_ENTREGA sem atualização
//     (atualizadoEm, com fallback pagoEm/criadoEm) há +2 dias.
//   - Aguardando pagamento: criado há +30 min (Pix do Mercado
//     Pago expira em 30 min) — item agregado com a contagem,
//     para pedidos antigos de teste não inundarem a fila.
//   - Cotação de frete: statusCalculado ATIVA expirando em
//     até 48h (validade total é 7 dias).
//   - Estoque: abaixoDoMinimo, estoqueAtual = 0 ou sem
//     cadastro (estoqueAtual null).
//   - Lead sem resposta: status NEW (o mais antigo primeiro).
//   - Orçamento parado: 'enviado' sem resposta há +3 dias
//     (validade padrão é 7 dias — cobra no meio do caminho,
//     antes de expirar; data = última entrada 'enviado' do
//     histórico, com fallback atualizadoEm/criadoEm) ou
//     'aprovado' ainda não convertido em pedido há +2 dias.
//     Rascunho não entra: ainda não saiu para o cliente.
//   - Pedido sem NF-e: pago (STATUS_PAGO) sem nenhuma nota
//     'autorizada' ligada (nota.pedidoId = pedido.id).
//     ENTREGUE sem nota entra na hora; os demais pagos entram
//     24h depois do pagamento (tempo de emitir sem alarme
//     falso). Só pedidos pagos nos últimos 60 dias, para
//     pedidos antigos/testes de antes da NF-e não inundarem
//     a fila. Rascunho/testada/rejeitada/cancelada NÃO conta
//     como nota emitida — o detalhe avisa quando existe uma.
// A fila mostra no máximo 12 itens, do mais urgente para o
// menos urgente; o restante vira "+N outras pendências".

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/services/api';
// 📍 A3: rótulo da origem da venda (Instagram, TikTok, direto…).
import { rotuloOrigemVenda } from '@/lib/origem';

const STATUS_PAGO = ['PAGAMENTO_CONFIRMADO', 'EM_PREPARO', 'PRONTO_RETIRADA', 'EM_ENTREGA', 'ENTREGUE'];
const STATUS_PAGO_PARADO = ['PAGAMENTO_CONFIRMADO', 'EM_PREPARO', 'PRONTO_RETIRADA', 'EM_ENTREGA'];

const ROTULO_STATUS_PEDIDO: Record<string, string> = {
  PAGAMENTO_CONFIRMADO: 'Pagamento confirmado',
  EM_PREPARO: 'Em preparo',
  PRONTO_RETIRADA: 'Pronto para retirada',
  EM_ENTREGA: 'A caminho',
};

const HORA_MS = 60 * 60 * 1000;
const DIA_MS = 24 * HORA_MS;

// 🧶 Amarrações de rotina — critérios (espelhados no resumo
// do Telegram, backend/src/controllers/resumoController.ts).
const ORCAMENTO_ENVIADO_PARADO_DIAS = 3;
const ORCAMENTO_APROVADO_PARADO_DIAS = 2;
const PEDIDO_SEM_NFE_HORAS = 24;
const PEDIDO_SEM_NFE_JANELA_DIAS = 60;

// Data em que o orçamento entrou no status atual: última
// entrada do histórico com esse status; sem histórico
// confiável, atualizadoEm e depois criadoEm.
function dataDoStatusOrcamento(orcamento: any): Date | null {
  const historico = Array.isArray(orcamento.historico) ? orcamento.historico : [];
  for (let i = historico.length - 1; i >= 0; i--) {
    if (historico[i]?.status === orcamento.status) {
      const d = extrairData(historico[i]?.em);
      if (d) return d;
    }
  }
  return extrairData(orcamento.atualizadoEm) || extrairData(orcamento.criadoEm);
}

// Data tolerante: ISO, Firestore Timestamp serializado
// ({_seconds}/{seconds}) ou ausente (null = sem data confiável;
// quem chama decide, nunca inventa "agora").
function extrairData(valor: any): Date | null {
  if (!valor) return null;
  if (typeof valor === 'object') {
    const seg = valor._seconds ?? valor.seconds;
    if (typeof seg === 'number') return new Date(seg * 1000);
    return null;
  }
  const d = new Date(valor);
  return isNaN(d.getTime()) ? null : d;
}

function formatarMoeda(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// "há 3 dias", "há 5h", "há 40 min" — idade legível da pendência.
function idadeTexto(desde: Date, agora: Date): string {
  const diff = Math.max(0, agora.getTime() - desde.getTime());
  if (diff >= DIA_MS) {
    const dias = Math.floor(diff / DIA_MS);
    return `há ${dias} dia${dias === 1 ? '' : 's'}`;
  }
  if (diff >= HORA_MS) return `há ${Math.floor(diff / HORA_MS)}h`;
  return `há ${Math.max(1, Math.floor(diff / 60000))} min`;
}

type Pendencia = {
  chave: string;
  urgencia: number; // menor = mais urgente
  titulo: string;
  detalhe: string;
  href: string;
  rotuloLink: string;
};

export default function PainelVendasPendencias() {
  const [pedidos, setPedidos] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [estoque, setEstoque] = useState<any[]>([]);
  const [cotacoes, setCotacoes] = useState<any[]>([]);
  const [orcamentos, setOrcamentos] = useState<any[]>([]);
  const [notasFiscais, setNotasFiscais] = useState<any[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [falhas, setFalhas] = useState<string[]>([]);
  // 🧭 A2: período do funil — mês atual ou últimos 30 dias.
  const [periodoFunil, setPeriodoFunil] = useState<'mes' | '30dias'>('mes');

  const carregar = useCallback(async () => {
    setCarregando(true);
    const falhasLocais: string[] = [];
    const buscar = async (caminho: string, fonte: string): Promise<any[]> => {
      try {
        const res = await apiFetch(caminho);
        if (!res.ok) throw new Error(fonte);
        const dados = await res.json();
        if (Array.isArray(dados)) return dados;
        return (
          dados?.pedidos || dados?.leads || dados?.cotacoes ||
          dados?.orcamentos || dados?.notas || dados?.data || []
        );
      } catch {
        falhasLocais.push(fonte);
        return [];
      }
    };

    const [p, l, e, c, o, n] = await Promise.all([
      buscar('/api/pedidos', 'pedidos'),
      buscar('/api/leads', 'leads'),
      buscar('/api/estoque/resumo', 'estoque'),
      buscar('/api/frete/cotacoes?limite=100', 'cotações'),
      buscar('/api/orcamentos', 'orçamentos'),
      buscar('/api/notas-fiscais', 'notas fiscais'),
    ]);
    setPedidos(p);
    setLeads(l);
    setEstoque(e);
    setCotacoes(c);
    setOrcamentos(o);
    setNotasFiscais(n);
    setFalhas(falhasLocais);
    setCarregando(false);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const falhou = (fonte: string) => falhas.includes(fonte);

  // ---------- Cartões de venda ----------
  const vendas = useMemo(() => {
    const agora = new Date();
    const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
    // Semana = desde a segunda-feira desta semana.
    const diaSemana = (agora.getDay() + 6) % 7; // seg=0 ... dom=6
    const inicioSemana = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - diaSemana);
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);

    const pagos = pedidos.filter((p) => STATUS_PAGO.includes(p.status));
    const dataVenda = (p: any) => extrairData(p.pagoEm) || extrairData(p.criadoEm);
    const somar = (desde: Date) => {
      const lista = pagos.filter((p) => {
        const d = dataVenda(p);
        return d !== null && d >= desde;
      });
      return {
        valor: lista.reduce((s, p) => s + (Number(p.totalCentavos) || 0) / 100, 0),
        pedidos: lista.length,
      };
    };

    const hoje = somar(inicioHoje);
    const semana = somar(inicioSemana);
    const mes = somar(inicioMes);
    const aguardando = pedidos.filter((p) => p.status === 'AGUARDANDO_PAGAMENTO');
    const cotacoesAtivas = cotacoes.filter((c) => (c.statusCalculado || c.status) === 'ATIVA').length;
    const leadsNovos = leads.filter((l) => (l.status || '') === 'NEW').length;

    return {
      hoje,
      semana,
      mes,
      ticketMedioMes: mes.pedidos > 0 ? mes.valor / mes.pedidos : null,
      aguardando: {
        quantidade: aguardando.length,
        valor: aguardando.reduce((s, p) => s + (Number(p.totalCentavos) || 0) / 100, 0),
      },
      cotacoesAtivas,
      leadsNovos,
    };
  }, [pedidos, cotacoes, leads]);

  // ---------- Ranking de produtos do mês ----------
  const ranking = useMemo(() => {
    const agora = new Date();
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
    const mapa = new Map<string, { titulo: string; pecas: number; receita: number }>();

    pedidos
      .filter((p) => STATUS_PAGO.includes(p.status))
      .filter((p) => {
        const d = extrairData(p.pagoEm) || extrairData(p.criadoEm);
        return d !== null && d >= inicioMes;
      })
      .forEach((p) => {
        (p.itens || []).forEach((item: any) => {
          const titulo = item.titulo || item.nome || 'Produto';
          const quantidade = Number(item.quantidade) || 0;
          const receitaCentavos =
            Number(item.subtotalCentavos) ||
            (Number(item.precoCentavos) || 0) * quantidade;
          const atual = mapa.get(titulo) || { titulo, pecas: 0, receita: 0 };
          atual.pecas += quantidade;
          atual.receita += receitaCentavos / 100;
          mapa.set(titulo, atual);
        });
      });

    return [...mapa.values()].sort((a, b) => b.receita - a.receita).slice(0, 6);
  }, [pedidos]);

  // ---------- Funil do período (A2) + origens (A3) ----------
  const funil = useMemo(() => {
    const agora = new Date();
    const inicio =
      periodoFunil === 'mes'
        ? new Date(agora.getFullYear(), agora.getMonth(), 1)
        : new Date(agora.getTime() - 30 * DIA_MS);
    const noPeriodo = (valor: any) => {
      const d = extrairData(valor);
      return d !== null && d >= inicio;
    };

    const leadsPeriodo = leads.filter((l) => noPeriodo(l.createdAt || l.criadoEm));
    const leadsCalculadora = leadsPeriodo.filter((l) =>
      String(l.location || '').toLowerCase().includes('calculadora')
    ).length;
    const cotacoesGeradas = cotacoes.filter((c) => noPeriodo(c.criadoEm)).length;
    // Código usado no período: pelo usadoEm; cotação antiga USADA
    // sem usadoEm conta pela criação (melhor aproximação).
    const codigosUsados = cotacoes.filter((c) => {
      if (c.usadoEm) return noPeriodo(c.usadoEm);
      return (c.statusCalculado || c.status) === 'USADA' && noPeriodo(c.criadoEm);
    }).length;
    const pedidosCriadosLista = pedidos.filter((p) => noPeriodo(p.criadoEm));
    // Pedido pago no período: pelo pagoEm; pago antigo sem pagoEm
    // conta pela criação.
    const pedidosPagos = pedidos.filter((p) => {
      if (!STATUS_PAGO.includes(p.status)) return false;
      return p.pagoEm ? noPeriodo(p.pagoEm) : noPeriodo(p.criadoEm);
    }).length;

    // 🧶 Etapas de orçamentos: criados pela criação; aprovados
    // pela entrada 'aprovado' do histórico (fallback: status
    // atual aprovado/convertido com atualizadoEm no período);
    // convertidos pelos pedidos do período nascidos de
    // orçamento (pedido.orcamentoId) — data exata da conversão.
    const orcamentosCriados = orcamentos.filter((o) => noPeriodo(o.criadoEm)).length;
    const orcamentosAprovados = orcamentos.filter((o) => {
      const historico = Array.isArray(o.historico) ? o.historico : [];
      const aprovacao = [...historico].reverse().find((h: any) => h?.status === 'aprovado');
      if (aprovacao) return noPeriodo(aprovacao.em);
      return (o.status === 'aprovado' || o.pedidoId) && noPeriodo(o.atualizadoEm || o.criadoEm);
    }).length;
    const orcamentosConvertidos = pedidosCriadosLista.filter((p) => p.orcamentoId).length;

    const etapas = [
      { rotulo: 'Leads / simulações', valor: leadsPeriodo.length, fonte: 'leads', detalhe: `${leadsCalculadora} da calculadora` },
      { rotulo: 'Cotações de frete', valor: cotacoesGeradas, fonte: 'cotações', detalhe: 'códigos gerados' },
      { rotulo: 'Códigos usados', valor: codigosUsados, fonte: 'cotações', detalhe: 'frete no checkout' },
      { rotulo: 'Orçamentos criados', valor: orcamentosCriados, fonte: 'orçamentos', detalhe: 'no pátio/painel' },
      { rotulo: 'Orçamentos aprovados', valor: orcamentosAprovados, fonte: 'orçamentos', detalhe: `${orcamentosConvertidos} viraram pedido` },
      { rotulo: 'Pedidos criados', valor: pedidosCriadosLista.length, fonte: 'pedidos', detalhe: 'checkout + orçamentos' },
      { rotulo: 'Pedidos pagos', valor: pedidosPagos, fonte: 'pedidos', detalhe: 'Pix confirmado' },
    ];

    // 📍 A3: origens dos pedidos criados e dos leads do período.
    const contarOrigens = (lista: any[]) => {
      const mapa = new Map<string, number>();
      lista.forEach((item) => {
        const rotulo = rotuloOrigemVenda(item.origemVenda);
        mapa.set(rotulo, (mapa.get(rotulo) || 0) + 1);
      });
      return [...mapa.entries()]
        .map(([rotulo, quantidade]) => ({ rotulo, quantidade }))
        .sort((a, b) => b.quantidade - a.quantidade);
    };

    return {
      etapas,
      origensPedidos: contarOrigens(pedidosCriadosLista),
      origensLeads: contarOrigens(leadsPeriodo),
    };
  }, [leads, cotacoes, pedidos, orcamentos, periodoFunil]);

  // ---------- Fila "Precisa de você" ----------
  const pendencias = useMemo<Pendencia[]>(() => {
    const agora = new Date();
    const lista: Pendencia[] = [];

    // Pedidos pagos parados há +2 dias sem avançar de status.
    pedidos
      .filter((p) => STATUS_PAGO_PARADO.includes(p.status))
      .forEach((p) => {
        const referencia =
          extrairData(p.atualizadoEm) || extrairData(p.pagoEm) || extrairData(p.criadoEm);
        if (!referencia) return;
        const idade = agora.getTime() - referencia.getTime();
        if (idade < 2 * DIA_MS) return;
        lista.push({
          chave: `pedido-parado-${p.id || p.numero}`,
          urgencia: 1,
          titulo: `Pedido ${p.numero || ''} parado`.trim(),
          detalhe: `${ROTULO_STATUS_PEDIDO[p.status] || p.status} ${idadeTexto(referencia, agora)} · ${p.comprador?.nome || 'cliente'}`,
          href: '/dashboard/site?aba=pedidos',
          rotuloLink: 'Ver pedidos',
        });
      });

    // Aguardando pagamento há +30 min (Pix provavelmente expirado).
    const aguardandoAntigos = pedidos.filter((p) => {
      if (p.status !== 'AGUARDANDO_PAGAMENTO') return false;
      const criado = extrairData(p.criadoEm);
      return criado !== null && agora.getTime() - criado.getTime() >= 30 * 60 * 1000;
    });
    if (aguardandoAntigos.length > 0) {
      const valor = aguardandoAntigos.reduce((s, p) => s + (Number(p.totalCentavos) || 0) / 100, 0);
      lista.push({
        chave: 'aguardando-pagamento',
        urgencia: 3,
        titulo: `${aguardandoAntigos.length} pedido${aguardandoAntigos.length === 1 ? '' : 's'} aguardando pagamento`,
        detalhe: `${formatarMoeda(valor)} em aberto · Pix expira em 30 min, vale conferir/cancelar os antigos`,
        href: '/dashboard/site?aba=pedidos',
        rotuloLink: 'Ver pedidos',
      });
    }

    // Cotações de frete ativas expirando em até 48h.
    cotacoes
      .filter((c) => (c.statusCalculado || c.status) === 'ATIVA')
      .forEach((c) => {
        const expira = extrairData(c.expiraEm);
        if (!expira) return;
        const restante = expira.getTime() - agora.getTime();
        if (restante < 0 || restante > 48 * HORA_MS) return;
        const horas = Math.max(1, Math.round(restante / HORA_MS));
        lista.push({
          chave: `cotacao-${c.codigo}`,
          urgencia: 2,
          titulo: `Cotação ${c.codigo} expirando`,
          detalhe: `Frete ${formatarMoeda((Number(c.valorCentavos) || 0) / 100)} · expira em ~${horas}h`,
          href: '/dashboard/site?aba=frete',
          rotuloLink: 'Ver cotações',
        });
      });

    // Estoque abaixo do mínimo, zerado ou sem cadastro.
    estoque.forEach((p) => {
      const semCadastro = p.estoqueAtual === null || p.estoqueAtual === undefined;
      const zerado = !semCadastro && Number(p.estoqueAtual) === 0;
      if (!semCadastro && !zerado && p.abaixoDoMinimo !== true) return;
      lista.push({
        chave: `estoque-${p.produtoId || p.titulo}`,
        urgencia: zerado ? 1 : 4,
        titulo: zerado
          ? `${p.titulo} sem estoque`
          : semCadastro
            ? `${p.titulo} sem estoque cadastrado`
            : `${p.titulo} abaixo do mínimo`,
        detalhe: semCadastro
          ? 'Cadastre a quantidade inicial para o saldo valer'
          : `${Number(p.estoqueAtual)} un. no pátio · mínimo ${Number(p.estoqueMinimo) || 0} un.`,
        href: '/dashboard/produtos',
        rotuloLink: 'Ver estoque',
      });
    });

    // Leads novos sem resposta (mais antigos primeiro, até 5).
    leads
      .filter((l) => (l.status || '') === 'NEW')
      .sort((a, b) => {
        const da = extrairData(a.criadoEm || a.createdAt)?.getTime() ?? Infinity;
        const db = extrairData(b.criadoEm || b.createdAt)?.getTime() ?? Infinity;
        return da - db;
      })
      .slice(0, 5)
      .forEach((l) => {
        const criado = extrairData(l.criadoEm || l.createdAt);
        lista.push({
          chave: `lead-${l.id || l.email || l.nome}`,
          urgencia: 2,
          titulo: `Lead novo: ${l.nome || l.cliente || l.email || 'cliente'}`,
          detalhe: criado
            ? `Sem resposta ${idadeTexto(criado, agora)}${l.interesse || l.produto ? ` · ${l.interesse || l.produto}` : ''}`
            : 'Sem resposta',
          href: '/dashboard/leads',
          rotuloLink: 'Ver leads',
        });
      });

    // 🧶 Orçamentos parados: enviado sem resposta há +3 dias
    // ou aprovado sem virar pedido há +2 dias (mais antigos
    // primeiro, até 5). Sem a fonte, nada aparece — o aviso
    // de falha no rodapé da fila cobre o caso.
    if (!falhou('orçamentos')) {
      orcamentos
        .filter((o) => o.status === 'enviado' || (o.status === 'aprovado' && !o.pedidoId))
        .map((o) => ({ orcamento: o, desde: dataDoStatusOrcamento(o) }))
        .filter(({ orcamento, desde }) => {
          if (!desde) return false;
          const limiteDias =
            orcamento.status === 'enviado'
              ? ORCAMENTO_ENVIADO_PARADO_DIAS
              : ORCAMENTO_APROVADO_PARADO_DIAS;
          return agora.getTime() - desde.getTime() >= limiteDias * DIA_MS;
        })
        .sort((a, b) => (a.desde as Date).getTime() - (b.desde as Date).getTime())
        .slice(0, 5)
        .forEach(({ orcamento: o, desde }) => {
          const validade = extrairData(o.validoAte);
          lista.push({
            chave: `orcamento-parado-${o.id || o.numero}`,
            urgencia: 2,
            titulo:
              o.status === 'enviado'
                ? `Orçamento ${o.numero || ''} sem resposta`.trim()
                : `Orçamento ${o.numero || ''} aprovado sem virar pedido`.trim(),
            detalhe:
              `${o.cliente?.nome || 'cliente'} · ${formatarMoeda((Number(o.totalCentavos) || 0) / 100)}` +
              ` · ${o.status === 'enviado' ? 'enviado' : 'aprovado'} ${idadeTexto(desde as Date, agora)}` +
              (o.status === 'enviado' && validade
                ? ` · válido até ${validade.toLocaleDateString('pt-BR')}`
                : ''),
            href: '/dashboard/orcamentos',
            rotuloLink: 'Ver orçamentos',
          });
        });
    }

    // 🧶 Pedidos pagos/entregues sem NF-e autorizada. Só com
    // as duas fontes carregadas: sem a lista de notas, todo
    // pedido pareceria sem nota (alarme falso).
    if (!falhou('pedidos') && !falhou('notas fiscais')) {
      const pedidosComNotaAutorizada = new Set(
        notasFiscais
          .filter((n) => n.status === 'autorizada' && n.pedidoId)
          .map((n) => String(n.pedidoId))
      );
      const notaPendentePorPedido = new Map<string, string>();
      notasFiscais.forEach((n) => {
        if (n.pedidoId && n.status !== 'autorizada' && n.status !== 'cancelada') {
          notaPendentePorPedido.set(String(n.pedidoId), String(n.status));
        }
      });
      const ROTULO_NOTA_PENDENTE: Record<string, string> = {
        rascunho: 'nota em rascunho',
        testada: 'nota testada, não transmitida',
        transmitindo: 'nota transmitindo',
        rejeitada: 'nota rejeitada — corrigir e reemitir',
      };
      pedidos
        .filter((p) => STATUS_PAGO.includes(p.status) && p.id)
        .filter((p) => !pedidosComNotaAutorizada.has(String(p.id)))
        .map((p) => ({ pedido: p, pagoEm: extrairData(p.pagoEm) || extrairData(p.criadoEm) }))
        .filter(({ pedido, pagoEm }) => {
          if (!pagoEm) return false;
          const idade = agora.getTime() - pagoEm.getTime();
          if (idade > PEDIDO_SEM_NFE_JANELA_DIAS * DIA_MS) return false;
          return pedido.status === 'ENTREGUE' || idade >= PEDIDO_SEM_NFE_HORAS * HORA_MS;
        })
        .sort((a, b) => (a.pagoEm as Date).getTime() - (b.pagoEm as Date).getTime())
        .slice(0, 5)
        .forEach(({ pedido: p, pagoEm }) => {
          const pendente = notaPendentePorPedido.get(String(p.id));
          lista.push({
            chave: `pedido-sem-nfe-${p.id}`,
            urgencia: p.status === 'ENTREGUE' ? 1 : 2,
            titulo: `Pedido ${p.numero || ''} sem NF-e`.trim(),
            detalhe:
              `${p.status === 'ENTREGUE' ? 'Entregue' : 'Pago'} ${idadeTexto(pagoEm as Date, agora)}` +
              ` · ${p.comprador?.nome || 'cliente'} · ${formatarMoeda((Number(p.totalCentavos) || 0) / 100)}` +
              (pendente ? ` · ${ROTULO_NOTA_PENDENTE[pendente] || `nota ${pendente}`}` : ''),
            href: `/dashboard/notas-fiscais?pedidoId=${encodeURIComponent(String(p.id))}`,
            rotuloLink: 'Emitir NF-e',
          });
        });
    }

    return lista.sort((a, b) => a.urgencia - b.urgencia);
  }, [pedidos, cotacoes, estoque, leads, orcamentos, notasFiscais, falhas]);

  const pendenciasVisiveis = pendencias.slice(0, 12);
  const pendenciasOcultas = pendencias.length - pendenciasVisiveis.length;
  const maiorReceitaRanking = ranking.length > 0 ? ranking[0].receita : 0;

  const cartaoVenda = (
    titulo: string,
    valor: string,
    subtitulo: string,
    destaque = false
  ) => (
    <div
      className={`cartao-3d rounded-3xl border p-5 shadow-[0_18px_40px_rgba(0,0,0,0.45)] ${
        destaque
          ? 'border-amber-400/25 bg-gradient-to-br from-[#14261B] to-[#0E2418]'
          : 'border-white/10 bg-[#0E2418]'
      }`}
    >
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">{titulo}</p>
      {carregando ? (
        <span className="mt-2 block h-8 w-3/4 animate-pulse rounded-xl bg-white/10" />
      ) : (
        <p className="mt-1.5 break-words text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          {valor}
        </p>
      )}
      <p className="mt-1 text-[11px] text-zinc-500">{subtitulo}</p>
    </div>
  );

  return (
    <div className="animacao-entrada relative space-y-5" style={{ animationDelay: '270ms' }}>
      {/* CARTÕES DE VENDA */}
      <div>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <h3 className="text-xl font-extrabold tracking-tight text-white">Vendas</h3>
          <p className="text-[11px] text-zinc-500">Pedidos pagos · semana desde segunda-feira</p>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {cartaoVenda(
            'Hoje',
            falhou('pedidos') ? '—' : formatarMoeda(vendas.hoje.valor),
            falhou('pedidos') ? 'Não foi possível carregar' : `${vendas.hoje.pedidos} pedido${vendas.hoje.pedidos === 1 ? '' : 's'} pago${vendas.hoje.pedidos === 1 ? '' : 's'}`,
            true
          )}
          {cartaoVenda(
            'Semana',
            falhou('pedidos') ? '—' : formatarMoeda(vendas.semana.valor),
            falhou('pedidos') ? 'Não foi possível carregar' : `${vendas.semana.pedidos} pedidos pagos`
          )}
          {cartaoVenda(
            'Mês',
            falhou('pedidos') ? '—' : formatarMoeda(vendas.mes.valor),
            falhou('pedidos')
              ? 'Não foi possível carregar'
              : `${vendas.mes.pedidos} pedidos pagos · ticket médio ${
                  vendas.ticketMedioMes !== null ? formatarMoeda(vendas.ticketMedioMes) : '—'
                }`
          )}
          {cartaoVenda(
            'Em aberto',
            falhou('pedidos') ? '—' : formatarMoeda(vendas.aguardando.valor),
            [
              falhou('pedidos')
                ? 'pedidos indisponíveis'
                : `${vendas.aguardando.quantidade} aguardando pagamento`,
              falhou('cotações') ? 'cotações indisponíveis' : `${vendas.cotacoesAtivas} cotações ativas`,
              falhou('leads') ? 'leads indisponíveis' : `${vendas.leadsNovos} leads novos`,
            ].join(' · ')
          )}
        </div>
      </div>

      {/* FUNIL DO PERÍODO (A2) + ORIGENS (A3) */}
      <div className="cartao-3d rounded-3xl border border-white/10 bg-[#0E2418] p-6 shadow-[0_18px_40px_rgba(0,0,0,0.45)] sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-xl font-extrabold tracking-tight text-white">Funil de vendas</h3>
            <p className="mt-0.5 text-xs text-zinc-500">
              Contadores do período — mostram onde o cliente desiste. Não é a jornada do mesmo
              cliente: lead, cotação, orçamento e pedido são registros separados (orçamento
              aprovado conta pela data da aprovação; convertido, pelo pedido que ele gerou).
            </p>
          </div>
          <div className="flex gap-2">
            {([
              { id: 'mes', rotulo: 'Mês atual' },
              { id: '30dias', rotulo: 'Últimos 30 dias' },
            ] as const).map((opcao) => (
              <button
                key={opcao.id}
                type="button"
                onClick={() => setPeriodoFunil(opcao.id)}
                className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold transition-colors ${
                  periodoFunil === opcao.id
                    ? 'border-amber-400/40 bg-amber-400/15 text-amber-100'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opcao.rotulo}
              </button>
            ))}
          </div>
        </div>

        {carregando ? (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <span key={i} className="block h-20 animate-pulse rounded-2xl bg-white/[0.06]" />
            ))}
          </div>
        ) : (
          <>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              {funil.etapas.map((etapa, i) => {
                const anterior = i > 0 ? funil.etapas[i - 1].valor : null;
                const conversao =
                  anterior !== null && anterior > 0
                    ? Math.round((etapa.valor / anterior) * 100)
                    : null;
                return (
                  <div
                    key={etapa.rotulo}
                    className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3"
                  >
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-300">
                      {etapa.rotulo}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold tracking-tight text-white">
                      {falhou(etapa.fonte) ? '—' : etapa.valor}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      {falhou(etapa.fonte)
                        ? 'Não foi possível carregar'
                        : conversao !== null
                          ? `${conversao}% da etapa anterior · ${etapa.detalhe}`
                          : etapa.detalhe}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* 📍 Origens do período */}
            <div className="mt-5 grid grid-cols-1 gap-4 border-t border-white/10 pt-4 sm:grid-cols-2">
              {([
                { titulo: 'Origem dos pedidos do período', itens: funil.origensPedidos, fonte: 'pedidos' },
                { titulo: 'Origem dos leads do período', itens: funil.origensLeads, fonte: 'leads' },
              ]).map((grupo) => (
                <div key={grupo.titulo}>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                    {grupo.titulo}
                  </p>
                  {falhou(grupo.fonte) ? (
                    <p className="mt-1.5 text-xs text-zinc-500">Não foi possível carregar.</p>
                  ) : grupo.itens.length === 0 ? (
                    <p className="mt-1.5 text-xs text-zinc-500">Nada no período ainda.</p>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {grupo.itens.map((item) => (
                        <span
                          key={item.rotulo}
                          className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-bold text-emerald-100"
                        >
                          {item.rotulo}: {item.quantidade}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-zinc-600">
              Origem vem do link divulgado (?origem=instagram, tiktok, google, whatsapp…) ou do
              campo manual da cotação. Sem origem registrada conta como direto — a leitura fica
              mais precisa conforme os links novos circulam. Base: últimos 100 pedidos e 100
              cotações carregados.
            </p>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* FILA "PRECISA DE VOCÊ" */}
        <div className="cartao-3d flex min-w-0 flex-col rounded-3xl border border-white/10 bg-[#0E2418] p-6 shadow-[0_18px_40px_rgba(0,0,0,0.45)] sm:p-7 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-xl font-extrabold tracking-tight text-white">Precisa de você</h3>
              <p className="mt-0.5 text-xs text-zinc-500">
                Pendências reais de pedidos, cotações, orçamentos, NF-e, estoque e leads — do mais urgente ao menos urgente.
              </p>
            </div>
            {!carregando && pendencias.length > 0 && (
              <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2.5 py-1 text-[11px] font-bold text-amber-200">
                {pendencias.length} pendência{pendencias.length === 1 ? '' : 's'}
              </span>
            )}
          </div>

          {carregando ? (
            <div className="mt-5 space-y-3">
              {[0, 1, 2].map((i) => (
                <span key={i} className="block h-14 animate-pulse rounded-2xl bg-white/[0.06]" />
              ))}
            </div>
          ) : pendencias.length === 0 ? (
            <p className="mt-5 rounded-2xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm font-semibold text-emerald-200">
              Nada pendente por aqui. Pedidos, cotações, orçamentos, NF-e, estoque e leads em dia.
            </p>
          ) : (
            <ul className="mt-5 space-y-2.5">
              {pendenciasVisiveis.map((p) => (
                <li
                  key={p.chave}
                  className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-white">{p.titulo}</p>
                    <p className="truncate text-xs text-zinc-400">{p.detalhe}</p>
                  </div>
                  <Link
                    href={p.href}
                    className="shrink-0 self-start rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-bold text-emerald-100 transition-colors hover:bg-emerald-400/20 sm:self-center"
                  >
                    {p.rotuloLink} →
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {!carregando && pendenciasOcultas > 0 && (
            <p className="mt-3 text-[11px] text-zinc-500">
              +{pendenciasOcultas} outra{pendenciasOcultas === 1 ? '' : 's'} pendência
              {pendenciasOcultas === 1 ? '' : 's'} nas telas de pedidos, orçamentos, notas fiscais, estoque e leads.
            </p>
          )}
          {!carregando && falhas.length > 0 && (
            <p className="mt-3 text-[11px] font-medium text-amber-200">
              Não foi possível carregar: {falhas.join(', ')}. Pendências dessas fontes podem não aparecer.
            </p>
          )}
        </div>

        {/* RANKING DE PRODUTOS DO MÊS */}
        <div className="cartao-3d flex min-w-0 flex-col rounded-3xl border border-white/10 bg-[#0E2418] p-6 shadow-[0_18px_40px_rgba(0,0,0,0.45)] sm:p-7 lg:col-span-5">
          <h3 className="text-xl font-extrabold tracking-tight text-white">Produtos do mês</h3>
          <p className="mt-0.5 text-xs text-zinc-500">
            Peças e receita dos pedidos pagos neste mês.
          </p>

          {carregando ? (
            <div className="mt-5 space-y-3">
              {[0, 1, 2].map((i) => (
                <span key={i} className="block h-10 animate-pulse rounded-2xl bg-white/[0.06]" />
              ))}
            </div>
          ) : falhou('pedidos') ? (
            <p className="mt-5 text-xs font-medium text-zinc-400">
              Não foi possível carregar os pedidos.
            </p>
          ) : ranking.length === 0 ? (
            <p className="mt-5 text-xs text-zinc-500">
              Nenhuma venda paga neste mês ainda. O ranking aparece com o primeiro pedido pago.
            </p>
          ) : (
            <ul className="mt-5 space-y-4">
              {ranking.map((item, i) => (
                <li key={item.titulo}>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 truncate text-sm font-bold text-white">
                      <span className={i === 0 ? 'text-amber-300' : 'text-zinc-500'}>{i + 1}.</span>{' '}
                      {item.titulo}
                    </p>
                    <p className="shrink-0 text-sm font-extrabold text-emerald-300">
                      {formatarMoeda(item.receita)}
                    </p>
                  </div>
                  <div className="mt-1.5 flex items-center gap-3">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className={`h-full rounded-full ${i === 0 ? 'bg-gradient-to-r from-amber-500 to-amber-300' : 'bg-gradient-to-r from-emerald-700 to-emerald-400'}`}
                        style={{
                          width: `${maiorReceitaRanking > 0 ? Math.max(4, (item.receita / maiorReceitaRanking) * 100) : 0}%`,
                        }}
                      />
                    </div>
                    <span className="shrink-0 text-[11px] font-semibold text-zinc-400">
                      {item.pecas} peça{item.pecas === 1 ? '' : 's'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
