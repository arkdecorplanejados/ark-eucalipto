'use client';

// ============================================================
// 🧾 ORÇAMENTOS (Módulo Comercial — Etapa 2)
// ------------------------------------------------------------
// Lista com filtros/busca, editor (cliente cadastrado ou
// avulso, itens do catálogo com preço efetivo ou item livre,
// frete retirada/valor/código FRETE, desconto, validade),
// pré-visualização, envio por WhatsApp/e-mail, PDF, link
// público, aprovar/recusar, duplicar e converter em pedido.
// Aceita pré-preenchimento pela URL (botões em Clientes e
// Leads): /dashboard/orcamentos?novo=1&clienteId=&leadId=
//   &nome=&telefone=&email=&origem=
//
// Contrato da API (base /api/orcamentos, via apiFetch, admin):
//  GET    /                 → [orcamento] (?status=&busca=)
//  POST   /                 → cria (rascunho, número ORC-…)
//  PUT    /:id              → edita (rascunho/enviado)
//  PATCH  /:id/status       { status }
//  POST   /:id/duplicar     → novo rascunho
//  GET    /:id/pdf          → PDF
//  POST   /:id/enviar-email { email? }
//  POST   /:id/converter    { formaPagamento: PIX|COMBINADO }
// ------------------------------------------------------------
// TABELA MODELO SG (varredura 18/12/2026, pacote 02): a lista
// de cartoes virou tabela larga igual a da Etapa 31 (Notas
// Fiscais): checkbox, colunas ordenaveis, filtro de periodo
// (padrao mes atual) + status + busca, relatorio rapido,
// paginacao 20/pagina acima e abaixo, engrenagem de colunas
// persistida e barra inferior de acoes ao selecionar (so as
// acoes que ja existiam). Clique na linha abre o detalhe.
// ============================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CalendarDays,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  FileDown,
  Loader2,
  Mail,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '@/services/api';
import { ORIGENS_VENDA } from '@/lib/origem';
import { infoPrecoProduto } from '@/lib/promocao';
import SelecaoProdutoModal, {
  ProdutoSelecionavel,
} from '../components/SelecaoProdutoModal';

interface ItemOrcamento {
  tipo: 'catalogo' | 'livre';
  produtoId: string | null;
  titulo: string;
  quantidade: number;
  precoCentavos: number;
  subtotalCentavos: number;
}

interface Orcamento {
  id: string;
  numero: string;
  status: string;
  clienteId: string | null;
  leadId: string | null;
  cliente: { nome: string; telefone?: string; email?: string; cidadeUf?: string; documento?: string };
  itens: ItemOrcamento[];
  subtotalCentavos: number;
  descontoCentavos: number;
  frete: { tipo: string; valorCentavos: number; codigoFrete: string | null };
  totalCentavos: number;
  validadeDias: number;
  validoAte: string | null;
  condicoesPagamento: string;
  observacoes: string;
  origemVenda: string | null;
  visualizacoes: number;
  pedidoId: string | null;
  pedidoNumero: string | null;
  linkPublico: string | null;
  criadoEm: string | null;
}

interface ClienteResumo {
  id: string;
  nome: string;
  telefone: string | null;
  ativo: boolean;
}

interface ProdutoCatalogo {
  id: string;
  titulo: string;
  precoCentavos: number | null;
  estoqueAtual: number | null;
  situacao: string;
}

const STATUS_ROTULO: Record<string, string> = {
  rascunho: 'Rascunho',
  enviado: 'Enviado',
  aprovado: 'Aprovado',
  recusado: 'Recusado',
  expirado: 'Expirado',
};

const STATUS_COR: Record<string, string> = {
  rascunho: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  enviado: 'bg-sky-50 text-sky-800 border-sky-200',
  aprovado: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  recusado: 'bg-rose-50 text-rose-700 border-rose-200',
  expirado: 'bg-amber-50 text-amber-800 border-amber-200',
};

// Tabela modelo SG (Etapa 31): periodo, colunas e rotulos.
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
function rotuloOrigem(valor: string | null): string {
  if (!valor) return 'Direto / não registrada';
  return ORIGENS_VENDA.find((o) => o.valor === valor)?.rotulo || valor;
}
function rotuloFrete(o: Orcamento): string {
  if (o.frete?.tipo === 'RETIRADA') return 'Retirada no pátio';
  if (o.frete?.tipo === 'CODIGO')
    return o.frete.codigoFrete ? `Cotação ${o.frete.codigoFrete}` : 'Cotação FRETE';
  return formatarReais(o.frete?.valorCentavos || 0);
}
const COLUNAS_ORC: { id: string; rotulo: string; direita?: boolean }[] = [
  { id: 'numero', rotulo: 'Nº orçamento' },
  { id: 'cliente', rotulo: 'Cliente' },
  { id: 'itens', rotulo: 'Itens', direita: true },
  { id: 'subtotal', rotulo: 'Subtotal', direita: true },
  { id: 'desconto', rotulo: 'Desconto', direita: true },
  { id: 'frete', rotulo: 'Frete' },
  { id: 'total', rotulo: 'Valor total', direita: true },
  { id: 'criado', rotulo: 'Data' },
  { id: 'validade', rotulo: 'Válido até' },
  { id: 'visualizacoes', rotulo: 'Visto', direita: true },
  { id: 'origem', rotulo: 'Origem' },
  { id: 'pedido', rotulo: 'Pedido' },
  { id: 'status', rotulo: 'Status' },
];
const ORCAMENTOS_POR_PAGINA = 20;

