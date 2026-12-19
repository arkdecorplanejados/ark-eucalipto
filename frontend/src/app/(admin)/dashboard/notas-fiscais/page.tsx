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
// Etapa 12: o modal abre com os campos de preenchimento da
// NF (rascunho avulso), sem ir para outro menu.
// Etapa 13: as 8 etapas do SG no modal, na ordem e com os
// nomes dele: Dados cadastrais, Volume/Peso,
// Destinatário/Remetente, Itens da NF-e, Informações
// adicionais, RTC, Agricultura/Pecuária/Florestal e
// CPF/CNPJ autorizados a baixar o XML.
// Etapa 26: sincronização pós-autorização/cancelamento —
// botões Imprimir DANFE/Baixar XML sempre na autorizada e
// na cancelada (buscam o documento no backend, que guarda
// o link da Notaas quando descoberto); aviso de consulta
// reflete o status real (cancelada não volta "Autorizada").
// Etapa 30: DANFE gerado no painel a partir dos dados da
// nota autorizada/cancelada (a Notaas não expõe rota de
// DANFE pela API — todas 404). Imprimir DANFE abre o
// documento gerado, sem erro; XML continua da Notaas.
// Etapa 31: lista de NF-e em TABELA modelo SG — filtro
// padrão mês atual com presets, relatório rápido,
// paginação 20/página, ordenação por coluna, engrenagem
// de colunas e barra inferior de ações ao selecionar.
// Pacote 05 (varredura 18/12, C4): contador de cota Notaas
// no Resumo (componente ContadorCotaNotaas, trechos marcados
// "pacote 05" neste arquivo) — contagem do painel, sem API nova.
// Busca CNPJ no destinatário (18/12/2026): botão "Buscar
// empresa pelo CNPJ" na etapa 3, reusando a rota admin de
// clientes (GET /api/clientes/consulta-cnpj/:cnpj, BrasilAPI
// + ReceitaWS reserva). Preenche só campo vazio, nunca troca
// o digitado; divergência e situação ≠ ATIVA avisam; IE
// continua manual. Vale para Cadastrar NF-e e edição, que
// usam o mesmo formularioNota. Nada grava nem transmite.
// Etapa 24: botão Espelho na barra do modal (modelo SG) —
// prévia visual da nota em formato DANFE de conferência, com
// selo "ESPELHO — SEM VALOR FISCAL", impressão/PDF pelo
// navegador e campos faltantes destacados. Só frontend,
// sobre o preenchimento atual do formulário; não grava nem
// transmite nada.
// ============================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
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
  Settings,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '@/services/api';
import {
  cnpjValido,
  mascararCep,
  mascararTelefone,
  somenteDigitos,
} from '@/lib/validacao';
import { infoPrecoProduto } from '@/lib/promocao';
import SelecaoProdutoModal, {
  ProdutoSelecionavel,
} from '../components/SelecaoProdutoModal';
import ConfiguracaoFiscal from '../components/ConfiguracaoFiscal';
// ===== INÍCIO pacote 05 (cota Notaas) — import =====
import ContadorCotaNotaas from '../components/ContadorCotaNotaas';
// ===== FIM pacote 05 (cota Notaas) — import =====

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
  ajustes?: any | null; // Etapa 13: grupos das 8 etapas do SG
  linkXml: string | null;
  linkDanfe: string | null;
  autorizadaEm?: string | null;
  canceladaEm?: string | null;
  protocoloCancelamento?: string | null;
  justificativaCancelamento?: string | null;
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
  testada: { texto: 'Testada', classe: 'bg-amber-100 text-amber-800' },
  transmitindo: { texto: 'Transmitindo', classe: 'bg-amber-100 text-amber-800' },
  autorizada: { texto: 'Autorizada', classe: 'bg-emerald-100 text-emerald-800' },
  rejeitada: { texto: 'Rejeitada', classe: 'bg-red-50 text-red-700' },
  cancelada: { texto: 'Cancelada', classe: 'bg-zinc-200 text-zinc-600' },
};

// Etapa 14 — redesign visual do modal Cadastrar NF-e (padrão
// Ark: verde-escuro, dourado discreto, fundo quente, serifada
// elegante). Só apresentação; lógica, campos e endpoints
// intactos.
const inputClasse =
  'w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-stone-200 bg-white text-base sm:text-sm font-medium text-stone-800 placeholder:font-normal placeholder:text-stone-400 shadow-[inset_0_1px_2px_rgba(28,25,23,0.04)] outline-none transition focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10';
// Etapa 8 — redesign visual no padrão da tela Fiscal: títulos
// em serifada verde-escura, verde-escuro como ação principal,
// selos calmos e respiro generoso. Só apresentação; nenhuma
// lógica, handler ou chamada de API muda.
const tituloPaginaClasse =
  'font-serif text-2xl font-black text-emerald-950 tracking-tight';
const tituloSecaoClasse = 'font-serif text-lg font-black text-emerald-950';
const rotuloClasse =
  'flex flex-col gap-1.5 text-[11px] font-black uppercase tracking-[0.08em] text-stone-500';
const botaoPrimario =
  'min-h-11 inline-flex items-center justify-center gap-1.5 bg-emerald-900 hover:bg-emerald-950 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider px-5 rounded-full transition-all shadow-md shadow-emerald-950/20';
const botaoSecundario =
  'min-h-11 inline-flex items-center justify-center gap-1.5 bg-white border border-stone-200 hover:bg-emerald-50 hover:border-emerald-700/40 hover:text-emerald-950 disabled:opacity-50 text-stone-700 text-xs font-bold px-4 rounded-full transition-all shadow-sm';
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


