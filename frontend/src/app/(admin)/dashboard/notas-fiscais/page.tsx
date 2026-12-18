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
// ============================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle,
  Download,
  FileText,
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
  testada: { texto: 'Testada', classe: 'bg-sky-100 text-sky-800' },
  transmitindo: { texto: 'Transmitindo', classe: 'bg-amber-100 text-amber-800' },
  autorizada: { texto: 'Autorizada', classe: 'bg-emerald-100 text-emerald-800' },
  rejeitada: { texto: 'Rejeitada', classe: 'bg-red-100 text-red-800' },
  cancelada: { texto: 'Cancelada', classe: 'bg-zinc-200 text-zinc-600' },
};

const inputClasse =
  'w-full min-h-11 px-3 py-2.5 rounded-xl border border-zinc-200 bg-white text-base sm:text-sm text-zinc-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100';
const botaoPrimario =
  'min-h-11 inline-flex items-center justify-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider px-4 rounded-xl transition-all shadow-sm';
const botaoSecundario =
  'min-h-11 inline-flex items-center justify-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 disabled:opacity-50 text-zinc-700 text-xs font-bold px-4 rounded-xl transition-all';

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

function SeloAmbiente({ ambiente }: { ambiente: string }) {
  return ambiente === 'producao' ? (
    <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wider bg-red-600 text-white px-2.5 py-1 rounded-full">
      Produção — nota valendo
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wider bg-amber-400 text-amber-950 px-2.5 py-1 rounded-full">
      Homologação — teste, sem valor fiscal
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
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'bg-white border border-zinc-200 text-zinc-600 hover:bg-zinc-50'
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
      className="min-h-11 inline-flex items-center gap-2 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-black uppercase tracking-wider px-3 rounded-xl transition-all"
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
    <section id={id} className="scroll-mt-24 space-y-3">
      <h4 className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-zinc-700">
        <span
          className={`w-2.5 h-2.5 rounded-full ${ok ? 'bg-emerald-500' : 'bg-red-500'}`}
          title={ok ? 'Seção completa' : 'Alguns campos são obrigatórios'}
        />
        {titulo}
        {!ok && (
          <span className="text-[11px] font-bold normal-case tracking-normal text-red-600">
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
  const [menuConfAberto, setMenuConfAberto] = useState(true);
  const [menuEdicaoAberto, setMenuEdicaoAberto] = useState(true);
  useEffect(() => {
    if (window.innerWidth < 1024) {
      setMenuConfAberto(false);
      setMenuEdicaoAberto(false);
    }
  }, []);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErroLista(false);
    try {
      const params = new URLSearchParams();
      if (filtroStatus) params.set('status', filtroStatus);
      if (busca.trim()) params.set('q', busca.trim());
      const res = await apiFetch(`/api/notas-fiscais${params.toString() ? `?${params}` : ''}`);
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
  }, [busca, filtroStatus]);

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
        const dados = await chamar('/api/notas-fiscais/testar', { pedidoId: nota.pedidoId });
        setAviso(
          dados.teste?.erros?.length
            ? `Teste com ${dados.teste.erros.length} erro(s). Veja os erros no detalhe da nota.`
            : 'Teste aprovado: a nota pode ser transmitida.'
        );
      } else if (tipo === 'transmitir') {
        const dados = await chamar('/api/notas-fiscais/emitir', { pedidoId: nota.pedidoId });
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
        setPainelAcao(null);
        setFormEdicao(null);
        setAviso(
          dados.teste?.erros?.length
            ? `Edição salva, mas o teste achou ${dados.teste.erros.length} erro(s). Corrija antes de transmitir.`
            : 'Edição salva e teste aprovado: a nota pode ser transmitida.'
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

  const jaAutorizada = conferencia?.notasExistentes.some((n) => n.status === 'autorizada');
  const transmitindo = conferencia?.notasExistentes.some((n) => n.status === 'transmitindo');

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-black text-zinc-900 flex items-center gap-2">
          <FileText className="w-6 h-6 text-emerald-700" /> Notas Fiscais
        </h1>
        <SeloAmbiente ambiente={ambiente} />
        <span className="text-xs font-bold text-zinc-500">Série {serie || '—'}</span>
        <button type="button" onClick={carregar} className={`${botaoSecundario} ml-auto`}>
          <RefreshCw className="w-4 h-4" /> Atualizar
        </button>
      </div>

      {!notaasConfigurada && (
        <div className="flex gap-2 bg-amber-50 border border-amber-200 text-amber-900 text-sm font-medium rounded-2xl px-4 py-3">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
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
        <section className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <BotaoHamburguerEtapas
              aberto={menuConfAberto}
              aoAlternar={() => setMenuConfAberto((v) => !v)}
            />
            <h2 className="text-base font-black text-zinc-900">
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
            <div className="space-y-6 min-w-0">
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
                <tr className="text-left text-[11px] uppercase tracking-wider text-zinc-500 border-b border-zinc-200">
                  <th className="py-2 pr-2">Item</th>
                  <th className="py-2 pr-2">NCM</th>
                  <th className="py-2 pr-2">CFOP</th>
                  <th className="py-2 pr-2">CSOSN</th>
                  <th className="py-2 pr-2 text-right">Qtd</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {conferencia.nota.itens.map((item, i) => (
                  <tr key={i} className="border-b border-zinc-100">
                    <td className="py-2 pr-2 font-medium">{item.descricao}</td>
                    <td className="py-2 pr-2">{item.ncm}</td>
                    <td className="py-2 pr-2">{item.cfop}</td>
                    <td className="py-2 pr-2">{item.csosn}</td>
                    <td className="py-2 pr-2 text-right">{item.quantidade} {item.unidade}</td>
                    <td className="py-2 text-right">{reais(item.subtotalCentavos - item.descontoCentavos)}</td>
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
            <div className="bg-red-50 border border-red-200 rounded-2xl px-4 py-3 space-y-1">
              <p className="text-sm font-black text-red-800 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4" /> Erros — corrija antes de transmitir
              </p>
              {conferencia.teste.erros.map((erro, i) => (
                <p key={i} className="text-sm text-red-800">• {erro}</p>
              ))}
            </div>
          )}
          {conferencia.teste.avisos.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 space-y-1">
              <p className="text-sm font-black text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> Avisos — confira
              </p>
              {conferencia.teste.avisos.map((avisoItem, i) => (
                <p key={i} className="text-sm text-amber-900">• {avisoItem}</p>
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
            <p className="text-sm font-bold text-amber-800">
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

      <section className="space-y-3">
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
          <select className={`${inputClasse} sm:w-52`} value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)}>
            <option value="">Todos os status</option>
            {Object.entries(STATUS_ROTULO).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>{rotulo.texto}</option>
            ))}
          </select>
        </div>

        {carregando ? (
          <p className="text-sm text-zinc-500 flex items-center gap-2 py-8 justify-center">
            <Loader2 className="w-5 h-5 animate-spin" /> Carregando notas...
          </p>
        ) : erroLista ? (
          <div className="bg-red-50 border border-red-200 text-red-800 text-sm font-medium rounded-2xl px-4 py-3 flex items-center gap-2">
            <AlertCircle className="w-5 h-5" /> Não foi possível carregar as notas.
            <button type="button" onClick={carregar} className={`${botaoSecundario} ml-auto`}>Tentar de novo</button>
          </div>
        ) : notas.length === 0 ? (
          <p className="text-sm text-zinc-500 py-8 text-center">
            Nenhuma nota ainda. Abra um pedido pago e toque em “Emitir NF-e”.
          </p>
        ) : (
          notas.map((nota) => {
            const rotulo = STATUS_ROTULO[nota.status] || { texto: nota.status, classe: 'bg-zinc-100 text-zinc-700' };
            const expandida = aberta === nota.id;
            return (
              <article key={nota.id} className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-sm space-y-3">
                <button
                  type="button"
                  onClick={() => setAberta(expandida ? null : nota.id)}
                  className="w-full min-h-11 text-left flex flex-wrap items-center gap-2"
                >
                  <span className="font-black text-zinc-900">
                    {nota.numero ? `NF-e ${nota.numero} · série ${nota.serie}` : 'NF-e sem número'}
                  </span>
                  <span className={`text-[11px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full ${rotulo.classe}`}>
                    {rotulo.texto}
                  </span>
                  <SeloAmbiente ambiente={nota.ambiente} />
                  <span className="text-sm text-zinc-600">
                    {nota.destinatario?.nome} · pedido {nota.pedidoNumero || nota.pedidoId} · {reais(nota.totalCentavos)}
                  </span>
                  <span className="text-xs text-zinc-400 ml-auto">{dataHora(nota.criadoEm)}</span>
                </button>

                {nota.motivoSefaz && nota.status !== 'autorizada' && (
                  <p className="text-sm text-red-800 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{nota.motivoSefaz}</p>
                )}

                {expandida && (
                  <div className="space-y-3 text-sm text-zinc-700">
                    {nota.chaveAcesso && <p className="break-all"><strong>Chave:</strong> {nota.chaveAcesso}</p>}
                    {nota.protocolo && <p><strong>Protocolo:</strong> {nota.protocolo}</p>}
                    <ul className="space-y-1">
                      {nota.itens?.map((item, i) => (
                        <li key={i}>
                          {item.quantidade} {item.unidade} · {item.descricao} · NCM {item.ncm} · CFOP {item.cfop} · CSOSN {item.csosn} · {reais(item.subtotalCentavos - item.descontoCentavos)}
                        </li>
                      ))}
                    </ul>
                    {nota.editadoManualmente && (
                      <p className="text-xs font-bold text-sky-800 bg-sky-50 border border-sky-100 rounded-xl px-3 py-2">
                        Nota editada manualmente — valores podem diferir do pedido original.
                      </p>
                    )}
                    {nota.teste && nota.teste.erros.length > 0 && nota.status !== 'autorizada' && (
                      <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2 space-y-1">
                        <p className="text-sm font-black text-red-800">Erros do teste — corrija antes de transmitir</p>
                        {nota.teste.erros.map((erro, i) => (
                          <p key={i} className="text-sm text-red-800">• {erro}</p>
                        ))}
                      </div>
                    )}
                    {nota.teste && nota.teste.erros.length === 0 && nota.teste.avisos.length > 0 && nota.status !== 'autorizada' && (
                      <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 space-y-1">
                        <p className="text-sm font-black text-amber-900">Avisos do teste — confira</p>
                        {nota.teste.avisos.map((avisoItem, i) => (
                          <p key={i} className="text-sm text-amber-900">• {avisoItem}</p>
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
                            className="min-h-11 inline-flex items-center justify-center gap-1.5 bg-white border border-red-200 hover:bg-red-50 disabled:opacity-50 text-red-700 text-xs font-bold px-4 rounded-xl transition-all"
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
                          <button type="button" onClick={() => setPainelAcao({ notaId: nota.id, tipo: 'cancelar' })} className="min-h-11 inline-flex items-center justify-center gap-1.5 bg-white border border-red-200 hover:bg-red-50 text-red-700 text-xs font-bold px-4 rounded-xl transition-all">
                            Cancelar NF-e
                          </button>
                        </>
                      )}
                    </div>

                    {painelAcao?.notaId === nota.id && painelAcao.tipo === 'transmitir' && (
                      <div className={`border rounded-2xl p-4 space-y-2 ${nota.ambiente === 'producao' ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'}`}>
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
                      <div className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-2">
                        <p className="text-sm font-black text-red-900">Excluir este rascunho?</p>
                        <p className="text-sm text-red-800">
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
                    {painelAcao?.notaId === nota.id && painelAcao.tipo === 'editar' && formEdicao && (
                      <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-4">
                        {/* Indicadores no topo (padrão SG) */}
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pb-3 border-b border-zinc-200">
                          <BotaoHamburguerEtapas
                            aberto={menuEdicaoAberto}
                            aoAlternar={() => setMenuEdicaoAberto((v) => !v)}
                          />
                          <p className="text-sm font-black text-zinc-900">Editar rascunho da nota</p>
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
                          Vale só para esta nota, antes de transmitir. Ao salvar, o teste roda de novo e mostra erros e avisos.
                        </p>

                        <div
                          className={`grid gap-4 ${menuEdicaoAberto ? 'lg:grid-cols-[1fr_210px]' : ''}`}
                        >
                          <div className="space-y-6 min-w-0">
                            <SecaoEtapa id="nf-dados" titulo="Dados da nota" ok={etapasEdicao[0]?.ok ?? true}>
                              <div className="grid sm:grid-cols-2 gap-2">
                                <label className="text-xs font-bold text-zinc-600">Natureza
                                  <select className={inputClasse} value={formEdicao.naturezaTipo} onChange={(e) => setFormEdicao({ ...formEdicao, naturezaTipo: e.target.value })}>
                                    <option value="VENDA_USUARIO_FINAL">Venda — usuário final</option>
                                    <option value="VENDA_CONTRIBUINTE">Venda — contribuinte do ICMS</option>
                                  </select>
                                </label>
                                <div className="text-xs font-bold text-zinc-600">
                                  Ambiente e série
                                  <p className="min-h-11 flex items-center gap-2 text-sm font-medium text-zinc-700">
                                    {nota.ambiente === 'producao' ? 'Produção' : 'Homologação (teste)'} · série {nota.serie}
                                  </p>
                                </div>
                              </div>
                            </SecaoEtapa>

                            <SecaoEtapa id="nf-destinatario" titulo="Destinatário" ok={etapasEdicao[1]?.ok ?? true}>
                              <div className="grid sm:grid-cols-2 gap-2">
                                <label className="text-xs font-bold text-zinc-600">Nome do destinatário *
                                  <input className={inputClasse} value={formEdicao.nome} onChange={(e) => setFormEdicao({ ...formEdicao, nome: e.target.value })} />
                                </label>
                                <label className="text-xs font-bold text-zinc-600">CPF/CNPJ *
                                  <input className={inputClasse} value={formEdicao.documento} onChange={(e) => setFormEdicao({ ...formEdicao, documento: e.target.value })} />
                                </label>
                                <label className="text-xs font-bold text-zinc-600">Inscrição estadual (ou ISENTO)
                                  <input className={inputClasse} value={formEdicao.inscricaoEstadual} onChange={(e) => setFormEdicao({ ...formEdicao, inscricaoEstadual: e.target.value })} />
                                </label>
                                <label className="text-xs font-bold text-zinc-600">E-mail
                                  <input className={inputClasse} value={formEdicao.email} onChange={(e) => setFormEdicao({ ...formEdicao, email: e.target.value })} />
                                </label>
                                <label className="text-xs font-bold text-zinc-600">Telefone/WhatsApp
                                  <input className={inputClasse} value={formEdicao.telefone} onChange={(e) => setFormEdicao({ ...formEdicao, telefone: e.target.value })} />
                                </label>
                                <label className="text-xs font-bold text-zinc-600">Logradouro *
                                  <input className={inputClasse} value={formEdicao.logradouro} onChange={(e) => setFormEdicao({ ...formEdicao, logradouro: e.target.value })} />
                                </label>
                                <label className="text-xs font-bold text-zinc-600">Número *
                                  <input className={inputClasse} value={formEdicao.numero} onChange={(e) => setFormEdicao({ ...formEdicao, numero: e.target.value })} />
                                </label>
                                <label className="text-xs font-bold text-zinc-600">Complemento
                                  <input className={inputClasse} value={formEdicao.complemento} onChange={(e) => setFormEdicao({ ...formEdicao, complemento: e.target.value })} />
                                </label>
                                <label className="text-xs font-bold text-zinc-600">Bairro *
                                  <input className={inputClasse} value={formEdicao.bairro} onChange={(e) => setFormEdicao({ ...formEdicao, bairro: e.target.value })} />
                                </label>
                                <label className="text-xs font-bold text-zinc-600">Cidade *
                                  <input className={inputClasse} value={formEdicao.cidade} onChange={(e) => setFormEdicao({ ...formEdicao, cidade: e.target.value })} />
                                </label>
                                <label className="text-xs font-bold text-zinc-600">UF *
                                  <input className={inputClasse} maxLength={2} value={formEdicao.uf} onChange={(e) => setFormEdicao({ ...formEdicao, uf: e.target.value.toUpperCase() })} />
                                </label>
                                <label className="text-xs font-bold text-zinc-600">CEP *
                                  <input className={inputClasse} value={formEdicao.cep} onChange={(e) => setFormEdicao({ ...formEdicao, cep: e.target.value })} />
                                </label>
                                <label className="text-xs font-bold text-zinc-600">Código IBGE do município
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
                                  <div key={indice} className="bg-white border border-zinc-200 rounded-2xl p-3 space-y-2">
                                    <div className="flex gap-2 items-start">
                                      <label className="text-xs font-bold text-zinc-600 flex-1">Descrição *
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
                                        className="min-h-11 min-w-11 mt-4 flex items-center justify-center rounded-xl border border-red-200 text-red-600 hover:bg-red-50"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                    <div className="grid grid-cols-3 gap-2">
                                      <label className="text-xs font-bold text-zinc-600">CFOP *
                                        <input className={inputClasse} maxLength={4} value={item.cfop} onChange={(e) => {
                                          const itens = [...formEdicao.itens];
                                          itens[indice] = { ...itens[indice], cfop: e.target.value };
                                          setFormEdicao({ ...formEdicao, itens });
                                        }} />
                                      </label>
                                      <label className="text-xs font-bold text-zinc-600">Quantidade *
                                        <input className={inputClasse} inputMode="decimal" value={item.quantidade} onChange={(e) => {
                                          const itens = [...formEdicao.itens];
                                          itens[indice] = { ...itens[indice], quantidade: e.target.value };
                                          setFormEdicao({ ...formEdicao, itens });
                                        }} />
                                      </label>
                                      <label className="text-xs font-bold text-zinc-600">Preço unitário (R$) *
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
                              <div className="grid sm:grid-cols-2 gap-2">
                                <label className="text-xs font-bold text-zinc-600">Desconto total (R$)
                                  <input className={inputClasse} inputMode="decimal" value={formEdicao.desconto} onChange={(e) => setFormEdicao({ ...formEdicao, desconto: e.target.value })} />
                                </label>
                                <label className="text-xs font-bold text-zinc-600">Frete (R$)
                                  <input className={inputClasse} inputMode="decimal" value={formEdicao.frete} onChange={(e) => setFormEdicao({ ...formEdicao, frete: e.target.value })} />
                                </label>
                              </div>
                              <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4 text-sm font-medium text-zinc-700 space-y-1">
                                <p>Total produtos: <strong>{reais(totaisEdicao.subtotal)}</strong></p>
                                <p>Total NF-e: <strong className="text-emerald-800">{reais(totaisEdicao.total)}</strong></p>
                              </div>
                            </SecaoEtapa>

                            <SecaoEtapa id="nf-adicionais" titulo="Informações adicionais" ok>
                              <label className="text-xs font-bold text-zinc-600 block">Texto que sai na nota (opcional)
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
                          <button type="button" onClick={() => { setPainelAcao(null); setFormEdicao(null); }} className={botaoSecundario}>Voltar</button>
                          <button type="button" onClick={() => acaoNota(nota, 'salvar-edicao')} disabled={acaoEmCurso !== null} className={botaoPrimario}>
                            {acaoEmCurso === `salvar-edicao-${nota.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Pencil className="w-4 h-4" />}
                            Salvar e testar
                          </button>
                        </div>
                      </div>
                    )}

                    {painelAcao?.notaId === nota.id && painelAcao.tipo === 'cancelar' && (
                      <div className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-2">
                        <p className="text-sm font-black text-red-900">Cancelar esta NF-e?</p>
                        <p className="text-sm text-red-800">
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
                      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
                        <p className="text-sm font-black text-amber-900">Carta de correção</p>
                        <p className="text-sm text-amber-900">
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
                      <div className="border-t border-zinc-100 pt-3 space-y-1">
                        <p className="text-[11px] font-black uppercase tracking-wider text-zinc-500">Histórico</p>
                        {nota.historico.map((h, i) => (
                          <p key={i} className="text-xs text-zinc-500">{dataHora(h.em)} — {h.descricao}</p>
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
    </div>
  );
}
