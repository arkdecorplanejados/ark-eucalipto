'use client';

// ============================================================
// 🧾 NOTAS FISCAIS — emissão NF-e via Notaas (Módulo
// Comercial, Etapas 4 e 5)
// ------------------------------------------------------------
// Lista as notas, mostra o ambiente bem visível
// (homologação = teste sem valor fiscal; produção = valendo)
// e, vindo do botão "Emitir NF-e" do pedido (?pedidoId=),
// abre a conferência: nota montada + botão Testar (erros e
// avisos antes de transmitir) + Transmitir com confirmação.
//
// Contrato da API (base /api/notas-fiscais, só admin):
//  GET  /                       lista + ambiente + série
//  GET  /pedido/:id             conferência (monta + testa)
//  POST /testar { pedidoId }    grava rascunho testado
//  POST /emitir { pedidoId }    transmite via Notaas
//  POST /:id/consultar | /cancelar | /carta-correcao | /reenviar
//  PATCH /:id/editar { ajustes } | DELETE /:id  (Etapa 5)
// Etapa 5: botões de ação no detalhe da nota, padrão SG —
// rascunho/testada/rejeitada: Testar, Transmitir, Editar,
// Excluir; autorizada: Imprimir DANFE, Baixar XML, reenviar,
// carta de correção, cancelar; transmitindo: Consultar.
// Etapa 6: formulário da nota no padrão SG — menu lateral de
// etapas (clique rola, scrollspy destaca, bolinha verde/
// vermelha por seção), indicadores no topo, barra inferior
// fixa de ações e itens pelo modal de seleção de produtos.
// Etapa 7: botão hambúrguer abre/fecha o menu de etapas na
// criação (conferência) e na edição; no celular o menu vira
// gaveta lateral, no desktop coluna fixa que acompanha a
// rolagem (sticky corrigido).
// Etapa 8: redesign visual no padrão da tela Fiscal —
// serifada verde-escura nos títulos, paleta única, selo de
// homologação calmo e listagem respirável. Só apresentação.
// Etapa 9: área única modelo SG — abas Notas/Configuração
// fiscal e botão de emitir em destaque.
// Etapa 10: topo modelo SG — botões Relatórios, Ações,
// Importar Documentos e Cadastrar NF-e; dashboard rápido por
// status; filtro por status/período/busca com relatório
// rápido do resultado. Tudo no frontend sobre a lista que o
// servidor já devolve (até 200 notas); sem backend novo.
// Etapa 11: "+ Cadastrar NF-e" abre MODAL sobreposto (antes
// abria um painel embutido abaixo da dobra e parecia que
// nada tinha acontecido). Mesma lógica, só apresentação.
// ============================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CalendarDays,
  CheckCircle,
  ChevronDown,
  Download,
  FileText,
  FileUp,
  ListChecks,
  Loader2,
  Mail,
  Menu,
  MessageCircle,
  ListPlus,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '@/services/api';
import { infoPrecoProduto } from '@/lib/promocao';
import SelecaoProdutoModal, {
  ProdutoSelecionavel,
} from '../components/SelecaoProdutoModal';
import ConfiguracaoFiscal from '../components/ConfiguracaoFiscal';

interface ItemNota {
  descricao: string;
  ncm: string;
  cfop: string;
  csosn: string;
  unidade: string;
  quantidade: number;
  precoCentavos: number;
  descontoCentavos: number;
  subtotalCentavos: number;
}

interface Nota {
  id: string;
  pedidoId: string;
  pedidoNumero: string | null;
  orcamentoNumero: string | null;
  ambiente: 'homologacao' | 'producao';
  serie: number | string | null;
  numero: number | string | null;
  chaveAcesso: string | null;
  protocolo: string | null;
  status: string;
  naturezaTipo: string;
  destinatario: {
    nome: string;
    documento: string;
    tipo?: string | null;
    indicadorIe?: string;
    inscricaoEstadual?: string | null;
    email: string | null;
    telefone: string | null;
    endereco: {
      logradouro?: string;
      numero?: string;
      complemento?: string;
      bairro?: string;
      cidade: string;
      uf: string;
      cep?: string;
      codigoIbge?: string;
    };
  };
  itens: ItemNota[];
  subtotalCentavos: number;
  descontoCentavos: number;
  freteCentavos: number;
  totalCentavos: number;
  motivoSefaz: string | null;
  teste?: { erros: string[]; avisos: string[]; testadoEm?: string } | null;
  editadoManualmente?: boolean;
  ajustes?: { informacoesAdicionais?: string } | null;
  linkXml: string | null;
  linkDanfe: string | null;
  criadoEm: string | null;
  atualizadoEm: string | null;
  historico: { em: string; tipo: string; descricao: string }[];
}

interface Conferencia {
  pedido: { id: string; numero: string | null; status: string | null; totalCentavos: number | null };
  nota: {
    ambiente: 'homologacao' | 'producao';
    serie: number;
    naturezaTipo: string;
    destinatario: Nota['destinatario'] & {
      endereco: { logradouro: string; numero: string; bairro: string; cidade: string; uf: string; cep: string };
    };
    itens: ItemNota[];
    subtotalCentavos: number;
    descontoCentavos: number;
    freteCentavos: number;
    totalCentavos: number;
  };
  teste: { erros: string[]; avisos: string[] };
  notasExistentes: Nota[];
  notaasConfigurada: boolean;
}

const STATUS_ROTULO: Record<string, { texto: string; classe: string }> = {
  rascunho: { texto: 'Rascunho', classe: 'bg-zinc-100 text-zinc-700' },
  testada: { texto: 'Testada', classe: 'bg-emerald-50 text-emerald-800' },
  transmitindo: { texto: 'Transmitindo', classe: 'bg-zinc-100 text-zinc-700' },
  autorizada: { texto: 'Autorizada', classe: 'bg-emerald-100 text-emerald-800' },
  rejeitada: { texto: 'Rejeitada', classe: 'bg-red-50 text-red-700' },
  cancelada: { texto: 'Cancelada', classe: 'bg-zinc-200 text-zinc-600' },
};

const inputClasse =
  'w-full min-h-11 px-3 py-2.5 rounded-xl border border-zinc-200 bg-white text-base sm:text-sm text-zinc-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100';
// Etapa 8 — redesign visual no padrão da tela Fiscal: títulos
// em serifada verde-escura, verde-escuro como ação principal,
// selos calmos e respiro generoso. Só apresentação; nenhuma
// lógica, handler ou chamada de API muda.
const tituloPaginaClasse =
  'font-serif text-2xl font-black text-emerald-950 tracking-tight';
const tituloSecaoClasse = 'font-serif text-lg font-black text-emerald-950';
const rotuloClasse =
  'block text-[11px] font-black uppercase tracking-wider text-zinc-500 mb-1';
const botaoPrimario =
  'min-h-11 inline-flex items-center justify-center gap-1.5 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider px-4 rounded-xl transition-all shadow-sm';
const botaoSecundario =
  'min-h-11 inline-flex items-center justify-center gap-1.5 bg-white border border-zinc-200 hover:bg-emerald-50 hover:border-emerald-200 disabled:opacity-50 text-zinc-700 text-xs font-bold px-4 rounded-xl transition-all';
// Destrutivo discreto: neutro em repouso, vermelho só no hover
// (a confirmação continua vermelha, de propósito).
const botaoDiscreto =
  'min-h-11 inline-flex items-center justify-center gap-1.5 bg-white border border-zinc-200 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 text-zinc-600 text-xs font-bold px-4 rounded-xl transition-all';