// Etapa 31 — tabela modelo SG: período, origem, natureza e
// colunas da lista.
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
function origemNota(nota: Nota): string {
  if (nota.orcamentoNumero) return 'Orçamento';
  if (nota.pedidoNumero || nota.pedidoId) return 'Pedido';
  return 'Avulsa';
}
function naturezaNota(nota: Nota): string {
  return (
    nota.ajustes?.dadosCadastrais?.naturezaOperacao ||
    (nota.naturezaTipo === 'VENDA_CONTRIBUINTE'
      ? 'Venda — contribuinte do ICMS'
      : 'Venda — usuário final')
  );
}
function dataEmissaoNota(nota: Nota): string | null {
  return nota.autorizadaEm || nota.criadoEm;
}
const COLUNAS_NF: { id: string; rotulo: string; direita?: boolean }[] = [
  { id: 'numero', rotulo: 'Nº nota' },
  { id: 'chave', rotulo: 'Chave acesso' },
  { id: 'cliente', rotulo: 'Cliente' },
  { id: 'valorProdutos', rotulo: 'Valor total produtos', direita: true },
  { id: 'valorNota', rotulo: 'Valor total nota', direita: true },
  { id: 'emissao', rotulo: 'Data emissão' },
  { id: 'origem', rotulo: 'Origem' },
  { id: 'ambiente', rotulo: 'Ambiente' },
  { id: 'natureza', rotulo: 'Natureza operação' },
  { id: 'status', rotulo: 'Status da nota' },
];
const NOTAS_POR_PAGINA = 20;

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
    <nav aria-label="Etapas da nota" className="flex flex-col gap-1.5 rounded-3xl border border-stone-200/80 bg-white p-2.5 shadow-[0_1px_3px_rgba(6,40,30,0.06)]">
      <p className="px-2.5 pt-1.5 pb-1 text-[10px] font-black uppercase tracking-[0.14em] text-amber-700">
        Etapas da nota
      </p>
      {etapas.map((etapa, indice) => (
        <button
          key={etapa.id}
          type="button"
          onClick={() => aoIr(etapa.id)}
          className={`min-h-11 w-full inline-flex items-center gap-2.5 text-left text-[11px] font-black uppercase tracking-wider px-2.5 py-2 rounded-2xl transition-all ${
            ativa === etapa.id
              ? 'bg-emerald-950 text-white shadow-md shadow-emerald-950/25'
              : 'text-stone-600 hover:bg-emerald-50 hover:text-emerald-950'
          }`}
        >
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-serif text-[11px] font-black ${
              ativa === etapa.id
                ? 'bg-amber-400 text-emerald-950'
                : 'bg-emerald-950/[0.06] text-emerald-900'
            }`}
          >
            {indice + 1}
          </span>
          <span className="flex-1 leading-snug">{etapa.rotulo}</span>
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              etapa.ok ? 'bg-emerald-500' : 'bg-red-500'
            } ${ativa === etapa.id ? 'ring-2 ring-white/50' : ''}`}
            title={etapa.ok ? 'Seção completa' : 'Alguns campos são obrigatórios'}
          />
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
      className="min-h-11 inline-flex items-center gap-2 bg-emerald-950 hover:bg-emerald-900 text-white text-xs font-black uppercase tracking-wider px-4 rounded-full transition-all shadow-md shadow-emerald-950/20 shrink-0"
    >
      {aberto ? <X className="w-5 h-5 text-amber-400" /> : <Menu className="w-5 h-5 text-amber-400" />}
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
        className="fixed inset-0 z-40 bg-emerald-950/60 backdrop-blur-[2px] lg:hidden"
      />
      <div className="fixed inset-y-0 right-0 z-50 w-80 max-w-[88vw] overflow-y-auto bg-[#f7f5ef] shadow-2xl p-4 lg:static lg:z-auto lg:w-auto lg:max-w-none lg:overflow-visible lg:bg-transparent lg:shadow-none lg:p-0">
        <div className="flex items-center justify-between pb-3 lg:hidden">
          <p className="font-serif text-base font-black text-emerald-950">
            Etapas da nota
          </p>
          <button
            type="button"
            aria-label="Fechar menu de etapas"
            onClick={aoFechar}
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full border border-stone-200 bg-white text-stone-700 shadow-sm"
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
  numero,
  children,
}: {
  id: string;
  titulo: string;
  ok: boolean;
  numero?: number;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-28 space-y-5 rounded-3xl border border-stone-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(6,40,30,0.06)] sm:p-6"
    >
      <h4 className="flex items-center gap-3 border-b border-stone-100 pb-4 font-serif text-lg font-black leading-snug text-emerald-950">
        {numero ? (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-950 font-serif text-sm font-black text-amber-400">
            {numero}
          </span>
        ) : (
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${ok ? 'bg-emerald-500' : 'bg-red-500'}`}
            title={ok ? 'Seção completa' : 'Alguns campos são obrigatórios'}
          />
        )}
        <span className="flex-1">{titulo}</span>
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${ok ? 'bg-emerald-500' : 'bg-red-500'}`}
          title={ok ? 'Seção completa' : 'Alguns campos são obrigatórios'}
        />
        {!ok && (
          <span className="hidden text-[11px] font-sans font-bold text-red-600 sm:inline">
            campos obrigatórios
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


// ------------------------------------------------------------
// Etapa 24 — Espelho da NF-e (modelo SG): prévia visual da
// nota montada, em formato DANFE de conferência, a partir do
// preenchimento atual do formulário. Não grava, não testa e
// não transmite; funciona com rascunho incompleto, destacando
// o que falta. Imprimir usa a área limpa #espelho-nfe.
// ------------------------------------------------------------
const EMITENTE_ARK = {
  razaoSocial: '41 959 345 FABIANO SOUZA ROCHA',
  nomeFantasia: 'ARK EUCALIPTO',
  cnpj: '41.959.345/0001-54',
  ie: '179919521',
  endereco: 'Rua B, quadra A, lote 06 — Ibirapuera',
  cidadeUf: 'Vitória da Conquista/BA',
  cep: '45075-375',
};

const FORMA_PAGAMENTO_ROTULO: Record<string, string> = {
  '': 'Automática (Pix/combinado)',
  '17': '17 — Pix',
  '01': '01 — Dinheiro',
  '03': '03 — Cartão de crédito',
  '04': '04 — Cartão de débito',
  '15': '15 — Boleto',
  '99': '99 — Outros/combinado',
};

const MODALIDADE_FRETE_ROTULO: Record<string, string> = {
  '': 'Automática pelo valor do frete',
  '0': '0 — Por conta do emitente (CIF)',
  '1': '1 — Por conta do destinatário (FOB)',
  '2': '2 — Por conta de terceiros',
  '3': '3 — Próprio do emitente',
  '4': '4 — Próprio do destinatário',
  '9': '9 — Sem frete',
};

function EspelhoNota({
  nota,
  form,
  totais,
  ambiente,
  serie,
  aoFechar,
}: {
  nota: Nota;
  form: any;
  totais: { qtdItens: number; subtotal: number; total: number };
  ambiente: string;
  serie: number | string;
  aoFechar: () => void;
}) {
  const homologacao = ambiente !== 'producao';
  const desconto = Math.min(textoParaCentavos(form.desconto), totais.subtotal);
  const frete = textoParaCentavos(form.frete);
  // Fiscal do item: o formulário guarda descrição/CFOP/qtd/preço;
  // NCM/CSOSN/unidade vêm do item salvo da nota (cadastro fiscal
  // do produto) e, sem ele, do padrão do SG para madeira.
  const itens = (form.itens || []).map((item: any, indice: number) => {
    const salvo =
      (nota.itens || []).find(
        (i: any) => item.produtoId && i.produtoId === item.produtoId
      ) || (nota.itens || [])[indice];
    const quantidade = Number(String(item.quantidade).replace(',', '.')) || 0;
    const preco = textoParaCentavos(item.preco);
    return {
      descricao: item.descricao || '',
      ncm: salvo?.ncm || '44170090',
      cfop: item.cfop || salvo?.cfop || '',
      csosn: salvo?.csosn || '102',
      unidade: salvo?.unidade || 'UN',
      quantidade,
      preco,
      subtotal: Math.round(quantidade * preco),
    };
  });
  const faltantes: string[] = [];
  if (!String(form.nome || '').trim()) faltantes.push('Nome do destinatário');
  if (![11, 14].includes(String(form.documento || '').replace(/\D/g, '').length))
    faltantes.push('CPF/CNPJ válido do destinatário');
  if (!String(form.logradouro || '').trim() || !String(form.numero || '').trim())
    faltantes.push('Endereço do destinatário (logradouro e número)');
  if (!String(form.bairro || '').trim()) faltantes.push('Bairro do destinatário');
  if (!String(form.cidade || '').trim() || !String(form.uf || '').trim())
    faltantes.push('Cidade/UF do destinatário');
  if (String(form.cep || '').replace(/\D/g, '').length !== 8)
    faltantes.push('CEP do destinatário');
  if (itens.length === 0) faltantes.push('Pelo menos um item');
  itens.forEach((item: any, i: number) => {
    if (!item.descricao.trim()) faltantes.push(`Descrição do item ${i + 1}`);
    if (!item.cfop) faltantes.push(`CFOP do item ${i + 1}`);
    if (!(item.quantidade > 0)) faltantes.push(`Quantidade do item ${i + 1}`);
    if (!(item.preco > 0)) faltantes.push(`Preço do item ${i + 1}`);
  });

  const caixa = 'rounded-2xl border border-stone-300 bg-white p-4';
  const rotulo =
    'text-[10px] font-black uppercase tracking-[0.12em] text-stone-500';
  const valor = 'text-sm font-semibold text-stone-800';
  const faltando = (texto: string) => (
    <span className="rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-900">
      {texto}
    </span>
  );
  const campo = (rot: string, conteudo: any) => (
    <div>
      <p className={rotulo}>{rot}</p>
      <p className={valor}>{conteudo}</p>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[90] overflow-y-auto bg-emerald-950/70 p-3 backdrop-blur-sm sm:p-6">
      <style>{`@media print {
        body * { visibility: hidden !important; }
        #espelho-nfe, #espelho-nfe * { visibility: visible !important; }
        #espelho-nfe { position: absolute !important; inset: 0 !important; margin: 0 !important; box-shadow: none !important; }
        .nao-imprimir { display: none !important; }
      }`}</style>
      <div className="mx-auto max-w-4xl">
        <div className="nao-imprimir mb-3 flex flex-wrap items-center gap-2">
          <p className="min-w-40 flex-1 font-serif text-xl font-black text-white">
            Espelho da NF-e
          </p>
          <button
            type="button"
            onClick={() => window.print()}
            className={botaoSecundario}
          >
            <Printer className="h-4 w-4" /> Imprimir / salvar PDF
          </button>
          <button type="button" onClick={aoFechar} className={botaoSecundario}>
            <X className="h-4 w-4" /> Fechar
          </button>
        </div>

        <div
          id="espelho-nfe"
          className="relative overflow-hidden rounded-3xl bg-[#fdfbf7] p-4 shadow-2xl sm:p-7"
        >
          {/* Marca d'água + selo bem visível */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p className="-rotate-[24deg] whitespace-nowrap font-serif text-4xl font-black uppercase tracking-widest text-emerald-900/10 sm:text-6xl">
              Espelho — sem valor fiscal
            </p>
          </div>
          <div className="relative space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-emerald-950 px-4 py-3">
              <p className="font-serif text-base font-black uppercase tracking-wider text-white sm:text-lg">
                Espelho — sem valor fiscal
              </p>
              <SeloAmbiente ambiente={ambiente} />
            </div>
            <p className="text-xs leading-relaxed text-stone-600">
              Prévia de conferência da nota como está preenchida agora, igual
              ao espelho do SG. Não é DANFE autorizado e não foi transmitida.
              {homologacao
                ? ' Em homologação, o nome do destinatário sai com o texto obrigatório da SEFAZ.'
                : ''}
            </p>

            {faltantes.length > 0 && (
              <div className="rounded-2xl border border-amber-600/40 bg-amber-50 px-4 py-3">
                <p className="flex items-center gap-2 text-sm font-black text-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0" /> Ainda falta
                  preencher ({faltantes.length}):
                </p>
                <ul className="mt-1 list-inside list-disc text-[13px] leading-relaxed text-amber-900">
                  {faltantes.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              <div className={`${caixa} sm:col-span-2`}>
                <p className={rotulo}>Emitente</p>
                <p className="font-serif text-lg font-black text-emerald-950">
                  {EMITENTE_ARK.nomeFantasia}
                </p>
                <p className={valor}>{EMITENTE_ARK.razaoSocial}</p>
                <p className="text-[13px] text-stone-600">
                  {EMITENTE_ARK.endereco} · {EMITENTE_ARK.cidadeUf} · CEP{' '}
                  {EMITENTE_ARK.cep}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  {campo('CNPJ', EMITENTE_ARK.cnpj)}
                  {campo('Inscrição estadual', EMITENTE_ARK.ie)}
                </div>
              </div>
              <div className={caixa}>
                <p className={rotulo}>NF-e (espelho)</p>
                <div className="mt-2 space-y-3">
                  {campo('Número', nota.numero || '— (a gerar)')}
                  {campo('Série', nota.serie || serie || '—')}
                  {campo(
                    'Ambiente',
                    homologacao ? 'Homologação · teste' : 'Produção'
                  )}
                  {campo(
                    'Natureza da operação',
                    form.naturezaOperacao ||
                      (form.naturezaTipo === 'VENDA_CONTRIBUINTE'
                        ? 'Venda a contribuinte'
                        : 'Venda ao usuário final')
                  )}
                </div>
              </div>
            </div>

            <div className={caixa}>
              <p className={rotulo}>Destinatário</p>
              {homologacao ? (
                <>
                  <p className="font-serif text-base font-black text-emerald-950">
                    NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL
                  </p>
                  <p className="text-[13px] text-stone-600">
                    Destinatário preenchido:{' '}
                    {String(form.nome || '').trim() || faltando('nome faltando')}
                  </p>
                </>
              ) : (
                <p className="font-serif text-base font-black text-emerald-950">
                  {String(form.nome || '').trim() || faltando('nome faltando')}
                </p>
              )}
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {campo(
                  'CPF/CNPJ',
                  String(form.documento || '').trim() ||
                    faltando('documento faltando')
                )}
                {campo('Inscrição estadual', form.inscricaoEstadual || '—')}
                {campo('E-mail', form.email || '—')}
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-stone-700">
                {[
                  form.logradouro,
                  form.numero,
                  form.complemento,
                  form.bairro,
                  form.cidade && form.uf
                    ? `${form.cidade}/${form.uf}`
                    : form.cidade || form.uf,
                  form.cep ? `CEP ${form.cep}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ') || faltando('endereço faltando')}
              </p>
            </div>

            <div className={caixa}>
              <p className={rotulo}>Itens da NF-e</p>
              {itens.length === 0 ? (
                <p className="mt-2">{faltando('nenhum item adicionado')}</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-stone-200 text-[10px] font-black uppercase tracking-[0.1em] text-stone-500">
                        <th className="py-2 pr-2">Produto</th>
                        <th className="py-2 pr-2">NCM</th>
                        <th className="py-2 pr-2">CFOP</th>
                        <th className="py-2 pr-2">CSOSN</th>
                        <th className="py-2 pr-2">Un.</th>
                        <th className="py-2 pr-2 text-right">Qtd.</th>
                        <th className="py-2 pr-2 text-right">Valor un.</th>
                        <th className="py-2 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {itens.map((item: any, i: number) => (
                        <tr
                          key={i}
                          className="border-b border-stone-100 align-top"
                        >
                          <td className="py-2 pr-2 font-semibold text-stone-800">
                            {item.descricao.trim() ||
                              faltando('descrição faltando')}
                          </td>
                          <td className="py-2 pr-2">{item.ncm}</td>
                          <td className="py-2 pr-2">
                            {item.cfop || faltando('CFOP')}
                          </td>
                          <td className="py-2 pr-2">{item.csosn}</td>
                          <td className="py-2 pr-2">{item.unidade}</td>
                          <td className="py-2 pr-2 text-right">
                            {item.quantidade > 0
                              ? item.quantidade.toLocaleString('pt-BR')
                              : faltando('qtd.')}
                          </td>
                          <td className="py-2 pr-2 text-right">
                            {item.preco > 0
                              ? reais(item.preco)
                              : faltando('preço')}
                          </td>
                          <td className="py-2 text-right font-bold text-stone-800">
                            {reais(item.subtotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className={caixa}>
                <p className={rotulo}>Transporte e pagamento</p>
                <div className="mt-2 space-y-3">
                  {campo(
                    'Modalidade do frete',
                    MODALIDADE_FRETE_ROTULO[form.modalidadeFrete || ''] ||
                      form.modalidadeFrete
                  )}
                  {form.transpNome
                    ? campo(
                        'Transportadora',
                        `${form.transpNome}${form.transpDocumento ? ` · ${form.transpDocumento}` : ''}`
                      )
                    : null}
                  {campo(
                    'Forma de pagamento',
                    FORMA_PAGAMENTO_ROTULO[form.formaPagamento || ''] ||
                      form.formaPagamento
                  )}
                  {Number(form.parcelamentoQuantidade) > 1
                    ? campo(
                        'Parcelamento',
                        `${form.parcelamentoQuantidade}x`
                      )
                    : null}
                  {form.volumeQuantidade || form.pesoBruto
                    ? campo(
                        'Volume / peso',
                        [
                          form.volumeQuantidade
                            ? `${form.volumeQuantidade} vol.`
                            : '',
                          form.volumeEspecie || '',
                          form.pesoBruto ? `bruto ${form.pesoBruto} kg` : '',
                          form.pesoLiquido
                            ? `líquido ${form.pesoLiquido} kg`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      )
                    : null}
                </div>
              </div>
              <div className="rounded-2xl bg-emerald-950 p-4 text-white">
                <p className="text-[10px] font-black uppercase tracking-[0.12em] text-amber-400">
                  Totais
                </p>
                <div className="mt-2 space-y-2 text-sm">
                  <div className="flex justify-between gap-4">
                    <span className="text-emerald-100/80">
                      Total dos produtos
                    </span>
                    <strong className="font-serif">
                      {reais(totais.subtotal)}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-emerald-100/80">Desconto</span>
                    <strong className="font-serif">{reais(desconto)}</strong>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-emerald-100/80">Frete</span>
                    <strong className="font-serif">{reais(frete)}</strong>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 border-t border-white/15 pt-3">
                    <span className="text-[11px] font-black uppercase tracking-[0.14em] text-amber-400">
                      Total NF-e
                    </span>
                    <strong className="font-serif text-2xl font-black">
                      {reais(totais.total)}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {(form.informacoesAdicionais || form.informacoesFisco) && (
              <div className={caixa}>
                <p className={rotulo}>Informações adicionais</p>
                {form.informacoesAdicionais ? (
                  <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-stone-700">
                    {form.informacoesAdicionais}
                  </p>
                ) : null}
                {form.informacoesFisco ? (
                  <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-stone-700">
                    <span className="font-bold">Fisco:</span>{' '}
                    {form.informacoesFisco}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------
// Etapa 30 — DANFE gerado no painel, a partir dos dados da
// nota autorizada/cancelada (como os ERPs geram do XML).
// A Notaas não expõe rota acessível de DANFE pela API (todas
// 404, pdfUrl não vem no consolidado), então o botão
// Imprimir DANFE abre este documento — sem erro para o
// usuário. XML continua baixando da Notaas. Layout DANFE
// retrato A4, impressão/PDF pelo navegador em área limpa.
// ------------------------------------------------------------

// Larguras dos símbolos Code 128 (0–106); o último é o stop.
const CODE128_LARGURAS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213',
  '122312', '132212', '221213', '221312', '231212', '112232', '122132',
  '122231', '113222', '123122', '123221', '223211', '221132', '221231',
  '213212', '223112', '312131', '311222', '321122', '321221', '312212',
  '322112', '322211', '212123', '212321', '232121', '111323', '131123',
  '131321', '112313', '132113', '132311', '211313', '231113', '231311',
  '112133', '112331', '132131', '113123', '113321', '133121', '313121',
  '211331', '231131', '213113', '213311', '213131', '311123', '311321',
  '331121', '312113', '312311', '332111', '314111', '221411', '431111',
  '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114',
  '413111', '241112', '134111', '111242', '121142', '121241', '114212',
  '124112', '124211', '411212', '421112', '421211', '212141', '214121',
  '412121', '111143', '111341', '131141', '114113', '114311', '411113',
  '411311', '113141', '114131', '311141', '411131', '211412', '211214',
  '211232', '2331112',
];

// Código de barras da chave de acesso em Code 128C (pares de
// dígitos), o padrão do DANFE — SVG gerado aqui, sem lib.
function CodigoBarrasChave({ chave }: { chave: string }) {
  const digitos = String(chave || '').replace(/\D/g, '');
  if (digitos.length !== 44) return null;
  const valores: number[] = [];
  for (let i = 0; i < 44; i += 2) valores.push(Number(digitos.slice(i, i + 2)));
  const verificador =
    (105 + valores.reduce((soma, valor, i) => soma + valor * (i + 1), 0)) % 103;
  const simbolos = [105, ...valores, verificador, 106];
  const barras: { x: number; largura: number }[] = [];
  let x = 10; // zona de silêncio
  for (const simbolo of simbolos) {
    const padrao = CODE128_LARGURAS[simbolo];
    for (let i = 0; i < padrao.length; i++) {
      const largura = Number(padrao[i]);
      if (i % 2 === 0) barras.push({ x, largura });
      x += largura;
    }
  }
  const larguraTotal = x + 10;
  return (
    <svg
      viewBox={`0 0 ${larguraTotal} 44`}
      className="h-11 w-full"
      role="img"
      aria-label={`Código de barras da chave de acesso ${digitos}`}
      preserveAspectRatio="none"
    >
      <rect x={0} y={0} width={larguraTotal} height={44} fill="#fff" />
      {barras.map((barra, i) => (
        <rect key={i} x={barra.x} y={0} width={barra.largura} height={44} fill="#000" />
      ))}
    </svg>
  );
}

function chaveFormatada(chave: string | null | undefined): string {
  const digitos = String(chave || '').replace(/\D/g, '');
  return digitos.replace(/(\d{4})(?=\d)/g, '$1 ') || '—';
}

function DanfeNota({ nota, aoFechar }: { nota: Nota; aoFechar: () => void }) {
  const cancelada = nota.status === 'cancelada';
  const homologacao = nota.ambiente !== 'producao';
  const aj = nota.ajustes || {};
  const dest = nota.destinatario || ({} as Nota['destinatario']);
  const end = dest.endereco || ({} as Nota['destinatario']['endereco']);
  const natureza =
    aj.dadosCadastrais?.naturezaOperacao ||
    (nota.naturezaTipo === 'VENDA_CONTRIBUINTE'
      ? 'Venda a contribuinte'
      : 'Venda ao usuário final');
  const tipoOperacao = String(aj.dadosCadastrais?.tipoOperacao || '1');
  const emissao = nota.autorizadaEm || nota.criadoEm;
  const formaPagamento =
    FORMA_PAGAMENTO_ROTULO[aj.financeiro?.formaPagamento || ''] ||
    aj.financeiro?.formaPagamento ||
    '—';
  const parcelas: any[] = aj.financeiro?.parcelas || [];
  const modalidadeFrete =
    MODALIDADE_FRETE_ROTULO[aj.transporte?.modalidadeFrete || ''] ||
    aj.transporte?.modalidadeFrete ||
    (nota.freteCentavos > 0 ? 'Frete cobrado na nota' : '9 — Sem frete');

  const caixa = 'border border-zinc-800';
  const rotulo = 'text-[8px] font-bold uppercase tracking-wide text-zinc-600';
  const valor = 'text-[11px] font-semibold leading-tight text-zinc-900';
  const campo = (rot: string, conteudo: any, classe = '') => (
    <div className={`px-1.5 py-1 ${classe}`}>
      <p className={rotulo}>{rot}</p>
      <p className={valor}>{conteudo || '—'}</p>
    </div>
  );
  const tituloBloco = (texto: string) => (
    <p className="border-b border-zinc-800 bg-zinc-100 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-zinc-800">
      {texto}
    </p>
  );

  return (
    <div className="fixed inset-0 z-[90] overflow-y-auto bg-emerald-950/70 p-3 backdrop-blur-sm sm:p-6">
      <style>{`@media print {
        @page { size: A4 portrait; margin: 8mm; }
        body * { visibility: hidden !important; }
        #danfe-nfe, #danfe-nfe * { visibility: visible !important; }
        #danfe-nfe { position: absolute !important; inset: 0 !important; margin: 0 !important; box-shadow: none !important; width: 100% !important; }
        .nao-imprimir { display: none !important; }
      }`}</style>
      <div className="mx-auto max-w-[820px]">
        <div className="nao-imprimir mb-3 flex flex-wrap items-center gap-2">
          <p className="min-w-40 flex-1 font-serif text-xl font-black text-white">
            DANFE — NF-e {nota.numero || ''} · série {nota.serie || ''}
          </p>
          <button type="button" onClick={() => window.print()} className={botaoSecundario}>
            <Printer className="h-4 w-4" /> Imprimir / salvar PDF
          </button>
          <button type="button" onClick={aoFechar} className={botaoSecundario}>
            <X className="h-4 w-4" /> Fechar
          </button>
        </div>

        <div id="danfe-nfe" className="relative overflow-hidden bg-white p-4 text-zinc-900 shadow-2xl sm:p-5">
          {cancelada && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
              <p className="-rotate-[24deg] whitespace-nowrap border-4 border-red-700/50 px-6 py-2 text-4xl font-black uppercase tracking-widest text-red-700/50 sm:text-5xl">
                Nota fiscal cancelada
              </p>
            </div>
          )}
          {homologacao && !cancelada && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
              <p className="-rotate-[24deg] whitespace-nowrap text-4xl font-black uppercase tracking-widest text-zinc-900/15 sm:text-5xl">
                Sem valor fiscal
              </p>
            </div>
          )}

          <div className="relative space-y-2">
            {/* Canhoto */}
            <div className={`${caixa} flex flex-wrap items-center gap-x-4 gap-y-1 px-2 py-1.5 text-[10px]`}>
              <span className="flex-1">
                Recebemos de <strong>{EMITENTE_ARK.razaoSocial}</strong> os produtos
                constantes da Nota Fiscal Eletrônica indicada ao lado.
              </span>
              <span>
                NF-e nº <strong>{nota.numero || '—'}</strong> · Série{' '}
                <strong>{nota.serie || '—'}</strong>
              </span>
            </div>

            {/* Cabeçalho DANFE */}
            <div className={`${caixa} grid sm:grid-cols-[1.4fr_0.7fr_1.4fr]`}>
              <div className="border-b border-zinc-800 px-2 py-1.5 sm:border-b-0 sm:border-r">
                <p className="text-base font-black leading-tight">{EMITENTE_ARK.nomeFantasia}</p>
                <p className="text-[11px] font-semibold">{EMITENTE_ARK.razaoSocial}</p>
                <p className="text-[10px] leading-snug text-zinc-700">
                  {EMITENTE_ARK.endereco} · {EMITENTE_ARK.cidadeUf} · CEP {EMITENTE_ARK.cep}
                </p>
                <p className="text-[10px] text-zinc-700">
                  CNPJ {EMITENTE_ARK.cnpj} · IE {EMITENTE_ARK.ie}
                </p>
              </div>
              <div className="border-b border-zinc-800 px-2 py-1.5 text-center sm:border-b-0 sm:border-r">
                <p className="text-xl font-black tracking-widest">DANFE</p>
                <p className="text-[9px] leading-snug text-zinc-700">
                  Documento Auxiliar da Nota Fiscal Eletrônica
                </p>
                <p className="mt-1 text-[10px]">
                  {tipoOperacao === '0' ? '0 — Entrada' : '1 — Saída'}
                </p>
                <p className="text-[11px] font-bold">
                  Nº {nota.numero || '—'} · Série {nota.serie || '—'}
                </p>
                <p className="text-[10px] text-zinc-700">Folha 1 de 1</p>
              </div>
              <div className="px-2 py-1.5">
                <CodigoBarrasChave chave={nota.chaveAcesso || ''} />
                <p className={rotulo}>Chave de acesso</p>
                <p className="break-all text-[11px] font-bold tracking-wide">
                  {chaveFormatada(nota.chaveAcesso)}
                </p>
                <p className="text-[9px] leading-snug text-zinc-700">
                  Consulta de autenticidade no portal nacional da NF-e
                  (www.nfe.fazenda.gov.br) ou no site da SEFAZ autorizadora.
                </p>
              </div>
            </div>

            <div className={`${caixa} grid sm:grid-cols-3`}>
              {campo('Natureza da operação', natureza, 'border-b border-zinc-300 sm:border-b-0 sm:border-r')}
              {campo(
                'Protocolo de autorização',
                nota.protocolo
                  ? `${nota.protocolo}${nota.autorizadaEm ? ` · ${dataHora(nota.autorizadaEm)}` : ''}`
                  : '—',
                'border-b border-zinc-300 sm:border-b-0 sm:border-r'
              )}
              {campo('Data de emissão', emissao ? dataHora(emissao) : '—')}
            </div>

            {cancelada && (
              <div className="border-2 border-red-700 px-2 py-1.5 text-[11px] text-red-900">
                <strong>NOTA FISCAL CANCELADA</strong>
                {nota.protocoloCancelamento
                  ? ` · Protocolo de cancelamento ${nota.protocoloCancelamento}`
                  : ''}
                {nota.canceladaEm ? ` · ${dataHora(nota.canceladaEm)}` : ''}
                {nota.justificativaCancelamento
                  ? ` · Justificativa: ${nota.justificativaCancelamento}`
                  : ''}
              </div>
            )}
            {homologacao && (
              <div className="border border-zinc-800 px-2 py-1 text-center text-[11px] font-black uppercase tracking-wider">
                Ambiente de homologação — sem valor fiscal
              </div>
            )}

            {/* Destinatário */}
            <div className={caixa}>
              {tituloBloco('Destinatário / Remetente')}
              <div className="grid sm:grid-cols-3">
                {campo(
                  'Nome / Razão social',
                  homologacao
                    ? 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL'
                    : dest.nome,
                  'sm:col-span-2 border-b border-zinc-300 sm:border-r'
                )}
                {campo('CPF/CNPJ', dest.documento, 'border-b border-zinc-300')}
                {campo(
                  'Endereço',
                  [end.logradouro, end.numero, end.complemento].filter(Boolean).join(', '),
                  'sm:col-span-2 border-b border-zinc-300 sm:border-r'
                )}
                {campo('Bairro', end.bairro, 'border-b border-zinc-300')}
                {campo('Município', end.cidade, 'border-b border-zinc-300 sm:border-b-0 sm:border-r')}
                {campo('UF / CEP', [end.uf, end.cep].filter(Boolean).join(' · '), 'border-b border-zinc-300 sm:border-b-0 sm:border-r')}
                {campo('Inscrição estadual', dest.inscricaoEstadual || '—')}
              </div>
            </div>

            {/* Fatura / pagamento */}
            <div className={caixa}>
              {tituloBloco('Fatura / Duplicatas')}
              <div className="grid sm:grid-cols-3">
                {campo('Forma de pagamento', formaPagamento, 'border-b border-zinc-300 sm:border-b-0 sm:border-r')}
                {campo(
                  'Parcelas',
                  parcelas.length > 0
                    ? parcelas
                        .map(
                          (p: any) =>
                            `${p.numero || ''} ${p.vencimento ? dataHora(p.vencimento).slice(0, 10) : ''} ${reais(p.valorCentavos)}`.trim()
                        )
                        .join(' · ')
                    : Number(aj.financeiro?.parcelamentoQuantidade) > 1
                      ? `${aj.financeiro.parcelamentoQuantidade}x`
                      : 'À vista',
                  'border-b border-zinc-300 sm:border-b-0 sm:border-r'
                )}
                {campo('Valor total', reais(nota.totalCentavos))}
              </div>
            </div>

            {/* Cálculo do imposto */}
            <div className={caixa}>
              {tituloBloco('Cálculo do imposto')}
              <div className="grid grid-cols-2 sm:grid-cols-6">
                {campo('Base de cálculo ICMS', reais(0), 'border-b border-r border-zinc-300 sm:border-b-0')}
                {campo('Valor do ICMS', reais(0), 'border-b border-zinc-300 sm:border-b-0 sm:border-r')}
                {campo('Valor dos produtos', reais(nota.subtotalCentavos), 'border-b border-r border-zinc-300 sm:border-b-0')}
                {campo('Valor do frete', reais(nota.freteCentavos), 'border-b border-zinc-300 sm:border-b-0 sm:border-r')}
                {campo('Desconto', reais(nota.descontoCentavos), 'border-r border-zinc-300')}
                {campo('Valor total da nota', reais(nota.totalCentavos))}
              </div>
            </div>

            {/* Transporte */}
            <div className={caixa}>
              {tituloBloco('Transportador / Volumes transportados')}
              <div className="grid sm:grid-cols-3">
                {campo('Modalidade do frete', modalidadeFrete, 'border-b border-zinc-300 sm:border-r')}
                {campo(
                  'Transportadora',
                  aj.transporte?.transportadoraNome
                    ? `${aj.transporte.transportadoraNome}${aj.transporte.transportadoraDocumento ? ` · ${aj.transporte.transportadoraDocumento}` : ''}`
                    : '—',
                  'border-b border-zinc-300 sm:border-r'
                )}
                {campo(
                  'Placa / UF',
                  [aj.transporte?.placa, aj.transporte?.ufPlaca].filter(Boolean).join(' · ') || '—',
                  'border-b border-zinc-300'
                )}
                {campo(
                  'Quantidade / espécie',
                  [aj.volumePeso?.quantidade ? `${aj.volumePeso.quantidade} vol.` : '', aj.volumePeso?.especie]
                    .filter(Boolean)
                    .join(' · ') || '—',
                  'border-b border-zinc-300 sm:border-b-0 sm:border-r'
                )}
                {campo(
                  'Peso bruto',
                  aj.volumePeso?.pesoBrutoKg ? `${aj.volumePeso.pesoBrutoKg} kg` : '—',
                  'border-b border-zinc-300 sm:border-b-0 sm:border-r'
                )}
                {campo(
                  'Peso líquido',
                  aj.volumePeso?.pesoLiquidoKg ? `${aj.volumePeso.pesoLiquidoKg} kg` : '—'
                )}
              </div>
            </div>

            {/* Itens */}
            <div className={caixa}>
              {tituloBloco('Dados dos produtos / serviços')}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-[10px]">
                  <thead>
                    <tr className="border-b border-zinc-800 text-[8px] font-black uppercase tracking-wide text-zinc-600">
                      <th className="px-1.5 py-1">Código</th>
                      <th className="px-1.5 py-1">Descrição</th>
                      <th className="px-1.5 py-1">NCM</th>
                      <th className="px-1.5 py-1">CSOSN</th>
                      <th className="px-1.5 py-1">CFOP</th>
                      <th className="px-1.5 py-1">Un.</th>
                      <th className="px-1.5 py-1 text-right">Qtd.</th>
                      <th className="px-1.5 py-1 text-right">Valor un.</th>
                      <th className="px-1.5 py-1 text-right">Desconto</th>
                      <th className="px-1.5 py-1 text-right">Valor total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(nota.itens || []).map((item: any, i: number) => (
                      <tr key={i} className="border-b border-zinc-200 align-top">
                        <td className="px-1.5 py-1">{item.produtoId || i + 1}</td>
                        <td className="px-1.5 py-1 font-semibold">{item.descricao}</td>
                        <td className="px-1.5 py-1">{item.ncm}</td>
                        <td className="px-1.5 py-1">{item.csosn}</td>
                        <td className="px-1.5 py-1">{item.cfop}</td>
                        <td className="px-1.5 py-1">{item.unidade}</td>
                        <td className="px-1.5 py-1 text-right">
                          {Number(item.quantidade || 0).toLocaleString('pt-BR')}
                        </td>
                        <td className="px-1.5 py-1 text-right">{reais(item.precoCentavos)}</td>
                        <td className="px-1.5 py-1 text-right">{reais(item.descontoCentavos)}</td>
                        <td className="px-1.5 py-1 text-right font-bold">
                          {reais(item.subtotalCentavos - (item.descontoCentavos || 0))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Dados adicionais */}
            <div className={caixa}>
              {tituloBloco('Dados adicionais')}
              <div className="grid sm:grid-cols-2">
                <div className="px-1.5 py-1 sm:border-r sm:border-zinc-300">
                  <p className={rotulo}>Informações complementares</p>
                  <p className="whitespace-pre-wrap text-[10px] leading-snug">
                    {[
                      aj.informacoesAdicionais,
                      cancelada && nota.justificativaCancelamento
                        ? `Cancelamento: ${nota.justificativaCancelamento}`
                        : '',
                      nota.pedidoNumero ? `Pedido ${nota.pedidoNumero}` : '',
                      nota.orcamentoNumero ? `Orçamento ${nota.orcamentoNumero}` : '',
                    ]
                      .filter(Boolean)
                      .join('\n') || '—'}
                  </p>
                </div>
                <div className="px-1.5 py-1">
                  <p className={rotulo}>Reservado ao fisco</p>
                  <p className="whitespace-pre-wrap text-[10px] leading-snug">
                    {aj.informacoesFisco || '—'}
                  </p>
                </div>
              </div>
            </div>

            <p className="text-[9px] leading-snug text-zinc-600">
              DANFE gerado pelo painel Ark Eucalipto a partir dos dados da NF-e
              autorizada{cancelada ? ' e cancelada' : ''}. O documento fiscal é o
              XML autorizado pela SEFAZ — confira a chave de acesso no portal
              nacional da NF-e.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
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
  const [confirmouCancelamento, setConfirmouCancelamento] = useState(false); // Etapa 25
  const [textoCorrecao, setTextoCorrecao] = useState('');
  const [painelAcao, setPainelAcao] = useState<{
    notaId: string;
    tipo: 'cancelar' | 'correcao' | 'transmitir' | 'excluir' | 'editar';
  } | null>(null);
  const [formEdicao, setFormEdicao] = useState<any | null>(null);
  // Busca de empresa pelo CNPJ no destinatário (mesma UX do
  // cadastro de clientes): estado do botão e do aviso.
  const [buscandoCnpj, setBuscandoCnpj] = useState(false);
  const [avisoCnpj, setAvisoCnpj] = useState<{ tipo: 'ok' | 'alerta' | 'erro'; texto: string } | null>(null);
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
  // Etapa 31: padrão SG — início do mês até hoje.
  const [dataInicial, setDataInicial] = useState(inicioMesAtual);
  const [dataFinal, setDataFinal] = useState(hojeIso);
  const [presetPeriodo, setPresetPeriodo] = useState<
    'mes-atual' | 'total-mes' | 'todos' | 'personalizado'
  >('mes-atual');
  const [filtroOrigem, setFiltroOrigem] = useState('');
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const [pagina, setPagina] = useState(1);
  const [ordenacao, setOrdenacao] = useState<{ campo: string; direcao: 1 | -1 }>({
    campo: 'emissao',
    direcao: -1,
  });
  const [colunasOcultas, setColunasOcultas] = useState<string[]>(() => {
    try {
      const salvo = window.localStorage.getItem('ark-nfe-colunas-ocultas');
      return salvo ? JSON.parse(salvo) : [];
    } catch {
      return [];
    }
  });
  const [menuColunasAberto, setMenuColunasAberto] = useState(false);
  useEffect(() => {
    try {
      window.localStorage.setItem(
        'ark-nfe-colunas-ocultas',
        JSON.stringify(colunasOcultas)
      );
    } catch {
      // Sem persistência, a escolha vale só nesta visita.
    }
  }, [colunasOcultas]);
  useEffect(() => {
    setPagina(1);
  }, [busca, filtroStatus, filtroOrigem, dataInicial, dataFinal]);
  const [painelTopo, setPainelTopo] = useState<
    'relatorios' | 'acoes' | 'importar' | null
  >(null);
  const [xmlImportado, setXmlImportado] = useState<XmlImportado | null>(null);
  const [erroImportacao, setErroImportacao] = useState<string | null>(null);
  const [menuConfAberto, setMenuConfAberto] = useState(true);
  const [menuEdicaoAberto, setMenuEdicaoAberto] = useState(true);
  const [espelhoAberto, setEspelhoAberto] = useState(false); // Etapa 24
  const [danfeAberta, setDanfeAberta] = useState<Nota | null>(null); // Etapa 30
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
    setAvisoCnpj(null);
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
      // Etapa 13 — 8 etapas do SG, lidas dos ajustes salvos.
      naturezaOperacao: nota.ajustes?.dadosCadastrais?.naturezaOperacao || '',
      dataSaidaEntrada: nota.ajustes?.dadosCadastrais?.dataSaidaEntrada || '',
      tipoOperacao: nota.ajustes?.dadosCadastrais?.tipoOperacao || '1',
      finalidade: nota.ajustes?.dadosCadastrais?.finalidade || '1',
      tipoImpressaoDanfe: nota.ajustes?.dadosCadastrais?.tipoImpressaoDanfe || '1',
      indicadorPresenca: nota.ajustes?.dadosCadastrais?.indicadorPresenca || '2',
      consumidorFinal:
        nota.ajustes?.dadosCadastrais?.consumidorFinal === undefined
          ? ''
          : nota.ajustes.dadosCadastrais.consumidorFinal
            ? 'sim'
            : 'nao',
      processoEmissao: nota.ajustes?.dadosCadastrais?.processoEmissao || '0',
      intermediador: nota.ajustes?.dadosCadastrais?.intermediador || '0',
      contingencia: nota.ajustes?.dadosCadastrais?.contingencia || '1',
      docRefTipo: nota.ajustes?.dadosCadastrais?.documentoReferenciado?.tipo || '',
      docRefChave: nota.ajustes?.dadosCadastrais?.documentoReferenciado?.chave || '',
      docRefNumero: nota.ajustes?.dadosCadastrais?.documentoReferenciado?.numero || '',
      volumeQuantidade: nota.ajustes?.volumePeso?.quantidade ? String(nota.ajustes.volumePeso.quantidade) : '',
      volumeEspecie: nota.ajustes?.volumePeso?.especie || '',
      volumeMarca: nota.ajustes?.volumePeso?.marca || '',
      volumeNumeracao: nota.ajustes?.volumePeso?.numeracao || '',
      pesoBruto: nota.ajustes?.volumePeso?.pesoBrutoKg ? String(nota.ajustes.volumePeso.pesoBrutoKg).replace('.', ',') : '',
      pesoLiquido: nota.ajustes?.volumePeso?.pesoLiquidoKg ? String(nota.ajustes.volumePeso.pesoLiquidoKg).replace('.', ',') : '',
      modalidadeFrete: nota.ajustes?.transporte?.modalidadeFrete || '',
      transpNome: nota.ajustes?.transporte?.transportadoraNome || '',
      transpDocumento: nota.ajustes?.transporte?.transportadoraDocumento || '',
      transpIe: nota.ajustes?.transporte?.transportadoraIe || '',
      transpEndereco: nota.ajustes?.transporte?.transportadoraEndereco || '',
      transpCidade: nota.ajustes?.transporte?.transportadoraCidade || '',
      transpUf: nota.ajustes?.transporte?.transportadoraUf || '',
      rntrc: nota.ajustes?.transporte?.rntrc || '',
      placa: nota.ajustes?.transporte?.placa || '',
      ufPlaca: nota.ajustes?.transporte?.ufPlaca || '',
      valorServico: centavosParaTexto(nota.ajustes?.transporte?.valorServicoCentavos || 0),
      valorPedagio: centavosParaTexto(nota.ajustes?.transporte?.valorPedagioCentavos || 0),
      formaPagamento: nota.ajustes?.financeiro?.formaPagamento || '',
      parcelamentoQuantidade: nota.ajustes?.financeiro?.parcelamentoQuantidade
        ? String(nota.ajustes.financeiro.parcelamentoQuantidade)
        : '1',
      faturaNumero: nota.ajustes?.financeiro?.faturaNumero || '',
      faturaValorOriginal: centavosParaTexto(nota.ajustes?.financeiro?.faturaValorOriginalCentavos || 0),
      faturaDesconto: centavosParaTexto(nota.ajustes?.financeiro?.faturaDescontoCentavos || 0),
      parcelas: (nota.ajustes?.financeiro?.parcelas || []).map((parcela: any) => ({
        numero: parcela.numero || '',
        vencimento: parcela.vencimento || '',
        valor: centavosParaTexto(parcela.valorCentavos || 0),
      })),
      informacoesFisco: nota.ajustes?.informacoesFisco || '',
      rtcCst: nota.ajustes?.rtc?.cst || '',
      rtcClassificacao: nota.ajustes?.rtc?.classificacaoTributaria || '',
      rtcAliquotaIbs: nota.ajustes?.rtc?.aliquotaIbs || '',
      rtcAliquotaCbs: nota.ajustes?.rtc?.aliquotaCbs || '',
      rtcObservacao: nota.ajustes?.rtc?.observacao || '',
      agroGuia: nota.ajustes?.agro?.guiaTransito || '',
      agroDefensivo: nota.ajustes?.agro?.defensivo || '',
      agroPedidoCompra: nota.ajustes?.agro?.pedidoCompra || '',
      agroObservacao: nota.ajustes?.agro?.observacao || '',
      autorizadosXmlTexto: (nota.ajustes?.autorizadosXml || []).join('\n'),
      entregaDocumento: nota.ajustes?.destinatario?.localEntrega?.documento || '',
      entregaNome: nota.ajustes?.destinatario?.localEntrega?.nome || '',
      entregaLogradouro: nota.ajustes?.destinatario?.localEntrega?.logradouro || '',
      entregaNumero: nota.ajustes?.destinatario?.localEntrega?.numero || '',
      entregaComplemento: nota.ajustes?.destinatario?.localEntrega?.complemento || '',
      entregaBairro: nota.ajustes?.destinatario?.localEntrega?.bairro || '',
      entregaCidade: nota.ajustes?.destinatario?.localEntrega?.cidade || '',
      entregaUf: nota.ajustes?.destinatario?.localEntrega?.uf || '',
      entregaCep: nota.ajustes?.destinatario?.localEntrega?.cep || '',
      entregaIbge: nota.ajustes?.destinatario?.localEntrega?.codigoIbge || '',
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
    setAvisoCnpj(null);
    setNotaNovaId(null);
    setPainelAcao(null);
    setFormEdicao(null);
    void carregar();
  }

  // Busca a empresa pelo CNPJ do destinatário (dados públicos
  // da Receita, via backend/BrasilAPI + ReceitaWS reserva —
  // mesma rota admin do cadastro de clientes) e pré-preenche
  // a etapa 3. Só preenche campo vazio: o que já foi digitado
  // (ou veio de cliente/orçamento/pedido) nunca é trocado —
  // divergência vira aviso para conferir. A inscrição
  // estadual não vem dessa fonte: continua manual, e com ela
  // o indicador de IE segue derivado no servidor como hoje.
  // Não grava, não testa e não transmite nada: quem faz isso
  // são os botões de sempre, depois da conferência.
  async function buscarEmpresaDestinatario() {
    if (!formEdicao) return;
    const cnpj = somenteDigitos(String(formEdicao.documento || ''));
    if (!cnpjValido(cnpj)) {
      setAvisoCnpj({ tipo: 'erro', texto: 'Informe um CNPJ válido (14 números) para buscar a empresa.' });
      return;
    }
    setBuscandoCnpj(true);
    setAvisoCnpj(null);
    try {
      const res = await apiFetch(`/api/clientes/consulta-cnpj/${cnpj}`);
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAvisoCnpj({
          tipo: 'erro',
          texto: dados.error || 'Não foi possível consultar o CNPJ agora. Preencha os dados na mão.',
        });
        return;
      }
      const divergencias: string[] = [];
      // Compara sem máscara/caixa: CEP e telefone podem estar
      // digitados com ou sem pontuação neste formulário.
      const normalizar = (valor: string) =>
        valor
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]/g, '');
      const preencher = (
        atual: string,
        novo: string | null | undefined,
        rotulo: string
      ): string => {
        const valor = (novo || '').trim();
        if (!valor) return atual;
        if (!String(atual || '').trim()) return valor;
        if (normalizar(String(atual)) !== normalizar(valor)) {
          divergencias.push(`${rotulo}: na Receita consta "${valor}"`);
        }
        return atual;
      };
      const end = dados.endereco || {};
      setFormEdicao((f: any) =>
        !f
          ? f
          : {
              ...f,
              nome: preencher(f.nome, dados.razaoSocial, 'Razão social'),
              email: preencher(f.email, dados.email, 'E-mail'),
              telefone: preencher(
                f.telefone,
                dados.telefone ? mascararTelefone(dados.telefone) : null,
                'Telefone'
              ),
              cep: preencher(
                f.cep,
                end.cep ? mascararCep(end.cep) : null,
                'CEP'
              ),
              logradouro: preencher(f.logradouro, end.logradouro, 'Logradouro'),
              numero: preencher(f.numero, end.numero, 'Número'),
              complemento: preencher(f.complemento, end.complemento, 'Complemento'),
              bairro: preencher(f.bairro, end.bairro, 'Bairro'),
              cidade: preencher(f.cidade, end.cidade, 'Cidade'),
              // UF em maiúsculas, como o campo faz ao digitar:
              // itens adicionados depois derivam o CFOP dela.
              uf: preencher(f.uf, end.uf ? String(end.uf).toUpperCase() : null, 'UF'),
              codigoIbge: preencher(f.codigoIbge, end.codigoIbge, 'Código IBGE'),
            }
      );
      const situacao = (dados.situacaoCadastral || '').toUpperCase();
      const partes: string[] = [];
      if (situacao && situacao !== 'ATIVA') {
        partes.push(`Atenção: situação cadastral na Receita é ${situacao}. Confira antes de emitir a nota.`);
      }
      partes.push('Dados da empresa preenchidos a partir da Receita Federal. Confira os campos e a inscrição estadual, que não vem dessa consulta e continua manual.');
      if (divergencias.length > 0) {
        partes.push(`Campos já digitados foram mantidos. Divergências: ${divergencias.join('; ')}.`);
      }
      setAvisoCnpj({ tipo: situacao && situacao !== 'ATIVA' ? 'alerta' : 'ok', texto: partes.join(' ') });
    } catch {
      setAvisoCnpj({
        tipo: 'erro',
        texto: 'Não foi possível consultar o CNPJ agora. Preencha os dados na mão ou tente de novo em instantes.',
      });
    } finally {
      setBuscandoCnpj(false);
    }
  }

  // Preenche o formulário a partir de cliente/orçamento/pedido
  // sem sair do modal.
  function preencherDestinatario(origem: any) {
    if (!formEdicao || !origem) return;
    setAvisoCnpj(null);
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
    setAvisoCnpj(null);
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

  // Etapa 26: XML pelo backend (link público salvo ou
  // download autenticado na Notaas). Etapa 30: o DANFE é
  // gerado no painel (DanfeNota) — a Notaas não tem rota
  // acessível de DANFE pela API.
  async function baixarDocumento(nota: Nota, tipo: 'xml') {
    setAcaoEmCurso(`documento-${tipo}-${nota.id}`);
    setAviso(null);
    try {
      const res = await apiFetch(
        `/api/notas-fiscais/${encodeURIComponent(nota.id)}/documento/${tipo}`
      );
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(dados.error || 'Documento indisponível agora.');
      if (dados.url) {
        window.open(dados.url, '_blank', 'noopener,noreferrer');
      } else if (dados.conteudoBase64) {
        const binario = atob(dados.conteudoBase64);
        const bytes = new Uint8Array(binario.length);
        for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
        const blob = new Blob([bytes], {
          type: dados.contentType || 'application/xml',
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = dados.nomeArquivo || 'NFe.xml';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else {
        throw new Error('Documento indisponível agora. Consulte o status e tente de novo.');
      }
      await carregar();
    } catch (e: any) {
      setAviso(e.message);
    } finally {
      setAcaoEmCurso(null);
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
        setAviso(
          dados.aviso ||
            `Status atualizado: ${STATUS_ROTULO[dados.nota?.status]?.texto || dados.nota?.status}.`
        );
      } else if (tipo === 'cancelar') {
        const dados = await chamar(`/api/notas-fiscais/${encodeURIComponent(nota.id)}/cancelar`, { justificativa });
        setPainelAcao(null);
        setJustificativa('');
        setConfirmouCancelamento(false);
        setAviso(
          dados.nota?.status === 'cancelada'
            ? `NF-e ${dados.nota.numero || ''} cancelada${dados.nota.protocoloCancelamento ? ` (protocolo ${dados.nota.protocoloCancelamento})` : ''}. DANFE e XML continuam no detalhe da nota.`
            : 'Cancelamento solicitado. Consulte o status da nota em instantes para confirmar.'
        );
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
                localEntrega: {
                  documento: formEdicao.entregaDocumento || '',
                  nome: formEdicao.entregaNome || '',
                  logradouro: formEdicao.entregaLogradouro || '',
                  numero: formEdicao.entregaNumero || '',
                  complemento: formEdicao.entregaComplemento || '',
                  bairro: formEdicao.entregaBairro || '',
                  cidade: formEdicao.entregaCidade || '',
                  uf: formEdicao.entregaUf || '',
                  cep: formEdicao.entregaCep || '',
                  codigoIbge: formEdicao.entregaIbge || '',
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
              // Etapa 13 — grupos das 8 etapas do SG.
              dadosCadastrais: {
                naturezaOperacao: formEdicao.naturezaOperacao || '',
                dataSaidaEntrada: formEdicao.dataSaidaEntrada || '',
                tipoOperacao: formEdicao.tipoOperacao,
                finalidade: formEdicao.finalidade,
                tipoImpressaoDanfe: formEdicao.tipoImpressaoDanfe,
                indicadorPresenca: formEdicao.indicadorPresenca,
                consumidorFinal:
                  formEdicao.consumidorFinal === ''
                    ? undefined
                    : formEdicao.consumidorFinal === 'sim',
                processoEmissao: formEdicao.processoEmissao,
                intermediador: formEdicao.intermediador,
                contingencia: formEdicao.contingencia,
                documentoReferenciado: {
                  tipo: formEdicao.docRefTipo || '',
                  chave: formEdicao.docRefChave || '',
                  numero: formEdicao.docRefNumero || '',
                },
              },
              volumePeso: {
                quantidade: Number(formEdicao.volumeQuantidade) || 0,
                especie: formEdicao.volumeEspecie || '',
                marca: formEdicao.volumeMarca || '',
                numeracao: formEdicao.volumeNumeracao || '',
                pesoBrutoKg: Number(String(formEdicao.pesoBruto || '').replace(',', '.')) || 0,
                pesoLiquidoKg: Number(String(formEdicao.pesoLiquido || '').replace(',', '.')) || 0,
              },
              transporte: {
                modalidadeFrete: formEdicao.modalidadeFrete || '',
                transportadoraNome: formEdicao.transpNome || '',
                transportadoraDocumento: formEdicao.transpDocumento || '',
                transportadoraIe: formEdicao.transpIe || '',
                transportadoraEndereco: formEdicao.transpEndereco || '',
                transportadoraCidade: formEdicao.transpCidade || '',
                transportadoraUf: formEdicao.transpUf || '',
                rntrc: formEdicao.rntrc || '',
                placa: formEdicao.placa || '',
                ufPlaca: formEdicao.ufPlaca || '',
                valorServicoCentavos: textoParaCentavos(formEdicao.valorServico),
                valorPedagioCentavos: textoParaCentavos(formEdicao.valorPedagio),
              },
              financeiro: {
                formaPagamento: formEdicao.formaPagamento || '',
                parcelamentoQuantidade: Number(formEdicao.parcelamentoQuantidade) || 0,
                faturaNumero: formEdicao.faturaNumero || '',
                faturaValorOriginalCentavos: textoParaCentavos(formEdicao.faturaValorOriginal),
                faturaDescontoCentavos: textoParaCentavos(formEdicao.faturaDesconto),
                parcelas: (formEdicao.parcelas || []).map((parcela: any) => ({
                  numero: parcela.numero || '',
                  vencimento: parcela.vencimento || '',
                  valorCentavos: textoParaCentavos(parcela.valor),
                })),
              },
              informacoesFisco: formEdicao.informacoesFisco || '',
              rtc: {
                cst: formEdicao.rtcCst || '',
                classificacaoTributaria: formEdicao.rtcClassificacao || '',
                aliquotaIbs: formEdicao.rtcAliquotaIbs || '',
                aliquotaCbs: formEdicao.rtcAliquotaCbs || '',
                observacao: formEdicao.rtcObservacao || '',
              },
              agro: {
                guiaTransito: formEdicao.agroGuia || '',
                defensivo: formEdicao.agroDefensivo || '',
                pedidoCompra: formEdicao.agroPedidoCompra || '',
                observacao: formEdicao.agroObservacao || '',
              },
              autorizadosXml: String(formEdicao.autorizadosXmlTexto || '')
                .split(/[\n,;]+/)
                .map((doc: string) => doc.trim())
                .filter(Boolean),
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
    const pesoBruto = Number(String(formEdicao.pesoBruto || '').replace(',', '.')) || 0;
    const pesoLiquido = Number(String(formEdicao.pesoLiquido || '').replace(',', '.')) || 0;
    const autorizadosOk = String(formEdicao.autorizadosXmlTexto || '')
      .split(/[\n,;]+/)
      .map((doc: string) => doc.replace(/\D/g, ''))
      .filter(Boolean)
      .every((doc: string) => doc.length === 11 || doc.length === 14);
    // Etapa 13: as 8 etapas do SG, na ordem e com os nomes dele.
    return [
      { id: 'nf-dados', rotulo: 'Dados cadastrais', ok: Boolean(formEdicao.naturezaTipo) },
      { id: 'nf-volume', rotulo: 'Volume/Peso', ok: !(pesoLiquido > pesoBruto && pesoBruto > 0) },
      { id: 'nf-destinatario', rotulo: 'Destinatário/Remetente', ok: destinatarioOk },
      { id: 'nf-itens', rotulo: 'Itens da NF-e', ok: itensOk },
      { id: 'nf-adicionais', rotulo: 'Informações adicionais', ok: true },
      { id: 'nf-rtc', rotulo: 'Reforma Tributária do Consumo (RTC)', ok: true },
      {
        id: 'nf-agro',
        rotulo: 'Informações de produtos da agricultura, pecuária e produção florestal',
        ok: true,
      },
      { id: 'nf-autorizados', rotulo: 'CPF/CNPJ autorizados a baixar o XML', ok: autorizadosOk },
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
      { id: 'conf-dados', rotulo: 'Dados cadastrais', ok: true },
      { id: 'conf-destinatario', rotulo: 'Destinatário/Remetente', ok: destinatarioOk },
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
    const filtradas = notas.filter((nota) => {
      if (filtroStatus && nota.status !== filtroStatus) return false;
      if (filtroOrigem && origemNota(nota) !== filtroOrigem) return false;
      if (inicio || fim) {
        const emissao = dataEmissaoNota(nota);
        const data = emissao ? new Date(emissao) : null;
        if (!data || Number.isNaN(data.getTime())) return false;
        if (inicio && data < inicio) return false;
        if (fim && data > fim) return false;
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
    // Etapa 31: ordenação por coluna, mais recentes primeiro
    // no padrão (data de emissão decrescente).
    const valor = (nota: Nota): string | number => {
      switch (ordenacao.campo) {
        case 'numero':
          return Number(nota.numero) || 0;
        case 'chave':
          return nota.chaveAcesso || '';
        case 'cliente':
          return (nota.destinatario?.nome || '').toLowerCase();
        case 'valorProdutos':
          return Number(nota.subtotalCentavos || 0);
        case 'valorNota':
          return Number(nota.totalCentavos || 0);
        case 'origem':
          return origemNota(nota);
        case 'ambiente':
          return nota.ambiente;
        case 'natureza':
          return naturezaNota(nota).toLowerCase();
        case 'status':
          return STATUS_ROTULO[nota.status]?.texto || nota.status;
        default:
          return dataEmissaoNota(nota) || '';
      }
    };
    return [...filtradas].sort((a, b) => {
      const va = valor(a);
      const vb = valor(b);
      const cmp =
        typeof va === 'number' && typeof vb === 'number'
          ? va - vb
          : String(va).localeCompare(String(vb), 'pt-BR');
      return cmp * ordenacao.direcao;
    });
  }, [notas, busca, filtroStatus, filtroOrigem, dataInicial, dataFinal, ordenacao]);

  const temFiltro = Boolean(
    busca.trim() || filtroStatus || filtroOrigem || presetPeriodo !== 'mes-atual'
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
    setFiltroOrigem('');
    aplicarPreset('mes-atual');
  }

  // Etapa 31: paginação, seleção e colunas da tabela.
  const totalPaginas = Math.max(
    1,
    Math.ceil(notasFiltradas.length / NOTAS_POR_PAGINA)
  );
  const paginaAtual = Math.min(pagina, totalPaginas);
  const notasPagina = notasFiltradas.slice(
    (paginaAtual - 1) * NOTAS_POR_PAGINA,
    paginaAtual * NOTAS_POR_PAGINA
  );
  const colunasVisiveis = COLUNAS_NF.filter(
    (c) => !colunasOcultas.includes(c.id)
  );
  const notasSelecionadas = notas.filter((n) => selecionadas.includes(n.id));
  const notaSelecionada =
    notasSelecionadas.length === 1 ? notasSelecionadas[0] : null;
  const todasPaginaSelecionadas =
    notasPagina.length > 0 &&
    notasPagina.every((n) => selecionadas.includes(n.id));
  function alternarSelecao(id: string) {
    setSelecionadas((v) =>
      v.includes(id) ? v.filter((x) => x !== id) : [...v, id]
    );
  }
  function alternarOrdenacao(campo: string) {
    setOrdenacao((v) =>
      v.campo === campo
        ? { campo, direcao: v.direcao === 1 ? -1 : 1 }
        : { campo, direcao: campo === 'emissao' || campo === 'numero' ? -1 : 1 }
    );
  }
  async function excluirSelecionadas() {
    const alvos = notasSelecionadas.filter((n) =>
      ['rascunho', 'testada', 'rejeitada'].includes(n.status)
    );
    if (alvos.length === 0) return;
    if (
      !window.confirm(
        `Excluir ${alvos.length} rascunho(s) selecionado(s)? Notas transmitidas não são excluídas.`
      )
    )
      return;
    for (const nota of alvos) {
      await acaoNota(nota, 'excluir');
    }
    setSelecionadas([]);
  }
  async function baixarXmlsSelecionadas() {
    const alvos = notasSelecionadas.filter((n) =>
      ['autorizada', 'cancelada'].includes(n.status)
    );
    for (const nota of alvos) {
      await baixarDocumento(nota, 'xml');
    }
  }
  async function consultarSelecionadas() {
    const alvos = notasSelecionadas.filter(
      (n) => !['rascunho', 'testada'].includes(n.status)
    );
    for (const nota of alvos) {
      await acaoNota(nota, 'consultar');
    }
  }
  const paginacao = (posicao: string) => (
    <div
      key={posicao}
      className="flex flex-wrap items-center gap-2 text-sm text-zinc-600"
    >
      <span className="font-medium">
        {notasFiltradas.length === 0
          ? '0 itens'
          : `${(paginaAtual - 1) * NOTAS_POR_PAGINA + 1}–${Math.min(
              paginaAtual * NOTAS_POR_PAGINA,
              notasFiltradas.length
            )} de ${notasFiltradas.length} itens`}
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
  const formularioNota = (nota: Nota) => {
    // Etapa 13 — helpers dos campos das 8 etapas do SG.
    const campo = (rotulo: string, chave: string, extra: any = {}) => (
      <label className={rotuloClasse}>{rotulo}
        <input
          className={inputClasse}
          value={formEdicao[chave] || ''}
          onChange={(e) => setFormEdicao({
            ...formEdicao,
            [chave]: chave === 'uf' || chave.endsWith('Uf') || chave === 'placa'
              ? e.target.value.toUpperCase()
              : e.target.value,
          })}
          {...extra}
        />
      </label>
    );
    const selecao = (rotulo: string, chave: string, opcoes: [string, string][]) => (
      <label className={rotuloClasse}>{rotulo}
        <select
          className={inputClasse}
          value={formEdicao[chave] ?? ''}
          onChange={(e) => setFormEdicao({ ...formEdicao, [chave]: e.target.value })}
        >
          {opcoes.map(([valor, texto]) => (
            <option key={valor} value={valor}>{texto}</option>
          ))}
        </select>
      </label>
    );
    const subTitulo = (texto: string) => (
      <p className="flex items-center gap-2.5 pt-3 text-[11px] font-black uppercase tracking-[0.12em] text-emerald-950">
        <span className="h-[2px] w-6 shrink-0 rounded-full bg-amber-500" />
        {texto}
      </p>
    );
    // No SG o produto fica travado até escolher o destinatário.
    const destinatarioPronto =
      String(formEdicao.nome || '').trim().length >= 2 &&
      [11, 14].includes(String(formEdicao.documento || '').replace(/\D/g, '').length);
    const gerarParcelas = () => {
      const quantidade = Math.min(60, Math.max(1, Number(formEdicao.parcelamentoQuantidade) || 1));
      const total = totaisEdicao.total;
      const baseParcela = Math.floor(total / quantidade);
      const parcelas = Array.from({ length: quantidade }, (_, i) => ({
        numero: String(i + 1).padStart(3, '0'),
        vencimento: '',
        valor: centavosParaTexto(i === quantidade - 1 ? total - baseParcela * (quantidade - 1) : baseParcela),
      }));
      setFormEdicao({
        ...formEdicao,
        parcelas,
        faturaValorOriginal: centavosParaTexto(total),
      });
    };
    return (
        <div className="space-y-5">
          {/* Indicadores no topo (padrão SG), em cartões */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <BotaoHamburguerEtapas
                aberto={menuEdicaoAberto}
                aoAlternar={() => setMenuEdicaoAberto((v) => !v)}
              />
              <div className="min-w-0 flex-1">
                <p className="font-serif text-2xl font-black leading-tight tracking-tight text-emerald-950 sm:text-[28px]">
                  {notaNovaId === nota.id ? 'Cadastrar NF-e' : 'Editar rascunho da nota'}
                </p>
                <p className="text-[11px] font-black uppercase tracking-[0.14em] text-amber-700">
                  Ark Eucalipto · Nota fiscal eletrônica
                </p>
              </div>
              <SeloAmbiente ambiente={nota.ambiente} />
            </div>
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="rounded-2xl border border-stone-200/80 bg-white px-3.5 py-3 shadow-[0_1px_3px_rgba(6,40,30,0.06)] sm:px-4">
                <p className="text-[10px] font-black uppercase tracking-[0.12em] text-stone-500">Qtd. itens</p>
                <p className="mt-0.5 font-serif text-xl font-black text-emerald-950 sm:text-2xl">{totaisEdicao.qtdItens}</p>
              </div>
              <div className="rounded-2xl border border-stone-200/80 bg-white px-3.5 py-3 shadow-[0_1px_3px_rgba(6,40,30,0.06)] sm:px-4">
                <p className="text-[10px] font-black uppercase tracking-[0.12em] text-stone-500">Total produtos</p>
                <p className="mt-0.5 truncate font-serif text-xl font-black text-emerald-950 sm:text-2xl">{reais(totaisEdicao.subtotal)}</p>
              </div>
              <div className="rounded-2xl bg-emerald-950 px-3.5 py-3 shadow-md shadow-emerald-950/25 sm:px-4">
                <p className="text-[10px] font-black uppercase tracking-[0.12em] text-amber-400">Total NF-e</p>
                <p className="mt-0.5 truncate font-serif text-xl font-black text-white sm:text-2xl">{reais(totaisEdicao.total)}</p>
              </div>
            </div>
          </div>
          <p className="text-[13px] leading-relaxed text-stone-500">
            {notaNovaId === nota.id ? 'Preencha os campos, teste e só transmita quando estiver tudo certo. O rascunho fica salvo na lista.' : 'Vale só para esta nota, antes de transmitir. Ao salvar, o teste roda de novo e mostra erros e avisos.'}
          </p>

          <div
            className={`grid gap-5 ${menuEdicaoAberto ? 'lg:grid-cols-[minmax(0,1fr)_248px]' : ''}`}
          >
            <div className="space-y-5 min-w-0">
              {/* Etapa 13 — 1. Dados cadastrais (modelo SG) */}
              <SecaoEtapa numero={1} id="nf-dados" titulo="Dados cadastrais" ok={etapasEdicao[0]?.ok ?? true}>
                {/* Origem opcional sem sair do modal */}
                <div className="grid gap-3 rounded-2xl border border-emerald-950/10 bg-emerald-50/60 p-4 sm:grid-cols-3">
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
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <label className={rotuloClasse}>Natureza (cliente)
                    <select className={inputClasse} value={formEdicao.naturezaTipo} onChange={(e) => setFormEdicao({ ...formEdicao, naturezaTipo: e.target.value })}>
                      <option value="VENDA_USUARIO_FINAL">Venda — usuário final</option>
                      <option value="VENDA_CONTRIBUINTE">Venda — contribuinte do ICMS</option>
                    </select>
                  </label>
                  {campo('Natureza da operação (texto)', 'naturezaOperacao', { placeholder: 'VENDA DE MERCADORIA…' })}
                  <div className={rotuloClasse}>
                    Ambiente · Série · Número
                    <p className="min-h-11 flex items-center gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-3.5 text-sm font-bold normal-case tracking-normal text-stone-700">
                      {nota.ambiente === 'producao' ? 'Produção' : 'Homologação (teste)'} · série {nota.serie} · {nota.numero ? `nº ${nota.numero}` : 'número na transmissão'}
                    </p>
                  </div>
                  {campo('Data/hora de saída/entrada', 'dataSaidaEntrada', { type: 'datetime-local' })}
                  {selecao('Tipo de operação', 'tipoOperacao', [['1', '1 — Saída'], ['0', '0 — Entrada']])}
                  {selecao('Finalidade', 'finalidade', [['1', '1 — Normal'], ['2', '2 — Complementar'], ['3', '3 — Ajuste'], ['4', '4 — Devolução']])}
                  <div className={rotuloClasse}>
                    Modelo
                    <p className="min-h-11 flex items-center rounded-xl border border-dashed border-stone-300 bg-stone-50 px-3.5 text-sm font-bold normal-case tracking-normal text-stone-700">55 — NF-e</p>
                  </div>
                  {selecao('Tipo de impressão DANFE', 'tipoImpressaoDanfe', [['1', '1 — Retrato'], ['2', '2 — Paisagem'], ['0', '0 — Sem DANFE']])}
                  {selecao('Indicador de presença', 'indicadorPresenca', [['2', '2 — Não presencial (internet/telefone)'], ['1', '1 — Presencial'], ['3', '3 — Teleatendimento'], ['4', '4 — Entrega a domicílio'], ['9', '9 — Outros']])}
                  {selecao('Consumidor final', 'consumidorFinal', [['', 'Automático pelo cliente'], ['sim', 'Sim'], ['nao', 'Não']])}
                  {selecao('Processo de emissão', 'processoEmissao', [['0', '0 — Aplicativo do contribuinte'], ['1', '1 — Avulsa pelo Fisco'], ['2', '2 — Avulsa (certificado)'], ['3', '3 — Aplicativo do Fisco']])}
                  {selecao('Intermediador', 'intermediador', [['0', '0 — Sem intermediador'], ['1', '1 — Com intermediador']])}
                  {selecao('Contingência', 'contingencia', [['1', '1 — Normal'], ['4', '4 — EPEC'], ['5', '5 — FS-DA'], ['6', '6 — SVC-AN'], ['7', '7 — SVC-RS']])}
                </div>
                {subTitulo('Documento referenciado')}
                <div className="grid gap-4 sm:grid-cols-3">
                  {campo('Tipo', 'docRefTipo', { placeholder: 'Ex.: NF-e' })}
                  {campo('Chave de acesso (44 dígitos)', 'docRefChave', { inputMode: 'numeric' })}
                  {campo('Número', 'docRefNumero')}
                </div>
                {subTitulo('Transporte')}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {selecao('Modalidade do frete', 'modalidadeFrete', [['', 'Automática pelo valor do frete'], ['0', '0 — Por conta do emitente (CIF)'], ['1', '1 — Por conta do destinatário (FOB)'], ['2', '2 — Por conta de terceiros'], ['3', '3 — Próprio do emitente'], ['4', '4 — Próprio do destinatário'], ['9', '9 — Sem frete']])}
                  {campo('Frete da nota (R$)', 'frete', { inputMode: 'decimal' })}
                  {campo('Transportadora', 'transpNome')}
                  {campo('CPF/CNPJ da transportadora', 'transpDocumento', { inputMode: 'numeric' })}
                  {campo('IE da transportadora', 'transpIe')}
                  {campo('Endereço da transportadora', 'transpEndereco')}
                  {campo('Cidade da transportadora', 'transpCidade')}
                  {campo('UF da transportadora', 'transpUf', { maxLength: 2 })}
                  {campo('RNTRC', 'rntrc', { inputMode: 'numeric' })}
                  {campo('Placa do veículo', 'placa', { maxLength: 7 })}
                  {campo('UF da placa', 'ufPlaca', { maxLength: 2 })}
                  {campo('Valor do serviço de transporte (R$)', 'valorServico', { inputMode: 'decimal' })}
                  {campo('Valor do pedágio (R$)', 'valorPedagio', { inputMode: 'decimal' })}
                </div>
                {subTitulo('Financeiro')}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {selecao('Forma de pagamento', 'formaPagamento', [['', 'Automática (Pix/combinado)'], ['17', '17 — Pix'], ['01', '01 — Dinheiro'], ['03', '03 — Cartão de crédito'], ['04', '04 — Cartão de débito'], ['15', '15 — Boleto'], ['99', '99 — Outros/combinado']])}
                  {campo('Parcelamento (nº de parcelas)', 'parcelamentoQuantidade', { inputMode: 'numeric' })}
                  {campo('Fatura — número', 'faturaNumero')}
                  {campo('Fatura — valor original (R$)', 'faturaValorOriginal', { inputMode: 'decimal' })}
                  {campo('Fatura — desconto (R$)', 'faturaDesconto', { inputMode: 'decimal' })}
                  <div className="flex items-end">
                    <button type="button" onClick={gerarParcelas} className={botaoSecundario}>
                      Gerar parcelas do total
                    </button>
                  </div>
                </div>
                {(formEdicao.parcelas || []).length > 0 && (
                  <div className="space-y-2">
                    {formEdicao.parcelas.map((parcela: any, indice: number) => (
                      <div key={indice} className="grid grid-cols-1 gap-4 rounded-2xl border border-stone-200 bg-[#fcfbf8] p-4 min-[420px]:grid-cols-3">
                        <label className={rotuloClasse}>Parcela
                          <input className={inputClasse} value={parcela.numero} onChange={(e) => {
                            const parcelas = [...formEdicao.parcelas];
                            parcelas[indice] = { ...parcelas[indice], numero: e.target.value };
                            setFormEdicao({ ...formEdicao, parcelas });
                          }} />
                        </label>
                        <label className={rotuloClasse}>Vencimento
                          <input className={inputClasse} type="date" value={parcela.vencimento} onChange={(e) => {
                            const parcelas = [...formEdicao.parcelas];
                            parcelas[indice] = { ...parcelas[indice], vencimento: e.target.value };
                            setFormEdicao({ ...formEdicao, parcelas });
                          }} />
                        </label>
                        <label className={rotuloClasse}>Valor (R$)
                          <input className={inputClasse} inputMode="decimal" value={parcela.valor} onChange={(e) => {
                            const parcelas = [...formEdicao.parcelas];
                            parcelas[indice] = { ...parcelas[indice], valor: e.target.value };
                            setFormEdicao({ ...formEdicao, parcelas });
                          }} />
                        </label>
                      </div>
                    ))}
                  </div>
                )}
              </SecaoEtapa>

              {/* Etapa 13 — 2. Volume/Peso */}
              <SecaoEtapa numero={2} id="nf-volume" titulo="Volume/Peso" ok={etapasEdicao[1]?.ok ?? true}>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {campo('Quantidade de volumes', 'volumeQuantidade', { inputMode: 'numeric' })}
                  {campo('Espécie', 'volumeEspecie', { placeholder: 'Ex.: feixe, carga' })}
                  {campo('Marca', 'volumeMarca')}
                  {campo('Numeração', 'volumeNumeracao')}
                  {campo('Peso bruto (kg)', 'pesoBruto', { inputMode: 'decimal' })}
                  {campo('Peso líquido (kg)', 'pesoLiquido', { inputMode: 'decimal' })}
                </div>
              </SecaoEtapa>

              {/* Etapa 13 — 3. Destinatário/Remetente */}
              <SecaoEtapa numero={3} id="nf-destinatario" titulo="Destinatário/Remetente" ok={etapasEdicao[2]?.ok ?? true}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className={rotuloClasse}>
                    Tipo de pessoa
                    <p className="min-h-11 flex items-center rounded-xl border border-dashed border-stone-300 bg-stone-50 px-3.5 text-sm font-bold normal-case tracking-normal text-stone-700">
                      {String(formEdicao.documento || '').replace(/\D/g, '').length === 14
                        ? 'Pessoa jurídica'
                        : String(formEdicao.documento || '').replace(/\D/g, '').length === 11
                          ? 'Pessoa física'
                          : 'Pelo CPF/CNPJ informado'}
                    </p>
                  </div>
                  {campo('Nome do destinatário *', 'nome')}
                  <div className={rotuloClasse}>
                    CPF/CNPJ *
                    <input
                      className={inputClasse}
                      value={formEdicao.documento || ''}
                      onChange={(e) => {
                        setAvisoCnpj(null);
                        setFormEdicao({ ...formEdicao, documento: e.target.value });
                      }}
                      inputMode="numeric"
                    />
                    {somenteDigitos(String(formEdicao.documento || '')).length === 14 ? (
                      <button
                        type="button"
                        onClick={buscarEmpresaDestinatario}
                        disabled={buscandoCnpj}
                        className="min-h-11 mt-1 w-full inline-flex items-center justify-center gap-1.5 bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-800 text-xs font-bold normal-case tracking-normal px-3 rounded-xl transition-all disabled:opacity-50"
                      >
                        {buscandoCnpj ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Building2 className="w-3.5 h-3.5" />}
                        {buscandoCnpj ? 'Buscando empresa…' : 'Buscar empresa pelo CNPJ'}
                      </button>
                    ) : somenteDigitos(String(formEdicao.documento || '')).length !== 11 ? (
                      <span className="text-[11px] font-medium normal-case tracking-normal text-stone-400">
                        Empresa? Digite o CNPJ completo para buscar os dados na Receita.
                      </span>
                    ) : null}
                  </div>
                  {campo('Inscrição estadual (ou ISENTO)', 'inscricaoEstadual')}
                  {campo('E-mail', 'email', { type: 'email' })}
                  {campo('Telefone/WhatsApp', 'telefone', { inputMode: 'tel' })}
                  {campo('Logradouro *', 'logradouro')}
                  {campo('Número *', 'numero')}
                  {campo('Complemento', 'complemento')}
                  {campo('Bairro *', 'bairro')}
                  {campo('Cidade *', 'cidade')}
                  {campo('UF *', 'uf', { maxLength: 2 })}
                  {campo('CEP *', 'cep', { inputMode: 'numeric' })}
                  {campo('Código IBGE do município', 'codigoIbge', { inputMode: 'numeric' })}
                </div>
                {avisoCnpj && (
                  <div
                    className={`mt-4 flex items-start gap-2 text-xs font-bold px-4 py-3 rounded-2xl border ${
                      avisoCnpj.tipo === 'erro'
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : avisoCnpj.tipo === 'alerta'
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    }`}
                  >
                    {avisoCnpj.tipo === 'ok' ? (
                      <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{avisoCnpj.texto}</span>
                  </div>
                )}
                {subTitulo('Local de entrega (opcional, se diferente do destinatário)')}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {campo('CPF/CNPJ do local', 'entregaDocumento', { inputMode: 'numeric' })}
                  {campo('Nome do local', 'entregaNome')}
                  {campo('Logradouro', 'entregaLogradouro')}
                  {campo('Número', 'entregaNumero')}
                  {campo('Complemento', 'entregaComplemento')}
                  {campo('Bairro', 'entregaBairro')}
                  {campo('Cidade', 'entregaCidade')}
                  {campo('UF', 'entregaUf', { maxLength: 2 })}
                  {campo('CEP', 'entregaCep', { inputMode: 'numeric' })}
                  {campo('Código IBGE', 'entregaIbge', { inputMode: 'numeric' })}
                </div>
              </SecaoEtapa>

              {/* Etapa 13 — 4. Itens da NF-e (totais dentro, como no SG) */}
              <SecaoEtapa numero={4} id="nf-itens" titulo="Itens da NF-e" ok={etapasEdicao[3]?.ok ?? true}>
                {!destinatarioPronto && (
                  <p className="rounded-2xl border border-dashed border-amber-600/40 bg-amber-50 px-4 py-3.5 text-sm font-medium text-amber-900">
                    Escolha o destinatário primeiro (nome e CPF/CNPJ) para liberar os produtos, como no SG.
                  </p>
                )}
                {formEdicao.itens.length === 0 && (
                  <p className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-center text-sm font-medium text-stone-500">
                    Nenhum item na nota. Toque em “Selecionar produtos” para escolher do catálogo.
                  </p>
                )}
                <div className="space-y-2">
                  {formEdicao.itens.map((item: any, indice: number) => (
                    <div key={indice} className="space-y-4 rounded-2xl border border-stone-200 bg-[#fcfbf8] p-4 shadow-sm transition hover:border-emerald-700/30 sm:p-5">
                      <div className="flex gap-2 items-start">
                        <label className={`${rotuloClasse} flex-1 normal-case tracking-normal text-xs font-bold text-stone-600`}>Descrição *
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
                          className="min-h-11 min-w-11 mt-6 flex items-center justify-center rounded-full border border-stone-200 bg-white text-stone-500 shadow-sm hover:border-red-200 hover:bg-red-50 hover:text-red-700 transition-all"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-3">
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
                  <button type="button" disabled={!destinatarioPronto} onClick={() => setSelecaoAberta(true)} className={`${botaoPrimario} disabled:opacity-40`}>
                    <ListPlus className="w-4 h-4" /> Selecionar produtos
                  </button>
                  <button type="button" disabled={!destinatarioPronto} onClick={adicionarItemLivreNota} className={`${botaoSecundario} disabled:opacity-40`}>
                    <Plus className="w-4 h-4" /> Item livre
                  </button>
                </div>
                {subTitulo('Totais')}
                <div className="grid gap-4 sm:grid-cols-2">
                  {campo('Desconto total (R$)', 'desconto', { inputMode: 'decimal' })}
                  {campo('Frete (R$)', 'frete', { inputMode: 'decimal' })}
                </div>
                <div className="space-y-2 rounded-3xl bg-emerald-950 p-5 text-sm font-medium text-emerald-50 shadow-md shadow-emerald-950/25 sm:p-6">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-emerald-100/80">Qtd. itens</span>
                    <strong className="font-serif text-base text-white">{totaisEdicao.qtdItens}</strong>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-emerald-100/80">Total produtos</span>
                    <strong className="font-serif text-base text-white">{reais(totaisEdicao.subtotal)}</strong>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-emerald-100/80">Desconto · Frete</span>
                    <strong className="font-serif text-base text-white">{reais(Math.min(textoParaCentavos(formEdicao.desconto), totaisEdicao.subtotal))} · {reais(textoParaCentavos(formEdicao.frete))}</strong>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 border-t border-white/15 pt-3">
                    <span className="text-[11px] font-black uppercase tracking-[0.14em] text-amber-400">Total NF-e</span>
                    <strong className="font-serif text-2xl font-black text-white">{reais(totaisEdicao.total)}</strong>
                  </div>
                  <p className="pt-1 text-xs leading-relaxed text-emerald-100/60">Impostos do Simples (ICMS CSOSN, PIS/COFINS) seguem o cadastro fiscal de cada produto, sem destaque na nota.</p>
                </div>
              </SecaoEtapa>

              {/* Etapa 13 — 5. Informações adicionais */}
              <SecaoEtapa numero={5} id="nf-adicionais" titulo="Informações adicionais" ok={etapasEdicao[4]?.ok ?? true}>
                <label className={rotuloClasse}>Informações complementares (sai na nota, opcional)
                  <textarea
                    className={inputClasse}
                    rows={3}
                    maxLength={500}
                    value={formEdicao.informacoesAdicionais}
                    onChange={(e) => setFormEdicao({ ...formEdicao, informacoesAdicionais: e.target.value })}
                    placeholder="Ex.: Entrega combinada no WhatsApp; pedido do cliente..."
                  />
                </label>
                <label className={rotuloClasse}>Informações de interesse do Fisco (opcional)
                  <textarea
                    className={inputClasse}
                    rows={2}
                    maxLength={500}
                    value={formEdicao.informacoesFisco || ''}
                    onChange={(e) => setFormEdicao({ ...formEdicao, informacoesFisco: e.target.value })}
                  />
                </label>
              </SecaoEtapa>

              {/* Etapa 13 — 6. RTC (salvo; envio aguarda campo na Notaas) */}
              <SecaoEtapa numero={6} id="nf-rtc" titulo="Reforma Tributária do Consumo (RTC)" ok={etapasEdicao[5]?.ok ?? true}>
                <p className="rounded-2xl border border-amber-600/30 bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-900">
                  Campos salvos no rascunho. O envio à Notaas/SEFAZ aguarda campo confirmado na API — nada aqui é transmitido ainda.
                </p>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {campo('CST (IBS/CBS)', 'rtcCst')}
                  {campo('Classificação tributária', 'rtcClassificacao')}
                  {campo('Alíquota IBS (%)', 'rtcAliquotaIbs', { inputMode: 'decimal' })}
                  {campo('Alíquota CBS (%)', 'rtcAliquotaCbs', { inputMode: 'decimal' })}
                </div>
                <label className={rotuloClasse}>Observação RTC
                  <textarea className={inputClasse} rows={2} maxLength={500} value={formEdicao.rtcObservacao || ''} onChange={(e) => setFormEdicao({ ...formEdicao, rtcObservacao: e.target.value })} />
                </label>
              </SecaoEtapa>

              {/* Etapa 13 — 7. Agricultura/Pecuária/Florestal */}
              <SecaoEtapa numero={7} id="nf-agro" titulo="Informações de produtos da agricultura, pecuária e produção florestal" ok={etapasEdicao[6]?.ok ?? true}>
                <p className="rounded-2xl border border-amber-600/30 bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-900">
                  Campos salvos no rascunho. O envio à Notaas/SEFAZ aguarda campo confirmado na API — nada aqui é transmitido ainda.
                </p>
                <div className="grid gap-4 sm:grid-cols-3">
                  {campo('Guia de trânsito', 'agroGuia')}
                  {campo('Defensivo', 'agroDefensivo')}
                  {campo('Pedido de compra', 'agroPedidoCompra')}
                </div>
                <label className={rotuloClasse}>Observação
                  <textarea className={inputClasse} rows={2} maxLength={500} value={formEdicao.agroObservacao || ''} onChange={(e) => setFormEdicao({ ...formEdicao, agroObservacao: e.target.value })} />
                </label>
              </SecaoEtapa>

              {/* Etapa 13 — 8. Autorizados a baixar o XML */}
              <SecaoEtapa numero={8} id="nf-autorizados" titulo="CPF/CNPJ autorizados a baixar o XML" ok={etapasEdicao[7]?.ok ?? true}>
                <label className={rotuloClasse}>Um CPF/CNPJ por linha (ex.: contador, transportadora)
                  <textarea
                    className={inputClasse}
                    rows={3}
                    value={formEdicao.autorizadosXmlTexto || ''}
                    onChange={(e) => setFormEdicao({ ...formEdicao, autorizadosXmlTexto: e.target.value })}
                    placeholder="00.000.000/0001-00"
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
          <div className="sticky bottom-3 z-30 mt-1 flex flex-wrap items-center gap-2 rounded-3xl border border-stone-200/90 bg-white/95 px-4 py-3 shadow-[0_12px_32px_rgba(6,40,30,0.18)] backdrop-blur sm:rounded-full sm:px-5">
            <p className="min-w-36 flex-1">
              <span className="block text-[10px] font-black uppercase tracking-[0.14em] text-amber-700">Total NF-e</span>
              <strong className="font-serif text-xl font-black text-emerald-950">{reais(totaisEdicao.total)}</strong>
            </p>
            <button type="button" onClick={() => (notaNovaId === nota.id ? fecharCadastro() : (setPainelAcao(null), setFormEdicao(null)))} className={botaoSecundario}>
              {notaNovaId === nota.id ? 'Fechar' : 'Voltar'}
            </button>
            <button type="button" onClick={() => salvarFormulario(nota, null)} disabled={acaoEmCurso !== null} className={botaoSecundario}>
              {acaoEmCurso === `salvar-edicao-${nota.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Pencil className="w-4 h-4" />}
              Salvar rascunho
            </button>
            <button type="button" onClick={() => setEspelhoAberto(true)} className={botaoSecundario}>
              <Eye className="w-4 h-4" />
              Espelho
            </button>
            <button type="button" onClick={() => salvarFormulario(nota, 'testar')} disabled={acaoEmCurso !== null} className={botaoSecundario}>
              Testar
            </button>
            <button type="button" onClick={() => salvarFormulario(nota, 'transmitir')} disabled={acaoEmCurso !== null} className={`${botaoPrimario} min-h-12 px-7 text-[13px]`}>
              {acaoEmCurso === `transmitir-${nota.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Transmitir
            </button>
          </div>

          {espelhoAberto && formEdicao && (
            <EspelhoNota
              nota={nota}
              form={formEdicao}
              totais={totaisEdicao}
              ambiente={nota.ambiente || ambiente}
              serie={serie}
              aoFechar={() => setEspelhoAberto(false)}
            />
          )}
        </div>
    );
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 py-6 space-y-6">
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
                  XML e DANFE das autorizadas e canceladas
                </p>
                {notas.filter((n) => ['autorizada', 'cancelada'].includes(n.status)).length === 0 ? (
                  <p className="text-sm text-zinc-500">
                    Nenhuma nota autorizada ainda — quando autorizar, o XML e o
                    DANFE aparecem aqui e no detalhe da nota.
                  </p>
                ) : (
                  <ul className="divide-y divide-zinc-100">
                    {notas
                      .filter((n) => ['autorizada', 'cancelada'].includes(n.status))
                      .map((nota) => (
                        <li key={nota.id} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                          <span className="font-medium text-zinc-800">
                            {nota.numero ? `NF-e ${nota.numero}` : 'NF-e'} ·{' '}
                            {nota.destinatario?.nome} · {reais(nota.totalCentavos)}
                          </span>
                          <span className="ml-auto flex gap-2">
                            <button
                              type="button"
                              onClick={() => baixarDocumento(nota, 'xml')}
                              disabled={acaoEmCurso !== null}
                              className={botaoSecundario}
                            >
                              <Download className="w-4 h-4" /> XML
                            </button>
                            <button
                              type="button"
                              onClick={() => setDanfeAberta(nota)}
                              className={botaoSecundario}
                            >
                              <Printer className="w-4 h-4" /> DANFE
                            </button>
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
            {/* ===== INÍCIO pacote 05 (cota Notaas) — contador =====
                Conta sobre a lista já carregada (notas), sem
                chamada nova à Notaas. Ver ContadorCotaNotaas. */}
            <ContadorCotaNotaas notas={notas} />
            {/* ===== FIM pacote 05 (cota Notaas) — contador ===== */}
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
              <SecaoEtapa id="conf-dados" titulo="Dados cadastrais" ok={etapasConferencia[0]?.ok ?? true}>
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

              <SecaoEtapa id="conf-destinatario" titulo="Destinatário/Remetente" ok={etapasConferencia[1]?.ok ?? true}>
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
        {/* Etapa 31 — filtro modelo SG: período com presets
            (padrão início do mês até hoje), origem, busca e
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
                className={`${inputClasse} pl-9`}
                placeholder="Pesquisar registro: pedido, cliente, documento, número ou chave"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </label>
            <select
              aria-label="Filtrar por status"
              className={`${inputClasse} lg:w-52`}
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value)}
            >
              <option value="">Todos os status</option>
              {Object.entries(STATUS_ROTULO).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>{rotulo.texto}</option>
              ))}
            </select>
            <select
              aria-label="Filtrar por origem"
              className={`${inputClasse} lg:w-44`}
              value={filtroOrigem}
              onChange={(e) => setFiltroOrigem(e.target.value)}
            >
              <option value="">Todas as origens</option>
              <option value="Avulsa">Avulsa</option>
              <option value="Orçamento">Orçamento</option>
              <option value="Pedido">Pedido</option>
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
                onChange={(e) => {
                  setDataInicial(e.target.value);
                  setPresetPeriodo('personalizado');
                }}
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
              : 'Nenhuma nota neste filtro. O padrão é o mês atual — toque em Todos para ver as notas de outros meses.'}
          </p>
        ) : (
          <div className="space-y-3">
            {paginacao('topo')}
            <div className="relative bg-white border border-zinc-200 rounded-2xl shadow-sm">
              <div className="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-100">
                <h3 className="font-serif text-base font-black text-emerald-950">
                  Notas do período
                </h3>
                <span className="text-xs font-bold text-zinc-400">
                  Selecione uma nota para ver as ações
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
                      {COLUNAS_NF.map((coluna) => (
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
                <table className="w-full min-w-[980px] text-sm">
                  <thead>
                    <tr className="bg-emerald-950 text-left text-[11px] font-black uppercase tracking-wider text-emerald-50">
                      <th className="w-12 px-3 py-3">
                        <input
                          type="checkbox"
                          aria-label="Selecionar notas desta página"
                          className="h-5 w-5 accent-amber-500"
                          checked={todasPaginaSelecionadas}
                          onChange={(e) =>
                            setSelecionadas((v) =>
                              e.target.checked
                                ? Array.from(
                                    new Set([
                                      ...v,
                                      ...notasPagina.map((n) => n.id),
                                    ])
                                  )
                                : v.filter(
                                    (id) =>
                                      !notasPagina.some((n) => n.id === id)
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
                    {notasPagina.map((nota) => {
                      const rotulo =
                        STATUS_ROTULO[nota.status] ||
                        { texto: nota.status, classe: 'bg-zinc-100 text-zinc-700' };
                      const selecionada = selecionadas.includes(nota.id);
                      const celula = (id: string) => {
                        switch (id) {
                          case 'numero':
                            return nota.numero ? (
                              <span className="font-serif font-black text-emerald-950 whitespace-nowrap">
                                {nota.numero}
                                <span className="font-sans text-xs font-bold text-zinc-400">
                                  {' '}/ série {nota.serie}
                                </span>
                              </span>
                            ) : (
                              <span className="text-zinc-400">Sem número</span>
                            );
                          case 'chave':
                            return nota.chaveAcesso ? (
                              <span
                                className="block max-w-[180px] truncate font-mono text-xs text-zinc-500"
                                title={nota.chaveAcesso}
                              >
                                {nota.chaveAcesso}
                              </span>
                            ) : (
                              <span className="text-zinc-300">—</span>
                            );
                          case 'cliente':
                            return (
                              <span className="block min-w-[160px]">
                                <span className="block truncate font-semibold text-zinc-800">
                                  {nota.destinatario?.nome || 'Sem destinatário'}
                                </span>
                                <span className="block text-xs text-zinc-400">
                                  {nota.destinatario?.documento || ''}
                                </span>
                              </span>
                            );
                          case 'valorProdutos':
                            return (
                              <span className="whitespace-nowrap text-zinc-600">
                                {reais(nota.subtotalCentavos)}
                              </span>
                            );
                          case 'valorNota':
                            return (
                              <span className="whitespace-nowrap font-serif font-black text-emerald-950">
                                {reais(nota.totalCentavos)}
                              </span>
                            );
                          case 'emissao':
                            return (
                              <span className="whitespace-nowrap text-zinc-600">
                                {dataHora(dataEmissaoNota(nota)) || '—'}
                              </span>
                            );
                          case 'origem':
                            return (
                              <span className="whitespace-nowrap text-zinc-600">
                                {origemNota(nota)}
                                {nota.orcamentoNumero
                                  ? ` ${nota.orcamentoNumero}`
                                  : nota.pedidoNumero
                                    ? ` ${nota.pedidoNumero}`
                                    : ''}
                              </span>
                            );
                          case 'ambiente':
                            return (
                              <span
                                className={`whitespace-nowrap text-[11px] font-black uppercase tracking-wider ${
                                  nota.ambiente === 'producao'
                                    ? 'text-red-700'
                                    : 'text-zinc-400'
                                }`}
                              >
                                {nota.ambiente === 'producao'
                                  ? 'Produção'
                                  : 'Homologação'}
                              </span>
                            );
                          case 'natureza':
                            return (
                              <span
                                className="block max-w-[220px] truncate text-zinc-600"
                                title={naturezaNota(nota)}
                              >
                                {naturezaNota(nota)}
                              </span>
                            );
                          case 'status':
                            return (
                              <span
                                className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wider ${rotulo.classe}`}
                              >
                                {rotulo.texto}
                              </span>
                            );
                          default:
                            return null;
                        }
                      };
                      return (
                        <tr
                          key={nota.id}
                          onClick={() => setAberta(nota.id)}
                          className={`cursor-pointer border-b border-zinc-100 transition-colors hover:bg-emerald-50/60 ${
                            selecionada ? 'bg-emerald-50' : 'bg-white'
                          }`}
                        >
                          <td
                            className="px-3 py-3"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              aria-label={`Selecionar nota ${nota.numero || 'sem número'}`}
                              className="h-5 w-5 accent-emerald-900"
                              checked={selecionada}
                              onChange={() => alternarSelecao(nota.id)}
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
      </section>


      {/* Etapa 31 — detalhe da nota (clique na linha ou
          Visualizar na barra de ações), com os mesmos botões
          e painéis de antes. */}
      {aberta && (() => {
        const nota = notas.find((n) => n.id === aberta);
        if (!nota) return null;
        const rotulo =
          STATUS_ROTULO[nota.status] ||
          { texto: nota.status, classe: 'bg-zinc-100 text-zinc-700' };
        return (
          <div
            className="fixed inset-0 z-[60] overflow-y-auto bg-emerald-950/70 backdrop-blur-sm p-0 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label="Detalhe da nota fiscal"
            onClick={() => setAberta(null)}
          >
            <div
              className="mx-auto min-h-full w-full max-w-4xl bg-[#f7f5ef] p-4 shadow-2xl ring-1 ring-white/25 sm:min-h-0 sm:rounded-[2rem] sm:p-7 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="font-serif text-2xl font-black tracking-tight text-emerald-950">
                  {nota.numero
                    ? `NF-e ${nota.numero} · série ${nota.serie}`
                    : 'NF-e sem número'}
                </h3>
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wider ${rotulo.classe}`}
                >
                  {rotulo.texto}
                </span>
                <SeloAmbiente ambiente={nota.ambiente} discreto />
                <span className="font-serif text-lg font-black text-emerald-950">
                  {reais(nota.totalCentavos)}
                </span>
                <button
                  type="button"
                  aria-label="Fechar detalhe"
                  onClick={() => setAberta(null)}
                  className="ml-auto min-h-11 min-w-11 inline-flex items-center justify-center rounded-full border border-stone-200 bg-white text-stone-600 shadow-sm hover:bg-emerald-950 hover:text-amber-400 transition-all"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-sm text-zinc-600">
                {nota.destinatario?.nome}
                {nota.destinatario?.documento
                  ? ` · ${nota.destinatario.documento}`
                  : ''}
                {' · '}
                {origemNota(nota)}
                {' · '}
                {dataHora(dataEmissaoNota(nota))}
              </p>
              {nota.motivoSefaz && nota.status !== 'autorizada' && (
                <p className="text-sm text-red-800 bg-red-50/70 border border-red-100 rounded-2xl px-4 py-3">
                  {nota.motivoSefaz}
                </p>
              )}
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
      {(nota.status === 'autorizada' || nota.status === 'cancelada') && (
        <>
          <button
            type="button"
            onClick={() => setDanfeAberta(nota)}
            className={botaoPrimario}
          >
            <Printer className="w-4 h-4" /> Imprimir DANFE
          </button>
          <button
            type="button"
            onClick={() => baixarDocumento(nota, 'xml')}
            disabled={acaoEmCurso !== null}
            className={botaoSecundario}
          >
            {acaoEmCurso === `documento-xml-${nota.id}` ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}{' '}
            Baixar XML
          </button>
        </>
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
      <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-emerald-950/60 backdrop-blur-sm p-0 sm:p-6" role="dialog" aria-modal="true" aria-label="Cancelar NF-e">
        <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 space-y-4 max-h-[92vh] overflow-y-auto">
          <p className="font-serif text-xl font-black text-red-900">Cancelar esta NF-e?</p>
          <p className="text-sm text-zinc-700">
            NF-e {nota.numero || 'sem número'} · série {nota.serie} · {nota.destinatario?.nome} · {reais(nota.totalCentavos)}
            {nota.ambiente === 'producao' ? ' · PRODUÇÃO (vale fiscalmente)' : ' · homologação (teste)'}
          </p>
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-900 space-y-1">
            <p><strong>Prazo:</strong> o cancelamento normal é em até <strong>24 horas da autorização</strong>. Depois disso, só com processo na SEFAZ.</p>
            {nota.autorizadaEm && (
              <p>Autorizada em {new Date(nota.autorizadaEm).toLocaleString('pt-BR')} — {Date.now() - new Date(nota.autorizadaEm).getTime() <= 24 * 60 * 60 * 1000 ? 'dentro do prazo de 24h.' : 'prazo de 24h já vencido; a SEFAZ pode recusar.'}</p>
            )}
            <p>Cancelar não apaga a nota: ela fica registrada como cancelada, com DANFE e XML acessíveis.</p>
          </div>
          <label className={rotuloClasse}>
            Justificativa (15 a 255 caracteres)
            <textarea className={inputClasse} rows={3} maxLength={255} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} placeholder="Motivo do cancelamento" />
          </label>
          <p className="text-xs text-zinc-500">{justificativa.trim().length}/255 caracteres{justificativa.trim().length < 15 ? ` — faltam ${15 - justificativa.trim().length}` : ''}</p>
          <label className="flex items-start gap-2.5 text-sm font-semibold text-zinc-800 cursor-pointer">
            <input type="checkbox" className="mt-0.5 w-5 h-5 accent-red-700" checked={confirmouCancelamento} onChange={(e) => setConfirmouCancelamento(e.target.checked)} />
            Entendo que esta NF-e será cancelada na SEFAZ e não poderá ser reutilizada.
          </label>
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" onClick={() => acaoNota(nota, 'cancelar')} disabled={acaoEmCurso !== null || justificativa.trim().length < 15 || !confirmouCancelamento} className="min-h-11 inline-flex items-center justify-center gap-1.5 bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider px-5 rounded-full">
              {acaoEmCurso === `cancelar-${nota.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Sim, cancelar NF-e
            </button>
            <button type="button" onClick={() => { setPainelAcao(null); setConfirmouCancelamento(false); }} className={botaoSecundario}>Voltar</button>
          </div>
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
            </div>
          </div>
        );
      })()}

      {/* Etapa 31 — barra inferior de ações ao selecionar
          (modelo SG): sem botões fixos na linha. */}
      {selecionadas.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-[70] px-3 pb-3 sm:px-6 sm:pb-5">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-2 rounded-3xl bg-emerald-950/95 p-3 shadow-2xl ring-1 ring-white/20 backdrop-blur">
            <span className="px-2 text-sm font-black text-white">
              {selecionadas.length} nota(s) selecionada(s)
            </span>
            {notaSelecionada && (
              <>
                <button type="button" onClick={() => setAberta(notaSelecionada.id)} className={botaoSecundario}>
                  <Eye className="w-4 h-4" /> Visualizar
                </button>
                {['rascunho', 'testada', 'rejeitada'].includes(notaSelecionada.status) && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setAberta(notaSelecionada.id);
                        abrirEdicao(notaSelecionada);
                        setPainelAcao({ notaId: notaSelecionada.id, tipo: 'editar' });
                        setEspelhoAberto(true);
                      }}
                      className={botaoSecundario}
                    >
                      <FileText className="w-4 h-4" /> Espelho
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAberta(notaSelecionada.id);
                        abrirEdicao(notaSelecionada);
                        setPainelAcao({ notaId: notaSelecionada.id, tipo: 'editar' });
                      }}
                      disabled={acaoEmCurso !== null}
                      className={botaoSecundario}
                    >
                      <Pencil className="w-4 h-4" /> Editar
                    </button>
                    <button type="button" onClick={() => acaoNota(notaSelecionada, 'testar')} disabled={acaoEmCurso !== null} className={botaoSecundario}>
                      <CheckCircle className="w-4 h-4" /> Testar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAberta(notaSelecionada.id);
                        setPainelAcao({ notaId: notaSelecionada.id, tipo: 'transmitir' });
                      }}
                      disabled={acaoEmCurso !== null || !notaasConfigurada}
                      className={botaoPrimario}
                    >
                      <Send className="w-4 h-4" /> Transmitir
                    </button>
                  </>
                )}
                {!['rascunho', 'testada'].includes(notaSelecionada.status) && (
                  <button type="button" onClick={() => acaoNota(notaSelecionada, 'consultar')} disabled={acaoEmCurso !== null} className={botaoSecundario}>
                    <RefreshCw className="w-4 h-4" /> Consultar status
                  </button>
                )}
                {['autorizada', 'cancelada'].includes(notaSelecionada.status) && (
                  <>
                    <button type="button" onClick={() => setDanfeAberta(notaSelecionada)} className={botaoPrimario}>
                      <Printer className="w-4 h-4" /> DANFE
                    </button>
                    <button type="button" onClick={() => baixarDocumento(notaSelecionada, 'xml')} disabled={acaoEmCurso !== null} className={botaoSecundario}>
                      <Download className="w-4 h-4" /> XML
                    </button>
                  </>
                )}
                {notaSelecionada.status === 'autorizada' && (
                  <>
                    <button type="button" onClick={() => acaoNota(notaSelecionada, 'email')} disabled={acaoEmCurso !== null} className={botaoSecundario}>
                      <Mail className="w-4 h-4" /> Enviar e-mail
                    </button>
                    <button type="button" onClick={() => acaoNota(notaSelecionada, 'whatsapp')} disabled={acaoEmCurso !== null} className={botaoSecundario}>
                      <MessageCircle className="w-4 h-4" /> Enviar WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAberta(notaSelecionada.id);
                        setPainelAcao({ notaId: notaSelecionada.id, tipo: 'correcao' });
                      }}
                      className={botaoSecundario}
                    >
                      Carta de correção
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAberta(notaSelecionada.id);
                        setPainelAcao({ notaId: notaSelecionada.id, tipo: 'cancelar' });
                      }}
                      className={botaoDiscreto}
                    >
                      Cancelar NF-e
                    </button>
                  </>
                )}
              </>
            )}
            {selecionadas.length > 1 && (
              <>
                {notasSelecionadas.some((n) =>
                  ['autorizada', 'cancelada'].includes(n.status)
                ) && (
                  <button type="button" onClick={baixarXmlsSelecionadas} disabled={acaoEmCurso !== null} className={botaoSecundario}>
                    <Download className="w-4 h-4" /> Baixar XMLs
                  </button>
                )}
                {notasSelecionadas.some(
                  (n) => !['rascunho', 'testada'].includes(n.status)
                ) && (
                  <button type="button" onClick={consultarSelecionadas} disabled={acaoEmCurso !== null} className={botaoSecundario}>
                    <RefreshCw className="w-4 h-4" /> Consultar status
                  </button>
                )}
              </>
            )}
            {notasSelecionadas.some((n) =>
              ['rascunho', 'testada', 'rejeitada'].includes(n.status)
            ) && (
              <button type="button" onClick={excluirSelecionadas} disabled={acaoEmCurso !== null} className={botaoDiscreto}>
                <Trash2 className="w-4 h-4" /> Excluir
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelecionadas([])}
              className="ml-auto min-h-11 inline-flex items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold text-emerald-50 hover:bg-white/10"
            >
              <X className="w-4 h-4" /> Limpar seleção
            </button>
          </div>
        </div>
      )}

      {danfeAberta && (
        <DanfeNota nota={danfeAberta} aoFechar={() => setDanfeAberta(null)} />
      )}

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
            className="fixed inset-0 z-50 overflow-y-auto bg-emerald-950/70 backdrop-blur-sm p-0 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label="Cadastrar NF-e"
            onClick={fecharCadastro}
          >
            <div
              className="mx-auto min-h-full w-full max-w-6xl bg-[#f7f5ef] p-4 shadow-2xl ring-1 ring-white/25 sm:min-h-0 sm:rounded-[2rem] sm:p-7"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 pb-4">
                <p className="flex items-center gap-2.5 text-[11px] font-black uppercase tracking-[0.14em] text-stone-500">
                  <span className="h-[2px] w-6 rounded-full bg-amber-500" />
                  Série {serie || '—'} · {ambiente === 'producao' ? 'Produção' : 'Homologação (teste, sem valor fiscal)'}
                </p>
                <button
                  type="button"
                  aria-label="Fechar cadastro"
                  onClick={fecharCadastro}
                  className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full border border-stone-200 bg-white text-stone-600 shadow-sm hover:bg-emerald-950 hover:text-amber-400 transition-all shrink-0"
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
