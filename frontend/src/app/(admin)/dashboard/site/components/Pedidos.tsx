'use client';

// ============================================================
// 🛒 Pedidos da loja — aba do painel (Módulo de Gestão Central)
// ============================================================
// ETAPA 4: lista os pedidos do checkout Pix, com status, itens,
// dados do comprador e entrega. O dono muda o status aqui
// (ex.: PAGAMENTO_CONFIRMADO -> EM_PREPARO -> ENTREGUE).
// Segue o mesmo padrão visual da aba "Vitrine do Pátio".
// 🔒 ETAPA 2 SEGURANÇA (2026-12-06): as rotas de gestão de
// pedidos agora exigem o idToken do administrador no servidor,
// e o painel o envia no header Authorization (ver apiFetch).
// Antes qualquer pessoa listava os pedidos e mudava o status.
// 🖨️ RECIBO (2026-12-09): botão "Imprimir recibo" nos detalhes do
// pedido abre /dashboard/recibo/[id] em nova aba, com o recibo
// de entrega pronto para imprimir e assinar.
// 💬 WHATSAPP POR STATUS (2026-12-16): botão nos detalhes abre o
// WhatsApp do comprador com a mensagem pronta do status atual
// (quem envia é o dono). Pedido ENTREGUE ganha também o botão
// "Pedir avaliação no Google", com o link do perfil do pátio.
// 🔍 PACOTE ADMIN 4 (B3 + B5): busca livre por número ARK, nome
// ou telefone sobre a lista carregada; exportação CSV do
// filtro/busca atual (separador ";" e valores pt-BR, para o
// Excel); e botão "Romaneio" nos detalhes, que abre a lista de
// separação do pátio em /dashboard/romaneio/[id].
// 📍🕐 PACOTE ADMIN 8 (A3 + B4): origem da venda nos detalhes
// e no CSV; linha do tempo do pedido (eventos gravados a
// partir de agora; pedido antigo mostra o que houver de
// criadoEm/pagoEm/e-mail/estoque, sem inventar histórico).
// 📋 TABELA MODELO SG (varredura 18/12/2026, pacote 02): a
// lista de cartões virou tabela larga igual à da Etapa 31
// (Notas Fiscais): checkbox, colunas ordenáveis, filtro de
// período (padrão mês atual) + status + busca, relatório
// rápido, paginação 20/página acima e abaixo, engrenagem de
// colunas persistida e barra inferior de ações ao selecionar
// (só as ações que já existiam). Clique na linha abre o
// detalhe expansível de sempre, dentro da própria tabela.

import { Fragment, useState, useEffect, useCallback, useMemo } from 'react';
import { ShoppingCart, RefreshCw, Store, Truck, Phone, Mail, Printer, MessageCircle, Star, Search, FileDown, ClipboardList, ArrowDown, ArrowUp, CalendarDays, ChevronLeft, ChevronRight, Eye, Settings, X } from 'lucide-react';
import { apiFetch } from '@/services/api';
import FichaClienteBotao from '../../components/FichaCliente';
import { rotuloOrigemVenda } from '@/lib/origem';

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