function formatarReais(centavos: number): string {
  return (Number(centavos || 0) / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function formatarData(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR');
}

// "1.234,56" ou "1234.56" -> centavos (null se inválido/vazio).
function dinheiroParaCentavos(texto: string): number | null {
  const limpo = String(texto || '').replace(/[R$\s]/g, '');
  if (!limpo) return null;
  const normalizado = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : limpo;
  const n = Number(normalizado);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

function centavosParaTexto(centavos: number): string {
  return (centavos / 100).toFixed(2).replace('.', ',');
}

interface ItemEditor {
  chave: number;
  tipo: 'catalogo' | 'livre';
  produtoId: string;
  titulo: string;
  quantidade: string;
  precoTexto: string; // só item livre
}

let proximaChave = 1;

const inputCls =
  'w-full min-h-11 rounded-xl border border-zinc-200 px-3 text-base sm:text-sm font-medium text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/40';
const rotuloCls = 'block text-[11px] font-black uppercase tracking-wider text-zinc-500 mb-1';
const botaoCls =
  'min-h-11 inline-flex items-center justify-center gap-1.5 text-xs font-bold px-3.5 rounded-xl transition-all';

export default function OrcamentosPage() {
  const [orcamentos, setOrcamentos] = useState<Orcamento[]>([]);
  const [clientes, setClientes] = useState<ClienteResumo[]>([]);
  const [produtos, setProdutos] = useState<ProdutoCatalogo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('');
  // Tabela modelo SG (Etapa 31): padrao inicio do mes ate hoje.
  const [dataInicial, setDataInicial] = useState(inicioMesAtual);
  const [dataFinal, setDataFinal] = useState(hojeIso);
  const [presetPeriodo, setPresetPeriodo] = useState<
    'mes-atual' | 'total-mes' | 'todos' | 'personalizado'
  >('mes-atual');
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [pagina, setPagina] = useState(1);
  const [ordenacao, setOrdenacao] = useState<{ campo: string; direcao: 1 | -1 }>({
    campo: 'criado',
    direcao: -1,
  });
  const [colunasOcultas, setColunasOcultas] = useState<string[]>(() => {
    try {
      const salvo = window.localStorage.getItem('ark-orcamentos-colunas-ocultas');
      return salvo ? JSON.parse(salvo) : [];
    } catch {
      return [];
    }
  });
  const [menuColunasAberto, setMenuColunasAberto] = useState(false);
  useEffect(() => {
    try {
      window.localStorage.setItem(
        'ark-orcamentos-colunas-ocultas',
        JSON.stringify(colunasOcultas)
      );
    } catch {
      // Sem persistencia, a escolha vale so nesta visita.
    }
  }, [colunasOcultas]);
  useEffect(() => {
    setPagina(1);
  }, [busca, filtroStatus, dataInicial, dataFinal]);

  // Editor
  const [editorAberto, setEditorAberto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [clienteId, setClienteId] = useState('');
  const [leadId, setLeadId] = useState<string | null>(null);
  const [nomeAvulso, setNomeAvulso] = useState('');
  const [telefoneAvulso, setTelefoneAvulso] = useState('');
  const [emailAvulso, setEmailAvulso] = useState('');
  const [itens, setItens] = useState<ItemEditor[]>([]);
  const [selecaoAberta, setSelecaoAberta] = useState(false);
  const [freteTipo, setFreteTipo] = useState<'RETIRADA' | 'VALOR' | 'CODIGO'>('RETIRADA');
  const [freteValorTexto, setFreteValorTexto] = useState('');
  const [freteCodigo, setFreteCodigo] = useState('');
  const [descontoTexto, setDescontoTexto] = useState('');
  const [validadeDias, setValidadeDias] = useState('7');
  const [condicoes, setCondicoes] = useState(
    'Pagamento via Pix ou combinado na aprovação do orçamento. Frete pago antecipadamente, quando houver entrega.'
  );
  const [observacoes, setObservacoes] = useState('');
  const [origem, setOrigem] = useState('');
  const [salvando, setSalvando] = useState(false);

  // Detalhe / ações
  const [detalhe, setDetalhe] = useState<Orcamento | null>(null);
  const [acaoEmCurso, setAcaoEmCurso] = useState<string | null>(null);
  const [confirmandoConversao, setConfirmandoConversao] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [resOrc, resCli, resCfg, resEstoque] = await Promise.all([
        apiFetch('/api/orcamentos'),
        apiFetch('/api/clientes').catch(() => null),
        apiFetch('/api/site/config').catch(() => null),
        apiFetch('/api/estoque/resumo').catch(() => null),
      ]);
      if (resOrc.ok) setOrcamentos(await resOrc.json());
      else setErro('Não foi possível carregar os orçamentos.');
      if (resCli?.ok) {
        const lista = await resCli.json();
        setClientes(
          (Array.isArray(lista) ? lista : [])
            .filter((c: any) => c.ativo)
            .map((c: any) => ({ id: c.id, nome: c.nome, telefone: c.telefone, ativo: c.ativo }))
        );
      }
      // Estoque para a coluna do modal de seleção (padrão SG);
      // sem resumo, a coluna mostra "—" e nada quebra.
      const estoquePorProduto = new Map<string, number | null>();
      if (resEstoque?.ok) {
        const resumo = await resEstoque.json().catch(() => null);
        const lista = Array.isArray(resumo) ? resumo : resumo?.resumo;
        if (Array.isArray(lista)) {
          for (const r of lista) {
            estoquePorProduto.set(
              String(r.produtoId),
              r.estoqueAtual === null || r.estoqueAtual === undefined
                ? null
                : Number(r.estoqueAtual)
            );
          }
        }
      }
      if (resCfg?.ok) {
        const cfg = await resCfg.json();
        const vitrine = Array.isArray(cfg?.produtosVitrine) ? cfg.produtosVitrine : [];
        setProdutos(
          vitrine
            .filter((p: any) => p.visivel !== false)
            .map((p: any) => {
              const precoCentavos = infoPrecoProduto(p).efetivoCentavos;
              return {
                id: String(p.id),
                titulo: p.nome || p.titulo || 'Produto',
                precoCentavos,
                estoqueAtual: estoquePorProduto.get(String(p.id)) ?? null,
                situacao: precoCentavos === null ? 'Sem preço' : 'Ativo',
              };
            })
        );
      }
    } catch {
      setErro('Não foi possível carregar os orçamentos. O servidor pode estar acordando — tente de novo.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
    // Pré-preenchimento vindo de Clientes/Leads.
    const params = new URLSearchParams(window.location.search);
    if (params.get('novo') === '1') {
      setClienteId(params.get('clienteId') || '');
      setLeadId(params.get('leadId'));
      setNomeAvulso(params.get('nome') || '');
      setTelefoneAvulso(params.get('telefone') || '');
      setEmailAvulso(params.get('email') || '');
      setOrigem(params.get('origem') || '');
      setEditorAberto(true);
    }
  }, [carregar]);

  const listaFiltrada = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const inicio = dataInicial ? new Date(`${dataInicial}T00:00:00`) : null;
    const fim = dataFinal ? new Date(`${dataFinal}T23:59:59.999`) : null;
    const filtrados = orcamentos.filter((o) => {
      if (filtroStatus && o.status !== filtroStatus) return false;
      if (inicio || fim) {
        const data = o.criadoEm ? new Date(o.criadoEm) : null;
        if (!data || Number.isNaN(data.getTime())) return false;
        if (inicio && data < inicio) return false;
        if (fim && data > fim) return false;
      }
      if (!termo) return true;
      return `${o.numero} ${o.cliente?.nome || ''} ${o.cliente?.telefone || ''} ${o.pedidoNumero || ''}`
        .toLowerCase()
        .includes(termo);
    });
    // Ordenacao por coluna, mais recentes primeiro no padrao.
    const valor = (o: Orcamento): string | number => {
      switch (ordenacao.campo) {
        case 'numero':
          return o.numero || '';
        case 'cliente':
          return (o.cliente?.nome || '').toLowerCase();
        case 'itens':
          return o.itens?.length || 0;
        case 'subtotal':
          return Number(o.subtotalCentavos || 0);
        case 'desconto':
          return Number(o.descontoCentavos || 0);
        case 'frete':
          return rotuloFrete(o).toLowerCase();
        case 'total':
          return Number(o.totalCentavos || 0);
        case 'validade':
          return o.validoAte || '';
        case 'visualizacoes':
          return Number(o.visualizacoes || 0);
        case 'origem':
          return rotuloOrigem(o.origemVenda).toLowerCase();
        case 'pedido':
          return o.pedidoNumero || '';
        case 'status':
          return STATUS_ROTULO[o.status] || o.status;
        default:
          return o.criadoEm || '';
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
  }, [orcamentos, busca, filtroStatus, dataInicial, dataFinal, ordenacao]);

  const temFiltro = Boolean(
    busca.trim() || filtroStatus || presetPeriodo !== 'mes-atual'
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
    setFiltroStatus('');
    aplicarPreset('mes-atual');
  }

  function rotuloPeriodo(): string {
    if (dataInicial && dataFinal)
      return `${dataInicial.split('-').reverse().join('/')} a ${dataFinal.split('-').reverse().join('/')}`;
    if (dataInicial) return `a partir de ${dataInicial.split('-').reverse().join('/')}`;
    if (dataFinal) return `até ${dataFinal.split('-').reverse().join('/')}`;
    return 'todo o período carregado';
  }

  // Paginacao, selecao e colunas da tabela (Etapa 31).
  const totalPaginas = Math.max(
    1,
    Math.ceil(listaFiltrada.length / ORCAMENTOS_POR_PAGINA)
  );
  const paginaAtual = Math.min(pagina, totalPaginas);
  const orcamentosPagina = listaFiltrada.slice(
    (paginaAtual - 1) * ORCAMENTOS_POR_PAGINA,
    paginaAtual * ORCAMENTOS_POR_PAGINA
  );
  const colunasVisiveis = COLUNAS_ORC.filter(
    (c) => !colunasOcultas.includes(c.id)
  );
  const orcamentosSelecionados = orcamentos.filter((o) =>
    selecionados.includes(o.id)
  );
  const orcamentoSelecionado =
    orcamentosSelecionados.length === 1 ? orcamentosSelecionados[0] : null;
  const todosPaginaSelecionados =
    orcamentosPagina.length > 0 &&
    orcamentosPagina.every((o) => selecionados.includes(o.id));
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
            direcao:
              campo === 'criado' || campo === 'total' || campo === 'validade'
                ? -1
                : 1,
          }
    );
  }

  // Relatorio rapido do resultado filtrado.
  const resumoFiltrado = useMemo(
    () => ({
      quantidade: listaFiltrada.length,
      somaCentavos: listaFiltrada.reduce(
        (soma, o) => soma + Number(o.totalCentavos || 0),
        0
      ),
      aprovadosCentavos: listaFiltrada
        .filter((o) => o.status === 'aprovado')
        .reduce((soma, o) => soma + Number(o.totalCentavos || 0), 0),
    }),
    [listaFiltrada]
  );

  const paginacao = (posicao: string) => (
    <div
      key={posicao}
      className="flex flex-wrap items-center gap-2 text-sm text-zinc-600"
    >
      <span className="font-medium">
        {listaFiltrada.length === 0
          ? '0 itens'
          : `${(paginaAtual - 1) * ORCAMENTOS_POR_PAGINA + 1}–${Math.min(
              paginaAtual * ORCAMENTOS_POR_PAGINA,
              listaFiltrada.length
            )} de ${listaFiltrada.length} itens`}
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

  // Totais do editor (prévia; o servidor recalcula e congela).
  const totaisEditor = useMemo(() => {
    let subtotal = 0;
    for (const item of itens) {
      const qtd = Number(item.quantidade) || 0;
      const preco =
        item.tipo === 'catalogo'
          ? produtos.find((p) => p.id === item.produtoId)?.precoCentavos || 0
          : dinheiroParaCentavos(item.precoTexto) || 0;
      subtotal += preco * qtd;
    }
    const desconto = dinheiroParaCentavos(descontoTexto) || 0;
    const frete = freteTipo === 'VALOR' ? dinheiroParaCentavos(freteValorTexto) || 0 : 0;
    return { subtotal, desconto, frete, total: subtotal - desconto + frete };
  }, [itens, produtos, descontoTexto, freteTipo, freteValorTexto]);

  function abrirNovo() {
    setEditandoId(null);
    setClienteId('');
    setLeadId(null);
    setNomeAvulso('');
    setTelefoneAvulso('');
    setEmailAvulso('');
    setItens([]);
    setFreteTipo('RETIRADA');
    setFreteValorTexto('');
    setFreteCodigo('');
    setDescontoTexto('');
    setValidadeDias('7');
    setObservacoes('');
    setOrigem('');
    setErro(null);
    setEditorAberto(true);
  }

  function abrirEdicao(o: Orcamento) {
    setEditandoId(o.id);
    setClienteId(o.clienteId || '');
    setLeadId(o.leadId);
    setNomeAvulso(o.clienteId ? '' : o.cliente?.nome || '');
    setTelefoneAvulso(o.clienteId ? '' : o.cliente?.telefone || '');
    setEmailAvulso(o.clienteId ? '' : o.cliente?.email || '');
    setItens(
      o.itens.map((i) => ({
        chave: proximaChave++,
        tipo: i.tipo,
        produtoId: i.produtoId || '',
        titulo: i.titulo,
        quantidade: String(i.quantidade),
        precoTexto: i.tipo === 'livre' ? centavosParaTexto(i.precoCentavos) : '',
      }))
    );
    setFreteTipo((o.frete?.tipo as any) || 'RETIRADA');
    setFreteValorTexto(o.frete?.tipo === 'VALOR' ? centavosParaTexto(o.frete.valorCentavos) : '');
    setFreteCodigo(o.frete?.codigoFrete || '');
    setDescontoTexto(o.descontoCentavos ? centavosParaTexto(o.descontoCentavos) : '');
    setValidadeDias(String(o.validadeDias || 7));
    setCondicoes(o.condicoesPagamento || '');
    setObservacoes(o.observacoes || '');
    setOrigem(o.origemVenda || '');
    setDetalhe(null);
    setErro(null);
    setEditorAberto(true);
  }

  async function salvar() {
    setErro(null);
    const itensCorpo = itens
      .filter((i) => (i.tipo === 'catalogo' ? i.produtoId : i.titulo.trim()))
      .map((i) =>
        i.tipo === 'catalogo'
          ? { produtoId: i.produtoId, quantidade: Number(i.quantidade) }
          : {
              titulo: i.titulo.trim(),
              quantidade: Number(i.quantidade),
              precoCentavos: dinheiroParaCentavos(i.precoTexto),
            }
      );
    if (itensCorpo.length === 0) {
      setErro('Adicione ao menos um item ao orçamento.');
      return;
    }
    if (!clienteId && nomeAvulso.trim().length < 2) {
      setErro('Escolha um cliente cadastrado ou informe o nome do cliente avulso.');
      return;
    }
    const corpo: any = {
      clienteId: clienteId || null,
      leadId,
      clienteAvulso: clienteId
        ? null
        : { nome: nomeAvulso.trim(), telefone: telefoneAvulso, email: emailAvulso },
      itens: itensCorpo,
      frete: {
        tipo: freteTipo,
        valorCentavos: freteTipo === 'VALOR' ? dinheiroParaCentavos(freteValorTexto) : 0,
        codigoFrete: freteTipo === 'CODIGO' ? freteCodigo.trim().toUpperCase() : null,
      },
      descontoCentavos: dinheiroParaCentavos(descontoTexto) || 0,
      validadeDias: Number(validadeDias) || 7,
      condicoesPagamento: condicoes,
      observacoes,
      origemVenda: origem || null,
    };
    setSalvando(true);
    try {
      const res = await apiFetch(editandoId ? `/api/orcamentos/${editandoId}` : '/api/orcamentos', {
        method: editandoId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo),
      });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErro(dados.error || 'Não foi possível salvar o orçamento.');
        return;
      }
      setEditorAberto(false);
      setAviso(`Orçamento ${dados.numero} salvo como rascunho.`);
      await carregar();
      setDetalhe(dados);
    } catch {
      setErro('Falha de conexão ao salvar. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  async function mudarStatus(o: Orcamento, status: string) {
    setAcaoEmCurso(o.id + status);
    setErro(null);
    try {
      const res = await apiFetch(`/api/orcamentos/${o.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErro(dados.error || 'Não foi possível mudar o status.');
        return;
      }
      // Da barra de acoes nao abre o detalhe; se ele ja estiver
      // aberto neste orcamento, so atualiza o conteudo.
      setDetalhe((atual) => (atual && atual.id === o.id ? dados : atual));
      await carregar();
    } finally {
      setAcaoEmCurso(null);
    }
  }

  async function duplicar(o: Orcamento) {
    setAcaoEmCurso(o.id + 'duplicar');
    try {
      const res = await apiFetch(`/api/orcamentos/${o.id}/duplicar`, { method: 'POST' });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErro(dados.error || 'Não foi possível duplicar.');
        return;
      }
      setAviso(`Novo orçamento ${dados.numero} criado a partir de ${o.numero}.`);
      setDetalhe(dados);
      await carregar();
    } finally {
      setAcaoEmCurso(null);
    }
  }

  async function baixarPdf(o: Orcamento) {
    setAcaoEmCurso(o.id + 'pdf');
    try {
      const res = await apiFetch(`/api/orcamentos/${o.id}/pdf`);
      if (!res.ok) {
        setErro('Não foi possível gerar o PDF.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `orcamento-${o.numero}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setAcaoEmCurso(null);
    }
  }

  async function enviarWhatsApp(o: Orcamento) {
    const telefone = String(o.cliente?.telefone || '').replace(/\D/g, '');
    if (telefone.length < 10) {
      setErro('Este orçamento não tem WhatsApp do cliente. Edite e informe o telefone.');
      return;
    }
    if (o.status === 'rascunho') await mudarStatus(o, 'enviado');
    const numero = telefone.startsWith('55') ? telefone : `55${telefone}`;
    const mensagem =
      `Olá, ${o.cliente.nome}! Segue o orçamento ${o.numero} da Ark Eucalipto, ` +
      `no valor de ${formatarReais(o.totalCentavos)}, válido até ${formatarData(o.validoAte)}.\n` +
      (o.linkPublico ? `Veja aqui: ${o.linkPublico}\n` : '') +
      'Qualquer dúvida, é só chamar. Para aprovar, responda esta mensagem.';
    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`, '_blank');
  }

  async function enviarEmail(o: Orcamento) {
    setAcaoEmCurso(o.id + 'email');
    setErro(null);
    try {
      const res = await apiFetch(`/api/orcamentos/${o.id}/enviar-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErro(dados.error || 'Não foi possível enviar o e-mail.');
        return;
      }
      setAviso(`Orçamento ${o.numero} enviado para ${dados.email} com o PDF anexo.`);
      await carregar();
    } finally {
      setAcaoEmCurso(null);
    }
  }

  async function converter(o: Orcamento, formaPagamento: 'PIX' | 'COMBINADO') {
    setAcaoEmCurso(o.id + 'converter');
    setErro(null);
    try {
      const res = await apiFetch(`/api/orcamentos/${o.id}/converter`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formaPagamento }),
      });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErro(dados.error || 'Não foi possível converter em pedido.');
        return;
      }
      setConfirmandoConversao(null);
      setAviso(
        dados.jaConvertido
          ? `Este orçamento já é o pedido ${dados.pedidoNumero}.`
          : `Pedido ${dados.pedidoNumero} criado a partir do orçamento ${o.numero}. Veja em Gerenciar Site → Pedidos.`
      );
      await carregar();
      setDetalhe(null);
    } finally {
      setAcaoEmCurso(null);
    }
  }

  async function baixarPdfsSelecionados() {
    for (const o of orcamentosSelecionados) {
      await baixarPdf(o);
    }
  }

  async function copiarLink(o: Orcamento) {
    if (!o.linkPublico) return;
    try {
      await navigator.clipboard.writeText(o.linkPublico);
      setAviso('Link público copiado.');
    } catch {
      setAviso(o.linkPublico);
    }
  }

  const atualizarItem = (chave: number, mudanca: Partial<ItemEditor>) =>
    setItens((atuais) => atuais.map((i) => (i.chave === chave ? { ...i, ...mudanca } : i)));

  // Etapa 6 (padrão SG): produtos entram pelo modal de seleção,
  // com quantidade 1; produto já na grade soma +1 na quantidade.
  function adicionarSelecionados(selecionados: ProdutoSelecionavel[]) {
    setItens((atuais) => {
      const proximo = [...atuais];
      for (const produto of selecionados) {
        const existente = proximo.find(
          (i) => i.tipo === 'catalogo' && i.produtoId === produto.id
        );
        if (existente) {
          existente.quantidade = String((Number(existente.quantidade) || 0) + 1);
        } else {
          proximo.push({
            chave: proximaChave++,
            tipo: 'catalogo',
            produtoId: produto.id,
            titulo: produto.titulo,
            quantidade: '1',
            precoTexto: '',
          });
        }
      }
      return proximo;
    });
  }

  function adicionarItemLivre() {
    setItens((atuais) => [
      ...atuais,
      { chave: proximaChave++, tipo: 'livre', produtoId: '', titulo: '', quantidade: '1', precoTexto: '' },
    ]);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-48">
          <h2 className="font-serif font-black text-2xl text-emerald-950">Orçamentos</h2>
          <p className="text-sm text-zinc-500 font-medium">
            Orçamento do pátio com PDF e link para o cliente. Aprovado, vira pedido com um clique.
          </p>
        </div>
        <button
          type="button"
          onClick={carregar}
          className={`${botaoCls} bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700`}
        >
          <RefreshCw className="w-4 h-4" /> Atualizar
        </button>
        <button
          type="button"
          onClick={abrirNovo}
          className={`${botaoCls} bg-emerald-700 hover:bg-emerald-800 text-white`}
        >
          <Plus className="w-4 h-4" /> Novo orçamento
        </button>
      </div>

      {aviso && (
        <p className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-bold rounded-2xl px-4 py-3 flex items-center gap-2">
          <CheckCircle className="w-4 h-4 shrink-0" /> {aviso}
        </p>
      )}
      {erro && (
        <p className="bg-rose-50 border border-rose-200 text-rose-700 text-sm font-bold rounded-2xl px-4 py-3 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {erro}
        </p>
      )}

      {/* Filtro modelo SG (Etapa 31): período com presets
          (padrão início do mês até hoje), busca, status e
          relatório rápido acima da tabela. */}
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
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Pesquisar registro: número, cliente, telefone ou pedido"
              className={`${inputCls} pl-9`}
            />
          </label>
          <select
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value)}
            className={`${inputCls} lg:w-52`}
            aria-label="Filtrar por status"
          >
            <option value="">Todos os status</option>
            {Object.entries(STATUS_ROTULO).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-end gap-2">
          <label className="flex-1">
            <span className={rotuloCls}>
              <CalendarDays className="w-3.5 h-3.5 inline -mt-0.5" /> Data inicial
            </span>
            <input
              type="date"
              className={inputCls}
              value={dataInicial}
              max={dataFinal || undefined}
              onChange={(e) => {
                setDataInicial(e.target.value);
                setPresetPeriodo('personalizado');
              }}
            />
          </label>
          <label className="flex-1">
            <span className={rotuloCls}>
              <CalendarDays className="w-3.5 h-3.5 inline -mt-0.5" /> Data final
            </span>
            <input
              type="date"
              className={inputCls}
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
            className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100 disabled:opacity-50`}
          >
            <X className="w-4 h-4" /> Limpar filtros
          </button>
        </div>
        <p className="text-sm text-zinc-600 font-medium border-t border-zinc-100 pt-3">
          <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">
            Relatório rápido&nbsp;&nbsp;
          </span>
          <strong>{resumoFiltrado.quantidade} orçamento(s)</strong> em {rotuloPeriodo()} ·
          soma <strong>{formatarReais(resumoFiltrado.somaCentavos)}</strong> · aprovados{' '}
          <strong>{formatarReais(resumoFiltrado.aprovadosCentavos)}</strong>
          {temFiltro && (
            <span className="text-zinc-400"> · filtro ativo sobre {orcamentos.length} orçamento(s) carregado(s)</span>
          )}
        </p>
      </div>

      {carregando ? (
        <p className="text-sm text-zinc-500 font-medium flex items-center gap-2 py-8">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando orçamentos...
        </p>
      ) : listaFiltrada.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-2xl p-8 text-center">
          <p className="font-serif font-black text-emerald-950">Nenhum orçamento por aqui</p>
          <p className="text-sm text-zinc-500 font-medium mt-1">
            {orcamentos.length === 0
              ? 'Crie o primeiro com o botão Novo orçamento, ou a partir de um cliente ou lead.'
              : 'Nenhum orçamento neste filtro. O padrão é o mês atual — toque em Todos para ver os orçamentos de outros meses.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {paginacao('topo')}
          <div className="relative bg-white border border-zinc-200 rounded-2xl shadow-sm">
            <div className="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-100">
              <h3 className="font-serif text-base font-black text-emerald-950">
                Orçamentos do período
              </h3>
              <span className="text-xs font-bold text-zinc-400">
                Selecione um orçamento para ver as ações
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
                    {COLUNAS_ORC.map((coluna) => (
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
                        aria-label="Selecionar orçamentos desta página"
                        className="h-5 w-5 accent-amber-500"
                        checked={todosPaginaSelecionados}
                        onChange={(e) =>
                          setSelecionados((v) =>
                            e.target.checked
                              ? Array.from(
                                  new Set([
                                    ...v,
                                    ...orcamentosPagina.map((o) => o.id),
                                  ])
                                )
                              : v.filter(
                                  (id) =>
                                    !orcamentosPagina.some((o) => o.id === id)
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
                  {orcamentosPagina.map((o) => {
                    const selecionado = selecionados.includes(o.id);
                    const celula = (id: string) => {
                      switch (id) {
                        case 'numero':
                          return (
                            <span className="font-serif font-black text-emerald-950 whitespace-nowrap">
                              {o.numero}
                            </span>
                          );
                        case 'cliente':
                          return (
                            <span className="block min-w-[160px]">
                              <span className="block truncate font-semibold text-zinc-800">
                                {o.cliente?.nome || 'Cliente'}
                              </span>
                              <span className="block text-xs text-zinc-400">
                                {[o.cliente?.telefone, o.cliente?.cidadeUf]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            </span>
                          );
                        case 'itens':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {o.itens.length}
                            </span>
                          );
                        case 'subtotal':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {formatarReais(o.subtotalCentavos)}
                            </span>
                          );
                        case 'desconto':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {o.descontoCentavos > 0
                                ? `-${formatarReais(o.descontoCentavos)}`
                                : '—'}
                            </span>
                          );
                        case 'frete':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {rotuloFrete(o)}
                            </span>
                          );
                        case 'total':
                          return (
                            <span className="whitespace-nowrap font-serif font-black text-emerald-950">
                              {formatarReais(o.totalCentavos)}
                            </span>
                          );
                        case 'criado':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {formatarData(o.criadoEm)}
                            </span>
                          );
                        case 'validade':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {formatarData(o.validoAte)}
                            </span>
                          );
                        case 'visualizacoes':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {o.visualizacoes > 0 ? `${o.visualizacoes}x` : '—'}
                            </span>
                          );
                        case 'origem':
                          return (
                            <span className="whitespace-nowrap text-zinc-600">
                              {rotuloOrigem(o.origemVenda)}
                            </span>
                          );
                        case 'pedido':
                          return o.pedidoNumero ? (
                            <span className="inline-flex whitespace-nowrap rounded-full bg-emerald-700 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-white">
                              {o.pedidoNumero}
                            </span>
                          ) : (
                            <span className="text-zinc-300">—</span>
                          );
                        case 'status':
                          return (
                            <span
                              className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-black uppercase tracking-wider ${STATUS_COR[o.status] || STATUS_COR.rascunho}`}
                            >
                              {STATUS_ROTULO[o.status] || o.status}
                            </span>
                          );
                        default:
                          return null;
                      }
                    };
                    return (
                      <tr
                        key={o.id}
                        onClick={() => setDetalhe(o)}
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
                            aria-label={`Selecionar orçamento ${o.numero}`}
                            className="h-5 w-5 accent-emerald-900"
                            checked={selecionado}
                            onChange={() => alternarSelecao(o.id)}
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          {paginacao('baixo')}
        </div>
      )}

      {/* Editor */}
      {editorAberto && (
        <div className="fixed inset-0 z-40 bg-zinc-950/50 overflow-y-auto p-3 sm:p-6">
          <div className="bg-white rounded-2xl w-full max-w-3xl mx-auto shadow-xl">
            <div className="flex items-center gap-3 px-5 py-4 border-b border-zinc-100">
              <h3 className="font-serif font-black text-lg text-emerald-950 flex-1">
                {editandoId ? 'Editar orçamento' : 'Novo orçamento'}
              </h3>
              <button
                type="button"
                aria-label="Fechar editor"
                onClick={() => setEditorAberto(false)}
                className="min-h-11 min-w-11 flex items-center justify-center rounded-xl border border-zinc-200 hover:bg-zinc-100 text-zinc-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div>
                <label className={rotuloCls}>Cliente cadastrado</label>
                <select
                  value={clienteId}
                  onChange={(e) => setClienteId(e.target.value)}
                  className={inputCls}
                >
                  <option value="">— Cliente avulso (preencher abaixo) —</option>
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                      {c.telefone ? ` · ${c.telefone}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              {!clienteId && (
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className={rotuloCls}>Nome do cliente *</label>
                    <input value={nomeAvulso} onChange={(e) => setNomeAvulso(e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className={rotuloCls}>WhatsApp</label>
                    <input value={telefoneAvulso} onChange={(e) => setTelefoneAvulso(e.target.value)} className={inputCls} inputMode="tel" />
                  </div>
                  <div>
                    <label className={rotuloCls}>E-mail</label>
                    <input value={emailAvulso} onChange={(e) => setEmailAvulso(e.target.value)} className={inputCls} inputMode="email" />
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className={rotuloCls}>Itens</p>
                {/* Etapa 6 (padrão SG): catálogo não fica visível;
                    produto entra pelo modal de seleção. */}
                {itens.length === 0 && (
                  <p className="text-sm text-zinc-500 border border-dashed border-zinc-300 rounded-2xl px-4 py-5 text-center">
                    Nenhum item ainda. Toque em “Selecionar produtos” para escolher do
                    catálogo, ou adicione um item livre (esticador, arame...).
                  </p>
                )}
                {itens.map((item) => {
                  const produto =
                    item.tipo === 'catalogo'
                      ? produtos.find((p) => p.id === item.produtoId)
                      : null;
                  const precoCentavos =
                    item.tipo === 'catalogo'
                      ? produto?.precoCentavos ?? null
                      : dinheiroParaCentavos(item.precoTexto);
                  const subtotalLinha =
                    (precoCentavos || 0) * (Number(item.quantidade) || 0);
                  return (
                    <div key={item.chave} className="border border-zinc-200 rounded-2xl p-3 space-y-2">
                      <div className="flex gap-2 items-start">
                        {item.tipo === 'catalogo' ? (
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-zinc-900 text-sm">
                              {produto?.titulo || item.titulo || 'Produto do catálogo'}
                            </p>
                            <p className="text-xs font-medium text-zinc-500">
                              {precoCentavos !== null
                                ? `${formatarReais(precoCentavos)} un.`
                                : 'sem preço no catálogo'}
                              {produto && produto.estoqueAtual !== null
                                ? ` · estoque ${produto.estoqueAtual.toLocaleString('pt-BR')}`
                                : ''}
                            </p>
                          </div>
                        ) : (
                          <input
                            value={item.titulo}
                            onChange={(e) => atualizarItem(item.chave, { titulo: e.target.value })}
                            placeholder="Item livre — descrição (ex.: Esticador BT 14-16 x 2,50m)"
                            className={`${inputCls} flex-1`}
                            aria-label="Descrição do item livre"
                          />
                        )}
                        <button
                          type="button"
                          aria-label="Remover item"
                          onClick={() => setItens((atuais) => atuais.filter((i) => i.chave !== item.chave))}
                          className="min-h-11 min-w-11 flex items-center justify-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2 items-end">
                        <div>
                          <label className={rotuloCls}>Quantidade</label>
                          <input
                            value={item.quantidade}
                            onChange={(e) => atualizarItem(item.chave, { quantidade: e.target.value })}
                            className={inputCls}
                            inputMode="numeric"
                          />
                        </div>
                        {item.tipo === 'livre' ? (
                          <div>
                            <label className={rotuloCls}>Preço unitário (R$) *</label>
                            <input
                              value={item.precoTexto}
                              onChange={(e) => atualizarItem(item.chave, { precoTexto: e.target.value })}
                              placeholder="0,00"
                              className={inputCls}
                              inputMode="decimal"
                            />
                          </div>
                        ) : (
                          <div>
                            <label className={rotuloCls}>Preço unitário</label>
                            <p className="min-h-11 flex items-center text-sm font-bold text-zinc-700">
                              {precoCentavos !== null ? formatarReais(precoCentavos) : '—'}
                            </p>
                          </div>
                        )}
                        <div>
                          <label className={rotuloCls}>Subtotal</label>
                          <p className="min-h-11 flex items-center text-sm font-black text-emerald-800">
                            {formatarReais(subtotalLinha)}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setSelecaoAberta(true)}
                    className={`${botaoCls} bg-emerald-700 hover:bg-emerald-800 text-white`}
                  >
                    <Plus className="w-4 h-4" /> Selecionar produtos
                  </button>
                  <button
                    type="button"
                    onClick={adicionarItemLivre}
                    className={`${botaoCls} bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-50`}
                  >
                    <Plus className="w-4 h-4" /> Item livre
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className={rotuloCls}>Frete</label>
                  <select
                    value={freteTipo}
                    onChange={(e) => setFreteTipo(e.target.value as any)}
                    className={inputCls}
                  >
                    <option value="RETIRADA">Retirada no pátio</option>
                    <option value="VALOR">Valor combinado</option>
                    <option value="CODIGO">Código de cotação FRETE</option>
                  </select>
                </div>
                {freteTipo === 'VALOR' && (
                  <div>
                    <label className={rotuloCls}>Valor do frete (R$) *</label>
                    <input value={freteValorTexto} onChange={(e) => setFreteValorTexto(e.target.value)} placeholder="0,00" className={inputCls} inputMode="decimal" />
                  </div>
                )}
                {freteTipo === 'CODIGO' && (
                  <div>
                    <label className={rotuloCls}>Código FRETE-XXXXXX *</label>
                    <input value={freteCodigo} onChange={(e) => setFreteCodigo(e.target.value)} placeholder="FRETE-ABC123" className={inputCls} />
                  </div>
                )}
                <div>
                  <label className={rotuloCls}>Desconto (R$)</label>
                  <input value={descontoTexto} onChange={(e) => setDescontoTexto(e.target.value)} placeholder="0,00" className={inputCls} inputMode="decimal" />
                </div>
                <div>
                  <label className={rotuloCls}>Validade (dias)</label>
                  <input value={validadeDias} onChange={(e) => setValidadeDias(e.target.value)} className={inputCls} inputMode="numeric" />
                </div>
                <div>
                  <label className={rotuloCls}>Origem</label>
                  <select value={origem} onChange={(e) => setOrigem(e.target.value)} className={inputCls}>
                    <option value="">Direto / não registrada</option>
                    {ORIGENS_VENDA.map((o) => (
                      <option key={o.valor} value={o.valor}>
                        {o.rotulo}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className={rotuloCls}>Condições de pagamento</label>
                <textarea value={condicoes} onChange={(e) => setCondicoes(e.target.value)} rows={2} className={`${inputCls} py-2`} />
              </div>
              <div>
                <label className={rotuloCls}>Observações</label>
                <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={2} className={`${inputCls} py-2`} />
              </div>

              <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4 text-sm font-medium text-zinc-700 space-y-1">
                <p>Subtotal: <strong>{formatarReais(totaisEditor.subtotal)}</strong></p>
                {totaisEditor.desconto > 0 && <p>Desconto: <strong>-{formatarReais(totaisEditor.desconto)}</strong></p>}
                <p>
                  Frete:{' '}
                  <strong>
                    {freteTipo === 'RETIRADA'
                      ? 'retirada no pátio'
                      : freteTipo === 'CODIGO'
                        ? 'valor da cotação (conferido ao salvar)'
                        : formatarReais(totaisEditor.frete)}
                  </strong>
                </p>
                <p className="font-serif font-black text-lg text-emerald-900">
                  Total: {formatarReais(totaisEditor.total)}
                  {freteTipo === 'CODIGO' ? ' + frete da cotação' : ''}
                </p>
              </div>

              <div className="flex flex-wrap gap-2 pb-2">
                <button
                  type="button"
                  onClick={salvar}
                  disabled={salvando}
                  className={`${botaoCls} bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-60`}
                >
                  {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                  Salvar orçamento
                </button>
                <button
                  type="button"
                  onClick={() => setEditorAberto(false)}
                  className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100`}
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Detalhe / pré-visualização */}
      <SelecaoProdutoModal
        aberto={selecaoAberta}
        produtos={produtos}
        aoFechar={() => setSelecaoAberta(false)}
        aoAdicionar={adicionarSelecionados}
        aoAdicionarLivre={adicionarItemLivre}
      />

      {detalhe && (
        <div className="fixed inset-0 z-40 bg-zinc-950/50 overflow-y-auto p-3 sm:p-6">
          <div className="bg-white rounded-2xl w-full max-w-2xl mx-auto shadow-xl">
            <div className="flex items-center gap-3 px-5 py-4 border-b border-zinc-100">
              <div className="flex-1">
                <h3 className="font-serif font-black text-lg text-emerald-950">
                  Orçamento {detalhe.numero}
                </h3>
                <p className="text-xs text-zinc-500 font-medium">
                  {STATUS_ROTULO[detalhe.status] || detalhe.status} · válido até{' '}
                  {formatarData(detalhe.validoAte)}
                  {detalhe.visualizacoes > 0 ? ` · visto ${detalhe.visualizacoes}x pelo link` : ''}
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar detalhe"
                onClick={() => setDetalhe(null)}
                className="min-h-11 min-w-11 flex items-center justify-center rounded-xl border border-zinc-200 hover:bg-zinc-100 text-zinc-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div>
                <p className="font-bold text-zinc-900">{detalhe.cliente?.nome}</p>
                <p className="text-xs text-zinc-500 font-medium">
                  {[detalhe.cliente?.telefone, detalhe.cliente?.email, detalhe.cliente?.cidadeUf]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="border border-zinc-100 rounded-2xl divide-y divide-zinc-100">
                {detalhe.itens.map((item, i) => (
                  <div key={i} className="px-4 py-2.5 flex items-center gap-3 text-sm">
                    <span className="flex-1 font-medium text-zinc-800">
                      {item.quantidade}x {item.titulo}
                      <span className="block text-xs text-zinc-400">{formatarReais(item.precoCentavos)} un.</span>
                    </span>
                    <strong className="text-zinc-900">{formatarReais(item.subtotalCentavos)}</strong>
                  </div>
                ))}
              </div>
              <div className="text-sm font-medium text-zinc-700 space-y-1 text-right">
                <p>Subtotal: <strong>{formatarReais(detalhe.subtotalCentavos)}</strong></p>
                {detalhe.descontoCentavos > 0 && (
                  <p>Desconto: <strong>-{formatarReais(detalhe.descontoCentavos)}</strong></p>
                )}
                <p>
                  Frete:{' '}
                  <strong>
                    {detalhe.frete?.tipo === 'RETIRADA'
                      ? 'retirada no pátio'
                      : formatarReais(detalhe.frete?.valorCentavos || 0)}
                  </strong>
                </p>
                <p className="font-serif font-black text-xl text-emerald-800">
                  Total: {formatarReais(detalhe.totalCentavos)}
                </p>
              </div>
              {detalhe.condicoesPagamento && (
                <p className="text-xs text-zinc-500 font-medium">{detalhe.condicoesPagamento}</p>
              )}
              {detalhe.pedidoNumero && (
                <p className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-bold rounded-2xl px-4 py-3">
                  Já virou o pedido {detalhe.pedidoNumero} (Gerenciar Site → Pedidos).
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => enviarWhatsApp(detalhe)} className={`${botaoCls} bg-emerald-700 hover:bg-emerald-800 text-white`}>
                  <MessageCircle className="w-4 h-4" /> Enviar no WhatsApp
                </button>
                <button type="button" onClick={() => enviarEmail(detalhe)} disabled={acaoEmCurso === detalhe.id + 'email'} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100 disabled:opacity-60`}>
                  <Mail className="w-4 h-4" /> Enviar por e-mail
                </button>
                <button type="button" onClick={() => baixarPdf(detalhe)} disabled={acaoEmCurso === detalhe.id + 'pdf'} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100 disabled:opacity-60`}>
                  <FileDown className="w-4 h-4" /> Baixar PDF
                </button>
                <button type="button" onClick={() => copiarLink(detalhe)} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100`}>
                  <Copy className="w-4 h-4" /> Copiar link
                </button>
                {['rascunho', 'enviado'].includes(detalhe.status) && (
                  <button type="button" onClick={() => abrirEdicao(detalhe)} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100`}>
                    <Pencil className="w-4 h-4" /> Editar
                  </button>
                )}
                <button type="button" onClick={() => duplicar(detalhe)} disabled={acaoEmCurso === detalhe.id + 'duplicar'} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100 disabled:opacity-60`}>
                  <Copy className="w-4 h-4" /> Duplicar
                </button>
              </div>

              {!detalhe.pedidoId && (
                <div className="flex flex-wrap gap-2 border-t border-zinc-100 pt-4">
                  {['rascunho', 'enviado'].includes(detalhe.status) && (
                    <>
                      <button type="button" onClick={() => mudarStatus(detalhe, 'aprovado')} className={`${botaoCls} bg-emerald-700 hover:bg-emerald-800 text-white`}>
                        Marcar aprovado
                      </button>
                      <button type="button" onClick={() => mudarStatus(detalhe, 'recusado')} className={`${botaoCls} bg-white border border-rose-200 text-rose-700 hover:bg-rose-50`}>
                        Marcar recusado
                      </button>
                    </>
                  )}
                  {detalhe.status === 'aprovado' && confirmandoConversao !== detalhe.id && (
                    <button type="button" onClick={() => setConfirmandoConversao(detalhe.id)} className={`${botaoCls} bg-emerald-700 hover:bg-emerald-800 text-white`}>
                      Converter em pedido
                    </button>
                  )}
                  {['recusado', 'expirado'].includes(detalhe.status) && (
                    <button type="button" onClick={() => mudarStatus(detalhe, 'rascunho')} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100`}>
                      Reabrir como rascunho
                    </button>
                  )}
                </div>
              )}

              {confirmandoConversao === detalhe.id && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
                  <p className="text-sm font-bold text-amber-900">
                    Criar o pedido de {formatarReais(detalhe.totalCentavos)} a partir deste orçamento?
                  </p>
                  <p className="text-xs text-amber-800 font-medium">
                    Pix exige CPF e e-mail do cliente cadastrados. Pagamento combinado cria o pedido
                    aguardando pagamento e você confirma na mão quando receber.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => converter(detalhe, 'PIX')} disabled={acaoEmCurso === detalhe.id + 'converter'} className={`${botaoCls} bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-60`}>
                      Converter com Pix
                    </button>
                    <button type="button" onClick={() => converter(detalhe, 'COMBINADO')} disabled={acaoEmCurso === detalhe.id + 'converter'} className={`${botaoCls} bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 disabled:opacity-60`}>
                      Pagamento combinado
                    </button>
                    <button type="button" onClick={() => setConfirmandoConversao(null)} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700`}>
                      Voltar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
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
                {selecionados.length} orçamento(s) selecionado(s)
              </span>
              {orcamentoSelecionado && (
                <>
                  <button type="button" onClick={() => setDetalhe(orcamentoSelecionado)} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100`}>
                    <Eye className="w-4 h-4" /> Visualizar
                  </button>
                  <button type="button" onClick={() => enviarWhatsApp(orcamentoSelecionado)} className={`${botaoCls} bg-emerald-700 hover:bg-emerald-800 text-white`}>
                    <MessageCircle className="w-4 h-4" /> Enviar no WhatsApp
                  </button>
                  <button type="button" onClick={() => enviarEmail(orcamentoSelecionado)} disabled={acaoEmCurso === orcamentoSelecionado.id + 'email'} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100 disabled:opacity-60`}>
                    <Mail className="w-4 h-4" /> Enviar por e-mail
                  </button>
                  <button type="button" onClick={() => baixarPdf(orcamentoSelecionado)} disabled={acaoEmCurso === orcamentoSelecionado.id + 'pdf'} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100 disabled:opacity-60`}>
                    <FileDown className="w-4 h-4" /> Baixar PDF
                  </button>
                  <button type="button" onClick={() => copiarLink(orcamentoSelecionado)} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100`}>
                    <Copy className="w-4 h-4" /> Copiar link
                  </button>
                  {['rascunho', 'enviado'].includes(orcamentoSelecionado.status) && (
                    <button type="button" onClick={() => abrirEdicao(orcamentoSelecionado)} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100`}>
                      <Pencil className="w-4 h-4" /> Editar
                    </button>
                  )}
                  <button type="button" onClick={() => duplicar(orcamentoSelecionado)} disabled={acaoEmCurso === orcamentoSelecionado.id + 'duplicar'} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100 disabled:opacity-60`}>
                    <Copy className="w-4 h-4" /> Duplicar
                  </button>
                  {!orcamentoSelecionado.pedidoId &&
                    ['rascunho', 'enviado'].includes(orcamentoSelecionado.status) && (
                      <>
                        <button type="button" onClick={() => mudarStatus(orcamentoSelecionado, 'aprovado')} className={`${botaoCls} bg-emerald-700 hover:bg-emerald-800 text-white`}>
                          Marcar aprovado
                        </button>
                        <button type="button" onClick={() => mudarStatus(orcamentoSelecionado, 'recusado')} className={`${botaoCls} bg-white border border-rose-200 text-rose-700 hover:bg-rose-50`}>
                          Marcar recusado
                        </button>
                      </>
                    )}
                  {!orcamentoSelecionado.pedidoId &&
                    orcamentoSelecionado.status === 'aprovado' && (
                      <button
                        type="button"
                        onClick={() => {
                          setDetalhe(orcamentoSelecionado);
                          setConfirmandoConversao(orcamentoSelecionado.id);
                        }}
                        className={`${botaoCls} bg-emerald-700 hover:bg-emerald-800 text-white`}
                      >
                        Converter em pedido
                      </button>
                    )}
                  {!orcamentoSelecionado.pedidoId &&
                    ['recusado', 'expirado'].includes(orcamentoSelecionado.status) && (
                      <button type="button" onClick={() => mudarStatus(orcamentoSelecionado, 'rascunho')} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100`}>
                        Reabrir como rascunho
                      </button>
                    )}
                </>
              )}
              {selecionados.length > 1 && (
                <button type="button" onClick={baixarPdfsSelecionados} disabled={acaoEmCurso !== null} className={`${botaoCls} bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100 disabled:opacity-60`}>
                  <FileDown className="w-4 h-4" /> Baixar PDFs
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
