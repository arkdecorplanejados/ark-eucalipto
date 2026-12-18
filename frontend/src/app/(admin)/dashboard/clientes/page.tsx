'use client';

// ============================================================
// 👥 CLIENTES (Módulo Comercial — Etapa 1)
// ------------------------------------------------------------
// Cadastro de clientes do pátio: tabela modelo SG (checkbox,
// ordenação, filtros, paginação, engrenagem de colunas e barra
// inferior de ações), novo/editar
// (PF/PJ, máscaras, endereço por CEP via ViaCEP), ficha com
// pedidos/cotações/leads, inativar/reativar (nunca excluir).
// Aceita pré-preenchimento pela URL (botão "Cadastrar como
// cliente" em Leads e Pedidos):
//   /dashboard/clientes?novo=1&nome=&telefone=&email=&origem=
//     &documento=&leadId=&pedidoId=
// Ao salvar vindo de lead/pedido, o registro é vinculado ao
// cliente (clienteId) pela API.
//
// Contrato da API (base /api/clientes, via apiFetch, só admin):
//  GET    /                       → [cliente, ...] (?busca=)
//  POST   /                       → cria (409 se duplicado)
//  GET    /cadastro/:id           → cliente
//  PUT    /cadastro/:id           → edita (409 se duplicado)
//  PATCH  /cadastro/:id/status    { ativo }
//  POST   /cadastro/:id/vincular  { tipo, registroId }
//  GET    /cadastro/:id/ficha     → cadastro + histórico
// ============================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  ArrowDown,
  ArrowUp,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Truck,
  UserCheck,
  UserRound,
  UserX,
  X,
} from 'lucide-react';
import { apiFetch } from '@/services/api';
import { ORIGENS_VENDA, rotuloOrigemVenda } from '@/lib/origem';
import {
  cpfValido,
  cnpjValido,
  emailValido,
  mascararCep,
  mascararDocumento,
  mascararTelefone,
  somenteDigitos,
} from '@/lib/validacao';

interface Endereco {
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  codigoIbge: string | null;
}

interface Cliente {
  id: string;
  tipo: 'PF' | 'PJ';
  nome: string;
  nomeFantasia: string | null;
  documento: string;
  inscricaoEstadual: string | null;
  email: string | null;
  telefone: string | null;
  endereco: Endereco;
  origemVenda: string | null;
  observacoes: string | null;
  ativo: boolean;
  criadoEm: string | null;
  atualizadoEm: string | null;
}

interface Ficha {
  cliente: Cliente;
  resumo: {
    totalCompradoCentavos: number;
    pedidosPagos: number;
    pedidos: number;
    cotacoes: number;
    leads: number;
    ultimaCompraEm: string | null;
  };
  pedidos: Array<{
    id: string;
    numero: string | null;
    status: string | null;
    totalCentavos: number;
    vinculado: boolean;
    criadoEm: string | null;
  }>;
  cotacoes: Array<{
    codigo: string;
    status: string | null;
    valorCentavos: number;
    destino: string | null;
    vinculado: boolean;
    criadoEm: string | null;
  }>;
  orcamentos: Array<{
    id: string;
    numero: string | null;
    status: string | null;
    totalCentavos: number;
    vinculado: boolean;
    criadoEm: string | null;
    validoAte: string | null;
  }>;
  leads: Array<{
    id: string;
    nome: string | null;
    status: string | null;
    localidade: string | null;
    vinculado: boolean;
    criadoEm: string | null;
  }>;
}

const STATUS_PEDIDO: Record<string, string> = {
  AGUARDANDO_PAGAMENTO: 'Aguardando pagamento',
  PAGAMENTO_CONFIRMADO: 'Pagamento confirmado',
  EM_PREPARO: 'Em preparo',
  PRONTO_RETIRADA: 'Pronto para retirada',
  EM_ENTREGA: 'A caminho',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
};

