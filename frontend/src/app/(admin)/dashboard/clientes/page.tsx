'use client';

// ============================================================
// 👥 CLIENTES (Módulo Comercial — Etapa 1)
// ------------------------------------------------------------
// Cadastro de clientes do pátio: lista com busca, novo/editar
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
  CheckCircle,
  Loader2,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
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
  const [mostrarInativos, setMostrarInativos] = useState(false);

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

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = somenteDigitos(termo);
    return clientes.filter((c) => {
      if (!mostrarInativos && !c.ativo) return false;
      if (!termo) return true;
      if (`${c.nome} ${c.nomeFantasia || ''}`.toLowerCase().includes(termo)) return true;
      if ((c.email || '').toLowerCase().includes(termo)) return true;
      if (digitos.length >= 3 && (c.documento.includes(digitos) || (c.telefone || '').includes(digitos))) return true;
      return false;
    });
  }, [clientes, busca, mostrarInativos]);

  const totalAtivos = clientes.filter((c) => c.ativo).length;

  function abrirNovo() {
    setForm(FORM_VAZIO);
    setEditandoId(null);
    setErroForm(null);
    setDuplicado(null);
    setVinculoPendente(null);
    setFormAberto(true);
  }

  function abrirEdicao(c: Cliente) {
    setForm(formDoCliente(c));
    setEditandoId(c.id);
    setErroForm(null);
    setDuplicado(null);
    setVinculoPendente(null);
    setFormAberto(true);
  }

  function fecharForm() {
    setFormAberto(false);
    setErroForm(null);
    setDuplicado(null);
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
      setConfirmandoStatus(null);
      setFicha(null);
      await carregar();
    } catch {
      setAviso('Não foi possível mudar o status do cliente.');
      setConfirmandoStatus(null);
    }
  }

  return (
    <div className="space-y-5">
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

      {/* Busca e filtro */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome, CPF/CNPJ, telefone ou e-mail"
            className={`${inputClasse} pl-9`}
          />
        </div>
        <label className="min-h-11 inline-flex items-center gap-2 bg-white border border-zinc-200 rounded-xl px-4 text-xs font-bold text-zinc-700 cursor-pointer">
          <input
            type="checkbox"
            checked={mostrarInativos}
            onChange={(e) => setMostrarInativos(e.target.checked)}
            className="w-4 h-4 accent-emerald-700"
          />
          Mostrar inativos
        </label>
      </div>

      {/* Lista */}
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
            {clientes.length === 0 ? 'Nenhum cliente cadastrado ainda.' : 'Nenhum cliente encontrado nessa busca.'}
          </p>
          <p className="text-xs text-zinc-500">
            {clientes.length === 0
              ? 'Cadastre o primeiro cliente ou use o botão "Cadastrar como cliente" em Leads e Pedidos.'
              : 'Confira o termo buscado ou limpe a busca.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtrados.map((c) => {
            const whats = linkWhatsApp(c.telefone);
            return (
              <div
                key={c.id}
                className={`bg-white border rounded-2xl p-4 shadow-sm space-y-2 ${c.ativo ? 'border-zinc-200' : 'border-zinc-200 opacity-60'}`}
              >
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-serif font-black text-zinc-900 tracking-tight break-words">{c.nome}</h3>
                    {c.nomeFantasia && <p className="text-xs text-zinc-500 font-medium break-words">{c.nomeFantasia}</p>}
                  </div>
                  <span className="text-[9px] font-black bg-zinc-100 text-zinc-600 border border-zinc-200 px-1.5 py-0.5 rounded uppercase whitespace-nowrap">
                    {c.tipo === 'PJ' ? 'Empresa' : 'Pessoa física'}
                  </span>
                  {!c.ativo && (
                    <span className="text-[9px] font-black bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded uppercase whitespace-nowrap">
                      Inativo
                    </span>
                  )}
                </div>
                <div className="text-xs text-zinc-500 font-medium space-y-0.5">
                  <p>
                    {c.tipo === 'PJ' ? 'CNPJ' : 'CPF'}:{' '}
                    <span className="text-zinc-800 font-bold">{mascararDocumento(c.documento, c.tipo)}</span>
                    {c.inscricaoEstadual ? <> · IE: <span className="text-zinc-800 font-bold">{c.inscricaoEstadual}</span></> : null}
                  </p>
                  {c.telefone && <p>WhatsApp: <span className="text-zinc-800 font-bold">{mascararTelefone(c.telefone)}</span></p>}
                  {c.email && <p className="break-all">E-mail: <span className="text-zinc-800 font-bold">{c.email}</span></p>}
                  {(c.endereco?.cidade || c.endereco?.uf) && (
                    <p className="flex items-center gap-1">
                      <MapPin className="w-3 h-3 shrink-0" />
                      {[c.endereco.cidade, c.endereco.uf].filter(Boolean).join('/')}
                    </p>
                  )}
                  {c.origemVenda && <p>Origem: <span className="text-emerald-700 font-bold">{rotuloOrigemVenda(c.origemVenda)}</span></p>}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => abrirFicha(c)}
                    className="min-h-11 inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-3.5 rounded-xl transition-all"
                  >
                    <UserRound className="w-3.5 h-3.5" /> Ficha
                  </button>
                  <button
                    type="button"
                    onClick={() => abrirEdicao(c)}
                    className="min-h-11 inline-flex items-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold px-3.5 rounded-xl transition-all"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Editar
                  </button>
                  {whats && (
                    <a
                      href={whats}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-11 inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 text-xs font-bold px-3.5 rounded-xl transition-all"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setConfirmandoStatus(c)}
                    className={`min-h-11 inline-flex items-center gap-1.5 text-xs font-bold px-3.5 rounded-xl border transition-all ${
                      c.ativo
                        ? 'bg-white border-rose-200 hover:bg-rose-50 text-rose-700'
                        : 'bg-white border-emerald-200 hover:bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {c.ativo ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                    {c.ativo ? 'Inativar' : 'Reativar'}
                  </button>
                </div>
              </div>
            );
          })}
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