// Tabela modelo SG (Etapa 31): período, colunas e rótulos.
function isoLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function inicioMesAtual(): string {
  const d = new Date();
  return isoLocal(new Date(d.getFullYear(), d.getMonth(), 1));
}
function fimMesAtual(): string {
  const d = new Date();
  return isoLocal(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}
function hojeIso(): string {
  return isoLocal(new Date());
}
function rotuloEntrega(pedido: any): string {
  return pedido.entrega === 'RETIRADA' ? 'Retirada no pátio' : 'Entrega';
}
function rotuloFrete(pedido: any): string {
  if (pedido.entrega === 'RETIRADA') return 'Grátis';
  if (pedido.freteACombinar) return 'A combinar';
  return formatarReais(pedido.freteCentavos || 0);
}
function rotuloPagamento(pedido: any): string {
  return pedido.formaPagamentoOrcamento === 'COMBINADO'
    ? 'Combinado'
    : 'Pix (Mercado Pago)';
}
const COLUNAS_PED: { id: string; rotulo: string; direita?: boolean }[] = [
  { id: 'numero', rotulo: 'Nº pedido' },
  { id: 'cliente', rotulo: 'Cliente' },
  { id: 'data', rotulo: 'Data' },
  { id: 'itens', rotulo: 'Itens', direita: true },
  { id: 'subtotal', rotulo: 'Subtotal', direita: true },
  { id: 'frete', rotulo: 'Frete', direita: true },
  { id: 'total', rotulo: 'Valor total', direita: true },
  { id: 'entrega', rotulo: 'Entrega/Retirada' },
  { id: 'pagamento', rotulo: 'Pagamento' },
  { id: 'origem', rotulo: 'Origem' },
  { id: 'orcamento', rotulo: 'Orçamento' },
  { id: 'status', rotulo: 'Status' },
];
const PEDIDOS_POR_PAGINA = 20;
const STATUS_PAGOS = [
  'PAGAMENTO_CONFIRMADO',
  'EM_PREPARO',
  'PRONTO_RETIRADA',
  'EM_ENTREGA',
  'ENTREGUE',
];

function formatarReais(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarData(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

// 💬 Mensagens prontas de WhatsApp por status do pedido.
// Textos curtos e profissionais, sem prazo inventado. O botão só
// abre a conversa com o texto preenchido — quem envia é o dono.
const ENDERECO_PATIO = 'Rua B, quadra A, lote 06, Ibirapuera, Vitória da Conquista - BA';
const HORARIO_PATIO = 'segunda a sexta, das 8h às 18h, e sábado, das 8h às 12h';
const LINK_AVALIACAO_GOOGLE = 'https://search.google.com/local/writereview?placeid=1807519300240881';

// Telefone do comprador vem só com dígitos; pode ou não já ter o 55.
function normalizarTelefoneWhatsApp(telefone: string | null | undefined): string | null {
  const digitos = String(telefone || '').replace(/\D/g, '');
  if (digitos.length >= 12 && digitos.startsWith('55')) return digitos;
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  return null;
}

function linkWhatsApp(telefone: string | null | undefined, mensagem: string): string | null {
  const numero = normalizarTelefoneWhatsApp(telefone);
  if (!numero) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`;
}

function saudacao(nome: string | null | undefined): string {
  const primeiroNome = String(nome || '').trim().split(/\s+/)[0];
  return primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!';
}

// Retorna null para status sem mensagem pronta (aguardando
// pagamento e cancelado ficam só com o "Chamar cliente").
function mensagemPorStatus(pedido: any): string | null {
  const ola = saudacao(pedido.comprador?.nome);
  const numero = pedido.numero;
  switch (pedido.status) {
    case 'PAGAMENTO_CONFIRMADO':
      return `${ola} Aqui é da Ark Eucalipto. O pagamento do seu pedido ${numero} foi confirmado. Obrigado pela compra! Avisamos por aqui assim que estiver pronto.`;
    case 'EM_PREPARO':
      return `${ola} Aqui é da Ark Eucalipto. Seu pedido ${numero} está em preparo. Avisamos por aqui assim que estiver pronto.`;
    case 'PRONTO_RETIRADA':
      return `${ola} Aqui é da Ark Eucalipto. Seu pedido ${numero} está pronto para retirada no nosso pátio: ${ENDERECO_PATIO}. Atendemos de ${HORARIO_PATIO}. Te esperamos!`;
    case 'EM_ENTREGA':
      return `${ola} Aqui é da Ark Eucalipto. Seu pedido ${numero} saiu para entrega. Qualquer dúvida, chama a gente por aqui.`;
    case 'ENTREGUE':
      return `${ola} Aqui é da Ark Eucalipto. Seu pedido ${numero} foi entregue. Obrigado pela confiança! Precisando de mais madeira, é só chamar.`;
    default:
      return null;
  }
}

function mensagemAvaliacaoGoogle(pedido: any): string {
  const ola = saudacao(pedido.comprador?.nome);
  return `${ola} Aqui é da Ark Eucalipto. Obrigado por comprar com a gente (pedido ${pedido.numero})! Se puder, deixe sua avaliação honesta no Google — ajuda muito o nosso trabalho: ${LINK_AVALIACAO_GOOGLE}`;
}

// 🔍 Busca sem acento e sem caixa; telefone compara só dígitos,
// para achar "99806" dentro de "(77) 99806-0448" e vice-versa.
function normalizarTexto(valor: string | null | undefined): string {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function pedidoBateBusca(pedido: any, busca: string): boolean {
  const termo = normalizarTexto(busca);
  if (!termo) return true;
  if (normalizarTexto(pedido.numero).includes(termo)) return true;
  if (normalizarTexto(pedido.comprador?.nome).includes(termo)) return true;
  const digitosTermo = termo.replace(/\D/g, '');
  if (digitosTermo.length >= 3) {
    const digitosTelefone = String(pedido.comprador?.telefone || '').replace(/\D/g, '');
    if (digitosTelefone.includes(digitosTermo)) return true;
  }
  return false;
}

// 📄 CSV para o Excel brasileiro: separador ";", valores com
// vírgula decimal e BOM para os acentos abrirem certos.
function campoCsv(valor: string | number): string {
  const texto = String(valor ?? '');
  return /[";\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

function reaisCsv(centavos: number): string {
  return ((centavos || 0) / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function exportarPedidosCsv(pedidos: any[]) {
  const cabecalho = [
    'Número', 'Data', 'Cliente', 'Telefone', 'Status',
    'Entrega/Retirada', 'Subtotal (R$)', 'Frete (R$)', 'Total (R$)', 'Origem',
  ];
  const linhas = pedidos.map((pedido) => [
    pedido.numero || '',
    formatarData(pedido.criadoEm),
    pedido.comprador?.nome || '',
    pedido.comprador?.telefone || '',
    STATUS_LABEL[pedido.status]?.texto || pedido.status || '',
    pedido.entrega === 'RETIRADA' ? 'Retirada no pátio' : 'Entrega',
    reaisCsv(pedido.subtotalCentavos || 0),
    pedido.entrega === 'RETIRADA'
      ? reaisCsv(0)
      : pedido.freteACombinar
        ? 'A combinar'
        : reaisCsv(pedido.freteCentavos || 0),
    reaisCsv(pedido.totalCentavos || 0),
    rotuloOrigemVenda(pedido.origemVenda),
  ]);
  const csv = '\uFEFF' + [cabecalho, ...linhas].map((linha) => linha.map(campoCsv).join(';')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `pedidos-ark-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// 🕐 Linha do tempo (B4): eventos gravados pelo servidor a
// partir do Pacote Admin 8. Pedido antigo, sem eventos, mostra
// só os marcos que já existiam nos campos (criação, pagamento,
// e-mail, estoque) — nada é inventado.
type ItemLinhaTempo = { chave: string; descricao: string; detalhe?: string | null; em: string | null };

function linhaDoTempo(pedido: any): ItemLinhaTempo[] {
  const eventos: any[] = Array.isArray(pedido.eventos) ? pedido.eventos : [];
  const itens: ItemLinhaTempo[] = eventos
    .filter((e) => e && e.descricao)
    .map((e, i) => ({
      chave: `evento-${i}-${e.tipo || ''}-${e.em || ''}`,
      // Status gravado pelo servidor vem com o nome técnico;
      // troca pelo rótulo que o dono já conhece.
      descricao: String(e.descricao).replace(
        /AGUARDANDO_PAGAMENTO|PAGAMENTO_CONFIRMADO|EM_PREPARO|PRONTO_RETIRADA|EM_ENTREGA|ENTREGUE|CANCELADO/g,
        (nome) => STATUS_LABEL[nome]?.texto || nome
      ),
      detalhe: e.detalhe
        ? String(e.detalhe).replace(
            /AGUARDANDO_PAGAMENTO|PAGAMENTO_CONFIRMADO|EM_PREPARO|PRONTO_RETIRADA|EM_ENTREGA|ENTREGUE|CANCELADO/g,
            (nome) => STATUS_LABEL[nome]?.texto || nome
          )
        : null,
      em: e.em || null,
    }));
  const temTipo = (tipo: string) => eventos.some((e) => e?.tipo === tipo);
  if (!temTipo('CRIADO') && pedido.criadoEm) {
    itens.push({ chave: 'criado', descricao: 'Pedido criado no site', em: pedido.criadoEm });
  }
  if (!temTipo('PAGAMENTO_CONFIRMADO') && pedido.pagoEm) {
    itens.push({ chave: 'pago', descricao: 'Pagamento confirmado', em: pedido.pagoEm });
  }
  if (!temTipo('EMAIL_ENVIADO') && pedido.emailConfirmacaoEnviadoEm) {
    itens.push({
      chave: 'email',
      descricao: 'E-mail de confirmação enviado',
      em: typeof pedido.emailConfirmacaoEnviadoEm === 'string' ? pedido.emailConfirmacaoEnviadoEm : null,
    });
  }
  if (!temTipo('ESTOQUE_ABATIDO') && pedido.estoqueAbatidoEm) {
    itens.push({
      chave: 'estoque',
      descricao: 'Estoque abatido',
      em: typeof pedido.estoqueAbatidoEm === 'string' ? pedido.estoqueAbatidoEm : null,
    });
  }
  return itens.sort((a, b) => {
    const ta = a.em ? new Date(a.em).getTime() : 0;
    const tb = b.em ? new Date(b.em).getTime() : 0;
    return ta - tb;
  });
}

export default function Pedidos() {
  const [pedidos, setPedidos] = useState<any[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [filtro, setFiltro] = useState('');
  const [busca, setBusca] = useState('');
  const [expandido, setExpandido] = useState<string | null>(null);
  const [atualizandoId, setAtualizandoId] = useState<string | null>(null);
  // Tabela modelo SG (Etapa 31): padrão início do mês até hoje.
  const [dataInicial, setDataInicial] = useState(inicioMesAtual);
  const [dataFinal, setDataFinal] = useState(hojeIso);
  const [presetPeriodo, setPresetPeriodo] = useState<
    'mes-atual' | 'total-mes' | 'todos' | 'personalizado'
  >('mes-atual');
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [pagina, setPagina] = useState(1);
  const [ordenacao, setOrdenacao] = useState<{ campo: string; direcao: 1 | -1 }>({
    campo: 'data',
    direcao: -1,
  });
  const [colunasOcultas, setColunasOcultas] = useState<string[]>(() => {
    try {
      const salvo = window.localStorage.getItem('ark-pedidos-colunas-ocultas');
      return salvo ? JSON.parse(salvo) : [];
    } catch {
      return [];
    }
  });
  const [menuColunasAberto, setMenuColunasAberto] = useState(false);
  useEffect(() => {
    try {
      window.localStorage.setItem(
        'ark-pedidos-colunas-ocultas',
        JSON.stringify(colunasOcultas)
      );
    } catch {
      // Sem persistência, a escolha vale só nesta visita.
    }
  }, [colunasOcultas]);
  useEffect(() => {
    setPagina(1);
  }, [busca, filtro, dataInicial, dataFinal]);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const res = await apiFetch('/api/pedidos');
      if (!res.ok) throw new Error('Falha ao carregar pedidos.');
      const dados = await res.json();
      setPedidos(Array.isArray(dados) ? dados : []);
    } catch (e) {
      setErro('Não foi possível carregar os pedidos. Verifique se o backend está no ar.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const handleMudarStatus = async (pedidoId: string, novoStatus: string) => {
    setAtualizandoId(pedidoId);
    try {
      const res = await apiFetch(`/api/pedidos/${pedidoId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: novoStatus }),
      });
      if (!res.ok) {
        const dados = await res.json().catch(() => ({}));
        throw new Error(dados?.error || 'Falha ao atualizar o status.');
      }
      const atualizado = await res.json();
      setPedidos((atuais) => atuais.map((p) => (p.id === pedidoId ? atualizado : p)));
    } catch (e: any) {
      alert(e?.message || 'Erro ao atualizar o status do pedido.');
    } finally {
      setAtualizandoId(null);
    }
  };

  const pedidosFiltrados = useMemo(() => {
    const inicio = dataInicial ? new Date(`${dataInicial}T00:00:00`) : null;
    const fim = dataFinal ? new Date(`${dataFinal}T23:59:59.999`) : null;
    const filtrados = pedidos.filter((p) => {
      if (filtro && p.status !== filtro) return false;
      if (!pedidoBateBusca(p, busca)) return false;
      if (inicio || fim) {
        const data = p.criadoEm ? new Date(p.criadoEm) : null;
        if (!data || Number.isNaN(data.getTime())) return false;
        if (inicio && data < inicio) return false;
        if (fim && data > fim) return false;
      }
      return true;
    });
    // Ordenação por coluna, mais recentes primeiro no padrão.
    const valor = (p: any): string | number => {
      switch (ordenacao.campo) {
        case 'numero':
          return p.numero || '';
        case 'cliente':
          return (p.comprador?.nome || '').toLowerCase();
        case 'itens':
          return (p.itens || []).length;
        case 'subtotal':
          return Number(p.subtotalCentavos || 0);
        case 'frete':
          return p.entrega === 'RETIRADA' || p.freteACombinar
            ? -1
            : Number(p.freteCentavos || 0);
        case 'total':
          return Number(p.totalCentavos || 0);
        case 'entrega':
          return rotuloEntrega(p);
        case 'pagamento':
          return rotuloPagamento(p);
        case 'origem':
          return rotuloOrigemVenda(p.origemVenda).toLowerCase();
        case 'orcamento':
          return p.orcamentoNumero || '';
        case 'status':
          return STATUS_LABEL[p.status]?.texto || p.status || '';
        default:
          return p.criadoEm || '';
      }
    };
    return [...filtrados].sort((a, b) => {
      const va = valor(a);
      const vb = valor(b);
      const cmp =
        typeof va === 'number' && typeof vb === 'number'
          ? va - vb
          : String(va).localeCompare(String(vb), 'pt-BR');
      return cmp * ordenacao.direcao;
    });
  }, [pedidos, filtro, busca, dataInicial, dataFinal, ordenacao]);

  const temFiltro = Boolean(
    busca.trim() || filtro || presetPeriodo !== 'mes-atual'
  );

  function aplicarPreset(preset: 'mes-atual' | 'total-mes' | 'todos') {
    setPresetPeriodo(preset);
    if (preset === 'mes-atual') {
      setDataInicial(inicioMesAtual());
      setDataFinal(hojeIso());
    } else if (preset === 'total-mes') {
      setDataInicial(inicioMesAtual());
      setDataFinal(fimMesAtual());
    } else {
      setDataInicial('');
      setDataFinal('');
    }
  }

  function limparFiltros() {
    setBusca('');
    setFiltro('');
    aplicarPreset('mes-atual');
  }

  function rotuloPeriodo(): string {
    if (dataInicial && dataFinal)
      return `${dataInicial.split('-').reverse().join('/')} a ${dataFinal.split('-').reverse().join('/')}`;
    if (dataInicial) return `a partir de ${dataInicial.split('-').reverse().join('/')}`;
    if (dataFinal) return `até ${dataFinal.split('-').reverse().join('/')}`;
    return 'todo o período carregado';
  }

  // Paginação, seleção e colunas da tabela (Etapa 31).
  const totalPaginas = Math.max(
    1,
    Math.ceil(pedidosFiltrados.length / PEDIDOS_POR_PAGINA)
  );
  const paginaAtual = Math.min(pagina, totalPaginas);
  const pedidosPagina = pedidosFiltrados.slice(
    (paginaAtual - 1) * PEDIDOS_POR_PAGINA,
    paginaAtual * PEDIDOS_POR_PAGINA
  );
  const colunasVisiveis = COLUNAS_PED.filter(
    (c) => !colunasOcultas.includes(c.id)
  );
  const pedidosSelecionados = pedidos.filter((p) =>
    selecionados.includes(p.id)
  );
  const pedidoSelecionado =
    pedidosSelecionados.length === 1 ? pedidosSelecionados[0] : null;
  const todosPaginaSelecionados =
    pedidosPagina.length > 0 &&
    pedidosPagina.every((p) => selecionados.includes(p.id));
  function alternarSelecao(id: string) {
    setSelecionados((v) =>
      v.includes(id) ? v.filter((x) => x !== id) : [...v, id]
    );
  }
  function alternarOrdenacao(campo: string) {
    setOrdenacao((v) =>
      v.campo === campo
        ? { campo, direcao: v.direcao === 1 ? -1 : 1 }
        : {
            campo,
            direcao: campo === 'data' || campo === 'total' ? -1 : 1,
          }
    );
  }

  // Relatório rápido do resultado filtrado.
  const resumoFiltrado = useMemo(
    () => ({
      quantidade: pedidosFiltrados.length,
      somaCentavos: pedidosFiltrados.reduce(
        (soma, p) => soma + Number(p.totalCentavos || 0),
        0
      ),
      pagosCentavos: pedidosFiltrados
        .filter((p) => STATUS_PAGOS.includes(p.status))
        .reduce((soma, p) => soma + Number(p.totalCentavos || 0), 0),
    }),
    [pedidosFiltrados]
  );

  const paginacao = (posicao: string) => (
    <div
      key={posicao}
      className="flex flex-wrap items-center gap-2 text-sm text-zinc-600"
    >
      <span className="font-medium">
        {pedidosFiltrados.length === 0
          ? '0 itens'
          : `${(paginaAtual - 1) * PEDIDOS_POR_PAGINA + 1}–${Math.min(
              paginaAtual * PEDIDOS_POR_PAGINA,
              pedidosFiltrados.length
            )} de ${pedidosFiltrados.length} itens`}
      </span>
      <span className="ml-auto inline-flex items-center gap-1.5">
        <button
          type="button"
          aria-label="Página anterior"
          disabled={paginaAtual <= 1}
          onClick={() => setPagina(paginaAtual - 1)}
          className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full border border-stone-200 bg-white disabled:opacity-40 hover:border-emerald-700/40"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="px-1 font-bold text-emerald-950">
          {paginaAtual} / {totalPaginas}
        </span>
        <button
          type="button"
          aria-label="Próxima página"
          disabled={paginaAtual >= totalPaginas}
          onClick={() => setPagina(paginaAtual + 1)}
          className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full border border-stone-200 bg-white disabled:opacity-40 hover:border-emerald-700/40"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </span>
    </div>
  );

  // Links da barra de ações para o pedido selecionado.
  const mensagemSelecionado = pedidoSelecionado
    ? mensagemPorStatus(pedidoSelecionado)
    : null;
  const linkStatusSelecionado =
    pedidoSelecionado && mensagemSelecionado
      ? linkWhatsApp(pedidoSelecionado.comprador?.telefone, mensagemSelecionado)
      : null;
  const linkAvaliacaoSelecionado =
    pedidoSelecionado?.status === 'ENTREGUE'
      ? linkWhatsApp(
          pedidoSelecionado.comprador?.telefone,
          mensagemAvaliacaoGoogle(pedidoSelecionado)
        )
      : null;
  const linkChamarSelecionado = pedidoSelecionado
    ? linkWhatsApp(
        pedidoSelecionado.comprador?.telefone,
        `Olá! Aqui é da Ark Eucalipto, sobre o pedido ${pedidoSelecionado.numero}.`
      )
    : null;

  return (
    <div className="space-y-6 animate-fadeIn text-zinc-800">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <h4 className="text-xs font-black uppercase text-zinc-700 tracking-wide flex items-center gap-1.5">
          <ShoppingCart className="w-4 h-4 text-emerald-700" /> Pedidos da loja ({pedidos.length})
        </h4>
        <button
          type="button"
          onClick={carregar}
          disabled={carregando}
          className="bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl flex items-center gap-2 transition-all disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
          {carregando ? 'Carregando...' : 'Atualizar lista'}
        </button>
      </div>

      {/* Filtro modelo SG (Etapa 31): período com presets
          (padrão início do mês até hoje), busca, status,
          relatório rápido e exportação do filtro atual. */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['mes-atual', 'Início do mês até hoje'],
              ['total-mes', 'Total mês'],
              ['todos', 'Todos'],
            ] as const
          ).map(([valor, rotulo]) => (
            <button
              key={valor}
              type="button"
              onClick={() => aplicarPreset(valor)}
              className={`min-h-11 px-4 rounded-full text-xs font-black uppercase tracking-wider transition-all ${
                presetPeriodo === valor
                  ? 'bg-emerald-900 text-white shadow-md shadow-emerald-950/20'
                  : 'bg-white border border-stone-200 text-stone-700 hover:border-emerald-700/40'
              }`}
            >
              {rotulo}
            </button>
          ))}
          <span className="ml-auto text-sm font-medium text-zinc-500">
            {rotuloPeriodo()}
          </span>
        </div>
        <div className="flex flex-col lg:flex-row gap-2">
          <label className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 w-4 h-4" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Pesquisar registro: número ARK, nome ou telefone"
              className="w-full min-h-11 p-2.5 pl-10 bg-white border border-zinc-200 rounded-xl text-base sm:text-sm focus:outline-none focus:border-emerald-600"
            />
          </label>
          <select
            aria-label="Filtrar por status"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            className="min-h-11 p-2.5 bg-white border border-zinc-200 rounded-xl text-base sm:text-sm font-bold text-zinc-700 lg:w-56"
          >
            <option value="">Todos os status</option>
            {Object.entries(STATUS_LABEL).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo.texto}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-end gap-2">
          <label className="flex-1">
            <span className="block text-[11px] font-black uppercase tracking-wider text-zinc-500 mb-1">
              <CalendarDays className="w-3.5 h-3.5 inline -mt-0.5" /> Data inicial
            </span>
            <input
              type="date"
              className="w-full min-h-11 p-2.5 bg-white border border-zinc-200 rounded-xl text-base sm:text-sm focus:outline-none focus:border-emerald-600"
              value={dataInicial}
              max={dataFinal || undefined}
              onChange={(e) => {
                setDataInicial(e.target.value);
                setPresetPeriodo('personalizado');
              }}
            />
          </label>
          <label className="flex-1">
            <span className="block text-[11px] font-black uppercase tracking-wider text-zinc-500 mb-1">
              <CalendarDays className="w-3.5 h-3.5 inline -mt-0.5" /> Data final
            </span>
            <input
              type="date"
              className="w-full min-h-11 p-2.5 bg-white border border-zinc-200 rounded-xl text-base sm:text-sm focus:outline-none focus:border-emerald-600"
              value={dataFinal}
              min={dataInicial || undefined}
              onChange={(e) => {
                setDataFinal(e.target.value);
                setPresetPeriodo('personalizado');
              }}
            />
          </label>
          <button
            type="button"
            onClick={limparFiltros}
            disabled={!temFiltro}
            className="bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            <X className="w-4 h-4" /> Limpar filtros
          </button>
          <button
            type="button"
            onClick={() => exportarPedidosCsv(pedidosFiltrados)}
            disabled={pedidosFiltrados.length === 0}
            className="bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            <FileDown className="w-3.5 h-3.5" /> Exportar CSV ({pedidosFiltrados.length})
          </button>
        </div>
        <p className="text-sm text-zinc-600 font-medium border-t border-zinc-100 pt-3">
          <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">
            Relatório rápido&nbsp;&nbsp;
          </span>
          <strong>{resumoFiltrado.quantidade} pedido(s)</strong> em {rotuloPeriodo()} ·
          soma <strong>{formatarReais(resumoFiltrado.somaCentavos)}</strong> · pagos{' '}
          <strong>{formatarReais(resumoFiltrado.pagosCentavos)}</strong>
          {temFiltro && (
            <span className="text-zinc-400"> · filtro ativo sobre {pedidos.length} pedido(s) carregado(s)</span>
          )}
        </p>
      </div>

      {erro && (
        <p className="text-sm font-bold text-rose-600 bg-rose-50 border border-rose-100 rounded-xl p-4">{erro}</p>
      )}

      {carregando && pedidos.length === 0 && (
        <p className="text-center py-12 text-zinc-400 text-xs font-medium">Carregando pedidos...</p>
      )}

      {!carregando && pedidosFiltrados.length === 0 && (
        <div className="text-center py-12 text-zinc-400 text-xs font-medium border border-dashed rounded-2xl bg-zinc-50/50">
          {busca.trim()
            ? `Nenhum pedido encontrado para "${busca.trim()}". Confira o número, nome ou telefone.`
            : pedidos.length === 0
              ? 'Nenhum pedido ainda. Os pedidos do checkout Pix aparecem aqui.'
              : 'Nenhum pedido neste filtro. O padrão é o mês atual — toque em Todos para ver os pedidos de outros meses.'}
        </div>
      )}

      {pedidosFiltrados.length > 0 && (
        <div className="space-y-3">
          {paginacao('topo')}
          <div className="relative bg-white border border-zinc-200 rounded-2xl shadow-sm">
            <div className="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-100">
              <h3 className="font-serif text-base font-black text-emerald-950">
                Pedidos do período
              </h3>
              <span className="text-xs font-bold text-zinc-400">
                Selecione um pedido para ver as ações
              </span>
              <div className="relative ml-auto">
                <button
                  type="button"
                  aria-label="Mostrar ou ocultar colunas"
                  title="Mostrar ou ocultar colunas"
                  onClick={() => setMenuColunasAberto((v) => !v)}
                  className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full border border-stone-200 bg-white text-stone-600 hover:border-emerald-700/40 hover:text-emerald-950"
                >
                  <Settings className="w-4 h-4" />
                </button>
                {menuColunasAberto && (
                  <div className="absolute right-0 top-full z-30 mt-2 w-64 rounded-2xl border border-zinc-200 bg-white p-3 shadow-xl space-y-1">
                    <p className="px-1 pb-1 text-[11px] font-black uppercase tracking-wider text-zinc-500">
                      Colunas visíveis
                    </p>
                    {COLUNAS_PED.map((coluna) => (
                      <label
                        key={coluna.id}
                        className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-2 text-sm font-medium text-zinc-700 hover:bg-emerald-50"
                      >
                        <input
                          type="checkbox"
                          className="h-5 w-5 accent-emerald-900"
                          checked={!colunasOcultas.includes(coluna.id)}
                          onChange={(e) =>
                            setColunasOcultas((v) =>
                              e.target.checked
                                ? v.filter((x) => x !== coluna.id)
                                : [...v, coluna.id]
                            )
                          }
                        />
                        {coluna.rotulo}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] text-sm">
                <thead>
                  <tr className="bg-emerald-950 text-left text-[11px] font-black uppercase tracking-wider text-emerald-50">
                    <th className="w-12 px-3 py-3">
                      <input
                        type="checkbox"
                        aria-label="Selecionar pedidos desta página"
                        className="h-5 w-5 accent-amber-500"
                        checked={todosPaginaSelecionados}
                        onChange={(e) =>
                          setSelecionados((v) =>
                            e.target.checked
                              ? Array.from(
                                  new Set([
                                    ...v,
                                    ...pedidosPagina.map((p) => p.id),
                                  ])
                                )
                              : v.filter(
                                  (id) =>
                                    !pedidosPagina.some((p) => p.id === id)
                                )
                          )
                        }
                      />
                    </th>
                    {colunasVisiveis.map((coluna) => (
                      <th
                        key={coluna.id}
                        className={`px-3 py-3 ${coluna.direita ? 'text-right' : ''}`}
                      >
                        <button
                          type="button"
                          onClick={() => alternarOrdenacao(coluna.id)}
                          className={`inline-flex min-h-8 items-center gap-1 uppercase tracking-wider hover:text-amber-400 ${coluna.direita ? 'flex-row-reverse' : ''}`}
                          title={`Ordenar por ${coluna.rotulo}`}
                        >
                          {coluna.rotulo}
                          {ordenacao.campo === coluna.id &&
                            (ordenacao.direcao === 1 ? (
                              <ArrowUp className="w-3.5 h-3.5 text-amber-400" />
                            ) : (
                              <ArrowDown className="w-3.5 h-3.5 text-amber-400" />
                            ))}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pedidosPagina.map((pedido) => {
                    const status = STATUS_LABEL[pedido.status] || { texto: pedido.status, classe: 'bg-zinc-50 text-zinc-700 border-zinc-200' };
                    const aberto = expandido === pedido.id;
                    const selecionado = selecionados.includes(pedido.id);
                    const mensagemStatus = mensagemPorStatus(pedido);
                    const linkStatus = mensagemStatus ? linkWhatsApp(pedido.comprador?.telefone, mensagemStatus) : null;
                    const linkAvaliacao = pedido.status === 'ENTREGUE'
                      ? linkWhatsApp(pedido.comprador?.telefone, mensagemAvaliacaoGoogle(pedido))
                      : null;
                    const linkChamarCliente = linkWhatsApp(
                      pedido.comprador?.telefone,
                      `Olá! Aqui é da Ark Eucalipto, sobre o pedido ${pedido.numero}.`
                    );
                    const celula = (id: string) => {
                      switch (id) {
                        case 'numero':
                          return (
                            <span className="font-serif font-black text-emerald-950 whitespace-nowrap">
                              {pedido.numero}
                            </span>
                          );
                        case 'cliente':
                          return (
                            <span className="block min-w-[160px]">
                              <span className="block truncate font-semibold text-zinc-800">
                                {pedido.comprador?.nome || 'Cliente'}
                              </span>
                              <span className="block text-xs text-zinc-400">
                                {pedido.comprador?.telefone || ''}
                              </span>
                            </span>
                          );
                        case 'data':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {formatarData(pedido.criadoEm)}
                            </span>
                          );
                        case 'itens':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {(pedido.itens || []).length}
                            </span>
                          );
                        case 'subtotal':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {formatarReais(pedido.subtotalCentavos || 0)}
                            </span>
                          );
                        case 'frete':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {rotuloFrete(pedido)}
                            </span>
                          );
                        case 'total':
                          return (
                            <span className="whitespace-nowrap font-serif font-black text-emerald-950">
                              {formatarReais(pedido.totalCentavos || 0)}
                            </span>
                          );
                        case 'entrega':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {rotuloEntrega(pedido)}
                            </span>
                          );
                        case 'pagamento':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {rotuloPagamento(pedido)}
                              {pedido.pagoEm ? (
                                <span className="block text-xs text-zinc-400">
                                  pago em {formatarData(pedido.pagoEm)}
                                </span>
                              ) : null}
                            </span>
                          );
                        case 'origem':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {rotuloOrigemVenda(pedido.origemVenda)}
                            </span>
                          );
                        case 'orcamento':
                          return pedido.orcamentoNumero ? (
                            <span className="whitespace-nowrap font-semibold text-emerald-800">
                              {pedido.orcamentoNumero}
                            </span>
                          ) : (
                            <span className="text-zinc-300">—</span>
                          );
                        case 'status':
                          return (
                            <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-black uppercase tracking-wider ${status.classe}`}>
                              {status.texto}
                            </span>
                          );
                        default:
                          return null;
                      }
                    };
                    return (
                      <Fragment key={pedido.id}>
                        <tr
                          onClick={() => setExpandido(aberto ? null : pedido.id)}
                          className={`cursor-pointer border-b border-zinc-100 transition-colors hover:bg-emerald-50/60 ${
                            selecionado ? 'bg-emerald-50' : 'bg-white'
                          }`}
                        >
                          <td
                            className="px-3 py-3"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              aria-label={`Selecionar pedido ${pedido.numero}`}
                              className="h-5 w-5 accent-emerald-900"
                              checked={selecionado}
                              onChange={() => alternarSelecao(pedido.id)}
                            />
                          </td>
                          {colunasVisiveis.map((coluna) => (
                            <td
                              key={coluna.id}
                              className={`px-3 py-3 ${coluna.direita ? 'text-right' : ''}`}
                            >
                              {celula(coluna.id)}
                            </td>
                          ))}
                        </tr>
                        {aberto && (
                          <tr key={`${pedido.id}-detalhe`} className="border-b border-zinc-100">
                            <td colSpan={colunasVisiveis.length + 1} className="p-0">
                <div className="border-t border-zinc-100 p-5 space-y-5 bg-zinc-50/50">
                  {/* Itens */}
                  <div className="space-y-2">
                    <h5 className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Itens</h5>
                    {(pedido.itens || []).map((item: any, i: number) => (
                      <div key={i} className="flex justify-between text-xs gap-3">
                        <span className="text-zinc-600">{item.quantidade}x {item.titulo}</span>
                        <span className="font-bold text-zinc-900 whitespace-nowrap">
                          {formatarReais(item.subtotalCentavos || 0)}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between text-xs border-t border-zinc-200 pt-2">
                      <span className="text-zinc-500">Subtotal</span>
                      <span className="font-bold">{formatarReais(pedido.subtotalCentavos || 0)}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-500">Frete</span>
                      <span className="font-bold">
                        {pedido.entrega === 'RETIRADA' ? 'Grátis' : pedido.freteACombinar ? 'A combinar' : formatarReais(pedido.freteCentavos || 0)}
                      </span>
                    </div>
                    {/* 🚚 Frete primeiro (C6): código da cotação do pedido novo. */}
                    {pedido.freteCodigo && (
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-500">Código do frete</span>
                        <span className="font-bold">{pedido.freteCodigo}</span>
                      </div>
                    )}
                  </div>

                  {/* Comprador e entrega */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-1.5">
                      <h5 className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Comprador</h5>
                      <p className="font-bold text-zinc-900">{pedido.comprador?.nome}</p>
                      <p className="text-zinc-500 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5" /> {pedido.comprador?.telefone}
                      </p>
                      <p className="text-zinc-500 flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5" /> {pedido.comprador?.email}
                      </p>
                      <p className="text-zinc-500">CPF: {pedido.comprador?.cpf}</p>
                      {pedido.observacoes && <p className="text-zinc-500">Obs.: {pedido.observacoes}</p>}
                      {/* 📍 A3: canal de onde o cliente veio */}
                      <p className="text-zinc-500">Origem: <span className="font-bold text-zinc-700">{rotuloOrigemVenda(pedido.origemVenda)}</span></p>
                    </div>
                    <div className="space-y-1.5">
                      <h5 className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                        {pedido.entrega === 'RETIRADA' ? 'Retirada' : 'Endereço de entrega'}
                      </h5>
                      {pedido.entrega === 'RETIRADA' ? (
                        <p className="text-zinc-600 flex items-center gap-1.5">
                          <Store className="w-3.5 h-3.5" /> Pátio Ark Eucalipto — Vitória da Conquista (BA)
                        </p>
                      ) : pedido.endereco ? (
                        <p className="text-zinc-600 flex items-start gap-1.5">
                          <Truck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>
                            {pedido.endereco.logradouro}, {pedido.endereco.numero}
                            {pedido.endereco.complemento ? ` - ${pedido.endereco.complemento}` : ''} · {pedido.endereco.bairro} ·{' '}
                            {pedido.endereco.cidade}/{pedido.endereco.uf} · CEP {pedido.endereco.cep}
                          </span>
                        </p>
                      ) : (
                        <p className="text-zinc-500">Endereço não informado.</p>
                      )}
                      <p className="text-zinc-500">
                        Pagamento:{' '}
                        {pedido.formaPagamentoOrcamento === 'COMBINADO'
                          ? `combinado${pedido.orcamentoNumero ? ` (orçamento ${pedido.orcamentoNumero})` : ''}`
                          : 'Pix (Mercado Pago)'}
                        {pedido.pagamento?.pagamentoId ? ` · MP #${pedido.pagamento.pagamentoId}` : ''}
                        {pedido.pagoEm ? ` · pago em ${formatarData(pedido.pagoEm)}` : ''}
                      </p>
                      {linkChamarCliente && (
                        <a
                          href={linkChamarCliente}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-emerald-700 font-bold underline underline-offset-2"
                        >
                          <Phone className="w-3.5 h-3.5" /> Chamar cliente no WhatsApp
                        </a>
                      )}
                    </div>
                  </div>

                  {/* 🕐 Linha do tempo do pedido (B4) */}
                  <div className="space-y-2 pt-1 border-t border-zinc-200">
                    <h5 className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Linha do tempo</h5>
                    {linhaDoTempo(pedido).length === 0 ? (
                      <p className="text-xs text-zinc-500">Sem eventos registrados neste pedido.</p>
                    ) : (
                      <ol className="relative ml-1.5 space-y-2.5 border-l border-zinc-200 pl-4">
                        {linhaDoTempo(pedido).map((item) => (
                          <li key={item.chave} className="relative text-xs">
                            <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
                            <span className="font-bold text-zinc-800">{item.descricao}</span>
                            {item.detalhe && <span className="text-zinc-500"> · {item.detalhe}</span>}
                            <span className="block text-zinc-400">{item.em ? formatarData(item.em) : 'data não registrada'}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>

                  {/* Mudar status */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 pt-1 border-t border-zinc-200">
                    <label htmlFor={`status-${pedido.id}`} className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                      Mudar status:
                    </label>
                    <select
                      id={`status-${pedido.id}`}
                      value={pedido.status}
                      disabled={atualizandoId === pedido.id}
                      onChange={(e) => handleMudarStatus(pedido.id, e.target.value)}
                      className="p-2.5 bg-white border border-zinc-200 rounded-xl text-xs font-bold text-zinc-700 disabled:opacity-50"
                    >
                      {Object.entries(STATUS_LABEL).map(([valor, rotulo]) => (
                        <option key={valor} value={valor}>{rotulo.texto}</option>
                      ))}
                    </select>
                    {atualizandoId === pedido.id && <span className="text-xs text-amber-600 font-bold">Salvando...</span>}
                    {/* 🖨️ Recibo de entrega: abre a página do recibo em nova aba. */}
                    <span className="flex flex-wrap gap-2 sm:ml-auto">
                      {/* 📋 Romaneio de separação do pátio: itens e
                          quantidades para conferir na separação. */}
                      {/* 👤 Ficha do cliente: simulações, cotações e pedidos do telefone */}
                      <FichaClienteBotao telefone={pedido.comprador?.telefone} nome={pedido.comprador?.nome} />
                      {/* 👥 Módulo Comercial — Etapa 1: cadastrar o comprador
                          como cliente (pré-preenchido, vincula o pedido). */}
                      <a
                        href={`/dashboard/clientes?novo=1&pedidoId=${pedido.id}&nome=${encodeURIComponent(pedido.comprador?.nome || '')}&telefone=${encodeURIComponent(pedido.comprador?.telefone || '')}&email=${encodeURIComponent(pedido.comprador?.email || '')}&documento=${encodeURIComponent(pedido.comprador?.cpf || '')}`}
                        className="inline-flex items-center gap-1.5 bg-white border border-emerald-200 hover:bg-emerald-50 text-emerald-800 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all"
                      >
                        Cadastrar cliente
                      </a>
                      {/* 🧾 Módulo Comercial — Etapa 4: emitir NF-e
                          (só pedido pago ou de orçamento aprovado;
                          abre a conferência com o botão Testar). */}
                      {(['PAGAMENTO_CONFIRMADO', 'EM_PREPARO', 'PRONTO_RETIRADA', 'EM_ENTREGA', 'ENTREGUE'].includes(pedido.status) ||
                        Boolean((pedido as any).orcamentoId)) && (
                        <a
                          href={`/dashboard/notas-fiscais?pedidoId=${pedido.id}`}
                          className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all shadow-sm"
                        >
                          Emitir NF-e
                        </a>
                      )}
                      <a
                        href={`/dashboard/romaneio/${pedido.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all"
                      >
                        <ClipboardList className="w-3.5 h-3.5" /> Romaneio
                      </a>
                      <a
                        href={`/dashboard/recibo/${pedido.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all"
                      >
                        <Printer className="w-3.5 h-3.5" /> Imprimir recibo
                      </a>
                    </span>
                  </div>

                  {/* 💬 Avisar o cliente no WhatsApp com a mensagem
                      pronta do status atual; pedido entregue ganha
                      também o pedido de avaliação no Google. Os
                      botões só abrem a conversa — quem envia é o dono. */}
                  {(linkStatus || linkAvaliacao) && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      {linkStatus && (
                        <a
                          href={linkStatus}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all shadow-sm"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Avisar no WhatsApp: {status.texto.toLowerCase()}
                        </a>
                      )}
                      {linkAvaliacao && (
                        <a
                          href={linkAvaliacao}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 bg-white border border-amber-300 hover:bg-amber-50 text-amber-800 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all shadow-sm"
                        >
                          <Star className="w-3.5 h-3.5" /> Pedir avaliação no Google
                        </a>
                      )}
                    </div>
                  )}
                </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          {paginacao('baixo')}
        </div>
      )}

      {/* Barra inferior de ações ao selecionar (modelo SG,
          Etapa 31): só ações que já existiam no detalhe. */}
      {selecionados.length > 0 && (
        <>
          <div className="h-28" aria-hidden="true" />
          <div className="fixed inset-x-0 bottom-0 z-[70] px-3 pb-3 sm:px-6 sm:pb-5">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-2 rounded-3xl bg-emerald-950/95 p-3 shadow-2xl ring-1 ring-white/20 backdrop-blur">
              <span className="px-2 text-sm font-black text-white">
                {selecionados.length} pedido(s) selecionado(s)
              </span>
              {pedidoSelecionado && (
                <>
                  <button
                    type="button"
                    onClick={() => setExpandido(pedidoSelecionado.id)}
                    className="inline-flex items-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all"
                  >
                    <Eye className="w-4 h-4" /> Visualizar
                  </button>
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-emerald-50">
                    Mudar status:
                    <select
                      aria-label="Mudar status do pedido selecionado"
                      value={pedidoSelecionado.status}
                      disabled={atualizandoId === pedidoSelecionado.id}
                      onChange={(e) => handleMudarStatus(pedidoSelecionado.id, e.target.value)}
                      className="min-h-11 p-2.5 bg-white border border-zinc-200 rounded-xl text-xs font-bold text-zinc-700 disabled:opacity-50"
                    >
                      {Object.entries(STATUS_LABEL).map(([valor, rotulo]) => (
                        <option key={valor} value={valor}>{rotulo.texto}</option>
                      ))}
                    </select>
                  </label>
                  {linkStatusSelecionado && (
                    <a
                      href={linkStatusSelecionado}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all shadow-sm"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> Avisar no WhatsApp
                    </a>
                  )}
                  {!linkStatusSelecionado && linkChamarSelecionado && (
                    <a
                      href={linkChamarSelecionado}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all shadow-sm"
                    >
                      <Phone className="w-3.5 h-3.5" /> Chamar cliente
                    </a>
                  )}
                  {linkAvaliacaoSelecionado && (
                    <a
                      href={linkAvaliacaoSelecionado}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 bg-white border border-amber-300 hover:bg-amber-50 text-amber-800 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all shadow-sm"
                    >
                      <Star className="w-3.5 h-3.5" /> Pedir avaliação no Google
                    </a>
                  )}
                  {(['PAGAMENTO_CONFIRMADO', 'EM_PREPARO', 'PRONTO_RETIRADA', 'EM_ENTREGA', 'ENTREGUE'].includes(pedidoSelecionado.status) ||
                    Boolean((pedidoSelecionado as any).orcamentoId)) && (
                    <a
                      href={`/dashboard/notas-fiscais?pedidoId=${pedidoSelecionado.id}`}
                      className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all shadow-sm"
                    >
                      Emitir NF-e
                    </a>
                  )}
                  <a
                    href={`/dashboard/romaneio/${pedidoSelecionado.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all"
                  >
                    <ClipboardList className="w-3.5 h-3.5" /> Romaneio
                  </a>
                  <a
                    href={`/dashboard/recibo/${pedidoSelecionado.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all"
                  >
                    <Printer className="w-3.5 h-3.5" /> Imprimir recibo
                  </a>
                  <FichaClienteBotao telefone={pedidoSelecionado.comprador?.telefone} nome={pedidoSelecionado.comprador?.nome} />
                  <a
                    href={`/dashboard/clientes?novo=1&pedidoId=${pedidoSelecionado.id}&nome=${encodeURIComponent(pedidoSelecionado.comprador?.nome || '')}&telefone=${encodeURIComponent(pedidoSelecionado.comprador?.telefone || '')}&email=${encodeURIComponent(pedidoSelecionado.comprador?.email || '')}&documento=${encodeURIComponent(pedidoSelecionado.comprador?.cpf || '')}`}
                    className="inline-flex items-center gap-1.5 bg-white border border-emerald-200 hover:bg-emerald-50 text-emerald-800 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all"
                  >
                    Cadastrar cliente
                  </a>
                </>
              )}
              {selecionados.length > 1 && (
                <button
                  type="button"
                  onClick={() => exportarPedidosCsv(pedidosSelecionados)}
                  className="inline-flex items-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl transition-all"
                >
                  <FileDown className="w-3.5 h-3.5" /> Exportar CSV dos selecionados
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelecionados([])}
                className="ml-auto min-h-11 inline-flex items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold text-emerald-50 hover:bg-white/10"
              >
                <X className="w-4 h-4" /> Limpar seleção
              </button>
            </div>
          </div>
        </>
      )}

    </div>
  );
}