function reais(centavos: number | null | undefined): string {
  return (Number(centavos || 0) / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function centavosParaTexto(centavos: number | null | undefined): string {
  return (Number(centavos || 0) / 100).toFixed(2).replace('.', ',');
}

function textoParaCentavos(texto: string): number {
  const limpo = String(texto || '').replace(/[^0-9,.-]/g, '').replace(/\.(?=\d{3})/g, '');
  const valor = Number(limpo.replace(',', '.'));
  return Number.isFinite(valor) ? Math.max(0, Math.round(valor * 100)) : 0;
}

function dataHora(valor: string | null | undefined): string {
  if (!valor) return '';
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR');
}

function SeloAmbiente({
  ambiente,
  discreto = false,
}: {
  ambiente: string;
  discreto?: boolean;
}) {
  const tamanho = discreto
    ? 'text-[10px] px-2 py-0.5'
    : 'text-[11px] px-2.5 py-1';
  return ambiente === 'producao' ? (
    <span
      className={`inline-flex items-center gap-1 font-black uppercase tracking-wider bg-red-600 text-white rounded-full ${tamanho}`}
    >
      Produção — nota valendo
    </span>
  ) : (
    <span
      className={`inline-flex items-center gap-1 font-bold uppercase tracking-wider bg-zinc-100 border border-zinc-200 text-zinc-500 rounded-full ${tamanho}`}
    >
      Homologação · teste
    </span>
  );
}

// ------------------------------------------------------------
// Etapas 6 e 7 — menu de etapas da nota (padrão SG): o botão
// hambúrguer no topo do formulário abre/fecha o menu; clique
// numa etapa rola até a seção, scrollspy destaca a ativa e a
// bolinha mostra verde (ok) ou vermelha (campo obrigatório
// faltando). No celular o menu é uma gaveta lateral sobre o
// formulário; no desktop é a coluna à direita, fixa (sticky)
// acompanhando a rolagem.
// ------------------------------------------------------------
interface EtapaNota {
  id: string;
  rotulo: string;
  ok: boolean;
}

function MenuEtapas({
  etapas,
  ativa,
  aoIr,
}: {
  etapas: EtapaNota[];
  ativa: string;
  aoIr: (id: string) => void;
}) {
  return (
    <nav aria-label="Etapas da nota" className="flex flex-col gap-1">
      {etapas.map((etapa) => (
        <button
          key={etapa.id}
          type="button"
          onClick={() => aoIr(etapa.id)}
          className={`min-h-11 w-full inline-flex items-center gap-2 text-left text-[11px] font-black uppercase tracking-wider px-3 rounded-xl transition-all ${
            ativa === etapa.id
              ? 'bg-emerald-900 text-white shadow-sm'
              : 'bg-white border border-zinc-200 text-zinc-600 hover:bg-emerald-50 hover:border-emerald-200'
          }`}
        >
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              etapa.ok ? 'bg-emerald-500' : 'bg-red-500'
            } ${ativa === etapa.id ? 'ring-2 ring-white/60' : ''}`}
            title={etapa.ok ? 'Seção completa' : 'Alguns campos são obrigatórios'}
          />
          {etapa.rotulo}
        </button>
      ))}
    </nav>
  );
}

// Botão hambúrguer que abre/fecha o menu de etapas.
function BotaoHamburguerEtapas({
  aberto,
  aoAlternar,
}: {
  aberto: boolean;
  aoAlternar: () => void;
}) {
  return (
    <button
      type="button"
      onClick={aoAlternar}
      aria-expanded={aberto}
      aria-label={aberto ? 'Fechar menu de etapas da nota' : 'Abrir menu de etapas da nota'}
      title="Etapas de preenchimento da nota"
      className="min-h-11 inline-flex items-center gap-2 bg-white border border-zinc-200 hover:bg-emerald-50 hover:border-emerald-200 text-zinc-700 text-xs font-black uppercase tracking-wider px-3 rounded-xl transition-all"
    >
      {aberto ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      Etapas
    </button>
  );
}

// Painel do menu: gaveta lateral no celular (com fundo escuro
// clicável) e coluna fixa à direita no desktop. Clicar numa
// etapa rola até a seção e fecha a gaveta no celular.
function PainelEtapas({
  aberto,
  aoFechar,
  etapas,
  ativa,
  aoIr,
}: {
  aberto: boolean;
  aoFechar: () => void;
  etapas: EtapaNota[];
  ativa: string;
  aoIr: (id: string) => void;
}) {
  if (!aberto) return null;
  return (
    <>
      <button
        type="button"
        aria-label="Fechar menu de etapas"
        onClick={aoFechar}
        className="fixed inset-0 z-40 bg-zinc-950/50 lg:hidden"
      />
      <div className="fixed inset-y-0 right-0 z-50 w-72 max-w-[85vw] overflow-y-auto bg-white shadow-2xl p-4 lg:static lg:z-auto lg:w-auto lg:max-w-none lg:overflow-visible lg:bg-transparent lg:shadow-none lg:p-0">
        <div className="flex items-center justify-between pb-3 lg:hidden">
          <p className="text-xs font-black uppercase tracking-wider text-zinc-700">
            Etapas da nota
          </p>
          <button
            type="button"
            aria-label="Fechar menu de etapas"
            onClick={aoFechar}
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-zinc-200 text-zinc-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {/* sticky só funciona se a coluna tiver a altura da
            linha inteira da grade (sem items-start no pai) */}
        <div className="lg:sticky lg:top-4">
          <MenuEtapas
            etapas={etapas}
            ativa={ativa}
            aoIr={(id) => {
              aoIr(id);
              if (window.innerWidth < 1024) aoFechar();
            }}
          />
        </div>
      </div>
    </>
  );
}

function SecaoEtapa({
  id,
  titulo,
  ok,
  children,
}: {
  id: string;
  titulo: string;
  ok: boolean;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 space-y-4">
      <h4 className="flex items-center gap-2.5 font-serif text-base font-black text-emerald-950">
        <span
          className={`w-2.5 h-2.5 rounded-full ${ok ? 'bg-emerald-500' : 'bg-red-500'}`}
          title={ok ? 'Seção completa' : 'Alguns campos são obrigatórios'}
        />
        {titulo}
        {!ok && (
          <span className="text-[11px] font-sans font-medium text-red-600">
            alguns campos são obrigatórios
          </span>
        )}
      </h4>
      {children}
    </section>
  );
}

// Scrollspy: destaca a etapa cuja seção está na tela.
function useEtapaAtiva(ids: string[], ativo: boolean) {
  const [ativa, setAtiva] = useState(ids[0] || '');
  const chave = ids.join('|');
  useEffect(() => {
    if (!ativo) return;
    const observador = new IntersectionObserver(
      (entradas) => {
        for (const entrada of entradas) {
          if (entrada.isIntersecting) setAtiva(entrada.target.id);
        }
      },
      { rootMargin: '-20% 0px -65% 0px' }
    );
    for (const id of chave.split('|')) {
      const elemento = document.getElementById(id);
      if (elemento) observador.observe(elemento);
    }
    return () => observador.disconnect();
  }, [chave, ativo]);
  const irPara = useCallback((id: string) => {
    setAtiva(id);
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);
  return { ativa, irPara };
}

// ------------------------------------------------------------
// Etapa 10 — topo modelo SG: dashboard, filtros e relatório
// rápido calculados no navegador sobre a lista completa que
// GET /api/notas-fiscais já devolve (até 200 notas recentes).
// ------------------------------------------------------------
interface XmlImportado {
  arquivo: string;
  chave: string;
  numero: string;
  serie: string;
  emissao: string;
  emitente: string;
  documentoEmitente: string;
  destinatario: string;
  valorCentavos: number;
}

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function campoCsv(valor: string | number | null | undefined): string {
  return `"${String(valor ?? '').replace(/"/g, '""')}"`;
}

export default function NotasFiscaisPage() {
  const [carregando, setCarregando] = useState(true);
  const [erroLista, setErroLista] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [notas, setNotas] = useState<Nota[]>([]);
  const [ambiente, setAmbiente] = useState<string>('homologacao');
  const [serie, setSerie] = useState<number | string>('');
  const [notaasConfigurada, setNotaasConfigurada] = useState(false);
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [acaoEmCurso, setAcaoEmCurso] = useState<string | null>(null);

  const [conferencia, setConferencia] = useState<Conferencia | null>(null);
  const [pedidoId, setPedidoId] = useState<string | null>(null);
  const [confirmandoEnvio, setConfirmandoEnvio] = useState(false);

  const [justificativa, setJustificativa] = useState('');
  const [textoCorrecao, setTextoCorrecao] = useState('');
  const [painelAcao, setPainelAcao] = useState<{
    notaId: string;
    tipo: 'cancelar' | 'correcao' | 'transmitir' | 'excluir' | 'editar';
  } | null>(null);
  const [formEdicao, setFormEdicao] = useState<any | null>(null);
  // Etapa 6: catálogo para o modal de seleção de produtos.
  const [catalogo, setCatalogo] = useState<ProdutoSelecionavel[]>([]);
  const [selecaoAberta, setSelecaoAberta] = useState(false);
  // Etapa 7: menu de etapas aberto por padrão no desktop;
  // no celular começa fechado (gaveta pelo hambúrguer).
  // Etapa 9 (modelo SG): uma área só — abas Notas e
  // Configuração fiscal dentro de Notas Fiscais.
  const [aba, setAba] = useState<'notas' | 'configuracao'>('notas');
  // Etapa 12: Cadastrar NF-e abre MODAL em tela cheia com os
  // campos de preenchimento da NF (modelo SG) — nada de ir
  // para outro menu. O rascunho é criado na abertura e o
  // formulário de etapas preenche dentro do modal.
  const [notaNovaId, setNotaNovaId] = useState<string | null>(null);
  const [origens, setOrigens] = useState<{
    clientes: any[];
    orcamentos: any[];
    pedidos: any[];
  }>({ clientes: [], orcamentos: [], pedidos: [] });

  // Esc fecha o modal de cadastro (o rascunho fica salvo na lista).
  useEffect(() => {
    if (!notaNovaId) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fecharCadastro();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notaNovaId]);
  // Etapa 10: topo modelo SG.
  const [dataInicial, setDataInicial] = useState('');
  const [dataFinal, setDataFinal] = useState('');
  const [painelTopo, setPainelTopo] = useState<
    'relatorios' | 'acoes' | 'importar' | null
  >(null);
  const [xmlImportado, setXmlImportado] = useState<XmlImportado | null>(null);
  const [erroImportacao, setErroImportacao] = useState<string | null>(null);
  const [menuConfAberto, setMenuConfAberto] = useState(true);
  const [menuEdicaoAberto, setMenuEdicaoAberto] = useState(true);
  useEffect(() => {
    if (window.innerWidth < 1024) {
      setMenuConfAberto(false);
      setMenuEdicaoAberto(false);
    }
  }, []);

  // Etapa 10: busca a lista completa uma vez (o servidor
  // devolve até 200 notas recentes) e filtra no navegador —
  // é o que alimenta dashboard, período e relatório rápido
  // sem backend novo.
  const carregar = useCallback(async () => {
    setCarregando(true);
    setErroLista(false);
    try {
      const res = await apiFetch('/api/notas-fiscais');
      if (!res.ok) throw new Error('lista');
      const dados = await res.json();
      setNotas(Array.isArray(dados.notas) ? dados.notas : []);
      setAmbiente(dados.ambiente || 'homologacao');
      setSerie(dados.serie ?? '');
      setNotaasConfigurada(Boolean(dados.notaasConfigurada));
    } catch {
      setErroLista(true);
    } finally {
      setCarregando(false);
    }
  }, []);

  const carregarConferencia = useCallback(async (id: string) => {
    try {
      const res = await apiFetch(`/api/notas-fiscais/pedido/${encodeURIComponent(id)}`);
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAviso(dados.error || 'Não foi possível montar a conferência deste pedido.');
        return;
      }
      setConferencia(dados);
    } catch {
      setAviso('Não foi possível montar a conferência deste pedido. Tente de novo.');
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Catálogo + estoque para o modal de seleção (padrão SG).
  useEffect(() => {
    (async () => {
      try {
        const [resCfg, resEstoque] = await Promise.all([
          apiFetch('/api/site/config').catch(() => null),
          apiFetch('/api/estoque/resumo').catch(() => null),
        ]);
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
          setCatalogo(
            vitrine
              .filter((produto: any) => produto.visivel !== false)
              .map((produto: any) => {
                const precoCentavos = infoPrecoProduto(produto).efetivoCentavos;
                return {
                  id: String(produto.id),
                  titulo: produto.nome || produto.titulo || 'Produto',
                  precoCentavos,
                  estoqueAtual: estoquePorProduto.get(String(produto.id)) ?? null,
                  situacao: precoCentavos === null ? 'Sem preço' : 'Ativo',
                };
              })
          );
        }
      } catch {
        // Sem catálogo o modal abre vazio; item livre continua.
      }
    })();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('aba') === 'configuracao') setAba('configuracao');
    const id = params.get('pedidoId');
    if (id) {
      setPedidoId(id);
      carregarConferencia(id);
    }
  }, [carregarConferencia]);

  async function chamar(caminho: string, corpo?: unknown): Promise<any> {
    const res = await apiFetch(caminho, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo || {}),
    });
    const dados = await res.json().catch(() => ({}));
    if (!res.ok) {
      const erro: any = new Error(dados.error || 'A operação falhou. Tente de novo.');
      erro.dados = dados;
      throw erro;
    }
    return dados;
  }

  async function testar() {
    if (!pedidoId) return;
    setAcaoEmCurso('testar');
    setAviso(null);
    try {
      await chamar('/api/notas-fiscais/testar', { pedidoId });
      await carregarConferencia(pedidoId);
      await carregar();
      setAviso('Teste feito. Confira os erros e avisos abaixo antes de transmitir.');
    } catch (e: any) {
      setAviso(e.message);
    } finally {
      setAcaoEmCurso(null);
    }
  }

  async function transmitir() {
    if (!pedidoId) return;
    setAcaoEmCurso('emitir');
    setAviso(null);
    try {
      const dados = await chamar('/api/notas-fiscais/emitir', { pedidoId });
      setConfirmandoEnvio(false);
      setAviso(
        dados.nota?.status === 'autorizada'
          ? `NF-e ${dados.nota.numero || ''} autorizada.`
          : `Nota ${dados.nota?.status || 'enviada'}. ${dados.nota?.motivoSefaz || 'Consulte o status em instantes.'}`
      );
      await carregarConferencia(pedidoId);
      await carregar();
    } catch (e: any) {
      setAviso(e.message);
      if (e.dados?.teste && conferencia) {
        setConferencia({ ...conferencia, teste: e.dados.teste });
      }
      await carregar();
    } finally {
      setAcaoEmCurso(null);
    }
  }

  async function chamarMetodo(metodo: string, caminho: string, corpo?: unknown): Promise<any> {
    const res = await apiFetch(caminho, {
      method: metodo,
      headers: { 'Content-Type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const dados = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(dados.error || 'A operação falhou. Tente de novo.');
    return dados;
  }

  function abrirEdicao(nota: Nota) {
    const dest = nota.destinatario || ({} as Nota['destinatario']);
    const end = dest.endereco || ({} as Nota['destinatario']['endereco']);
    setFormEdicao({
      naturezaTipo: nota.naturezaTipo || 'VENDA_USUARIO_FINAL',
      nome: dest.nome || '',
      documento: dest.documento || '',
      inscricaoEstadual: dest.inscricaoEstadual || '',
      email: dest.email || '',
      telefone: dest.telefone || '',
      logradouro: end.logradouro || '',
      numero: end.numero || '',
      complemento: end.complemento || '',
      bairro: end.bairro || '',
      cidade: end.cidade || '',
      uf: end.uf || '',
      cep: end.cep || '',
      codigoIbge: end.codigoIbge || '',
      desconto: centavosParaTexto(nota.descontoCentavos),
      frete: centavosParaTexto(nota.freteCentavos),
      informacoesAdicionais: nota.ajustes?.informacoesAdicionais || '',
      itens: (nota.itens || []).map((item: any) => ({
        produtoId: item.produtoId || '',
        descricao: item.descricao || '',
        cfop: item.cfop || '',
        quantidade: String(item.quantidade ?? ''),
        preco: centavosParaTexto(item.precoCentavos),
      })),
    });
    setPainelAcao({ notaId: nota.id, tipo: 'editar' });
  }

  // Etapa 12 — Cadastrar NF-e: cria o rascunho avulso e abre
  // o modal de preenchimento na hora (modelo SG).
  async function carregarOrigens() {
    try {
      const res = await apiFetch('/api/notas-fiscais/origens');
      if (!res.ok) return;
      const dados = await res.json().catch(() => ({}));
      setOrigens({
        clientes: Array.isArray(dados.clientes) ? dados.clientes : [],
        orcamentos: Array.isArray(dados.orcamentos) ? dados.orcamentos : [],
        pedidos: Array.isArray(dados.pedidos) ? dados.pedidos : [],
      });
    } catch {
      // Sem origens os seletores ficam vazios; preencher à mão segue.
    }
  }

  async function criarNovaNota() {
    setAba('notas');
    setAcaoEmCurso('criar-nota');
    setAviso(null);
    try {
      const dados = await chamar('/api/notas-fiscais/rascunho', {
        ajustes: { itens: [] },
      });
      const nota = dados.nota as Nota;
      setNotaNovaId(nota.id);
      setAberta(nota.id);
      abrirEdicao(nota);
      void carregarOrigens();
      await carregar();
    } catch (e: any) {
      setAviso(e.message || 'Não foi possível abrir o cadastro da nota.');
    } finally {
      setAcaoEmCurso(null);
    }
  }

  function fecharCadastro() {
    setNotaNovaId(null);
    setPainelAcao(null);
    setFormEdicao(null);
    void carregar();
  }

  // Preenche o formulário a partir de cliente/orçamento/pedido
  // sem sair do modal.
  function preencherDestinatario(origem: any) {
    if (!formEdicao || !origem) return;
    const end = origem.endereco || {};
    setFormEdicao({
      ...formEdicao,
      nome: origem.nome || formEdicao.nome,
      documento: origem.documento || formEdicao.documento,
      inscricaoEstadual: origem.inscricaoEstadual || '',
      email: origem.email || '',
      telefone: origem.telefone || '',
      logradouro: end.logradouro || '',
      numero: end.numero || '',
      complemento: end.complemento || '',
      bairro: end.bairro || '',
      cidade: end.cidade || '',
      uf: String(end.uf || '').toUpperCase(),
      cep: end.cep || '',
      codigoIbge: end.codigoIbge || '',
    });
  }

  function preencherDaOrigem(origem: any, tipo: 'orcamento' | 'pedido') {
    if (!formEdicao || !origem) return;
    const cliente = origem.cliente || origem.comprador || {};
    const end = origem.endereco || cliente.endereco || {};
    const uf = String(end.uf || '').toUpperCase();
    setFormEdicao({
      ...formEdicao,
      nome: cliente.nome || formEdicao.nome,
      documento: cliente.documento || cliente.cpf || formEdicao.documento,
      inscricaoEstadual: cliente.inscricaoEstadual || '',
      email: cliente.email || '',
      telefone: cliente.telefone || '',
      logradouro: end.logradouro || '',
      numero: end.numero || '',
      complemento: end.complemento || '',
      bairro: end.bairro || '',
      cidade: end.cidade || '',
      uf,
      cep: end.cep || '',
      codigoIbge: end.codigoIbge || '',
      desconto: centavosParaTexto(origem.descontoCentavos || 0),
      frete: centavosParaTexto(
        origem.freteCentavos ?? origem.frete?.valorCentavos ?? 0
      ),
      informacoesAdicionais:
        tipo === 'orcamento'
          ? `Orcamento ${origem.numero || ''}`.trim()
          : `Pedido ${origem.numero || ''}`.trim(),
      itens: (origem.itens || []).map((item: any) => ({
        produtoId: item.produtoId || '',
        descricao: item.titulo || item.descricao || '',
        cfop: item.cfop || (uf && uf !== 'BA' ? '6102' : '5102'),
        quantidade: String(item.quantidade ?? 1),
        preco: centavosParaTexto(item.precoCentavos || 0),
      })),
    });
    setAviso(
      `${tipo === 'orcamento' ? 'Orçamento' : 'Pedido'} ${origem.numero || ''} carregado no formulário. Confira e toque em Testar.`
    );
  }

  // Barra do modal: salvar (PATCH revalida) e, se pedido,
  // testar/transmitir em seguida sobre o rascunho salvo.
  async function salvarFormulario(nota: Nota, depois: 'testar' | 'transmitir' | null) {
    await acaoNota(nota, 'salvar-edicao');
    if (depois === 'testar') await acaoNota(nota, 'testar');
    if (depois === 'transmitir') {
      await acaoNota(nota, 'transmitir');
      fecharCadastro();
    }
  }

  async function acaoNota(
    nota: Nota,
    tipo:
      | 'consultar'
      | 'cancelar'
      | 'correcao'
      | 'email'
      | 'whatsapp'
      | 'testar'
      | 'transmitir'
      | 'excluir'
      | 'salvar-edicao'
  ) {
    setAcaoEmCurso(`${tipo}-${nota.id}`);
    setAviso(null);
    try {
      if (tipo === 'consultar') {
        const dados = await chamar(`/api/notas-fiscais/${encodeURIComponent(nota.id)}/consultar`);
        setAviso(`Status atualizado: ${STATUS_ROTULO[dados.nota?.status]?.texto || dados.nota?.status}.`);
      } else if (tipo === 'cancelar') {
        await chamar(`/api/notas-fiscais/${encodeURIComponent(nota.id)}/cancelar`, { justificativa });
        setPainelAcao(null);
        setJustificativa('');
        setAviso('Cancelamento registrado. Confira o status da nota.');
      } else if (tipo === 'correcao') {
        await chamar(`/api/notas-fiscais/${encodeURIComponent(nota.id)}/carta-correcao`, { texto: textoCorrecao });
        setPainelAcao(null);
        setTextoCorrecao('');
        setAviso('Carta de correção registrada.');
      } else if (tipo === 'email') {
        await chamar(`/api/notas-fiscais/${encodeURIComponent(nota.id)}/reenviar`, { canal: 'email' });
        setAviso('NF-e enviada por e-mail ao cliente.');
      } else if (tipo === 'whatsapp') {
        const dados = await chamar(`/api/notas-fiscais/${encodeURIComponent(nota.id)}/reenviar`, { canal: 'whatsapp' });
        if (dados.link) window.open(dados.link, '_blank', 'noopener,noreferrer');
      } else if (tipo === 'testar') {
        const dados = await chamar('/api/notas-fiscais/testar', { notaId: nota.id });
        setAviso(
          dados.teste?.erros?.length
            ? `Teste com ${dados.teste.erros.length} erro(s). Veja os erros no detalhe da nota.`
            : 'Teste aprovado: a nota pode ser transmitida.'
        );
      } else if (tipo === 'transmitir') {
        const dados = await chamar('/api/notas-fiscais/emitir', { notaId: nota.id });
        setPainelAcao(null);
        setAviso(
          dados.nota?.status === 'autorizada'
            ? `NF-e ${dados.nota.numero || ''} autorizada${nota.ambiente === 'homologacao' ? ' em homologação (teste, sem valor fiscal)' : ''}. Imprima o DANFE no detalhe da nota.`
            : `Nota ${dados.nota?.status || 'enviada'}. ${dados.nota?.motivoSefaz || 'Consulte o status em instantes.'}`
        );
      } else if (tipo === 'excluir') {
        await chamarMetodo('DELETE', `/api/notas-fiscais/${encodeURIComponent(nota.id)}`);
        setPainelAcao(null);
        setAberta(null);
        setAviso('Rascunho excluído.');
      } else if (tipo === 'salvar-edicao' && formEdicao) {
        const dados = await chamarMetodo(
          'PATCH',
          `/api/notas-fiscais/${encodeURIComponent(nota.id)}/editar`,
          {
            ajustes: {
              naturezaTipo: formEdicao.naturezaTipo,
              destinatario: {
                nome: formEdicao.nome,
                documento: formEdicao.documento,
                inscricaoEstadual: formEdicao.inscricaoEstadual || null,
                email: formEdicao.email || null,
                telefone: formEdicao.telefone || null,
                endereco: {
                  logradouro: formEdicao.logradouro,
                  numero: formEdicao.numero,
                  complemento: formEdicao.complemento,
                  bairro: formEdicao.bairro,
                  cidade: formEdicao.cidade,
                  uf: formEdicao.uf,
                  cep: formEdicao.cep,
                  codigoIbge: formEdicao.codigoIbge,
                },
              },
              itens: formEdicao.itens.map((item: any) => ({
                produtoId: item.produtoId || undefined,
                descricao: item.descricao,
                cfop: item.cfop,
                quantidade: Number(String(item.quantidade).replace(',', '.')) || 0,
                precoCentavos: textoParaCentavos(item.preco),
              })),
              descontoCentavos: textoParaCentavos(formEdicao.desconto),
              freteCentavos: textoParaCentavos(formEdicao.frete),
              informacoesAdicionais: formEdicao.informacoesAdicionais || '',
            },
          }
        );
        if (notaNovaId !== nota.id) {
          setPainelAcao(null);
          setFormEdicao(null);
        }
        setAviso(
          dados.teste?.erros?.length
            ? `Rascunho salvo, mas o teste achou ${dados.teste.erros.length} erro(s): ${dados.teste.erros[0]}`
            : 'Rascunho salvo e teste aprovado: a nota pode ser transmitida.'
        );
      }
      await carregar();
    } catch (e: any) {
      setAviso(e.message);
    } finally {
      setAcaoEmCurso(null);
    }
  }

  // Etapa 6: itens da edição pelo modal de seleção (padrão SG).
  function adicionarItensNota(selecionados: ProdutoSelecionavel[]) {
    if (!formEdicao) return;
    const uf = String(formEdicao.uf || '').toUpperCase();
    const itens = [...formEdicao.itens];
    for (const produto of selecionados) {
      const existente = itens.find((i: any) => i.produtoId && i.produtoId === produto.id);
      if (existente) {
        existente.quantidade = String(
          (Number(String(existente.quantidade).replace(',', '.')) || 0) + 1
        );
      } else {
        itens.push({
          produtoId: produto.id,
          descricao: produto.titulo,
          cfop: uf && uf !== 'BA' ? '6102' : '5102',
          quantidade: '1',
          preco: centavosParaTexto(produto.precoCentavos || 0),
        });
      }
    }
    setFormEdicao({ ...formEdicao, itens });
  }

  function adicionarItemLivreNota() {
    if (!formEdicao) return;
    const uf = String(formEdicao.uf || '').toUpperCase();
    setFormEdicao({
      ...formEdicao,
      itens: [
        ...formEdicao.itens,
        {
          produtoId: '',
          descricao: '',
          cfop: uf && uf !== 'BA' ? '6102' : '5102',
          quantidade: '1',
          preco: '',
        },
      ],
    });
  }

  // Etapas do formulário de edição + bolinhas de obrigatórios.
  const etapasEdicao = useMemo<EtapaNota[]>(() => {
    if (!formEdicao) return [];
    const documentoDigitos = String(formEdicao.documento || '').replace(/\D/g, '');
    const destinatarioOk =
      String(formEdicao.nome || '').trim().length >= 2 &&
      (documentoDigitos.length === 11 || documentoDigitos.length === 14) &&
      Boolean(String(formEdicao.logradouro || '').trim()) &&
      Boolean(String(formEdicao.numero || '').trim()) &&
      Boolean(String(formEdicao.bairro || '').trim()) &&
      Boolean(String(formEdicao.cidade || '').trim()) &&
      String(formEdicao.uf || '').trim().length === 2 &&
      String(formEdicao.cep || '').replace(/\D/g, '').length === 8;
    const itensOk =
      formEdicao.itens.length > 0 &&
      formEdicao.itens.every(
        (item: any) =>
          String(item.descricao || '').trim() &&
          String(item.cfop || '').replace(/\D/g, '').length === 4 &&
          (Number(String(item.quantidade).replace(',', '.')) || 0) > 0 &&
          textoParaCentavos(item.preco) > 0
      );
    return [
      { id: 'nf-dados', rotulo: 'Dados da nota', ok: Boolean(formEdicao.naturezaTipo) },
      { id: 'nf-destinatario', rotulo: 'Destinatário', ok: destinatarioOk },
      { id: 'nf-itens', rotulo: 'Itens da NF-e', ok: itensOk },
      { id: 'nf-totais', rotulo: 'Totais e frete', ok: itensOk },
      { id: 'nf-adicionais', rotulo: 'Informações adicionais', ok: true },
    ];
  }, [formEdicao]);
  const edicaoAberta = painelAcao?.tipo === 'editar' && Boolean(formEdicao);
  const { ativa: etapaAtiva, irPara: irParaEtapa } = useEtapaAtiva(
    etapasEdicao.map((e) => e.id),
    edicaoAberta
  );
  // Etapa 7: etapas também na criação (conferência), com ids
  // próprios para não colidir com os da edição.
  const etapasConferencia = useMemo<EtapaNota[]>(() => {
    if (!conferencia) return [];
    const dest = conferencia.nota.destinatario;
    const end = dest.endereco;
    const destinatarioOk = Boolean(
      dest.nome?.trim() &&
        dest.documento?.trim() &&
        end.logradouro?.trim() &&
        end.numero?.trim() &&
        end.bairro?.trim() &&
        end.cidade?.trim() &&
        end.uf?.trim() &&
        end.cep?.trim()
    );
    const itensOk = conferencia.nota.itens.length > 0;
    return [
      { id: 'conf-dados', rotulo: 'Dados da nota', ok: true },
      { id: 'conf-destinatario', rotulo: 'Destinatário', ok: destinatarioOk },
      { id: 'conf-itens', rotulo: 'Itens da NF-e', ok: itensOk },
      {
        id: 'conf-totais',
        rotulo: 'Totais e frete',
        ok: itensOk && conferencia.nota.totalCentavos > 0,
      },
      { id: 'conf-adicionais', rotulo: 'Informações adicionais', ok: true },
    ];
  }, [conferencia]);
  const { ativa: etapaConfAtiva, irPara: irParaEtapaConf } = useEtapaAtiva(
    etapasConferencia.map((e) => e.id),
    Boolean(conferencia)
  );

  const totaisEdicao = useMemo(() => {
    if (!formEdicao) return { qtdItens: 0, subtotal: 0, total: 0 };
    const subtotal = formEdicao.itens.reduce(
      (soma: number, item: any) =>
        soma +
        Math.round(
          (Number(String(item.quantidade).replace(',', '.')) || 0) *
            textoParaCentavos(item.preco)
        ),
      0
    );
    const desconto = Math.min(textoParaCentavos(formEdicao.desconto), subtotal);
    const frete = textoParaCentavos(formEdicao.frete);
    return {
      qtdItens: formEdicao.itens.length,
      subtotal,
      total: subtotal - desconto + frete,
    };
  }, [formEdicao]);


  // ----------------------------------------------------------
  // Etapa 10 — dashboard, filtro e relatório rápido.
  // ----------------------------------------------------------
  const notasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const inicio = dataInicial ? new Date(`${dataInicial}T00:00:00`) : null;
    const fim = dataFinal ? new Date(`${dataFinal}T23:59:59`) : null;
    return notas.filter((nota) => {
      if (filtroStatus && nota.status !== filtroStatus) return false;
      if (inicio || fim) {
        const criada = nota.criadoEm ? new Date(nota.criadoEm) : null;
        if (!criada || Number.isNaN(criada.getTime())) return false;
        if (inicio && criada < inicio) return false;
        if (fim && criada > fim) return false;
      }
      if (termo) {
        const campos = [
          nota.pedidoNumero,
          nota.pedidoId,
          nota.destinatario?.nome,
          nota.destinatario?.documento,
          nota.chaveAcesso,
          nota.numero,
          nota.orcamentoNumero,
        ];
        if (
          !campos
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(termo))
        )
          return false;
      }
      return true;
    });
  }, [notas, busca, filtroStatus, dataInicial, dataFinal]);

  const temFiltro = Boolean(busca.trim() || filtroStatus || dataInicial || dataFinal);

  function limparFiltros() {
    setBusca('');
    setFiltroStatus('');
    setDataInicial('');
    setDataFinal('');
  }

  // Dashboard rápido: contagem e valor por status sobre TODAS
  // as notas carregadas (não só as filtradas) + autorizado
  // no mês corrente pela data de criação da nota.
  const dashboard = useMemo(() => {
    const porStatus = Object.keys(STATUS_ROTULO).map((status) => {
      const doStatus = notas.filter((n) => n.status === status);
      return {
        status,
        rotulo: STATUS_ROTULO[status].texto,
        quantidade: doStatus.length,
        valorCentavos: doStatus.reduce(
          (soma, n) => soma + Number(n.totalCentavos || 0),
          0
        ),
      };
    });
    const agora = new Date();
    const autorizadoMesCentavos = notas
      .filter((n) => {
        if (n.status !== 'autorizada' || !n.criadoEm) return false;
        const criada = new Date(n.criadoEm);
        return (
          !Number.isNaN(criada.getTime()) &&
          criada.getMonth() === agora.getMonth() &&
          criada.getFullYear() === agora.getFullYear()
        );
      })
      .reduce((soma, n) => soma + Number(n.totalCentavos || 0), 0);
    return { porStatus, autorizadoMesCentavos };
  }, [notas]);

  // Relatório rápido do resultado filtrado.
  const resumoFiltrado = useMemo(
    () => ({
      quantidade: notasFiltradas.length,
      somaCentavos: notasFiltradas.reduce(
        (soma, n) => soma + Number(n.totalCentavos || 0),
        0
      ),
      autorizadasCentavos: notasFiltradas
        .filter((n) => n.status === 'autorizada')
        .reduce((soma, n) => soma + Number(n.totalCentavos || 0), 0),
    }),
    [notasFiltradas]
  );

  function rotuloPeriodo(): string {
    if (dataInicial && dataFinal)
      return `${dataInicial.split('-').reverse().join('/')} a ${dataFinal.split('-').reverse().join('/')}`;
    if (dataInicial) return `a partir de ${dataInicial.split('-').reverse().join('/')}`;
    if (dataFinal) return `até ${dataFinal.split('-').reverse().join('/')}`;
    return 'todo o período carregado';
  }

  // Relatórios: CSV das notas filtradas, gerado no navegador.
  function exportarCsv() {
    const cabecalho = [
      'Numero', 'Serie', 'Status', 'Ambiente', 'Data', 'Cliente',
      'Documento', 'Pedido', 'Orcamento', 'Subtotal (R$)',
      'Desconto (R$)', 'Frete (R$)', 'Total (R$)', 'Chave de acesso',
      'Protocolo',
    ];
    const linhas = notasFiltradas.map((nota) =>
      [
        nota.numero ?? '',
        nota.serie ?? '',
        STATUS_ROTULO[nota.status]?.texto || nota.status,
        nota.ambiente === 'producao' ? 'Produção' : 'Homologação',
        dataHora(nota.criadoEm),
        nota.destinatario?.nome || '',
        nota.destinatario?.documento || '',
        nota.pedidoNumero || nota.pedidoId || '',
        nota.orcamentoNumero || '',
        centavosParaTexto(nota.subtotalCentavos),
        centavosParaTexto(nota.descontoCentavos),
        centavosParaTexto(nota.freteCentavos),
        centavosParaTexto(nota.totalCentavos),
        nota.chaveAcesso || '',
        nota.protocolo || '',
      ]
        .map(campoCsv)
        .join(';')
    );
    const conteudo = '\uFEFF' + [cabecalho.map(campoCsv).join(';'), ...linhas].join('\r\n');
    const url = URL.createObjectURL(
      new Blob([conteudo], { type: 'text/csv;charset=utf-8' })
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `relatorio-notas-fiscais-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setAviso(
      `Relatório exportado: ${resumoFiltrado.quantidade} nota(s), ${reais(resumoFiltrado.somaCentavos)} no filtro atual.`
    );
  }

  // Relatórios: resumo imprimível do filtro atual.
  function imprimirResumo() {
    const linhas = notasFiltradas
      .map(
        (nota) => `<tr>
          <td>${escaparHtml(nota.numero ? `NF-e ${nota.numero} · série ${nota.serie ?? ''}` : 'Sem número')}</td>
          <td>${escaparHtml(STATUS_ROTULO[nota.status]?.texto || nota.status)}</td>
          <td>${escaparHtml(dataHora(nota.criadoEm))}</td>
          <td>${escaparHtml(nota.destinatario?.nome || '')}</td>
          <td style="text-align:right">${escaparHtml(reais(nota.totalCentavos))}</td>
        </tr>`
      )
      .join('');
    const janela = window.open('', '_blank');
    if (!janela) {
      setAviso('O navegador bloqueou a janela de impressão. Libere pop-ups para imprimir o resumo.');
      return;
    }
    janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
      <title>Relatório de Notas Fiscais — Ark Eucalipto</title>
      <style>
        body{font-family:Georgia,serif;color:#052e22;margin:32px}
        h1{font-size:22px;margin:0 0 4px} p{font-family:Arial,sans-serif;font-size:13px;color:#555}
        table{width:100%;border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px;margin-top:16px}
        th,td{border-bottom:1px solid #ddd;padding:7px 6px;text-align:left}
        th{text-transform:uppercase;font-size:11px;letter-spacing:.05em;color:#666}
        .total{font-weight:bold}
      </style></head><body>
      <h1>Notas Fiscais — Ark Eucalipto</h1>
      <p>Período: ${escaparHtml(rotuloPeriodo())} · Status: ${escaparHtml(filtroStatus ? STATUS_ROTULO[filtroStatus]?.texto || filtroStatus : 'todos')} · Ambiente: ${ambiente === 'producao' ? 'Produção' : 'Homologação (teste)'} · Série ${escaparHtml(String(serie || '—'))}</p>
      <table><thead><tr><th>Nota</th><th>Status</th><th>Data</th><th>Cliente</th><th style="text-align:right">Total</th></tr></thead>
      <tbody>${linhas || '<tr><td colspan="5">Nenhuma nota no filtro.</td></tr>'}</tbody></table>
      <p class="total">${resumoFiltrado.quantidade} nota(s) · soma ${escaparHtml(reais(resumoFiltrado.somaCentavos))} · autorizadas ${escaparHtml(reais(resumoFiltrado.autorizadasCentavos))}</p>
      </body></html>`);
    janela.document.close();
    janela.focus();
    janela.print();
  }

  // Ações: consultar de uma vez todas as notas transmitindo.
  async function consultarTransmitindo() {
    const pendentes = notas.filter((n) => n.status === 'transmitindo');
    if (pendentes.length === 0) {
      setAviso('Nenhuma nota transmitindo no momento.');
      return;
    }
    setAcaoEmCurso('consultar-lote');
    setAviso(null);
    let atualizadas = 0;
    for (const nota of pendentes) {
      try {
        await chamar(`/api/notas-fiscais/${encodeURIComponent(nota.id)}/consultar`);
        atualizadas += 1;
      } catch {
        // Segue para a próxima; o status individual fica na nota.
      }
    }
    await carregar();
    setAcaoEmCurso(null);
    setAviso(
      `Consulta em lote feita: ${atualizadas} de ${pendentes.length} nota(s) transmitindo consultada(s).`
    );
  }

  // Importar Documentos: lê o XML no navegador e mostra os
  // dados para conferência. NÃO grava nada — registrar nota
  // recebida/importada exige backend próprio (etapa futura).
  async function lerXmlImportado(arquivo: File) {
    setErroImportacao(null);
    setXmlImportado(null);
    try {
      const texto = await arquivo.text();
      const doc = new DOMParser().parseFromString(texto, 'application/xml');
      if (doc.querySelector('parsererror')) throw new Error('xml-invalido');
      const infNFe = doc.getElementsByTagName('infNFe')[0];
      if (!infNFe) throw new Error('sem-infnfe');
      const textoDe = (pai: Element | Document, tag: string) =>
        pai.getElementsByTagName(tag)[0]?.textContent?.trim() || '';
      const emit = doc.getElementsByTagName('emit')[0];
      const dest = doc.getElementsByTagName('dest')[0];
      const total = doc.getElementsByTagName('ICMSTot')[0];
      const valor = Number(
        (total ? textoDe(total, 'vNF') : '').replace(',', '.')
      );
      setXmlImportado({
        arquivo: arquivo.name,
        chave: (infNFe.getAttribute('Id') || '').replace(/\D/g, ''),
        numero: textoDe(doc, 'nNF'),
        serie: textoDe(doc, 'serie'),
        emissao: textoDe(doc, 'dhEmi') || textoDe(doc, 'dEmi'),
        emitente: emit ? textoDe(emit, 'xNome') : '',
        documentoEmitente: emit
          ? textoDe(emit, 'CNPJ') || textoDe(emit, 'CPF')
          : '',
        destinatario: dest ? textoDe(dest, 'xNome') : '',
        valorCentavos: Number.isFinite(valor) ? Math.round(valor * 100) : 0,
      });
    } catch {
      setErroImportacao(
        'Não consegui ler esse arquivo como XML de NF-e. Confira se é o XML autorizado da nota.'
      );
    }
  }

  const jaAutorizada = conferencia?.notasExistentes.some((n) => n.status === 'autorizada');
  const transmitindo = conferencia?.notasExistentes.some((n) => n.status === 'transmitindo');

  // Formulário da nota (edição e cadastro no modal, Etapa 12)
  const formularioNota = (nota: Nota) => (
        <div className="bg-zinc-50/70 border border-zinc-200 rounded-2xl p-5">
          {/* Indicadores no topo (padrão SG) */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pb-3 border-b border-zinc-200">
            <BotaoHamburguerEtapas
              aberto={menuEdicaoAberto}
              aoAlternar={() => setMenuEdicaoAberto((v) => !v)}
            />
            <p className={tituloSecaoClasse}>{notaNovaId === nota.id ? 'Cadastrar NF-e' : 'Editar rascunho da nota'}</p>
            <p className="text-xs font-bold text-zinc-500">
              Qtd. itens: <strong className="text-zinc-900">{totaisEdicao.qtdItens}</strong>
            </p>
            <p className="text-xs font-bold text-zinc-500">
              Total produtos: <strong className="text-zinc-900">{reais(totaisEdicao.subtotal)}</strong>
            </p>
            <p className="text-xs font-bold text-zinc-500">
              Total NF-e: <strong className="text-emerald-800">{reais(totaisEdicao.total)}</strong>
            </p>
            <SeloAmbiente ambiente={nota.ambiente} />
          </div>
          <p className="text-xs text-zinc-500 py-2">
            {notaNovaId === nota.id ? 'Preencha os campos, teste e só transmita quando estiver tudo certo. O rascunho fica salvo na lista.' : 'Vale só para esta nota, antes de transmitir. Ao salvar, o teste roda de novo e mostra erros e avisos.'}
          </p>

          <div
            className={`grid gap-4 ${menuEdicaoAberto ? 'lg:grid-cols-[1fr_210px]' : ''}`}
          >
            <div className="space-y-8 min-w-0">
              <SecaoEtapa id="nf-dados" titulo="Dados da nota" ok={etapasEdicao[0]?.ok ?? true}>
          {/* Etapa 12: origem opcional sem sair do modal */}
          <div className="grid sm:grid-cols-3 gap-3 pb-1">
            <label className={rotuloClasse}>Cliente cadastrado
              <select className={inputClasse} defaultValue="" onChange={(e) => {
                const cliente = origens.clientes.find((c: any) => c.id === e.target.value);
                if (cliente) preencherDestinatario(cliente);
                e.target.value = '';
              }}>
                <option value="">Preencher à mão…</option>
                {origens.clientes.map((c: any) => (
                  <option key={c.id} value={c.id}>{c.nome}{c.documento ? ` · ${c.documento}` : ''}</option>
                ))}
              </select>
            </label>
            <label className={rotuloClasse}>Carregar de orçamento aprovado
              <select className={inputClasse} defaultValue="" onChange={(e) => {
                const orc = origens.orcamentos.find((o: any) => o.id === e.target.value);
                if (orc) preencherDaOrigem(orc, 'orcamento');
                e.target.value = '';
              }}>
                <option value="">Nenhum…</option>
                {origens.orcamentos.map((o: any) => (
                  <option key={o.id} value={o.id}>{o.numero || o.id} · {o.cliente?.nome || ''} · {reais(o.totalCentavos)}</option>
                ))}
              </select>
            </label>
            <label className={rotuloClasse}>Carregar de pedido pago
              <select className={inputClasse} defaultValue="" onChange={(e) => {
                const ped = origens.pedidos.find((x: any) => x.id === e.target.value);
                if (ped) preencherDaOrigem(ped, 'pedido');
                e.target.value = '';
              }}>
                <option value="">Nenhum…</option>
                {origens.pedidos.map((x: any) => (
                  <option key={x.id} value={x.id}>{x.numero || x.id} · {x.comprador?.nome || ''} · {reais(x.totalCentavos)}</option>
                ))}
              </select>
            </label>
          </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <label className={rotuloClasse}>Natureza
                    <select className={inputClasse} value={formEdicao.naturezaTipo} onChange={(e) => setFormEdicao({ ...formEdicao, naturezaTipo: e.target.value })}>
                      <option value="VENDA_USUARIO_FINAL">Venda — usuário final</option>
                      <option value="VENDA_CONTRIBUINTE">Venda — contribuinte do ICMS</option>
                    </select>
                  </label>
                  <div className={rotuloClasse}>
                    Ambiente e série
                    <p className="min-h-11 flex items-center gap-2 text-sm font-medium text-zinc-700">
                      {nota.ambiente === 'producao' ? 'Produção' : 'Homologação (teste)'} · série {nota.serie}
                    </p>
                  </div>
                </div>
              </SecaoEtapa>

              <SecaoEtapa id="nf-destinatario" titulo="Destinatário" ok={etapasEdicao[1]?.ok ?? true}>
                <div className="grid sm:grid-cols-2 gap-3">
                  <label className={rotuloClasse}>Nome do destinatário *
                    <input className={inputClasse} value={formEdicao.nome} onChange={(e) => setFormEdicao({ ...formEdicao, nome: e.target.value })} />
                  </label>
                  <label className={rotuloClasse}>CPF/CNPJ *
                    <input className={inputClasse} value={formEdicao.documento} onChange={(e) => setFormEdicao({ ...formEdicao, documento: e.target.value })} />
                  </label>
                  <label className={rotuloClasse}>Inscrição estadual (ou ISENTO)
                    <input className={inputClasse} value={formEdicao.inscricaoEstadual} onChange={(e) => setFormEdicao({ ...formEdicao, inscricaoEstadual: e.target.value })} />
                  </label>
                  <label className={rotuloClasse}>E-mail
                    <input className={inputClasse} value={formEdicao.email} onChange={(e) => setFormEdicao({ ...formEdicao, email: e.target.value })} />
                  </label>
                  <label className={rotuloClasse}>Telefone/WhatsApp
                    <input className={inputClasse} value={formEdicao.telefone} onChange={(e) => setFormEdicao({ ...formEdicao, telefone: e.target.value })} />
                  </label>
                  <label className={rotuloClasse}>Logradouro *
                    <input className={inputClasse} value={formEdicao.logradouro} onChange={(e) => setFormEdicao({ ...formEdicao, logradouro: e.target.value })} />
                  </label>
                  <label className={rotuloClasse}>Número *
                    <input className={inputClasse} value={formEdicao.numero} onChange={(e) => setFormEdicao({ ...formEdicao, numero: e.target.value })} />
                  </label>
                  <label className={rotuloClasse}>Complemento
                    <input className={inputClasse} value={formEdicao.complemento} onChange={(e) => setFormEdicao({ ...formEdicao, complemento: e.target.value })} />
                  </label>
                  <label className={rotuloClasse}>Bairro *
                    <input className={inputClasse} value={formEdicao.bairro} onChange={(e) => setFormEdicao({ ...formEdicao, bairro: e.target.value })} />
                  </label>
                  <label className={rotuloClasse}>Cidade *
                    <input className={inputClasse} value={formEdicao.cidade} onChange={(e) => setFormEdicao({ ...formEdicao, cidade: e.target.value })} />
                  </label>
                  <label className={rotuloClasse}>UF *
                    <input className={inputClasse} maxLength={2} value={formEdicao.uf} onChange={(e) => setFormEdicao({ ...formEdicao, uf: e.target.value.toUpperCase() })} />
                  </label>
                  <label className={rotuloClasse}>CEP *
                    <input className={inputClasse} value={formEdicao.cep} onChange={(e) => setFormEdicao({ ...formEdicao, cep: e.target.value })} />
                  </label>
                  <label className={rotuloClasse}>Código IBGE do município
                    <input className={inputClasse} value={formEdicao.codigoIbge} onChange={(e) => setFormEdicao({ ...formEdicao, codigoIbge: e.target.value })} />
                  </label>
                </div>
              </SecaoEtapa>

              <SecaoEtapa id="nf-itens" titulo="Itens da NF-e" ok={etapasEdicao[2]?.ok ?? true}>
                {formEdicao.itens.length === 0 && (
                  <p className="text-sm text-zinc-500 border border-dashed border-zinc-300 rounded-2xl px-4 py-5 text-center">
                    Nenhum item na nota. Toque em “Selecionar produtos” para escolher do catálogo.
                  </p>
                )}
                <div className="space-y-2">
                  {formEdicao.itens.map((item: any, indice: number) => (
                    <div key={indice} className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-3 shadow-sm">
                      <div className="flex gap-2 items-start">
                        <label className={`${rotuloClasse} flex-1 normal-case tracking-normal text-xs font-bold text-zinc-600`}>Descrição *
                          <input className={inputClasse} value={item.descricao} onChange={(e) => {
                            const itens = [...formEdicao.itens];
                            itens[indice] = { ...itens[indice], descricao: e.target.value };
                            setFormEdicao({ ...formEdicao, itens });
                          }} />
                        </label>
                        <button
                          type="button"
                          aria-label="Remover item da nota"
                          onClick={() => setFormEdicao({
                            ...formEdicao,
                            itens: formEdicao.itens.filter((_: any, i: number) => i !== indice),
                          })}
                          className="min-h-11 min-w-11 mt-5 flex items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 transition-all"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-3">
                        <label className={rotuloClasse}>CFOP *
                          <input className={inputClasse} maxLength={4} value={item.cfop} onChange={(e) => {
                            const itens = [...formEdicao.itens];
                            itens[indice] = { ...itens[indice], cfop: e.target.value };
                            setFormEdicao({ ...formEdicao, itens });
                          }} />
                        </label>
                        <label className={rotuloClasse}>Quantidade *
                          <input className={inputClasse} inputMode="decimal" value={item.quantidade} onChange={(e) => {
                            const itens = [...formEdicao.itens];
                            itens[indice] = { ...itens[indice], quantidade: e.target.value };
                            setFormEdicao({ ...formEdicao, itens });
                          }} />
                        </label>
                        <label className={rotuloClasse}>Preço unitário (R$) *
                          <input className={inputClasse} inputMode="decimal" value={item.preco} onChange={(e) => {
                            const itens = [...formEdicao.itens];
                            itens[indice] = { ...itens[indice], preco: e.target.value };
                            setFormEdicao({ ...formEdicao, itens });
                          }} />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setSelecaoAberta(true)} className={botaoPrimario}>
                    <ListPlus className="w-4 h-4" /> Selecionar produtos
                  </button>
                  <button type="button" onClick={adicionarItemLivreNota} className={botaoSecundario}>
                    <Plus className="w-4 h-4" /> Item livre
                  </button>
                </div>
              </SecaoEtapa>

              <SecaoEtapa id="nf-totais" titulo="Totais e frete" ok={etapasEdicao[3]?.ok ?? true}>
                <div className="grid sm:grid-cols-2 gap-3">
                  <label className={rotuloClasse}>Desconto total (R$)
                    <input className={inputClasse} inputMode="decimal" value={formEdicao.desconto} onChange={(e) => setFormEdicao({ ...formEdicao, desconto: e.target.value })} />
                  </label>
                  <label className={rotuloClasse}>Frete (R$)
                    <input className={inputClasse} inputMode="decimal" value={formEdicao.frete} onChange={(e) => setFormEdicao({ ...formEdicao, frete: e.target.value })} />
                  </label>
                </div>
                <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4 text-sm font-medium text-zinc-700 space-y-1.5">
                  <p>Total produtos: <strong>{reais(totaisEdicao.subtotal)}</strong></p>
                  <p>Total NF-e: <strong className="text-emerald-800">{reais(totaisEdicao.total)}</strong></p>
                </div>
              </SecaoEtapa>

              <SecaoEtapa id="nf-adicionais" titulo="Informações adicionais" ok>
                <label className={rotuloClasse}>Texto que sai na nota (opcional)
                  <textarea
                    className={inputClasse}
                    rows={3}
                    maxLength={500}
                    value={formEdicao.informacoesAdicionais}
                    onChange={(e) => setFormEdicao({ ...formEdicao, informacoesAdicionais: e.target.value })}
                    placeholder="Ex.: Entrega combinada no WhatsApp; pedido do cliente..."
                  />
                </label>
              </SecaoEtapa>
            </div>

            {/* Menu de etapas (padrão SG): gaveta
                no celular, coluna fixa no desktop */}
            <PainelEtapas
              aberto={menuEdicaoAberto}
              aoFechar={() => setMenuEdicaoAberto(false)}
              etapas={etapasEdicao}
              ativa={etapaAtiva}
              aoIr={irParaEtapa}
            />
          </div>

          {/* Barra inferior fixa de ações (padrão SG) */}
          <div className="sticky bottom-0 -mx-4 -mb-4 mt-4 px-4 py-3 bg-white/95 backdrop-blur border-t border-zinc-200 rounded-b-2xl flex flex-wrap items-center gap-2">
            <p className="text-xs font-bold text-zinc-500 flex-1 min-w-36">
              Total NF-e: <strong className="text-emerald-800">{reais(totaisEdicao.total)}</strong>
            </p>
            <button type="button" onClick={() => (notaNovaId === nota.id ? fecharCadastro() : (setPainelAcao(null), setFormEdicao(null)))} className={botaoSecundario}>
              {notaNovaId === nota.id ? 'Fechar' : 'Voltar'}
            </button>
            <button type="button" onClick={() => salvarFormulario(nota, null)} disabled={acaoEmCurso !== null} className={botaoSecundario}>
              {acaoEmCurso === `salvar-edicao-${nota.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Pencil className="w-4 h-4" />}
              Salvar rascunho
            </button>
            <button type="button" onClick={() => salvarFormulario(nota, 'testar')} disabled={acaoEmCurso !== null} className={botaoSecundario}>
              Testar
            </button>
            <button type="button" onClick={() => salvarFormulario(nota, 'transmitir')} disabled={acaoEmCurso !== null} className={botaoPrimario}>
              {acaoEmCurso === `transmitir-${nota.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Transmitir
            </button>
          </div>
        </div>
  );

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0">
          <h1 className={`${tituloPaginaClasse} flex items-center gap-2.5`}>
            <FileText className="w-6 h-6 text-emerald-800 shrink-0" /> Notas Fiscais
          </h1>
          <p className="text-xs text-zinc-500 font-medium mt-0.5">
            Emissão de NF-e do pátio · testar antes de transmitir
          </p>
        </div>
        <SeloAmbiente ambiente={ambiente} />
        <span className="text-xs font-bold text-zinc-500">Série {serie || '—'}</span>
      </div>

      {/* Topo modelo SG: Relatórios, Ações, Importar
          Documentos e Cadastrar NF-e em destaque. */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-expanded={painelTopo === 'relatorios'}
          onClick={() => {
            setAba('notas');
            setPainelTopo((v) => (v === 'relatorios' ? null : 'relatorios'));
          }}
          className={botaoSecundario}
        >
          <BarChart3 className="w-4 h-4" /> Relatórios
          <ChevronDown className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-expanded={painelTopo === 'acoes'}
          onClick={() => {
            setAba('notas');
            setPainelTopo((v) => (v === 'acoes' ? null : 'acoes'));
          }}
          className={botaoSecundario}
        >
          <ListChecks className="w-4 h-4" /> Ações
          <ChevronDown className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-expanded={painelTopo === 'importar'}
          onClick={() => {
            setAba('notas');
            setPainelTopo((v) => (v === 'importar' ? null : 'importar'));
          }}
          className={botaoSecundario}
        >
          <FileUp className="w-4 h-4" /> Importar Documentos
          <ChevronDown className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => void criarNovaNota()}
          disabled={acaoEmCurso !== null}
          className="min-h-11 inline-flex items-center gap-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-black uppercase tracking-wider px-4 rounded-xl transition-all shadow-sm sm:ml-auto"
        >
          <Plus className="w-4 h-4" /> Cadastrar NF-e
        </button>
      </div>

      {/* Abas (modelo SG): Notas e Configuração fiscal numa área só */}
      <div className="flex gap-1 bg-white border border-zinc-200 rounded-2xl p-1.5 shadow-sm" role="tablist" aria-label="Notas Fiscais">
        {(
          [
            { id: 'notas', rotulo: 'Notas' },
            { id: 'configuracao', rotulo: 'Configuração fiscal' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={aba === item.id}
            onClick={() => setAba(item.id)}
            className={`min-h-11 flex-1 px-4 rounded-xl text-sm font-black transition-all ${
              aba === item.id
                ? 'bg-emerald-800 text-white shadow-sm'
                : 'text-zinc-600 hover:bg-emerald-50 hover:text-emerald-900'
            }`}
          >
            {item.rotulo}
          </button>
        ))}
      </div>

      {aba === 'configuracao' ? (
        <ConfiguracaoFiscal />
      ) : (
        <>

          {painelTopo === 'relatorios' && (
            <section className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm space-y-4">
              <h2 className={tituloSecaoClasse}>Relatórios</h2>
              <p className="text-sm text-zinc-600 font-medium">
                Relatório rápido do filtro atual ({rotuloPeriodo()}
                {filtroStatus
                  ? `, status ${STATUS_ROTULO[filtroStatus]?.texto || filtroStatus}`
                  : ', todos os status'}
                ): <strong>{resumoFiltrado.quantidade} nota(s)</strong>, soma de{' '}
                <strong>{reais(resumoFiltrado.somaCentavos)}</strong>, autorizadas{' '}
                <strong>{reais(resumoFiltrado.autorizadasCentavos)}</strong>.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] font-black uppercase tracking-wider text-zinc-500 border-b border-zinc-200">
                      <th className="py-2.5 pr-3">Status</th>
                      <th className="py-2.5 pr-3 text-right">Notas</th>
                      <th className="py-2.5 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.porStatus.map((linha) => (
                      <tr key={linha.status} className="border-b border-zinc-100">
                        <td className="py-2.5 pr-3 font-medium text-zinc-800">{linha.rotulo}</td>
                        <td className="py-2.5 pr-3 text-right">{linha.quantidade}</td>
                        <td className="py-2.5 text-right font-medium text-zinc-800">
                          {reais(linha.valorCentavos)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={exportarCsv} className={botaoPrimario}>
                  <Download className="w-4 h-4" /> Exportar CSV do filtro
                </button>
                <button type="button" onClick={imprimirResumo} className={botaoSecundario}>
                  <Printer className="w-4 h-4" /> Imprimir resumo
                </button>
              </div>
            </section>
          )}

          {painelTopo === 'acoes' && (
            <section className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm space-y-4">
              <h2 className={tituloSecaoClasse}>Ações</h2>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={carregar} className={botaoSecundario}>
                  <RefreshCw className="w-4 h-4" /> Atualizar lista
                </button>
                <button
                  type="button"
                  onClick={consultarTransmitindo}
                  disabled={acaoEmCurso !== null}
                  className={botaoSecundario}
                >
                  {acaoEmCurso === 'consultar-lote' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  Consultar notas transmitindo (
                  {notas.filter((n) => n.status === 'transmitindo').length})
                </button>
                <button type="button" onClick={limparFiltros} disabled={!temFiltro} className={botaoSecundario}>
                  <X className="w-4 h-4" /> Limpar filtros
                </button>
              </div>
              <div className="space-y-2">
                <p className="text-[11px] font-black uppercase tracking-wider text-zinc-500">
                  XML e DANFE das autorizadas
                </p>
                {notas.filter((n) => n.status === 'autorizada').length === 0 ? (
                  <p className="text-sm text-zinc-500">
                    Nenhuma nota autorizada ainda — quando autorizar, os links de XML e
                    DANFE aparecem aqui e no detalhe da nota.
                  </p>
                ) : (
                  <ul className="divide-y divide-zinc-100">
                    {notas
                      .filter((n) => n.status === 'autorizada')
                      .map((nota) => (
                        <li key={nota.id} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                          <span className="font-medium text-zinc-800">
                            {nota.numero ? `NF-e ${nota.numero}` : 'NF-e'} ·{' '}
                            {nota.destinatario?.nome} · {reais(nota.totalCentavos)}
                          </span>
                          <span className="ml-auto flex gap-2">
                            {nota.linkXml && (
                              <a href={nota.linkXml} target="_blank" rel="noopener noreferrer" className={botaoSecundario}>
                                <Download className="w-4 h-4" /> XML
                              </a>
                            )}
                            {nota.linkDanfe && (
                              <a href={nota.linkDanfe} target="_blank" rel="noopener noreferrer" className={botaoSecundario}>
                                <Printer className="w-4 h-4" /> DANFE
                              </a>
                            )}
                            {!nota.linkXml && !nota.linkDanfe && (
                              <span className="text-xs text-zinc-400 self-center">
                                links ainda não devolvidos — use Consultar status na nota
                              </span>
                            )}
                          </span>
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            </section>
          )}

          {painelTopo === 'importar' && (
            <section className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm space-y-4">
              <h2 className={tituloSecaoClasse}>Importar Documentos</h2>
              <p className="text-sm text-zinc-600 font-medium">
                Selecione o <strong>XML de uma NF-e</strong> para conferir os dados na
                tela (número, chave, emitente, destinatário e valor). A leitura é só
                visual, feita no seu navegador: <strong>nada é gravado</strong> no
                painel. Registrar nota recebida/importada como documento do sistema é
                uma etapa futura, com backend próprio.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label className={`${botaoPrimario} cursor-pointer`}>
                  <FileUp className="w-4 h-4" /> Selecionar XML
                  <input
                    type="file"
                    accept=".xml,text/xml,application/xml"
                    className="hidden"
                    onChange={(e) => {
                      const arquivo = e.target.files?.[0];
                      if (arquivo) lerXmlImportado(arquivo);
                      e.target.value = '';
                    }}
                  />
                </label>
                {xmlImportado && (
                  <button
                    type="button"
                    onClick={() => setXmlImportado(null)}
                    className={botaoSecundario}
                  >
                    <X className="w-4 h-4" /> Limpar leitura
                  </button>
                )}
              </div>
              {erroImportacao && (
                <p className="text-sm text-red-800 bg-red-50/70 border border-red-100 rounded-2xl px-4 py-3">
                  {erroImportacao}
                </p>
              )}
              {xmlImportado && (
                <div className="bg-zinc-50 border border-zinc-100 rounded-2xl px-4 py-3.5 space-y-1.5 text-sm text-zinc-700">
                  <p className="font-serif text-base font-black text-emerald-950">
                    NF-e {xmlImportado.numero || '—'} · série {xmlImportado.serie || '—'} ·{' '}
                    {reais(xmlImportado.valorCentavos)}
                  </p>
                  <p>
                    <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">Arquivo&nbsp;&nbsp;</span>
                    {xmlImportado.arquivo}
                  </p>
                  {xmlImportado.chave && (
                    <p className="break-all">
                      <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">Chave&nbsp;&nbsp;</span>
                      {xmlImportado.chave}
                    </p>
                  )}
                  <p>
                    <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">Emitente&nbsp;&nbsp;</span>
                    {xmlImportado.emitente || '—'}
                    {xmlImportado.documentoEmitente ? ` · ${xmlImportado.documentoEmitente}` : ''}
                  </p>
                  <p>
                    <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">Destinatário&nbsp;&nbsp;</span>
                    {xmlImportado.destinatario || '—'}
                  </p>
                  {xmlImportado.emissao && (
                    <p>
                      <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">Emissão&nbsp;&nbsp;</span>
                      {dataHora(xmlImportado.emissao) || xmlImportado.emissao}
                    </p>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Dashboard rápido (modelo SG) */}
          <section aria-label="Resumo das notas" className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <h2 className={tituloSecaoClasse}>Resumo</h2>
              <span className="text-sm text-zinc-600">
                Autorizado no mês:{' '}
                <strong className="font-serif text-base text-emerald-900">
                  {reais(dashboard.autorizadoMesCentavos)}
                </strong>
              </span>
              <SeloAmbiente ambiente={ambiente} discreto />
              <span className="text-xs font-bold text-zinc-500">Série {serie || '—'}</span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
              {dashboard.porStatus.map((linha) => (
                <button
                  key={linha.status}
                  type="button"
                  title={`Filtrar por ${linha.rotulo}`}
                  onClick={() =>
                    setFiltroStatus((v) => (v === linha.status ? '' : linha.status))
                  }
                  className={`text-left bg-white border rounded-2xl p-3.5 shadow-sm transition-all hover:border-emerald-200 hover:bg-emerald-50/50 ${
                    filtroStatus === linha.status
                      ? 'border-emerald-700 ring-2 ring-emerald-100'
                      : 'border-zinc-200'
                  }`}
                >
                  <span className="block text-[11px] font-black uppercase tracking-wider text-zinc-500">
                    {linha.rotulo}
                  </span>
                  <span className="block font-serif text-2xl font-black text-emerald-950 mt-1">
                    {linha.quantidade}
                  </span>
                  <span className="block text-xs font-bold text-zinc-500 mt-0.5">
                    {reais(linha.valorCentavos)}
                  </span>
                </button>
              ))}
            </div>
          </section>


      {!notaasConfigurada && (
        <div className="flex gap-2.5 bg-white border border-zinc-200 text-zinc-700 text-sm font-medium rounded-2xl px-4 py-3.5 shadow-sm">
          <AlertTriangle className="w-5 h-5 flex-shrink-0 text-amber-600" />
          <span>
            A chave da Notaas ainda não está no servidor: o botão <strong>Testar</strong> funciona,
            mas <strong>Transmitir</strong> fica bloqueado até criar a conta grátis, cadastrar o CNPJ
            com o certificado A1 e colocar a chave em <code>NOTAAS_API_KEY</code> no Render.
          </span>
        </div>
      )}

      {aviso && (
        <div className="flex gap-2 bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-medium rounded-2xl px-4 py-3">
          <CheckCircle className="w-5 h-5 flex-shrink-0" />
          <span className="flex-1">{aviso}</span>
          <button type="button" aria-label="Fechar aviso" onClick={() => setAviso(null)} className="min-h-11 min-w-11 inline-flex items-center justify-center">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {conferencia && (
        <section className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <BotaoHamburguerEtapas
              aberto={menuConfAberto}
              aoAlternar={() => setMenuConfAberto((v) => !v)}
            />
            <h2 className={tituloSecaoClasse}>
              Conferência — pedido {conferencia.pedido.numero || conferencia.pedido.id}
            </h2>
            <SeloAmbiente ambiente={conferencia.nota.ambiente} />
            <span className="text-xs font-bold text-zinc-500">Série {conferencia.nota.serie}</span>
            {/* Indicadores no topo (padrão SG) */}
            <span className="text-xs font-bold text-zinc-500">
              Qtd. itens: <strong className="text-zinc-900">{conferencia.nota.itens.length}</strong>
            </span>
            <span className="text-xs font-bold text-zinc-500">
              Total NF-e: <strong className="text-emerald-800">{reais(conferencia.nota.totalCentavos)}</strong>
            </span>
          </div>

          <div
            className={`grid gap-4 ${menuConfAberto ? 'lg:grid-cols-[1fr_210px]' : ''}`}
          >
            <div className="space-y-8 min-w-0">
              <SecaoEtapa id="conf-dados" titulo="Dados da nota" ok={etapasConferencia[0]?.ok ?? true}>
                <p className="text-sm text-zinc-700">
                  Natureza:{' '}
                  <strong>
                    {conferencia.nota.naturezaTipo === 'VENDA_CONTRIBUINTE'
                      ? 'Venda — contribuinte do ICMS'
                      : 'Venda — usuário final'}
                  </strong>{' '}
                  · Ambiente:{' '}
                  {conferencia.nota.ambiente === 'producao' ? 'Produção' : 'Homologação (teste)'}{' '}
                  · Série {conferencia.nota.serie}
                </p>
              </SecaoEtapa>

              <SecaoEtapa id="conf-destinatario" titulo="Destinatário" ok={etapasConferencia[1]?.ok ?? true}>
          <div className="text-sm text-zinc-700 space-y-1">
            <p>
              <strong>Destinatário:</strong> {conferencia.nota.destinatario.nome} ·{' '}
              {conferencia.nota.destinatario.documento} ·{' '}
              {conferencia.nota.naturezaTipo === 'VENDA_CONTRIBUINTE' ? 'Contribuinte do ICMS' : 'Usuário final'}
            </p>
            <p>
              {conferencia.nota.destinatario.endereco.logradouro},{' '}
              {conferencia.nota.destinatario.endereco.numero} —{' '}
              {conferencia.nota.destinatario.endereco.bairro},{' '}
              {conferencia.nota.destinatario.endereco.cidade}/
              {conferencia.nota.destinatario.endereco.uf} · CEP{' '}
              {conferencia.nota.destinatario.endereco.cep}
            </p>
          </div>
              </SecaoEtapa>

              <SecaoEtapa id="conf-itens" titulo="Itens da NF-e" ok={etapasConferencia[2]?.ok ?? true}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-black uppercase tracking-wider text-zinc-500 border-b border-zinc-200">
                  <th className="py-2.5 pr-3">Item</th>
                  <th className="py-2.5 pr-3">NCM</th>
                  <th className="py-2.5 pr-3">CFOP</th>
                  <th className="py-2.5 pr-3">CSOSN</th>
                  <th className="py-2 pr-2 text-right">Qtd</th>
                  <th className="py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {conferencia.nota.itens.map((item, i) => (
                  <tr key={i} className="border-b border-zinc-100">
                    <td className="py-3 pr-3 font-medium text-zinc-800">{item.descricao}</td>
                    <td className="py-3 pr-3 text-zinc-600">{item.ncm}</td>
                    <td className="py-3 pr-3 text-zinc-600">{item.cfop}</td>
                    <td className="py-3 pr-3 text-zinc-600">{item.csosn}</td>
                    <td className="py-2 pr-2 text-right">{item.quantidade} {item.unidade}</td>
                    <td className="py-3 text-right font-medium text-zinc-800">{reais(item.subtotalCentavos - item.descontoCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

              </SecaoEtapa>

              <SecaoEtapa id="conf-totais" titulo="Totais e frete" ok={etapasConferencia[3]?.ok ?? true}>
          <p className="text-sm text-zinc-700">
            Subtotal {reais(conferencia.nota.subtotalCentavos)}
            {conferencia.nota.descontoCentavos > 0 && <> · Desconto {reais(conferencia.nota.descontoCentavos)}</>}
            {conferencia.nota.freteCentavos > 0 && <> · Frete {reais(conferencia.nota.freteCentavos)}</>}
            {' · '}<strong>Total {reais(conferencia.nota.totalCentavos)}</strong>
          </p>

          {conferencia.teste.erros.length > 0 && (
            <div className="bg-red-50/70 border border-red-100 rounded-2xl px-4 py-3.5 space-y-1.5">
              <p className="font-serif text-base font-black text-red-900 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4" /> Erros — corrija antes de transmitir
              </p>
              {conferencia.teste.erros.map((erro, i) => (
                <p key={i} className="text-sm text-red-800">• {erro}</p>
              ))}
            </div>
          )}
          {conferencia.teste.avisos.length > 0 && (
            <div className="bg-zinc-50 border border-zinc-200 rounded-2xl px-4 py-3.5 space-y-1.5">
              <p className="font-serif text-base font-black text-emerald-950 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> Avisos — confira
              </p>
              {conferencia.teste.avisos.map((avisoItem, i) => (
                <p key={i} className="text-sm text-zinc-600">• {avisoItem}</p>
              ))}
            </div>
          )}
          {conferencia.teste.erros.length === 0 && (
            <p className="text-sm font-bold text-emerald-800 flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4" /> Teste aprovado: a nota pode ser transmitida.
            </p>
          )}
          {jaAutorizada && (
            <p className="text-sm font-bold text-emerald-800">
              Este pedido já tem NF-e autorizada neste ambiente — não emita de novo.
            </p>
          )}
          {transmitindo && !jaAutorizada && (
            <p className="text-sm font-medium text-zinc-600">
              Há uma transmissão em andamento para este pedido. Consulte o status na lista abaixo antes de tentar de novo.
            </p>
          )}
              </SecaoEtapa>

              <SecaoEtapa id="conf-adicionais" titulo="Informações adicionais" ok>
                <p className="text-sm text-zinc-500">
                  Nenhuma informação adicional nesta nota. Para adicionar, salve o
                  rascunho com o botão Testar e edite a nota na lista abaixo.
                </p>
              </SecaoEtapa>
            </div>

            <PainelEtapas
              aberto={menuConfAberto}
              aoFechar={() => setMenuConfAberto(false)}
              etapas={etapasConferencia}
              ativa={etapaConfAtiva}
              aoIr={irParaEtapaConf}
            />
          </div>

          <div className="sticky bottom-0 -mx-4 sm:-mx-5 -mb-4 sm:-mb-5 px-4 sm:px-5 py-3 bg-white/95 backdrop-blur border-t border-zinc-200 rounded-b-2xl flex flex-wrap gap-2">
            <button type="button" onClick={testar} disabled={acaoEmCurso !== null} className={botaoSecundario}>
              {acaoEmCurso === 'testar' ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
              Testar
            </button>
            {!confirmandoEnvio ? (
              <button
                type="button"
                onClick={() => setConfirmandoEnvio(true)}
                disabled={acaoEmCurso !== null || conferencia.teste.erros.length > 0 || jaAutorizada || transmitindo || !conferencia.notaasConfigurada}
                className={botaoPrimario}
              >
                <Send className="w-4 h-4" /> Transmitir NF-e
              </button>
            ) : (
              <>
                <span className="text-sm font-bold text-zinc-800 self-center">
                  {conferencia.nota.ambiente === 'producao'
                    ? 'Transmitir em PRODUÇÃO? A nota vai valer fiscalmente.'
                    : 'Transmitir nota de teste em homologação?'}
                </span>
                <button type="button" onClick={transmitir} disabled={acaoEmCurso !== null} className={botaoPrimario}>
                  {acaoEmCurso === 'emitir' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Sim, transmitir
                </button>
                <button type="button" onClick={() => setConfirmandoEnvio(false)} className={botaoSecundario}>
                  Cancelar
                </button>
              </>
            )}
          </div>
        </section>
      )}

      <section className="space-y-4">
        {/* Filtro (modelo SG): busca, status e período, com
            relatório rápido do resultado logo abaixo. */}
        <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <label className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                className={`${inputClasse} pl-9`}
                placeholder="Buscar por pedido, cliente, documento, número ou chave"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </label>
            <select
              aria-label="Filtrar por status"
              className={`${inputClasse} sm:w-52`}
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value)}
            >
              <option value="">Todos os status</option>
              {Object.entries(STATUS_ROTULO).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>{rotulo.texto}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <label className="flex-1">
              <span className={rotuloClasse}>
                <CalendarDays className="w-3.5 h-3.5 inline -mt-0.5" /> Data inicial
              </span>
              <input
                type="date"
                className={inputClasse}
                value={dataInicial}
                max={dataFinal || undefined}
                onChange={(e) => setDataInicial(e.target.value)}
              />
            </label>
            <label className="flex-1">
              <span className={rotuloClasse}>
                <CalendarDays className="w-3.5 h-3.5 inline -mt-0.5" /> Data final
              </span>
              <input
                type="date"
                className={inputClasse}
                value={dataFinal}
                min={dataInicial || undefined}
                onChange={(e) => setDataFinal(e.target.value)}
              />
            </label>
            <button
              type="button"
              onClick={limparFiltros}
              disabled={!temFiltro}
              className={botaoSecundario}
            >
              <X className="w-4 h-4" /> Limpar filtros
            </button>
          </div>
          <p className="text-sm text-zinc-600 font-medium border-t border-zinc-100 pt-3">
            <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">
              Relatório rápido&nbsp;&nbsp;
            </span>
            <strong>{resumoFiltrado.quantidade} nota(s)</strong> em {rotuloPeriodo()} ·
            soma <strong>{reais(resumoFiltrado.somaCentavos)}</strong> · autorizadas{' '}
            <strong>{reais(resumoFiltrado.autorizadasCentavos)}</strong>
            {temFiltro && (
              <span className="text-zinc-400"> · filtro ativo sobre {notas.length} nota(s) carregada(s)</span>
            )}
          </p>
        </div>

        {carregando ? (
          <p className="bg-white border border-zinc-200 rounded-2xl shadow-sm text-sm text-zinc-500 flex items-center gap-2 py-10 justify-center">
            <Loader2 className="w-5 h-5 animate-spin" /> Carregando notas...
          </p>
        ) : erroLista ? (
          <div className="bg-red-50 border border-red-200 text-red-800 text-sm font-medium rounded-2xl px-4 py-3 flex items-center gap-2">
            <AlertCircle className="w-5 h-5" /> Não foi possível carregar as notas.
            <button type="button" onClick={carregar} className={`${botaoSecundario} ml-auto`}>Tentar de novo</button>
          </div>
        ) : notasFiltradas.length === 0 ? (
          <p className="bg-white border border-zinc-200 rounded-2xl shadow-sm text-sm text-zinc-500 py-10 px-4 text-center">
            {notas.length === 0
              ? 'Nenhuma nota ainda. Toque em “Cadastrar NF-e” e abra um pedido pago.'
              : 'Nenhuma nota neste filtro. Ajuste o período/status ou limpe os filtros.'}
          </p>
        ) : (
          notasFiltradas.map((nota) => {
            const rotulo = STATUS_ROTULO[nota.status] || { texto: nota.status, classe: 'bg-zinc-100 text-zinc-700' };
            const expandida = aberta === nota.id;
            return (
              <article key={nota.id} className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm space-y-4">
                <button
                  type="button"
                  onClick={() => setAberta(expandida ? null : nota.id)}
                  className="w-full min-h-11 text-left flex flex-wrap items-start gap-x-4 gap-y-2"
                >
                  <span className="min-w-0 flex-1 space-y-1.5">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-serif text-lg font-black text-emerald-950">
                        {nota.numero ? `NF-e ${nota.numero} · série ${nota.serie}` : 'NF-e sem número'}
                      </span>
                      <span className={`text-[11px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full ${rotulo.classe}`}>
                        {rotulo.texto}
                      </span>
                      <SeloAmbiente ambiente={nota.ambiente} discreto />
                    </span>
                    <span className="block text-sm text-zinc-600 truncate">
                      {nota.destinatario?.nome}
                      <span className="text-zinc-400"> · pedido {nota.pedidoNumero || nota.pedidoId}</span>
                    </span>
                  </span>
                  <span className="text-right shrink-0 space-y-0.5">
                    <span className="block font-serif text-lg font-black text-emerald-950">
                      {reais(nota.totalCentavos)}
                    </span>
                    <span className="block text-xs text-zinc-400">{dataHora(nota.criadoEm)}</span>
                  </span>
                </button>

                {nota.motivoSefaz && nota.status !== 'autorizada' && (
                  <p className="text-sm text-red-800 bg-red-50/70 border border-red-100 rounded-2xl px-4 py-3">{nota.motivoSefaz}</p>
                )}

                {expandida && (
                  <div className="space-y-4 text-sm text-zinc-700 border-t border-zinc-100 pt-4">
                    {(nota.chaveAcesso || nota.protocolo) && (
                      <div className="bg-zinc-50 border border-zinc-100 rounded-2xl px-4 py-3 space-y-1.5">
                        {nota.chaveAcesso && (
                          <p className="break-all">
                            <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">Chave&nbsp;&nbsp;</span>
                            {nota.chaveAcesso}
                          </p>
                        )}
                        {nota.protocolo && (
                          <p>
                            <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">Protocolo&nbsp;&nbsp;</span>
                            {nota.protocolo}
                          </p>
                        )}
                      </div>
                    )}
                    <ul className="divide-y divide-zinc-100">
                      {nota.itens?.map((item, i) => (
                        <li key={i} className="py-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                          <span className="font-medium text-zinc-800">
                            {item.quantidade} {item.unidade} · {item.descricao}
                          </span>
                          <span className="text-xs text-zinc-400">
                            NCM {item.ncm} · CFOP {item.cfop} · CSOSN {item.csosn}
                          </span>
                          <span className="ml-auto font-medium text-zinc-800">
                            {reais(item.subtotalCentavos - item.descontoCentavos)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {nota.editadoManualmente && (
                      <p className="text-xs font-medium text-zinc-600 bg-zinc-50 border border-zinc-200 rounded-2xl px-4 py-3">
                        Nota editada manualmente — valores podem diferir do pedido original.
                      </p>
                    )}
                    {nota.teste && nota.teste.erros.length > 0 && nota.status !== 'autorizada' && (
                      <div className="bg-red-50/70 border border-red-100 rounded-2xl px-4 py-3.5 space-y-1.5">
                        <p className="font-serif text-base font-black text-red-900">Erros do teste — corrija antes de transmitir</p>
                        {nota.teste.erros.map((erro, i) => (
                          <p key={i} className="text-sm text-red-800">• {erro}</p>
                        ))}
                      </div>
                    )}
                    {nota.teste && nota.teste.erros.length === 0 && nota.teste.avisos.length > 0 && nota.status !== 'autorizada' && (
                      <div className="bg-zinc-50 border border-zinc-200 rounded-2xl px-4 py-3.5 space-y-1.5">
                        <p className="font-serif text-base font-black text-emerald-950">Avisos do teste — confira</p>
                        {nota.teste.avisos.map((avisoItem, i) => (
                          <p key={i} className="text-sm text-zinc-600">• {avisoItem}</p>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {['rascunho', 'testada', 'rejeitada'].includes(nota.status) && (
                        <>
                          <button type="button" onClick={() => acaoNota(nota, 'testar')} disabled={acaoEmCurso !== null} className={botaoSecundario}>
                            {acaoEmCurso === `testar-${nota.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                            Testar
                          </button>
                          <button
                            type="button"
                            onClick={() => setPainelAcao({ notaId: nota.id, tipo: 'transmitir' })}
                            disabled={acaoEmCurso !== null || !notaasConfigurada}
                            className={botaoPrimario}
                          >
                            <Send className="w-4 h-4" /> Transmitir
                          </button>
                          <button type="button" onClick={() => abrirEdicao(nota)} disabled={acaoEmCurso !== null} className={botaoSecundario}>
                            <Pencil className="w-4 h-4" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => setPainelAcao({ notaId: nota.id, tipo: 'excluir' })}
                            disabled={acaoEmCurso !== null}
                            className={botaoDiscreto}
                          >
                            <Trash2 className="w-4 h-4" /> Excluir
                          </button>
                        </>
                      )}
                      {nota.status === 'autorizada' && nota.linkDanfe && (
                        <a href={nota.linkDanfe} target="_blank" rel="noopener noreferrer" className={botaoPrimario}>
                          <Printer className="w-4 h-4" /> Imprimir DANFE
                        </a>
                      )}
                      {nota.status === 'autorizada' && nota.linkXml && (
                        <a href={nota.linkXml} target="_blank" rel="noopener noreferrer" className={botaoSecundario}>
                          <Download className="w-4 h-4" /> Baixar XML
                        </a>
                      )}
                      {nota.status !== 'rascunho' && nota.status !== 'testada' && (
                        <button type="button" onClick={() => acaoNota(nota, 'consultar')} disabled={acaoEmCurso !== null} className={botaoSecundario}>
                          {acaoEmCurso === `consultar-${nota.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                          Consultar status
                        </button>
                      )}
                      {nota.status === 'autorizada' && (
                        <>
                          <button type="button" onClick={() => acaoNota(nota, 'email')} disabled={acaoEmCurso !== null} className={botaoSecundario}>
                            <Mail className="w-4 h-4" /> Enviar por e-mail
                          </button>
                          <button type="button" onClick={() => acaoNota(nota, 'whatsapp')} disabled={acaoEmCurso !== null} className={botaoSecundario}>
                            <MessageCircle className="w-4 h-4" /> Enviar no WhatsApp
                          </button>
                          <button type="button" onClick={() => setPainelAcao({ notaId: nota.id, tipo: 'correcao' })} className={botaoSecundario}>
                            Carta de correção
                          </button>
                          <button type="button" onClick={() => setPainelAcao({ notaId: nota.id, tipo: 'cancelar' })} className={botaoDiscreto}>
                            Cancelar NF-e
                          </button>
                        </>
                      )}
                    </div>

                    {painelAcao?.notaId === nota.id && painelAcao.tipo === 'transmitir' && (
                      <div className={`border rounded-2xl p-4 space-y-2 ${nota.ambiente === 'producao' ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'}`}>
                        <p className="text-sm font-black text-zinc-900">
                          {nota.ambiente === 'producao'
                            ? 'Transmitir em PRODUÇÃO? A nota vai valer fiscalmente.'
                            : 'Transmitir nota de teste em homologação? Ela não vale fiscalmente.'}
                        </p>
                        <p className="text-sm text-zinc-700">
                          Série {nota.serie} · {nota.destinatario?.nome} · {reais(nota.totalCentavos)}. A nota passa pelo teste antes de ir para a SEFAZ; se tiver erro, nada é transmitido.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => acaoNota(nota, 'transmitir')} disabled={acaoEmCurso !== null} className={botaoPrimario}>
                            {acaoEmCurso === `transmitir-${nota.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                            Sim, transmitir
                          </button>
                          <button type="button" onClick={() => setPainelAcao(null)} className={botaoSecundario}>Voltar</button>
                        </div>
                      </div>
                    )}
                    {painelAcao?.notaId === nota.id && painelAcao.tipo === 'excluir' && (
                      <div className="bg-white border border-red-200 rounded-2xl p-5 space-y-3">
                        <p className="font-serif text-base font-black text-red-900">Excluir este rascunho?</p>
                        <p className="text-sm text-zinc-600">
                          Só exclui nota nunca transmitida. O pedido continua existindo e uma nova nota pode ser montada depois pelo botão Emitir NF-e do pedido.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => acaoNota(nota, 'excluir')} disabled={acaoEmCurso !== null} className="min-h-11 inline-flex items-center justify-center gap-1.5 bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider px-4 rounded-xl">
                            {acaoEmCurso === `excluir-${nota.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                            Sim, excluir
                          </button>
                          <button type="button" onClick={() => setPainelAcao(null)} className={botaoSecundario}>Voltar</button>
                        </div>
                      </div>
                    )}
                    {painelAcao?.notaId === nota.id && painelAcao.tipo === 'editar' && formEdicao && notaNovaId !== nota.id && formularioNota(nota)}

                    {painelAcao?.notaId === nota.id && painelAcao.tipo === 'cancelar' && (
                      <div className="bg-white border border-red-200 rounded-2xl p-5 space-y-3">
                        <p className="font-serif text-base font-black text-red-900">Cancelar esta NF-e?</p>
                        <p className="text-sm text-zinc-600">
                          O cancelamento tem prazo legal curto (em geral 24 horas) e precisa de justificativa de 15 a 255 caracteres.
                        </p>
                        <textarea className={inputClasse} rows={3} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} placeholder="Motivo do cancelamento" />
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => acaoNota(nota, 'cancelar')} disabled={acaoEmCurso !== null || justificativa.trim().length < 15} className="min-h-11 inline-flex items-center justify-center gap-1.5 bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider px-4 rounded-xl">
                            Confirmar cancelamento
                          </button>
                          <button type="button" onClick={() => setPainelAcao(null)} className={botaoSecundario}>Voltar</button>
                        </div>
                      </div>
                    )}
                    {painelAcao?.notaId === nota.id && painelAcao.tipo === 'correcao' && (
                      <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-3">
                        <p className="font-serif text-base font-black text-emerald-950">Carta de correção</p>
                        <p className="text-sm text-zinc-600">
                          Corrige erros que não mudam valor, imposto, destinatário nem data. Texto de 15 a 1000 caracteres.
                        </p>
                        <textarea className={inputClasse} rows={3} value={textoCorrecao} onChange={(e) => setTextoCorrecao(e.target.value)} placeholder="Descreva a correção" />
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => acaoNota(nota, 'correcao')} disabled={acaoEmCurso !== null || textoCorrecao.trim().length < 15} className={botaoPrimario}>
                            Registrar carta
                          </button>
                          <button type="button" onClick={() => setPainelAcao(null)} className={botaoSecundario}>Voltar</button>
                        </div>
                      </div>
                    )}

                    {nota.historico?.length > 0 && (
                      <div className="border-t border-zinc-100 pt-4 space-y-2">
                        <p className="text-[11px] font-black uppercase tracking-wider text-zinc-500">Histórico</p>
                        {nota.historico.map((h, i) => (
                          <p key={i} className="text-xs text-zinc-500 flex flex-wrap gap-x-3">
                            <span className="text-zinc-400 shrink-0">{dataHora(h.em)}</span>
                            <span>{h.descricao}</span>
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>

      <SelecaoProdutoModal
        aberto={selecaoAberta}
        produtos={catalogo}
        aoFechar={() => setSelecaoAberta(false)}
        aoAdicionar={adicionarItensNota}
        aoAdicionarLivre={adicionarItemLivreNota}
      />
        </>
      )}

      {/* Etapa 12 — Modal Cadastrar NF-e em tela cheia, com
          os campos de preenchimento da NF dentro (modelo SG).
          Nada de ir para outro menu. */}
      {notaNovaId && formEdicao && (() => {
        const notaNova = notas.find((n) => n.id === notaNovaId) || ({
          id: notaNovaId,
          ambiente,
          serie: Number(serie) || 4,
          status: 'rascunho',
        } as Nota);
        return (
          <div
            className="fixed inset-0 z-50 bg-emerald-950/60 p-0 sm:p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-label="Cadastrar NF-e"
            onClick={fecharCadastro}
          >
            <div
              className="w-full max-w-5xl mx-auto bg-[#f7f5ef] sm:rounded-3xl shadow-xl p-3 sm:p-5 min-h-full sm:min-h-0"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 px-1 pb-3">
                <p className="text-xs font-bold text-zinc-500">
                  Série {serie || '—'} · {ambiente === 'producao' ? 'Produção' : 'Homologação (teste, sem valor fiscal)'}
                </p>
                <button
                  type="button"
                  aria-label="Fechar cadastro"
                  onClick={fecharCadastro}
                  className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 hover:bg-emerald-50 hover:text-emerald-900 transition-all shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {formularioNota(notaNova)}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