function formatarReais(centavos: number): string {
  return ((centavos || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isFinite(d.getTime())
    ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '—';
}

function linkWhatsApp(telefone: string | null): string | null {
  const digitos = somenteDigitos(telefone || '');
  if (digitos.length !== 10 && digitos.length !== 11) return null;
  return `https://wa.me/55${digitos}`;
}

// Tabela modelo SG (varredura 18/12, padrão da Etapa 31):
// colunas só com dado real do cadastro — nada inventado.
const COLUNAS_CLIENTES: { id: string; rotulo: string }[] = [
  { id: 'nome', rotulo: 'Cliente' },
  { id: 'tipo', rotulo: 'Tipo' },
  { id: 'documento', rotulo: 'CPF/CNPJ' },
  { id: 'telefone', rotulo: 'WhatsApp' },
  { id: 'email', rotulo: 'E-mail' },
  { id: 'cidade', rotulo: 'Cidade/UF' },
  { id: 'origem', rotulo: 'Origem' },
  { id: 'cadastro', rotulo: 'Cadastro' },
  { id: 'status', rotulo: 'Status' },
];
const CLIENTES_POR_PAGINA = 20;

const inputClasse =
  'w-full min-h-11 px-3 py-2.5 rounded-xl border border-zinc-200 bg-white text-base sm:text-sm text-zinc-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100';
const rotuloClasse = 'block text-[11px] font-black uppercase tracking-wider text-zinc-500 mb-1';

interface Formulario {
  tipo: 'PF' | 'PJ';
  nome: string;
  nomeFantasia: string;
  documento: string;
  inscricaoEstadual: string;
  ieIsento: boolean;
  email: string;
  telefone: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  codigoIbge: string;
  origemVenda: string;
  observacoes: string;
}

const FORM_VAZIO: Formulario = {
  tipo: 'PF',
  nome: '',
  nomeFantasia: '',
  documento: '',
  inscricaoEstadual: '',
  ieIsento: false,
  email: '',
  telefone: '',
  cep: '',
  logradouro: '',
  numero: '',
  complemento: '',
  bairro: '',
  cidade: '',
  uf: '',
  codigoIbge: '',
  origemVenda: '',
  observacoes: '',
};

function formDoCliente(c: Cliente): Formulario {
  return {
    tipo: c.tipo,
    nome: c.nome || '',
    nomeFantasia: c.nomeFantasia || '',
    documento: mascararDocumento(c.documento || '', c.tipo),
    inscricaoEstadual: c.inscricaoEstadual === 'ISENTO' ? '' : c.inscricaoEstadual || '',
    ieIsento: c.inscricaoEstadual === 'ISENTO',
    email: c.email || '',
    telefone: c.telefone ? mascararTelefone(c.telefone) : '',
    cep: c.endereco?.cep ? mascararCep(c.endereco.cep) : '',
    logradouro: c.endereco?.logradouro || '',
    numero: c.endereco?.numero || '',
    complemento: c.endereco?.complemento || '',
    bairro: c.endereco?.bairro || '',
    cidade: c.endereco?.cidade || '',
    uf: c.endereco?.uf || '',
    codigoIbge: c.endereco?.codigoIbge || '',
    origemVenda: c.origemVenda || '',
    observacoes: c.observacoes || '',
  };
}

export default function ClientesPage() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<'ativos' | 'inativos' | 'todos'>('ativos');
  const [filtroTipo, setFiltroTipo] = useState<'todos' | 'PF' | 'PJ'>('todos');
  const [filtroOrigem, setFiltroOrigem] = useState('todas');
  // Tabela modelo SG: seleção, paginação, ordenação e colunas.
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [pagina, setPagina] = useState(1);
  const [ordenacao, setOrdenacao] = useState<{ campo: string; direcao: 1 | -1 }>({
    campo: 'nome',
    direcao: 1,
  });
  const [colunasOcultas, setColunasOcultas] = useState<string[]>(() => {
    try {
      const salvo = window.localStorage.getItem('ark-clientes-colunas-ocultas');
      return salvo ? JSON.parse(salvo) : [];
    } catch {
      return [];
    }
  });
  const [menuColunasAberto, setMenuColunasAberto] = useState(false);
  useEffect(() => {
    try {
      window.localStorage.setItem('ark-clientes-colunas-ocultas', JSON.stringify(colunasOcultas));
    } catch {
      // Sem persistência, a escolha vale só nesta visita.
    }
  }, [colunasOcultas]);
  useEffect(() => {
    setPagina(1);
  }, [busca, filtroStatus, filtroTipo, filtroOrigem]);
  const [confirmandoStatusLote, setConfirmandoStatusLote] = useState<{
    alvos: Cliente[];
    ativo: boolean;
  } | null>(null);
  const [processandoLote, setProcessandoLote] = useState(false);

  // Formulário (novo ou edição) e ficha aberta.
  const [formAberto, setFormAberto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [form, setForm] = useState<Formulario>(FORM_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [duplicado, setDuplicado] = useState<{
    codigo: string;
    mensagem: string;
    clienteExistente: { id: string; nome: string | null; ativo: boolean } | null;
  } | null>(null);
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [buscandoCnpj, setBuscandoCnpj] = useState(false);
  const [avisoCnpj, setAvisoCnpj] = useState<{ tipo: 'ok' | 'alerta' | 'erro'; texto: string } | null>(null);
  // Vínculo pendente vindo de lead/pedido (?leadId= / ?pedidoId=).
  const [vinculoPendente, setVinculoPendente] = useState<{ tipo: 'lead' | 'pedido'; registroId: string } | null>(null);

  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [carregandoFicha, setCarregandoFicha] = useState(false);
  const [confirmandoStatus, setConfirmandoStatus] = useState<Cliente | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErroLista(null);
    try {
      const res = await apiFetch('/api/clientes');
      if (!res.ok) throw new Error('falha');
      const dados = await res.json();
      setClientes(Array.isArray(dados) ? dados : []);
    } catch {
      setErroLista('Não foi possível carregar os clientes. Confira a conexão e tente de novo.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Pré-preenchimento pela URL (botão em Leads/Pedidos).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('novo') !== '1') return;
    const documento = somenteDigitos(params.get('documento') || '');
    setForm({
      ...FORM_VAZIO,
      tipo: documento.length === 14 ? 'PJ' : 'PF',
      nome: params.get('nome') || '',
      documento: documento ? mascararDocumento(documento, documento.length === 14 ? 'PJ' : 'PF') : '',
      email: params.get('email') || '',
      telefone: params.get('telefone') ? mascararTelefone(somenteDigitos(params.get('telefone') || '').replace(/^55(?=\d{10,11}$)/, '')) : '',
      origemVenda: params.get('origem') || '',
    });
    const leadId = params.get('leadId');
    const pedidoId = params.get('pedidoId');
    if (leadId) setVinculoPendente({ tipo: 'lead', registroId: leadId });
    if (pedidoId) setVinculoPendente({ tipo: 'pedido', registroId: pedidoId });
    setEditandoId(null);
    setFormAberto(true);
    // Limpa a URL para recarregar a página não reabrir o formulário.
    window.history.replaceState(null, '', '/dashboard/clientes');
  }, []);

  const origensDisponiveis = useMemo(
    () => Array.from(new Set(clientes.map((c) => c.origemVenda).filter(Boolean))) as string[],
    [clientes]
  );

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = somenteDigitos(termo);
    const lista = clientes.filter((c) => {
      if (filtroStatus === 'ativos' && !c.ativo) return false;
      if (filtroStatus === 'inativos' && c.ativo) return false;
      if (filtroTipo !== 'todos' && c.tipo !== filtroTipo) return false;
      if (filtroOrigem !== 'todas' && (c.origemVenda || '') !== filtroOrigem) return false;
      if (!termo) return true;
      if (`${c.nome} ${c.nomeFantasia || ''}`.toLowerCase().includes(termo)) return true;
      if ((c.email || '').toLowerCase().includes(termo)) return true;
      if (`${c.endereco?.cidade || ''} ${c.endereco?.uf || ''}`.toLowerCase().includes(termo)) return true;
      if (digitos.length >= 3 && (c.documento.includes(digitos) || (c.telefone || '').includes(digitos))) return true;
      return false;
    });
    const valor = (c: Cliente): string => {
      switch (ordenacao.campo) {
        case 'tipo':
          return c.tipo;
        case 'documento':
          return c.documento || '';
        case 'telefone':
          return c.telefone || '';
        case 'email':
          return (c.email || '').toLowerCase();
        case 'cidade':
          return `${c.endereco?.cidade || ''}/${c.endereco?.uf || ''}`.toLowerCase();
        case 'origem':
          return c.origemVenda ? rotuloOrigemVenda(c.origemVenda).toLowerCase() : '';
        case 'cadastro':
          return c.criadoEm || '';
        case 'status':
          return c.ativo ? 'Ativo' : 'Inativo';
        default:
          return c.nome.toLowerCase();
      }
    };
    return [...lista].sort(
      (a, b) => valor(a).localeCompare(valor(b), 'pt-BR') * ordenacao.direcao
    );
  }, [clientes, busca, filtroStatus, filtroTipo, filtroOrigem, ordenacao]);

  const totalAtivos = clientes.filter((c) => c.ativo).length;

  function abrirNovo() {
    setForm(FORM_VAZIO);
    setEditandoId(null);
    setErroForm(null);
    setDuplicado(null);
    setAvisoCnpj(null);
    setVinculoPendente(null);
    setFormAberto(true);
  }

  function abrirEdicao(c: Cliente) {
    setForm(formDoCliente(c));
    setEditandoId(c.id);
    setErroForm(null);
    setDuplicado(null);
    setAvisoCnpj(null);
    setVinculoPendente(null);
    setFormAberto(true);
  }

  function fecharForm() {
    setFormAberto(false);
    setErroForm(null);
    setDuplicado(null);
    setAvisoCnpj(null);
  }

  async function buscarCep() {
    const cep = somenteDigitos(form.cep);
    if (cep.length !== 8) {
      setErroForm('Informe um CEP com 8 números para buscar o endereço.');
      return;
    }
    setBuscandoCep(true);
    setErroForm(null);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const dados = await res.json();
      if (!res.ok || dados.erro) {
        setErroForm('CEP não encontrado. Confira o número ou preencha o endereço na mão.');
        return;
      }
      setForm((f) => ({
        ...f,
        logradouro: dados.logradouro || f.logradouro,
        bairro: dados.bairro || f.bairro,
        cidade: dados.localidade || f.cidade,
        uf: dados.uf || f.uf,
        codigoIbge: dados.ibge || f.codigoIbge,
      }));
    } catch {
      setErroForm('Não foi possível consultar o CEP agora. Preencha o endereço na mão.');
    } finally {
      setBuscandoCep(false);
    }
  }

  // Busca a empresa pelo CNPJ (dados públicos da Receita, via
  // backend/BrasilAPI) e pré-preenche o formulário PJ. Só
  // preenche campo vazio: o que o dono já digitou nunca é
  // trocado sem ele ver — divergência vira aviso para conferir.
  // A inscrição estadual não vem dessa fonte: continua manual.
  async function buscarEmpresa() {
    const cnpj = somenteDigitos(form.documento);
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
      const preencher = (atual: string, novo: string | null | undefined, rotulo: string): string => {
        const valor = (novo || '').trim();
        if (!valor) return atual;
        if (!atual.trim()) return valor;
        if (atual.trim().toLowerCase() !== valor.toLowerCase()) {
          divergencias.push(`${rotulo}: na Receita consta "${valor}"`);
        }
        return atual;
      };
      setForm((f) => ({
        ...f,
        nome: preencher(f.nome, dados.razaoSocial, 'Razão social'),
        nomeFantasia: preencher(f.nomeFantasia, dados.nomeFantasia, 'Nome fantasia'),
        email: preencher(f.email, dados.email, 'E-mail'),
        telefone: f.telefone.trim()
          ? preencher(f.telefone, dados.telefone ? mascararTelefone(dados.telefone) : null, 'Telefone')
          : dados.telefone
            ? mascararTelefone(dados.telefone)
            : f.telefone,
        cep: f.cep.trim()
          ? preencher(f.cep, dados.endereco?.cep ? mascararCep(dados.endereco.cep) : null, 'CEP')
          : dados.endereco?.cep
            ? mascararCep(dados.endereco.cep)
            : f.cep,
        logradouro: preencher(f.logradouro, dados.endereco?.logradouro, 'Rua'),
        numero: preencher(f.numero, dados.endereco?.numero, 'Número'),
        complemento: preencher(f.complemento, dados.endereco?.complemento, 'Complemento'),
        bairro: preencher(f.bairro, dados.endereco?.bairro, 'Bairro'),
        cidade: preencher(f.cidade, dados.endereco?.cidade, 'Cidade'),
        uf: preencher(f.uf, dados.endereco?.uf, 'UF'),
        codigoIbge: f.codigoIbge || dados.endereco?.codigoIbge || '',
      }));
      const situacao = (dados.situacaoCadastral || '').toUpperCase();
      const partes: string[] = [];
      if (situacao && situacao !== 'ATIVA') {
        partes.push(`Atenção: situação cadastral na Receita é ${situacao}. Confira antes de vender a prazo.`);
      }
      partes.push('Dados da empresa preenchidos a partir da Receita Federal. Confira e complete a inscrição estadual, que não vem dessa consulta.');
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

  function validarForm(): string | null {
    if (!form.nome.trim()) return form.tipo === 'PJ' ? 'Informe a razão social.' : 'Informe o nome do cliente.';
    if (form.tipo === 'PF' && !cpfValido(form.documento)) return 'CPF inválido. Confira os números digitados.';
    if (form.tipo === 'PJ' && !cnpjValido(form.documento)) return 'CNPJ inválido. Confira os números digitados.';
    const tel = somenteDigitos(form.telefone);
    if (tel && tel.length !== 10 && tel.length !== 11) return 'Telefone inválido. Informe DDD + número.';
    if (form.email.trim() && !emailValido(form.email)) return 'E-mail inválido. Confira o endereço digitado.';
    return null;
  }

  async function salvar(confirmarTelefoneDuplicado = false) {
    const erro = validarForm();
    if (erro) {
      setErroForm(erro);
      return;
    }
    setSalvando(true);
    setErroForm(null);
    if (!confirmarTelefoneDuplicado) setDuplicado(null);
    try {
      const corpo = {
        tipo: form.tipo,
        nome: form.nome.trim(),
        nomeFantasia: form.tipo === 'PJ' ? form.nomeFantasia.trim() || null : null,
        documento: somenteDigitos(form.documento),
        inscricaoEstadual:
          form.tipo === 'PJ' ? (form.ieIsento ? 'ISENTO' : form.inscricaoEstadual.trim() || null) : null,
        email: form.email.trim() || null,
        telefone: somenteDigitos(form.telefone) || null,
        endereco: {
          cep: somenteDigitos(form.cep) || null,
          logradouro: form.logradouro.trim() || null,
          numero: form.numero.trim() || null,
          complemento: form.complemento.trim() || null,
          bairro: form.bairro.trim() || null,
          cidade: form.cidade.trim() || null,
          uf: form.uf.trim() || null,
          codigoIbge: somenteDigitos(form.codigoIbge) || null,
        },
        origemVenda: form.origemVenda || null,
        observacoes: form.observacoes.trim() || null,
        confirmarTelefoneDuplicado,
      };
      const res = await apiFetch(editandoId ? `/api/clientes/cadastro/${editandoId}` : '/api/clientes', {
        method: editandoId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo),
      });
      const dados = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setDuplicado({
          codigo: dados.codigo || '',
          mensagem: dados.error || 'Cliente já cadastrado.',
          clienteExistente: dados.clienteExistente || null,
        });
        return;
      }
      if (!res.ok) {
        setErroForm(dados.error || 'Não foi possível salvar. Tente de novo.');
        return;
      }

      // Veio de lead/pedido: vincula o registro ao cliente salvo.
      if (vinculoPendente && dados.id) {
        try {
          await apiFetch(`/api/clientes/cadastro/${dados.id}/vincular`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(vinculoPendente),
          });
        } catch {
          // O cadastro salvou; o vínculo pode ser refeito depois.
        }
        setVinculoPendente(null);
      }

      setAviso(editandoId ? 'Cliente atualizado.' : 'Cliente cadastrado.');
      fecharForm();
      await carregar();
    } catch {
      setErroForm('Não foi possível salvar. Confira a conexão e tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  async function abrirFicha(c: Cliente) {
    setCarregandoFicha(true);
    setFicha(null);
    try {
      const res = await apiFetch(`/api/clientes/cadastro/${c.id}/ficha`);
      if (!res.ok) throw new Error('falha');
      setFicha(await res.json());
    } catch {
      setAviso('Não foi possível carregar a ficha do cliente.');
    } finally {
      setCarregandoFicha(false);
    }
  }

  async function alternarStatus(c: Cliente) {
    try {
      const res = await apiFetch(`/api/clientes/cadastro/${c.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ativo: !c.ativo }),
      });
      if (!res.ok) throw new Error('falha');
      setAviso(c.ativo ? 'Cliente inativado. O histórico continua guardado.' : 'Cliente reativado.');
      setSelecionados((v) => v.filter((id) => id !== c.id));
      setConfirmandoStatus(null);
      setFicha(null);
      await carregar();
    } catch {
      setAviso('Não foi possível mudar o status do cliente.');
      setConfirmandoStatus(null);
    }
  }

  // Inativar/reativar em lote: mesmo endpoint do botão individual,
  // um cliente por vez, só depois da confirmação na página.
  async function alternarStatusLote() {
    if (!confirmandoStatusLote || processandoLote) return;
    const { alvos, ativo } = confirmandoStatusLote;
    setProcessandoLote(true);
    let feitos = 0;
    for (const c of alvos) {
      try {
        const res = await apiFetch(`/api/clientes/cadastro/${c.id}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ativo }),
        });
        if (res.ok) feitos += 1;
      } catch {
        // Conta no resumo final; não interrompe os demais.
      }
    }
    setProcessandoLote(false);
    setConfirmandoStatusLote(null);
    setSelecionados([]);
    setAviso(
      feitos === alvos.length
        ? `${feitos} cliente(s) ${ativo ? 'reativado(s)' : 'inativado(s)'}. O histórico continua guardado.`
        : `${feitos} de ${alvos.length} cliente(s) ${ativo ? 'reativado(s)' : 'inativado(s)'} — confira a lista e tente os restantes de novo.`
    );
    await carregar();
  }

  // --- Tabela modelo SG: paginação, seleção e colunas ---
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / CLIENTES_POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const clientesPagina = filtrados.slice(
    (paginaAtual - 1) * CLIENTES_POR_PAGINA,
    paginaAtual * CLIENTES_POR_PAGINA
  );
  const colunasVisiveis = COLUNAS_CLIENTES.filter((c) => !colunasOcultas.includes(c.id));
  const clientesSelecionados = clientes.filter((c) => selecionados.includes(c.id));
  const clienteSelecionado = clientesSelecionados.length === 1 ? clientesSelecionados[0] : null;
  const todasPaginaSelecionadas =
    clientesPagina.length > 0 && clientesPagina.every((c) => selecionados.includes(c.id));
  function alternarSelecao(id: string) {
    setSelecionados((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));
  }
  function alternarOrdenacao(campo: string) {
    setOrdenacao((v) =>
      v.campo === campo
        ? { campo, direcao: v.direcao === 1 ? -1 : 1 }
        : { campo, direcao: campo === 'cadastro' ? -1 : 1 }
    );
  }
  const temFiltro =
    Boolean(busca.trim()) || filtroStatus !== 'ativos' || filtroTipo !== 'todos' || filtroOrigem !== 'todas';
  function limparFiltros() {
    setBusca('');
    setFiltroStatus('ativos');
    setFiltroTipo('todos');
    setFiltroOrigem('todas');
  }
  const botaoBarra =
    'min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-bold text-emerald-50 hover:bg-white/20 transition-all';
  const botaoBarraPrimario =
    'min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-black uppercase tracking-wider text-emerald-950 hover:bg-amber-400 transition-all';
  const paginacao = (posicao: string) => (
    <div key={posicao} className="flex flex-wrap items-center gap-2 text-sm text-zinc-600">
      <span className="font-medium">
        {filtrados.length === 0
          ? '0 itens'
          : `${(paginaAtual - 1) * CLIENTES_POR_PAGINA + 1}–${Math.min(
              paginaAtual * CLIENTES_POR_PAGINA,
              filtrados.length
            )} de ${filtrados.length} itens`}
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
  const celulaCliente = (c: Cliente, id: string) => {
    switch (id) {
      case 'nome':
        return (
          <span className="block min-w-[180px]">
            <span className="block font-serif font-black text-zinc-900 break-words">{c.nome}</span>
            {c.nomeFantasia && (
              <span className="block text-xs text-zinc-500 font-medium break-words">{c.nomeFantasia}</span>
            )}
          </span>
        );
      case 'tipo':
        return (
          <span className="whitespace-nowrap text-[10px] font-black bg-zinc-100 text-zinc-600 border border-zinc-200 px-1.5 py-0.5 rounded uppercase">
            {c.tipo === 'PJ' ? 'Empresa' : 'Pessoa física'}
          </span>
        );
      case 'documento':
        return (
          <span className="whitespace-nowrap text-zinc-700 font-bold">
            {mascararDocumento(c.documento, c.tipo)}
            {c.inscricaoEstadual && (
              <span className="block text-xs font-medium text-zinc-400">IE: {c.inscricaoEstadual}</span>
            )}
          </span>
        );
      case 'telefone':
        return c.telefone ? (
          <span className="whitespace-nowrap text-zinc-700 font-bold">{mascararTelefone(c.telefone)}</span>
        ) : (
          <span className="text-zinc-300">—</span>
        );
      case 'email':
        return c.email ? (
          <span className="block max-w-[220px] truncate text-zinc-600" title={c.email}>{c.email}</span>
        ) : (
          <span className="text-zinc-300">—</span>
        );
      case 'cidade':
        return c.endereco?.cidade || c.endereco?.uf ? (
          <span className="whitespace-nowrap text-zinc-600">
            {[c.endereco.cidade, c.endereco.uf].filter(Boolean).join('/')}
          </span>
        ) : (
          <span className="text-zinc-300">—</span>
        );
      case 'origem':
        return c.origemVenda ? (
          <span className="whitespace-nowrap text-emerald-700 font-bold">{rotuloOrigemVenda(c.origemVenda)}</span>
        ) : (
          <span className="text-zinc-300">—</span>
        );
      case 'cadastro':
        return <span className="whitespace-nowrap text-zinc-600">{formatarData(c.criadoEm)}</span>;
      case 'status':
        return c.ativo ? (
          <span className="inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
            Ativo
          </span>
        ) : (
          <span className="inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
            Inativo
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className={`space-y-5 ${selecionados.length > 0 ? 'pb-32' : ''}`}>
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-2xl font-black text-emerald-950 tracking-tight">Clientes</h1>
          <p className="text-xs text-zinc-500 font-medium mt-0.5">
            Cadastro de clientes do pátio · {totalAtivos} ativo{totalAtivos === 1 ? '' : 's'}
            {clientes.length > totalAtivos ? ` · ${clientes.length - totalAtivos} inativo${clientes.length - totalAtivos === 1 ? '' : 's'}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={carregar}
          className="min-h-11 inline-flex items-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold px-4 rounded-xl transition-all"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Atualizar
        </button>
        <button
          type="button"
          onClick={abrirNovo}
          className="min-h-11 inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black uppercase tracking-wider px-4 rounded-xl transition-all shadow-sm"
        >
          <Plus className="w-4 h-4" /> Novo cliente
        </button>
      </div>

      {aviso && (
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold px-4 py-3 rounded-2xl">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{aviso}</span>
          <button type="button" aria-label="Fechar aviso" onClick={() => setAviso(null)} className="min-h-11 min-w-11 flex items-center justify-center">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Busca e filtros (tabela modelo SG) */}
      <div className="bg-white border border-zinc-200 rounded-2xl shadow-sm p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Pesquisar registro: nome, CPF/CNPJ, telefone, e-mail ou cidade"
              className={`${inputClasse} pl-9`}
            />
          </div>
          <select
            aria-label="Filtrar por situação"
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value as 'ativos' | 'inativos' | 'todos')}
            className={`${inputClasse} lg:w-44`}
          >
            <option value="ativos">Só ativos</option>
            <option value="inativos">Só inativos</option>
            <option value="todos">Ativos e inativos</option>
          </select>
          <select
            aria-label="Filtrar por tipo"
            value={filtroTipo}
            onChange={(e) => setFiltroTipo(e.target.value as 'todos' | 'PF' | 'PJ')}
            className={`${inputClasse} lg:w-44`}
          >
            <option value="todos">PF e PJ</option>
            <option value="PF">Pessoa física</option>
            <option value="PJ">Empresa (PJ)</option>
          </select>
          <select
            aria-label="Filtrar por origem"
            value={filtroOrigem}
            onChange={(e) => setFiltroOrigem(e.target.value)}
            className={`${inputClasse} lg:w-44`}
          >
            <option value="todas">Todas as origens</option>
            {origensDisponiveis.map((o) => (
              <option key={o} value={o}>{rotuloOrigemVenda(o)}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={limparFiltros}
            disabled={!temFiltro}
            className="min-h-11 inline-flex items-center justify-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 disabled:opacity-40 text-zinc-700 text-xs font-bold px-4 rounded-xl transition-all"
          >
            <X className="w-4 h-4" /> Limpar filtros
          </button>
        </div>
        <p className="text-sm text-zinc-600 font-medium border-t border-zinc-100 pt-3">
          <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">
            Relatório rápido&nbsp;&nbsp;
          </span>
          <strong>{filtrados.length} cliente(s)</strong> no filtro ·{' '}
          <strong>{filtrados.filter((c) => c.ativo).length} ativo(s)</strong> ·{' '}
          <strong>{filtrados.filter((c) => !c.ativo).length} inativo(s)</strong> ·{' '}
          {filtrados.filter((c) => c.tipo === 'PF').length} PF ·{' '}
          {filtrados.filter((c) => c.tipo === 'PJ').length} PJ
          {temFiltro && (
            <span className="text-zinc-400"> · filtro ativo sobre {clientes.length} cliente(s) carregado(s)</span>
          )}
        </p>
      </div>

      {/* Lista em tabela modelo SG (clique na linha abre a ficha) */}
      {carregando ? (
        <div className="bg-white border border-zinc-200 rounded-2xl p-10 text-center text-zinc-500 text-sm font-medium flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando clientes...
        </div>
      ) : erroLista ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-rose-800 text-sm font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {erroLista}
        </div>
      ) : filtrados.length === 0 ? (
        <div className="bg-white border border-dashed border-zinc-300 rounded-2xl p-10 text-center space-y-2">
          <UserRound className="w-8 h-8 text-zinc-300 mx-auto" />
          <p className="text-sm font-bold text-zinc-700">
            {clientes.length === 0 ? 'Nenhum cliente cadastrado ainda.' : 'Nenhum cliente encontrado nesse filtro.'}
          </p>
          <p className="text-xs text-zinc-500">
            {clientes.length === 0
              ? 'Cadastre o primeiro cliente ou use o botão "Cadastrar como cliente" em Leads e Pedidos.'
              : 'Confira o termo buscado ou limpe os filtros. O padrão mostra só clientes ativos.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {paginacao('topo')}
          <div className="relative bg-white border border-zinc-200 rounded-2xl shadow-sm">
            <div className="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-100">
              <h3 className="font-serif text-base font-black text-emerald-950">Clientes</h3>
              <span className="text-xs font-bold text-zinc-400">
                Selecione um cliente para ver as ações · clique na linha abre a ficha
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
                    {COLUNAS_CLIENTES.map((coluna) => (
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
                              e.target.checked ? v.filter((x) => x !== coluna.id) : [...v, coluna.id]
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
                        aria-label="Selecionar clientes desta página"
                        className="h-5 w-5 accent-amber-500"
                        checked={todasPaginaSelecionadas}
                        onChange={(e) =>
                          setSelecionados((v) =>
                            e.target.checked
                              ? Array.from(new Set([...v, ...clientesPagina.map((c) => c.id)]))
                              : v.filter((id) => !clientesPagina.some((c) => c.id === id))
                          )
                        }
                      />
                    </th>
                    {colunasVisiveis.map((coluna) => (
                      <th key={coluna.id} className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => alternarOrdenacao(coluna.id)}
                          className="inline-flex min-h-8 items-center gap-1 uppercase tracking-wider hover:text-amber-400"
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
                  {clientesPagina.map((c) => {
                    const selecionado = selecionados.includes(c.id);
                    return (
                      <tr
                        key={c.id}
                        onClick={() => abrirFicha(c)}
                        className={`cursor-pointer border-b border-zinc-100 transition-colors hover:bg-emerald-50/60 ${
                          selecionado ? 'bg-emerald-50' : 'bg-white'
                        } ${c.ativo ? '' : 'opacity-60'}`}
                      >
                        <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Selecionar cliente ${c.nome}`}
                            className="h-5 w-5 accent-emerald-900"
                            checked={selecionado}
                            onChange={() => alternarSelecao(c.id)}
                          />
                        </td>
                        {colunasVisiveis.map((coluna) => (
                          <td key={coluna.id} className="px-3 py-3">
                            {celulaCliente(c, coluna.id)}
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

      {/* Barra inferior de ações ao selecionar (modelo SG) */}
      {selecionados.length > 0 && !ficha && !carregandoFicha && !formAberto && !confirmandoStatus && !confirmandoStatusLote && (
        <div className="fixed inset-x-0 bottom-0 z-[70] px-3 pb-3 sm:px-6 sm:pb-5">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-2 rounded-3xl bg-emerald-950/95 p-3 shadow-2xl ring-1 ring-white/20 backdrop-blur">
            <span className="px-2 text-sm font-black text-white">
              {selecionados.length} cliente(s) selecionado(s)
            </span>
            {clienteSelecionado && (
              <>
                <button type="button" onClick={() => abrirFicha(clienteSelecionado)} className={botaoBarraPrimario}>
                  <UserRound className="w-4 h-4" /> Ficha
                </button>
                <button type="button" onClick={() => abrirEdicao(clienteSelecionado)} className={botaoBarra}>
                  <Pencil className="w-4 h-4" /> Editar
                </button>
                {linkWhatsApp(clienteSelecionado.telefone) && (
                  <a
                    href={linkWhatsApp(clienteSelecionado.telefone) as string}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={botaoBarra}
                  >
                    <MessageCircle className="w-4 h-4" /> WhatsApp
                  </a>
                )}
                <a href={`/dashboard/orcamentos?novo=1&clienteId=${clienteSelecionado.id}`} className={botaoBarra}>
                  <FileText className="w-4 h-4" /> Novo orçamento
                </a>
                <a
                  href={`/dashboard/site?aba=frete&nome=${encodeURIComponent(clienteSelecionado.nome)}&telefone=${encodeURIComponent(clienteSelecionado.telefone || '')}`}
                  className={botaoBarra}
                >
                  <Truck className="w-4 h-4" /> Cotação de frete
                </a>
                <button type="button" onClick={() => setConfirmandoStatus(clienteSelecionado)} className={botaoBarra}>
                  {clienteSelecionado.ativo ? <UserX className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                  {clienteSelecionado.ativo ? 'Inativar' : 'Reativar'}
                </button>
              </>
            )}
            {clientesSelecionados.length > 1 && clientesSelecionados.some((c) => c.ativo) && (
              <button
                type="button"
                onClick={() =>
                  setConfirmandoStatusLote({ alvos: clientesSelecionados.filter((c) => c.ativo), ativo: false })
                }
                className={botaoBarra}
              >
                <UserX className="w-4 h-4" /> Inativar ativos ({clientesSelecionados.filter((c) => c.ativo).length})
              </button>
            )}
            {clientesSelecionados.length > 1 && clientesSelecionados.some((c) => !c.ativo) && (
              <button
                type="button"
                onClick={() =>
                  setConfirmandoStatusLote({ alvos: clientesSelecionados.filter((c) => !c.ativo), ativo: true })
                }
                className={botaoBarra}
              >
                <UserCheck className="w-4 h-4" /> Reativar inativos ({clientesSelecionados.filter((c) => !c.ativo).length})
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
      )}

      {/* Confirmação de inativar/reativar em lote */}
      {confirmandoStatusLote && (
        <div className="fixed inset-0 z-[80] bg-zinc-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3 shadow-xl">
            <h3 className="font-serif font-black text-zinc-900">
              {confirmandoStatusLote.ativo ? 'Reativar' : 'Inativar'} {confirmandoStatusLote.alvos.length} cliente(s)?
            </h3>
            <p className="text-xs text-zinc-500 leading-relaxed">
              {confirmandoStatusLote.ativo
                ? 'Eles voltam a aparecer nas listas de uso.'
                : 'Eles saem das listas de uso, mas cadastros e históricos continuam guardados. Dá para reativar depois.'}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmandoStatusLote(null)}
                disabled={processandoLote}
                className="min-h-11 flex-1 bg-white border border-zinc-200 hover:bg-zinc-100 disabled:opacity-50 text-zinc-700 text-xs font-bold rounded-xl transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={alternarStatusLote}
                disabled={processandoLote}
                className={`min-h-11 flex-1 inline-flex items-center justify-center gap-2 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all disabled:opacity-50 ${
                  confirmandoStatusLote.ativo ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {processandoLote && <Loader2 className="w-4 h-4 animate-spin" />}
                {processandoLote ? 'Aplicando…' : confirmandoStatusLote.ativo ? 'Sim, reativar' : 'Sim, inativar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmação de inativar/reativar */}
      {confirmandoStatus && (
        <div className="fixed inset-0 z-40 bg-zinc-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3 shadow-xl">
            <h3 className="font-serif font-black text-zinc-900">
              {confirmandoStatus.ativo ? 'Inativar cliente?' : 'Reativar cliente?'}
            </h3>
            <p className="text-xs text-zinc-500 leading-relaxed">
              {confirmandoStatus.ativo
                ? `${confirmandoStatus.nome} sai das listas de uso, mas o cadastro e o histórico (pedidos, cotações e leads) continuam guardados. Dá para reativar depois.`
                : `${confirmandoStatus.nome} volta a aparecer nas listas de uso.`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmandoStatus(null)}
                className="min-h-11 flex-1 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold rounded-xl transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => alternarStatus(confirmandoStatus)}
                className={`min-h-11 flex-1 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all ${
                  confirmandoStatus.ativo ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {confirmandoStatus.ativo ? 'Sim, inativar' : 'Sim, reativar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Formulário novo/editar */}
      {formAberto && (
        <div className="fixed inset-0 z-40 bg-zinc-950/50 overflow-y-auto p-3 sm:p-6">
          <div className="bg-white rounded-2xl w-full max-w-2xl mx-auto shadow-xl">
            <div className="flex items-center gap-3 px-5 py-4 border-b border-zinc-100">
              <h3 className="font-serif font-black text-lg text-emerald-950 flex-1">
                {editandoId ? 'Editar cliente' : 'Novo cliente'}
              </h3>
              <button
                type="button"
                aria-label="Fechar formulário"
                onClick={fecharForm}
                className="min-h-11 min-w-11 flex items-center justify-center rounded-xl border border-zinc-200 hover:bg-zinc-100 text-zinc-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-4">
              {/* Tipo PF/PJ */}
              <div className="grid grid-cols-2 gap-2">
                {(['PF', 'PJ'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() =>
                      setForm((f) => ({ ...f, tipo: t, documento: mascararDocumento(f.documento, t) }))
                    }
                    className={`min-h-11 rounded-xl text-xs font-black uppercase tracking-wider border transition-all ${
                      form.tipo === t
                        ? 'bg-emerald-700 border-emerald-700 text-white'
                        : 'bg-white border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                    }`}
                  >
                    {t === 'PF' ? 'Pessoa física' : 'Empresa (PJ)'}
                  </button>
                ))}
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className={rotuloClasse}>{form.tipo === 'PJ' ? 'Razão social *' : 'Nome completo *'}</label>
                  <input
                    value={form.nome}
                    onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
                    className={inputClasse}
                    placeholder={form.tipo === 'PJ' ? 'Ex.: Fazenda Boa Vista LTDA' : 'Ex.: José da Silva'}
                  />
                </div>
                {form.tipo === 'PJ' && (
                  <div className="sm:col-span-2">
                    <label className={rotuloClasse}>Nome fantasia</label>
                    <input
                      value={form.nomeFantasia}
                      onChange={(e) => setForm((f) => ({ ...f, nomeFantasia: e.target.value }))}
                      className={inputClasse}
                      placeholder="Nome pelo qual a empresa é conhecida"
                    />
                  </div>
                )}
                <div>
                  <label className={rotuloClasse}>{form.tipo === 'PJ' ? 'CNPJ *' : 'CPF *'}</label>
                  <input
                    value={form.documento}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, documento: mascararDocumento(e.target.value, f.tipo) }))
                    }
                    inputMode="numeric"
                    className={inputClasse}
                    placeholder={form.tipo === 'PJ' ? '00.000.000/0001-00' : '000.000.000-00'}
                  />
                  {form.tipo === 'PJ' && (
                    <button
                      type="button"
                      onClick={buscarEmpresa}
                      disabled={buscandoCnpj}
                      className="min-h-11 mt-2 w-full inline-flex items-center justify-center gap-1.5 bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-800 text-xs font-bold px-3 rounded-xl transition-all disabled:opacity-50"
                    >
                      {buscandoCnpj ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Building2 className="w-3.5 h-3.5" />}
                      {buscandoCnpj ? 'Buscando empresa…' : 'Buscar empresa pelo CNPJ'}
                    </button>
                  )}
                </div>
                {form.tipo === 'PJ' ? (
                  <div>
                    <label className={rotuloClasse}>Inscrição estadual</label>
                    <div className="flex gap-2">
                      <input
                        value={form.ieIsento ? 'ISENTO' : form.inscricaoEstadual}
                        disabled={form.ieIsento}
                        onChange={(e) => setForm((f) => ({ ...f, inscricaoEstadual: e.target.value }))}
                        className={`${inputClasse} disabled:bg-zinc-50 disabled:text-zinc-400`}
                        placeholder="Número da IE"
                      />
                      <label className="min-h-11 inline-flex items-center gap-1.5 text-xs font-bold text-zinc-600 whitespace-nowrap cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.ieIsento}
                          onChange={(e) => setForm((f) => ({ ...f, ieIsento: e.target.checked }))}
                          className="w-4 h-4 accent-emerald-700"
                        />
                        Isento
                      </label>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className={rotuloClasse}>Origem</label>
                    <select
                      value={form.origemVenda}
                      onChange={(e) => setForm((f) => ({ ...f, origemVenda: e.target.value }))}
                      className={inputClasse}
                    >
                      <option value="">Direto / não registrada</option>
                      {ORIGENS_VENDA.map((o) => (
                        <option key={o.valor} value={o.valor}>{o.rotulo}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className={rotuloClasse}>WhatsApp / telefone</label>
                  <input
                    value={form.telefone}
                    onChange={(e) => setForm((f) => ({ ...f, telefone: mascararTelefone(e.target.value) }))}
                    inputMode="tel"
                    className={inputClasse}
                    placeholder="(77) 99999-9999"
                  />
                </div>
                <div>
                  <label className={rotuloClasse}>E-mail</label>
                  <input
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    inputMode="email"
                    className={inputClasse}
                    placeholder="cliente@email.com"
                  />
                </div>
                {form.tipo === 'PJ' && (
                  <div>
                    <label className={rotuloClasse}>Origem</label>
                    <select
                      value={form.origemVenda}
                      onChange={(e) => setForm((f) => ({ ...f, origemVenda: e.target.value }))}
                      className={inputClasse}
                    >
                      <option value="">Direto / não registrada</option>
                      {ORIGENS_VENDA.map((o) => (
                        <option key={o.valor} value={o.valor}>{o.rotulo}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {avisoCnpj && (
                <div
                  className={`flex items-start gap-2 text-xs font-bold px-4 py-3 rounded-2xl border ${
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

              {/* Endereço */}
              <div className="border-t border-zinc-100 pt-4 space-y-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-emerald-800">Endereço</h4>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="flex gap-2 sm:col-span-1">
                    <div className="flex-1">
                      <label className={rotuloClasse}>CEP</label>
                      <input
                        value={form.cep}
                        onChange={(e) => setForm((f) => ({ ...f, cep: mascararCep(e.target.value) }))}
                        inputMode="numeric"
                        className={inputClasse}
                        placeholder="45075-375"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={buscarCep}
                      disabled={buscandoCep}
                      className="min-h-11 self-end inline-flex items-center gap-1 bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-800 text-xs font-bold px-3 rounded-xl transition-all disabled:opacity-50"
                    >
                      {buscandoCep ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                      Buscar
                    </button>
                  </div>
                  <div className="sm:col-span-2">
                    <label className={rotuloClasse}>Rua / logradouro</label>
                    <input
                      value={form.logradouro}
                      onChange={(e) => setForm((f) => ({ ...f, logradouro: e.target.value }))}
                      className={inputClasse}
                    />
                  </div>
                  <div>
                    <label className={rotuloClasse}>Número</label>
                    <input
                      value={form.numero}
                      onChange={(e) => setForm((f) => ({ ...f, numero: e.target.value }))}
                      className={inputClasse}
                    />
                  </div>
                  <div>
                    <label className={rotuloClasse}>Complemento</label>
                    <input
                      value={form.complemento}
                      onChange={(e) => setForm((f) => ({ ...f, complemento: e.target.value }))}
                      className={inputClasse}
                      placeholder="Quadra, lote, referência..."
                    />
                  </div>
                  <div>
                    <label className={rotuloClasse}>Bairro</label>
                    <input
                      value={form.bairro}
                      onChange={(e) => setForm((f) => ({ ...f, bairro: e.target.value }))}
                      className={inputClasse}
                    />
                  </div>
                  <div>
                    <label className={rotuloClasse}>Cidade</label>
                    <input
                      value={form.cidade}
                      onChange={(e) => setForm((f) => ({ ...f, cidade: e.target.value }))}
                      className={inputClasse}
                    />
                  </div>
                  <div>
                    <label className={rotuloClasse}>UF</label>
                    <input
                      value={form.uf}
                      onChange={(e) => setForm((f) => ({ ...f, uf: e.target.value.toUpperCase().slice(0, 2) }))}
                      className={inputClasse}
                      placeholder="BA"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className={rotuloClasse}>Observações</label>
                <textarea
                  value={form.observacoes}
                  onChange={(e) => setForm((f) => ({ ...f, observacoes: e.target.value }))}
                  rows={2}
                  className={`${inputClasse} resize-y`}
                  placeholder="Ex.: entrega na fazenda pela estrada de terra; falar com o gerente."
                />
              </div>

              {erroForm && (
                <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold px-4 py-3 rounded-2xl">
                  <AlertCircle className="w-4 h-4 shrink-0" /> {erroForm}
                </div>
              )}

              {duplicado && (
                <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold px-4 py-3 rounded-2xl space-y-2">
                  <p className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {duplicado.mensagem}
                    {duplicado.clienteExistente?.nome ? ` (${duplicado.clienteExistente.nome})` : ''}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {duplicado.clienteExistente && (
                      <button
                        type="button"
                        onClick={() => {
                          const existente = clientes.find((c) => c.id === duplicado.clienteExistente?.id);
                          fecharForm();
                          if (existente) abrirFicha(existente);
                        }}
                        className="min-h-11 bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-xs font-bold px-3.5 rounded-xl transition-all"
                      >
                        Abrir o cliente existente
                      </button>
                    )}
                    {duplicado.codigo === 'TELEFONE_DUPLICADO' && (
                      <button
                        type="button"
                        onClick={() => salvar(true)}
                        disabled={salvando}
                        className="min-h-11 bg-amber-600 hover:bg-amber-700 text-white text-xs font-black uppercase tracking-wider px-3.5 rounded-xl transition-all disabled:opacity-50"
                      >
                        Cadastrar mesmo assim
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-2 px-5 py-4 border-t border-zinc-100">
              <button
                type="button"
                onClick={fecharForm}
                className="min-h-11 flex-1 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold rounded-xl transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => salvar(false)}
                disabled={salvando}
                className="min-h-11 flex-1 inline-flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all disabled:opacity-50"
              >
                {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
                {editandoId ? 'Salvar alterações' : 'Cadastrar cliente'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ficha do cliente */}
      {(ficha || carregandoFicha) && (
        <div className="fixed inset-0 z-40 bg-zinc-950/50 overflow-y-auto p-3 sm:p-6">
          <div className="bg-white rounded-2xl w-full max-w-2xl mx-auto shadow-xl">
            <div className="flex items-center gap-3 px-5 py-4 border-b border-zinc-100">
              <h3 className="font-serif font-black text-lg text-emerald-950 flex-1 break-words">
                {ficha ? ficha.cliente.nome : 'Ficha do cliente'}
              </h3>
              <button
                type="button"
                aria-label="Fechar ficha"
                onClick={() => setFicha(null)}
                className="min-h-11 min-w-11 flex items-center justify-center rounded-xl border border-zinc-200 hover:bg-zinc-100 text-zinc-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-4">
              {carregandoFicha || !ficha ? (
                <p className="text-sm text-zinc-500 font-medium flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Carregando ficha...
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-3">
                      <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">Total comprado</p>
                      <p className="font-serif font-black text-emerald-950">{formatarReais(ficha.resumo.totalCompradoCentavos)}</p>
                    </div>
                    <div className="bg-zinc-50 border border-zinc-100 rounded-2xl p-3">
                      <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">Pedidos</p>
                      <p className="font-serif font-black text-zinc-900">{ficha.resumo.pedidos}</p>
                    </div>
                    <div className="bg-zinc-50 border border-zinc-100 rounded-2xl p-3">
                      <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">Cotações</p>
                      <p className="font-serif font-black text-zinc-900">{ficha.resumo.cotacoes}</p>
                    </div>
                    <div className="bg-zinc-50 border border-zinc-100 rounded-2xl p-3">
                      <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">Última compra</p>
                      <p className="font-serif font-black text-zinc-900">{formatarData(ficha.resumo.ultimaCompraEm)}</p>
                    </div>
                  </div>

                  <div className="text-xs text-zinc-500 font-medium space-y-0.5">
                    <p>
                      {ficha.cliente.tipo === 'PJ' ? 'CNPJ' : 'CPF'}:{' '}
                      <span className="text-zinc-800 font-bold">
                        {mascararDocumento(ficha.cliente.documento, ficha.cliente.tipo)}
                      </span>
                      {ficha.cliente.inscricaoEstadual ? <> · IE: <span className="text-zinc-800 font-bold">{ficha.cliente.inscricaoEstadual}</span></> : null}
                      {' '}· Cadastrado em {formatarData(ficha.cliente.criadoEm)}
                      {!ficha.cliente.ativo && <span className="text-rose-700 font-bold"> · Inativo</span>}
                    </p>
                    {(ficha.cliente.endereco?.logradouro || ficha.cliente.endereco?.cidade) && (
                      <p>
                        Endereço:{' '}
                        <span className="text-zinc-800 font-bold">
                          {[
                            ficha.cliente.endereco.logradouro,
                            ficha.cliente.endereco.numero,
                            ficha.cliente.endereco.complemento,
                            ficha.cliente.endereco.bairro,
                            [ficha.cliente.endereco.cidade, ficha.cliente.endereco.uf].filter(Boolean).join('/'),
                            ficha.cliente.endereco.cep ? mascararCep(ficha.cliente.endereco.cep) : null,
                          ]
                            .filter(Boolean)
                            .join(', ')}
                        </span>
                      </p>
                    )}
                    {ficha.cliente.observacoes && <p>Obs.: <span className="text-zinc-800 font-bold">{ficha.cliente.observacoes}</span></p>}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {linkWhatsApp(ficha.cliente.telefone) && (
                      <a
                        href={linkWhatsApp(ficha.cliente.telefone) as string}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-11 inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-3.5 rounded-xl transition-all"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                      </a>
                    )}
                    {/* 🧾 Novo orçamento para este cliente (Etapa 2) */}
                    <a
                      href={`/dashboard/orcamentos?novo=1&clienteId=${ficha.cliente.id}`}
                      className="min-h-11 inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 text-xs font-bold px-3.5 rounded-xl transition-all"
                    >
                      Novo orçamento
                    </a>
                    <a
                      href={`/dashboard/site?aba=frete&nome=${encodeURIComponent(ficha.cliente.nome)}&telefone=${encodeURIComponent(ficha.cliente.telefone || '')}`}
                      className="min-h-11 inline-flex items-center gap-1.5 bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-800 text-xs font-bold px-3.5 rounded-xl transition-all"
                    >
                      Nova cotação de frete
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        const c = ficha.cliente;
                        setFicha(null);
                        abrirEdicao(c);
                      }}
                      className="min-h-11 inline-flex items-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold px-3.5 rounded-xl transition-all"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Editar cadastro
                    </button>
                  </div>

                  <div className="space-y-3">
                    <h4 className="text-xs font-black uppercase tracking-wider text-emerald-800">
                      Pedidos ({ficha.pedidos.length})
                    </h4>
                    {ficha.pedidos.length === 0 ? (
                      <p className="text-xs text-zinc-400 font-medium">Nenhum pedido deste cliente ainda.</p>
                    ) : (
                      ficha.pedidos.map((p) => (
                        <div key={p.id} className="flex flex-wrap items-center gap-2 bg-zinc-50 border border-zinc-100 rounded-xl px-3 py-2.5 text-xs">
                          <span className="font-black text-zinc-800">{p.numero || p.id}</span>
                          <span className="text-zinc-500 font-medium">{formatarData(p.criadoEm)}</span>
                          <span className="text-zinc-600 font-bold">{STATUS_PEDIDO[p.status || ''] || p.status || '—'}</span>
                          <span className="ml-auto font-black text-emerald-800">{formatarReais(p.totalCentavos)}</span>
                        </div>
                      ))
                    )}

                    <h4 className="text-xs font-black uppercase tracking-wider text-emerald-800 pt-1">
                      Cotações de frete ({ficha.cotacoes.length})
                    </h4>
                    {ficha.cotacoes.length === 0 ? (
                      <p className="text-xs text-zinc-400 font-medium">Nenhuma cotação deste cliente ainda.</p>
                    ) : (
                      ficha.cotacoes.map((c) => (
                        <div key={c.codigo} className="flex flex-wrap items-center gap-2 bg-zinc-50 border border-zinc-100 rounded-xl px-3 py-2.5 text-xs">
                          <span className="font-black text-zinc-800">{c.codigo}</span>
                          <span className="text-zinc-500 font-medium">{formatarData(c.criadoEm)}</span>
                          {c.destino && <span className="text-zinc-600 font-bold">{c.destino}</span>}
                          <span className="ml-auto font-black text-emerald-800">{formatarReais(c.valorCentavos)}</span>
                        </div>
                      ))
                    )}

                    <h4 className="text-xs font-black uppercase tracking-wider text-emerald-800 pt-1">
                      Simulações / leads ({ficha.leads.length})
                    </h4>
                    {ficha.leads.length === 0 ? (
                      <p className="text-xs text-zinc-400 font-medium">Nenhuma simulação deste cliente ainda.</p>
                    ) : (
                      ficha.leads.map((l) => (
                        <div key={l.id} className="flex flex-wrap items-center gap-2 bg-zinc-50 border border-zinc-100 rounded-xl px-3 py-2.5 text-xs">
                          <span className="font-black text-zinc-800">{l.nome || 'Sem nome'}</span>
                          <span className="text-zinc-500 font-medium">{formatarData(l.criadoEm)}</span>
                          {l.localidade && <span className="text-zinc-600 font-bold">{l.localidade}</span>}
                        </div>
                      ))
                    )}

                    <p className="text-[11px] text-zinc-400 font-medium pt-1">
                      Orçamentos e notas fiscais entram nesta ficha nas próximas etapas do módulo comercial.
                    </p>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
