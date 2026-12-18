'use client';

import { useState, useEffect, useMemo } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { Mail, Copy, Check, Calendar, UserCheck, MessageCircle, Trash2, CheckCircle, Clock, AlertCircle, Search, Target, Users, Eye, FileDown, FileText, Truck, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Settings, X } from 'lucide-react';
import { apiFetch } from '@/services/api';
import FichaClienteBotao from '../components/FichaCliente';
// 📍 A3 (Pacote Admin 8): canal de origem do lead.
import { rotuloOrigemVenda } from '@/lib/origem';

interface Interacao {
  data: string;
  texto: string;
}

interface LeadProspeccao {
  id: string;
  companyName: string;
  segment: string;
  contactName?: string;
  phone?: string;
  email?: string;
  location: string;
  status: 'NEW' | 'CONTACTED' | 'WON' | 'LOST';
  aiScore: number;
  aiJustification?: string;
  origemVenda?: string | null;
  createdAt: string;
}

interface LeadNewsletter {
  id: string;
  email: string;
  nome?: string | null;
  origem?: string;
  dataInscricao?: {
    _seconds: number;
  } | string;
  // 🧶 Detalhe do aceite (varredura 18/12/2026, pacote 04 —
  // mesclado nesta tabela modelo SG): prova de consentimento
  // gravada na captura (email_contatos.aceite), devolvida por
  // GET /api/leads/newsletter (backend routes/leads.ts do
  // pacote 04). Registro legado da coleção `newsletter` não
  // tem aceite: fonte 'legado' e aceite null — a tela avisa
  // em vez de inventar consentimento.
  fonte?: 'email-marketing' | 'legado';
  status?: string;
  publicos?: string[];
  aceite?: {
    em: string | null;
    origem: string | null;
    texto: string | null;
  } | null;
}

// 📬 Newsletter utilizável (Pacote Admin 6 — E3): e-mail válido
// pelo mesmo formato que o servidor exige hoje. Registros
// antigos fora do formato (ex.: "nao-e-email") aparecem marcados
// como inválidos — nada é apagado por esta tela.
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function dataNewsletter(item: LeadNewsletter): Date | null {
  const bruto: any = item.dataInscricao;
  if (!bruto) return null;
  const d = typeof bruto === 'object' && bruto._seconds
    ? new Date(bruto._seconds * 1000)
    : new Date(bruto);
  return Number.isFinite(d.getTime()) ? d : null;
}

function rotuloOrigemNewsletter(origem?: string): string {
  if (origem === 'rodape') return 'Rodapé do site';
  if (origem === 'popup') return 'Pop-up do site';
  if (origem === 'guia') return 'Página de guia';
  if (origem === 'calculadora') return 'Calculadora';
  if (origem === 'checkout') return 'Checkout';
  if (origem === 'site') return 'Site';
  return 'Não registrada';
}

// 🧶 Data/hora completa do aceite (ex.: 17/12/2026 às 14:32).
function formatarDataHoraAceite(iso?: string | null): string {
  if (!iso) return 'Não registrada';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Não registrada';
  return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

const ROTULO_PUBLICO: Record<string, string> = {
  newsletter: 'Newsletter',
  leads: 'Leads com aceite',
  compradores: 'Compradores com aceite',
  todos: 'Todos',
};

// Tabela modelo SG (varredura 18/12, padrão da Etapa 31):
// colunas só com dado real do lead/inscrito — nada inventado.
const COLUNAS_LEADS: { id: string; rotulo: string; direita?: boolean }[] = [
  { id: 'empresa', rotulo: 'Empresa / contato' },
  { id: 'segmento', rotulo: 'Segmento' },
  { id: 'localidade', rotulo: 'Localidade' },
  { id: 'origem', rotulo: 'Origem' },
  { id: 'telefone', rotulo: 'Telefone' },
  { id: 'email', rotulo: 'E-mail' },
  { id: 'score', rotulo: 'Score', direita: true },
  { id: 'status', rotulo: 'Status' },
  { id: 'data', rotulo: 'Data' },
];
const COLUNAS_NEWSLETTER: { id: string; rotulo: string }[] = [
  { id: 'email', rotulo: 'E-mail' },
  { id: 'data', rotulo: 'Data de inscrição' },
  { id: 'origem', rotulo: 'Origem' },
  { id: 'situacao', rotulo: 'Situação' },
];
const LEADS_POR_PAGINA = 20;

const STATUS_LEAD: Record<string, { texto: string; classe: string }> = {
  NEW: { texto: '🆕 Novo', classe: 'bg-amber-100 text-amber-800 border-amber-300' },
  CONTACTED: { texto: '⏳ Contato', classe: 'bg-blue-50 text-blue-700 border-blue-200' },
  WON: { texto: '✅ Ganho', classe: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  LOST: { texto: '❌ Perdido', classe: 'bg-rose-50 text-rose-700 border-rose-200' },
};

function dataLead(lead: LeadProspeccao): Date | null {
  const bruto: any = lead.createdAt;
  if (!bruto) return null;
  const d = typeof bruto === 'object' && bruto._seconds
    ? new Date(bruto._seconds * 1000)
    : new Date(bruto);
  return Number.isFinite(d.getTime()) ? d : null;
}

// 💬 Follow-up de lead no WhatsApp (2026-12-16): botão abre a
// conversa com mensagem pronta agradecendo a simulação e pedindo
// cidade e quantidade — quem envia é o dono.
function linkWhatsAppLead(lead: LeadProspeccao): string | null {
  const digitos = String(lead.phone || '').replace(/\D/g, '');
  const numero = digitos.length >= 12 && digitos.startsWith('55')
    ? digitos
    : digitos.length === 10 || digitos.length === 11
      ? `55${digitos}`
      : null;
  if (!numero) return null;
  const primeiroNome = String(lead.contactName || '').trim().split(/\s+/)[0];
  const ola = primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!';
  const mensagem = `${ola} Aqui é da Ark Eucalipto. Recebemos sua simulação pelo site, obrigado! Para fechar a cotação certinha, me confirma: qual a cidade de entrega ou retirada e a quantidade que você precisa?`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`;
}

// 🚚 PACOTE ADMIN 4 (D1): leva o lead para a aba Cotações de
// frete com o formulário pré-preenchido (nome, telefone, cidade
// quando a localidade é "Cidade - UF" e o resumo da simulação).
// NÃO cria cotação nenhuma: o dono revisa, completa o destino e
// o valor, e só então gera o código. Nada é inventado — o que o
// lead não tem fica em branco para ele preencher.
function linkCotacaoDoLead(lead: LeadProspeccao): string {
  const params = new URLSearchParams({ aba: 'frete' });
  const nome = (lead.contactName || lead.companyName || '').trim();
  if (nome) params.set('nome', nome);
  if (lead.phone) params.set('telefone', lead.phone);
  const localidade = String(lead.location || '').trim();
  const cidadeUf = localidade.match(/^(.+?)\s*[-/]\s*([A-Za-z]{2})$/);
  if (cidadeUf && !/calculadora|site|origem/i.test(localidade)) {
    params.set('cidade', cidadeUf[1].trim());
    params.set('uf', cidadeUf[2].toUpperCase());
  }
  const simulacao = String(lead.aiJustification || '').replace(/\s+/g, ' ').trim();
  if (simulacao) params.set('itens', simulacao.slice(0, 300));
  const protocolo = simulacao.match(/#([A-Z0-9-]+)/);
  const obs = protocolo
    ? `Lead do site, protocolo #${protocolo[1]}`
    : localidade
      ? `Lead do site (${localidade})`
      : 'Lead do site';
  params.set('obs', obs.slice(0, 200));
  // 📍 A3: leva a origem do lead para o campo manual da cotação.
  if (lead.origemVenda) params.set('origemVenda', lead.origemVenda);
  return `/dashboard/site?${params.toString()}`;
}

// 👥 Módulo Comercial — Etapa 1: leva o lead para o cadastro
// de clientes pré-preenchido; ao salvar, o lead é vinculado ao
// cliente (clienteId). Nada é cadastrado sem o dono revisar.
function linkCadastroClienteDoLead(lead: LeadProspeccao): string {
  const params = new URLSearchParams({ novo: '1', leadId: lead.id });
  const nome = (lead.contactName || lead.companyName || '').trim();
  if (nome) params.set('nome', nome);
  if (lead.phone) params.set('telefone', lead.phone);
  if (lead.email) params.set('email', lead.email);
  if (lead.origemVenda) params.set('origem', lead.origemVenda);
  return `/dashboard/clientes?${params.toString()}`;
}

export default function LeadsPage() {
  // 🎛️ Controle de Abas Administrativas
  const [abaAtiva, setAbaAtiva] = useState<'prospeccao' | 'newsletter'>('prospeccao');

  // 📡 Estados de Dados vindos da API da Render (Firebase)
  const [leadsProspeccao, setLeadsProspeccao] = useState<LeadProspeccao[]>([]);
  const [emailsNewsletter, setEmailsNewsletter] = useState<LeadNewsletter[]>([]);
  const [carregando, setCarregando] = useState(true);
  
  // 🔍 Filtros e Pesquisas
  const [busca, setBusca] = useState('');
  const [filtroSegmento, setFiltroSegmento] = useState('todos');
  const [filtroStatus, setFiltroStatus] = useState('todos');
  const [filtroOrigemLead, setFiltroOrigemLead] = useState('todas');
  const [buscaNewsletter, setBuscaNewsletter] = useState('');
  // Tabela modelo SG (prospecção): seleção, paginação,
  // ordenação e colunas persistidas.
  const [selecionadosLeads, setSelecionadosLeads] = useState<string[]>([]);
  const [paginaLeads, setPaginaLeads] = useState(1);
  const [ordenacaoLeads, setOrdenacaoLeads] = useState<{ campo: string; direcao: 1 | -1 }>({
    campo: 'data',
    direcao: -1,
  });
  const [colunasOcultasLeads, setColunasOcultasLeads] = useState<string[]>(() => {
    try {
      const salvo = window.localStorage.getItem('ark-leads-colunas-ocultas');
      return salvo ? JSON.parse(salvo) : [];
    } catch {
      return [];
    }
  });
  const [menuColunasLeads, setMenuColunasLeads] = useState(false);
  const [leadsParaExcluir, setLeadsParaExcluir] = useState<LeadProspeccao[] | null>(null);
  // Tabela modelo SG (newsletter).
  const [filtroSituacaoNews, setFiltroSituacaoNews] = useState<'todas' | 'validos' | 'invalidos'>('todas');
  const [selecionadosNews, setSelecionadosNews] = useState<string[]>([]);
  const [paginaNews, setPaginaNews] = useState(1);
  const [ordenacaoNews, setOrdenacaoNews] = useState<{ campo: string; direcao: 1 | -1 }>({
    campo: 'data',
    direcao: -1,
  });
  const [colunasOcultasNews, setColunasOcultasNews] = useState<string[]>(() => {
    try {
      const salvo = window.localStorage.getItem('ark-newsletter-colunas-ocultas');
      return salvo ? JSON.parse(salvo) : [];
    } catch {
      return [];
    }
  });
  const [menuColunasNews, setMenuColunasNews] = useState(false);
  const [inscritosParaExcluir, setInscritosParaExcluir] = useState<LeadNewsletter[] | null>(null);
  useEffect(() => {
    try {
      window.localStorage.setItem('ark-leads-colunas-ocultas', JSON.stringify(colunasOcultasLeads));
    } catch {
      // Sem persistência, a escolha vale só nesta visita.
    }
  }, [colunasOcultasLeads]);
  useEffect(() => {
    try {
      window.localStorage.setItem('ark-newsletter-colunas-ocultas', JSON.stringify(colunasOcultasNews));
    } catch {
      // Sem persistência, a escolha vale só nesta visita.
    }
  }, [colunasOcultasNews]);
  useEffect(() => {
    setPaginaLeads(1);
  }, [busca, filtroSegmento, filtroStatus, filtroOrigemLead]);
  useEffect(() => {
    setPaginaNews(1);
  }, [buscaNewsletter, filtroSituacaoNews]);
  
  // 📋 Estado de Cópia e Seleção
  const [leadSelecionado, setLeadSelecionado] = useState<LeadProspeccao | null>(null);
  // 🗑️ Exclusão de lead: confirmação na própria página (sem
  // confirm() nativo), erro visível e lista/contadores
  // atualizados sem recarregar.
  const [leadParaExcluir, setLeadParaExcluir] = useState<LeadProspeccao | null>(null);
  const [excluindoLead, setExcluindoLead] = useState(false);
  const [erroExclusao, setErroExclusao] = useState<string | null>(null);
  // 🗑️ Exclusão de inscrito da newsletter: mesmo padrão da
  // exclusão de lead (confirmação na própria página).
  const [inscritoParaExcluir, setInscritoParaExcluir] = useState<LeadNewsletter | null>(null);
  const [excluindoInscrito, setExcluindoInscrito] = useState(false);
  const [erroExclusaoNewsletter, setErroExclusaoNewsletter] = useState<string | null>(null);
  // 🧶 Detalhe do aceite do inscrito (modal somente leitura).
  const [inscritoDetalhe, setInscritoDetalhe] = useState<LeadNewsletter | null>(null);
  const [copiado, setCopiado] = useState(false);

  // 📥 Busca unificada de dados reais do ecossistema Ark
  useEffect(() => {
    // 🔒 ETAPA 2 SEGURANÇA (2026-12-06): as leituras de leads e
    // newsletter passam por apiFetch, com o idToken no header
    // Authorization (antes os dados vinham de rotas públicas).
    Promise.all([
      apiFetch('/api/leads').then(res => res.json()),
      apiFetch('/api/leads/newsletter').then(res => res.json())
    ])
      .then(([dadosLeads, dadosNews]) => {
        if (Array.isArray(dadosLeads)) setLeadsProspeccao(dadosLeads);
        if (Array.isArray(dadosNews)) setEmailsNewsletter(dadosNews);
        setCarregando(false);
      })
      .catch(err => {
        console.error('Erro ao conectar ao barramento comercial:', err);
        setCarregando(false);
      });
  }, []);

  // 📬 Filtro da newsletter: busca por e-mail/origem sobre a
  // lista carregada. Inválidos continuam visíveis (marcados),
  // mas fora da cópia de transmissão.
  const newsletterFiltrada = useMemo(() => {
    const termo = buscaNewsletter.trim().toLowerCase();
    const lista = emailsNewsletter.filter(item => {
      const valido = EMAIL_VALIDO.test(String(item.email || ''));
      if (filtroSituacaoNews === 'validos' && !valido) return false;
      if (filtroSituacaoNews === 'invalidos' && valido) return false;
      if (!termo) return true;
      return String(item.email || '').toLowerCase().includes(termo)
        || rotuloOrigemNewsletter(item.origem).toLowerCase().includes(termo);
    });
    const valor = (item: LeadNewsletter): string => {
      switch (ordenacaoNews.campo) {
        case 'email':
          return String(item.email || '').toLowerCase();
        case 'origem':
          return rotuloOrigemNewsletter(item.origem).toLowerCase();
        case 'situacao':
          return EMAIL_VALIDO.test(String(item.email || '')) ? 'Válido' : 'Inválido';
        default: {
          const d = dataNewsletter(item);
          return d ? d.toISOString() : '';
        }
      }
    };
    return [...lista].sort(
      (a, b) => valor(a).localeCompare(valor(b), 'pt-BR') * ordenacaoNews.direcao
    );
  }, [emailsNewsletter, buscaNewsletter, filtroSituacaoNews, ordenacaoNews]);
  const newsletterValidos = newsletterFiltrada.filter(item => EMAIL_VALIDO.test(String(item.email || '')));
  const newsletterInvalidos = newsletterFiltrada.length - newsletterValidos.length;

  // 📋 Copiar lista de transmissão (só e-mails válidos do filtro)
  const copiarListaNewsletter = () => {
    if (newsletterValidos.length === 0) return;
    navigator.clipboard.writeText(newsletterValidos.map(e => e.email).join(', '));
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  // 📄 Exportar a newsletter filtrada em CSV (Excel brasileiro:
  // separador ";" e BOM para os acentos abrirem certos).
  const exportarNewsletterCsv = () => {
    if (newsletterFiltrada.length === 0) return;
    const campo = (v: string) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const linhas = [
      ['E-mail', 'Data de inscrição', 'Origem', 'Situação'].join(';'),
      ...newsletterFiltrada.map(item => {
        const data = dataNewsletter(item);
        return [
          campo(String(item.email || '')),
          data ? data.toLocaleDateString('pt-BR') : '',
          campo(rotuloOrigemNewsletter(item.origem)),
          EMAIL_VALIDO.test(String(item.email || '')) ? 'Válido' : 'Inválido',
        ].join(';');
      }),
    ];
    const blob = new Blob(['\uFEFF' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'newsletter-ark-eucalipto.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // 🗑️ Excluir o lead confirmado. Apaga só o lead — a
  // newsletter é outra lista e não é tocada aqui.
  const handleExcluirLead = async () => {
    if (!leadParaExcluir || excluindoLead) return;
    setExcluindoLead(true);
    setErroExclusao(null);
    try {
      const res = await apiFetch(`/api/leads/${encodeURIComponent(leadParaExcluir.id)}`, { method: 'DELETE' });
      const corpo = await res.json().catch(() => null);
      if (!res.ok) throw new Error(corpo?.error || 'Não foi possível excluir o lead. Tente de novo.');
      setLeadsProspeccao(prev => prev.filter(l => l.id !== leadParaExcluir.id));
      setSelecionadosLeads(prev => prev.filter(id => id !== leadParaExcluir.id));
      if (leadSelecionado?.id === leadParaExcluir.id) setLeadSelecionado(null);
      setLeadParaExcluir(null);
    } catch (e: any) {
      setErroExclusao(e?.message || 'Não foi possível excluir o lead. Tente de novo.');
    } finally {
      setExcluindoLead(false);
    }
  };

  // 🗑️ Excluir o inscrito confirmado. Apaga só o registro da
  // newsletter — leads e pedidos não são tocados aqui.
  const handleExcluirInscrito = async () => {
    if (!inscritoParaExcluir || excluindoInscrito) return;
    setExcluindoInscrito(true);
    setErroExclusaoNewsletter(null);
    try {
      const res = await apiFetch(`/api/leads/newsletter/${encodeURIComponent(inscritoParaExcluir.id)}`, { method: 'DELETE' });
      const corpo = await res.json().catch(() => null);
      if (!res.ok) throw new Error(corpo?.error || 'Não foi possível excluir o inscrito. Tente de novo.');
      setEmailsNewsletter(prev => prev.filter(e => e.id !== inscritoParaExcluir.id));
      setSelecionadosNews(prev => prev.filter(id => id !== inscritoParaExcluir.id));
      setInscritoDetalhe(prev => (prev?.id === inscritoParaExcluir.id ? null : prev));
      setInscritoParaExcluir(null);
    } catch (e: any) {
      setErroExclusaoNewsletter(e?.message || 'Não foi possível excluir o inscrito. Tente de novo.');
    } finally {
      setExcluindoInscrito(false);
    }
  };

  // 📄 Função para gerar e descarregar o PDF do orçamento idêntico ao do cliente
  const handleBaixarPdfAdmin = (lead: LeadProspeccao) => {
    const janelaPrint = window.open('', '_blank', 'width=900,height=800');
    if (!janelaPrint) return;

    const textoMensagem = lead.aiJustification || 'Sem detalhes informados.';
    const matchProtocolo = textoMensagem.match(/#([A-Z0-9-]+)/);
    const protocolo = matchProtocolo ? matchProtocolo[1] : 'ARK-S/N';

    const htmlDocumento = `
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8" />
        <title>Orçamento ${protocolo} - Ark Eucalipto</title>
        <style>
          @page { size: A4; margin: 18mm; }
          body { font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #18181b; margin: 0; padding: 0; line-height: 1.5; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #064e3b; padding-bottom: 16px; margin-bottom: 24px; }
          .brand-title { font-size: 26px; font-weight: 900; color: #064e3b; margin: 0; }
          .brand-sub { font-size: 11px; text-transform: uppercase; letter-spacing: 2px; color: #047857; font-weight: 800; margin-top: 2px; }
          .protocol-box { text-align: right; background: #ecfdf5; border: 1px solid #a7f3d0; padding: 10px 16px; border-radius: 8px; }
          .protocol-label { font-size: 10px; text-transform: uppercase; color: #047857; font-weight: 800; }
          .protocol-num { font-size: 18px; font-weight: 900; color: #064e3b; margin-top: 2px; }
          .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px; margin-bottom: 24px; font-size: 13px; }
          .info-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; display: block; }
          .info-val { font-weight: 700; color: #0f172a; font-size: 14px; }
          .content-box { background: #f4f5f7; padding: 16px; border-radius: 8px; font-size: 14px; white-space: pre-line; border-left: 4px solid #064e3b; }
          .footer { margin-top: 36px; padding-top: 16px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #64748b; display: flex; justify-content: space-between; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="brand-title">ARK EUCALIPTO</h1>
            <div class="brand-sub">Painel Administrativo • Cópia Interna</div>
            <div style="font-size: 12px; color: #52525b; margin-top: 6px;">
              Vitória da Conquista - Bahia | www.arkeucalipto.com.br
            </div>
          </div>
          <div class="protocol-box">
            <div class="protocol-label">Protocolo do Cliente</div>
            <div class="protocol-num">#${protocolo}</div>
          </div>
        </div>

        <div class="info-grid">
          <div>
            <span class="info-label">Cliente / Contato</span>
            <span class="info-val">${lead.contactName || lead.companyName || 'Não informado'}</span>
          </div>
          <div>
            <span class="info-label">WhatsApp</span>
            <span class="info-val">${lead.phone || 'Não informado'}</span>
          </div>
          <div>
            <span class="info-label">Segmento / Categoria</span>
            <span class="info-val">${lead.segment || 'Geral'}</span>
          </div>
          <div>
            <span class="info-label">Localização / Origem</span>
            <span class="info-val">${lead.location || 'Site'}</span>
          </div>
        </div>

        <h3 style="margin: 0 0 8px 0; font-size: 15px; color: #064e3b; text-transform: uppercase;">Detalhes da Simulação / Mensagem</h3>
        <div class="content-box">
          ${textoMensagem}
        </div>

        <div class="footer">
          <span>Ark Eucalipto — Gestão de Leads e Pátio Central</span>
          <span>Documento gerado internamente pelo Painel</span>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 250);
          };
        </script>
      </body>
      </html>
    `;

    janelaPrint.document.open();
    janelaPrint.document.write(htmlDocumento);
    janelaPrint.document.close();
  };

  const segmentosDisponiveis = useMemo(
    () => Array.from(new Set(leadsProspeccao.map(l => l.segment).filter(Boolean))),
    [leadsProspeccao]
  );
  const origensLeadDisponiveis = useMemo(
    () => Array.from(new Set(leadsProspeccao.map(l => l.origemVenda).filter(Boolean))) as string[],
    [leadsProspeccao]
  );

  // 🔄 Filtros dinâmicos aplicados na aba de prospecção ativa
  const leadsFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = termo.replace(/\D/g, '');
    const lista = leadsProspeccao.filter(l => {
      const bateTexto = !termo
        || l.companyName.toLowerCase().includes(termo)
        || (l.contactName || '').toLowerCase().includes(termo)
        || (l.email || '').toLowerCase().includes(termo)
        || (l.location || '').toLowerCase().includes(termo)
        || (digitos.length >= 3 && String(l.phone || '').replace(/\D/g, '').includes(digitos));
      const bateSegmento = filtroSegmento === 'todos' || l.segment === filtroSegmento;
      const bateStatus = filtroStatus === 'todos' || l.status === filtroStatus;
      const bateOrigem = filtroOrigemLead === 'todas' || (l.origemVenda || '') === filtroOrigemLead;
      return bateTexto && bateSegmento && bateStatus && bateOrigem;
    });
    const valor = (l: LeadProspeccao): string | number => {
      switch (ordenacaoLeads.campo) {
        case 'segmento':
          return (l.segment || '').toLowerCase();
        case 'localidade':
          return (l.location || '').toLowerCase();
        case 'origem':
          return l.origemVenda ? rotuloOrigemVenda(l.origemVenda).toLowerCase() : '';
        case 'telefone':
          return String(l.phone || '').replace(/\D/g, '');
        case 'email':
          return (l.email || '').toLowerCase();
        case 'score':
          return Number(l.aiScore) || 0;
        case 'status':
          return STATUS_LEAD[l.status]?.texto || l.status;
        case 'data': {
          const d = dataLead(l);
          return d ? d.toISOString() : '';
        }
        default:
          return l.companyName.toLowerCase();
      }
    };
    return [...lista].sort((a, b) => {
      const va = valor(a);
      const vb = valor(b);
      const cmp = typeof va === 'number' && typeof vb === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), 'pt-BR');
      return cmp * ordenacaoLeads.direcao;
    });
  }, [leadsProspeccao, busca, filtroSegmento, filtroStatus, filtroOrigemLead, ordenacaoLeads]);

  // 🗑️ Excluir vários leads: mesmo endpoint da exclusão
  // individual (auditado), um por vez, após confirmação.
  const handleExcluirLeadsLote = async () => {
    if (!leadsParaExcluir || excluindoLead) return;
    setExcluindoLead(true);
    setErroExclusao(null);
    const apagados: string[] = [];
    for (const lead of leadsParaExcluir) {
      try {
        const res = await apiFetch(`/api/leads/${encodeURIComponent(lead.id)}`, { method: 'DELETE' });
        if (res.ok) apagados.push(lead.id);
      } catch {
        // Conta no erro final; não interrompe os demais.
      }
    }
    setLeadsProspeccao(prev => prev.filter(l => !apagados.includes(l.id)));
    setSelecionadosLeads(prev => prev.filter(id => !apagados.includes(id)));
    if (leadSelecionado && apagados.includes(leadSelecionado.id)) setLeadSelecionado(null);
    setExcluindoLead(false);
    if (apagados.length === leadsParaExcluir.length) {
      setLeadsParaExcluir(null);
    } else {
      setErroExclusao(`${apagados.length} de ${leadsParaExcluir.length} lead(s) excluído(s) — confira a lista e tente os restantes de novo.`);
      setLeadsParaExcluir(leadsParaExcluir.filter(l => !apagados.includes(l.id)));
    }
  };

  // 🗑️ Excluir vários inscritos: mesmo endpoint da lixeira.
  const handleExcluirInscritosLote = async () => {
    if (!inscritosParaExcluir || excluindoInscrito) return;
    setExcluindoInscrito(true);
    setErroExclusaoNewsletter(null);
    const apagados: string[] = [];
    for (const item of inscritosParaExcluir) {
      try {
        const res = await apiFetch(`/api/leads/newsletter/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
        if (res.ok) apagados.push(item.id);
      } catch {
        // Conta no erro final; não interrompe os demais.
      }
    }
    setEmailsNewsletter(prev => prev.filter(e => !apagados.includes(e.id)));
    setInscritoDetalhe(prev => (prev && apagados.includes(prev.id) ? null : prev));
    setSelecionadosNews(prev => prev.filter(id => !apagados.includes(id)));
    setExcluindoInscrito(false);
    if (apagados.length === inscritosParaExcluir.length) {
      setInscritosParaExcluir(null);
    } else {
      setErroExclusaoNewsletter(`${apagados.length} de ${inscritosParaExcluir.length} inscrito(s) excluído(s) — confira a lista e tente os restantes de novo.`);
      setInscritosParaExcluir(inscritosParaExcluir.filter(e => !apagados.includes(e.id)));
    }
  };

  // --- Tabela modelo SG: paginação, seleção e colunas ---
  const totalPaginasLeads = Math.max(1, Math.ceil(leadsFiltrados.length / LEADS_POR_PAGINA));
  const paginaAtualLeads = Math.min(paginaLeads, totalPaginasLeads);
  const leadsPagina = leadsFiltrados.slice(
    (paginaAtualLeads - 1) * LEADS_POR_PAGINA,
    paginaAtualLeads * LEADS_POR_PAGINA
  );
  const colunasVisiveisLeads = COLUNAS_LEADS.filter(c => !colunasOcultasLeads.includes(c.id));
  const leadsSelecionados = leadsProspeccao.filter(l => selecionadosLeads.includes(l.id));
  const leadUnicoSelecionado = leadsSelecionados.length === 1 ? leadsSelecionados[0] : null;
  const todosLeadsPaginaSelecionados =
    leadsPagina.length > 0 && leadsPagina.every(l => selecionadosLeads.includes(l.id));

  const totalPaginasNews = Math.max(1, Math.ceil(newsletterFiltrada.length / LEADS_POR_PAGINA));
  const paginaAtualNews = Math.min(paginaNews, totalPaginasNews);
  const newsPagina = newsletterFiltrada.slice(
    (paginaAtualNews - 1) * LEADS_POR_PAGINA,
    paginaAtualNews * LEADS_POR_PAGINA
  );
  const colunasVisiveisNews = COLUNAS_NEWSLETTER.filter(c => !colunasOcultasNews.includes(c.id));
  const inscritosSelecionados = emailsNewsletter.filter(e => selecionadosNews.includes(e.id));
  const inscritoUnicoSelecionado = inscritosSelecionados.length === 1 ? inscritosSelecionados[0] : null;
  const todosNewsPaginaSelecionados =
    newsPagina.length > 0 && newsPagina.every(e => selecionadosNews.includes(e.id));
  const inscritosValidosSelecionados = inscritosSelecionados.filter(e => EMAIL_VALIDO.test(String(e.email || '')));

  const alternarSelecao = (
    id: string,
    setSelecionados: Dispatch<SetStateAction<string[]>>
  ) => setSelecionados(v => (v.includes(id) ? v.filter(x => x !== id) : [...v, id]));
  const alternarOrdenacao = (
    campo: string,
    ordenacao: { campo: string; direcao: 1 | -1 },
    setOrdenacao: Dispatch<SetStateAction<{ campo: string; direcao: 1 | -1 }>>
  ) =>
    setOrdenacao(
      ordenacao.campo === campo
        ? { campo, direcao: ordenacao.direcao === 1 ? -1 : 1 }
        : { campo, direcao: campo === 'data' || campo === 'score' ? -1 : 1 }
    );
  const botaoBarra =
    'min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-bold text-emerald-50 hover:bg-white/20 transition-all';
  const botaoBarraPrimario =
    'min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-black uppercase tracking-wider text-emerald-950 hover:bg-amber-400 transition-all';
  const paginacao = (
    posicao: string,
    total: number,
    paginaAtual: number,
    totalPaginas: number,
    setPagina: Dispatch<SetStateAction<number>>
  ) => (
    <div key={posicao} className="flex flex-wrap items-center gap-2 text-sm text-zinc-600">
      <span className="font-medium">
        {total === 0
          ? '0 itens'
          : `${(paginaAtual - 1) * LEADS_POR_PAGINA + 1}–${Math.min(paginaAtual * LEADS_POR_PAGINA, total)} de ${total} itens`}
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
        <span className="px-1 font-bold text-emerald-950">{paginaAtual} / {totalPaginas}</span>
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
  const menuColunas = (
    colunas: { id: string; rotulo: string }[],
    ocultas: string[],
    setOcultas: Dispatch<SetStateAction<string[]>>,
    aberto: boolean,
    setAberto: Dispatch<SetStateAction<boolean>>
  ) => (
    <div className="relative ml-auto">
      <button
        type="button"
        aria-label="Mostrar ou ocultar colunas"
        title="Mostrar ou ocultar colunas"
        onClick={() => setAberto(v => !v)}
        className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full border border-stone-200 bg-white text-stone-600 hover:border-emerald-700/40 hover:text-emerald-950"
      >
        <Settings className="w-4 h-4" />
      </button>
      {aberto && (
        <div className="absolute right-0 top-full z-30 mt-2 w-64 rounded-2xl border border-zinc-200 bg-white p-3 shadow-xl space-y-1">
          <p className="px-1 pb-1 text-[11px] font-black uppercase tracking-wider text-zinc-500">Colunas visíveis</p>
          {colunas.map(coluna => (
            <label
              key={coluna.id}
              className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-2 text-sm font-medium text-zinc-700 hover:bg-emerald-50"
            >
              <input
                type="checkbox"
                className="h-5 w-5 accent-emerald-900"
                checked={!ocultas.includes(coluna.id)}
                onChange={e =>
                  setOcultas(v => (e.target.checked ? v.filter(x => x !== coluna.id) : [...v, coluna.id]))
                }
              />
              {coluna.rotulo}
            </label>
          ))}
        </div>
      )}
    </div>
  );
  const cabecalhoColunas = (
    colunas: { id: string; rotulo: string; direita?: boolean }[],
    ordenacao: { campo: string; direcao: 1 | -1 },
    aoOrdenar: (campo: string) => void
  ) =>
    colunas.map(coluna => (
      <th key={coluna.id} className={`px-3 py-3 ${coluna.direita ? 'text-right' : ''}`}>
        <button
          type="button"
          onClick={() => aoOrdenar(coluna.id)}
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
    ));
  const celulaLead = (lead: LeadProspeccao, id: string) => {
    switch (id) {
      case 'empresa':
        return (
          <span className="block min-w-[170px]">
            <span className="block font-serif font-black text-zinc-900 break-words">{lead.companyName}</span>
            {lead.contactName && (
              <span className="block text-xs text-zinc-500 font-medium break-words">{lead.contactName}</span>
            )}
          </span>
        );
      case 'segmento':
        return (
          <span className="whitespace-nowrap text-[10px] font-black bg-zinc-100 text-zinc-500 border px-1.5 py-0.5 rounded uppercase">
            {lead.segment || '—'}
          </span>
        );
      case 'localidade':
        return (
          <span className="block max-w-[200px] truncate text-zinc-600" title={lead.location}>
            {lead.location || '—'}
          </span>
        );
      case 'origem':
        return lead.origemVenda ? (
          <span className="whitespace-nowrap text-emerald-700 font-bold">{rotuloOrigemVenda(lead.origemVenda)}</span>
        ) : (
          <span className="text-zinc-300">—</span>
        );
      case 'telefone':
        return lead.phone ? (
          <span className="whitespace-nowrap text-zinc-700 font-bold">{lead.phone}</span>
        ) : (
          <span className="text-zinc-300">—</span>
        );
      case 'email':
        return lead.email ? (
          <span className="block max-w-[200px] truncate text-zinc-600" title={lead.email}>{lead.email}</span>
        ) : (
          <span className="text-zinc-300">—</span>
        );
      case 'score':
        return (
          <span className={`whitespace-nowrap text-[11px] font-black border px-1.5 py-0.5 rounded ${lead.aiScore >= 75 ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-zinc-50 text-zinc-600 border-zinc-200'}`}>
            🎯 {lead.aiScore}%
          </span>
        );
      case 'status': {
        const rotulo = STATUS_LEAD[lead.status] || { texto: lead.status, classe: 'bg-zinc-50 text-zinc-600 border-zinc-200' };
        return (
          <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wider border ${rotulo.classe}`}>
            {rotulo.texto}
          </span>
        );
      }
      case 'data': {
        const d = dataLead(lead);
        return <span className="whitespace-nowrap text-zinc-600">{d ? d.toLocaleDateString('pt-BR') : '—'}</span>;
      }
      default:
        return null;
    }
  };
  const celulaNewsletter = (item: LeadNewsletter, id: string) => {
    const valido = EMAIL_VALIDO.test(String(item.email || ''));
    switch (id) {
      case 'email':
        return (
          <span className="flex items-center gap-2.5 font-mono text-zinc-900 select-all break-all">
            <Mail className="w-4 h-4 text-zinc-300 shrink-0" />
            {item.email}
          </span>
        );
      case 'data': {
        const d = dataNewsletter(item);
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-zinc-500">
            <Calendar className="w-3.5 h-3.5 text-zinc-300" />
            {d ? d.toLocaleDateString('pt-BR') : '—'}
          </span>
        );
      }
      case 'origem':
        return <span className="whitespace-nowrap text-zinc-500">{rotuloOrigemNewsletter(item.origem)}</span>;
      case 'situacao':
        return valido ? (
          <span className="text-[9px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded uppercase">Válido</span>
        ) : (
          <span className="text-[9px] font-black bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded uppercase">Inválido</span>
        );
      default:
        return null;
    }
  };
  const linkOrcamentoDoLead = (lead: LeadProspeccao) =>
    `/dashboard/orcamentos?novo=1&leadId=${lead.id}&nome=${encodeURIComponent(lead.contactName || lead.companyName || '')}&telefone=${encodeURIComponent(lead.phone || '')}&email=${encodeURIComponent(lead.email || '')}${lead.origemVenda ? `&origem=${encodeURIComponent(lead.origemVenda)}` : ''}`;

  // 📊 Métricas calculadas em tempo real com base no Firestore
  const novosLeads = leadsProspeccao.filter(l => l.status === 'NEW').length;
  const emAtendimento = leadsProspeccao.filter(l => l.status === 'CONTACTED').length;
  const totalFaturados = leadsProspeccao.filter(l => l.status === 'WON').length;

  if (carregando) {
    return (
      <div className="p-12 text-center text-zinc-400 text-xs animate-pulse font-medium">
        Sincronizando central de inteligência comercial Ark...
      </div>
    );
  }

  return (
    <div className={`space-y-6 max-w-7xl mx-auto p-4 text-zinc-800 ${(abaAtiva === 'prospeccao' ? selecionadosLeads.length : selecionadosNews.length) > 0 ? 'pb-32' : ''}`}>
      
      {/* 👑 TÍTULO DO MÓDULO */}
      <div className="border-b pb-4 min-w-0">
        <h1 className="text-2xl font-serif font-black text-zinc-900 uppercase tracking-tight break-words">Central de Inteligência Comercial</h1>
        <p className="text-zinc-500 text-xs break-words">Audite leads de prospecção pesada gerados por inteligência artificial ou capture a lista de transmissão do site público.</p>
      </div>

      {/* 📊 METRICAS EM TEMPO REAL */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-zinc-900 text-white p-5 rounded-2xl border flex justify-between items-center shadow-sm">
          <div>
            <span className="text-[10px] font-black uppercase text-zinc-400">Novas Oportunidades</span>
            <h3 className="text-xl font-serif font-black mt-1 text-amber-400">{novosLeads} Pendentes</h3>
          </div>
          <AlertCircle className="w-5 h-5 text-amber-400" />
        </div>
        <div className="bg-white p-5 rounded-2xl border border-zinc-200 flex justify-between items-center shadow-sm">
          <div>
            <span className="text-[10px] font-black uppercase text-zinc-400">Em Negociação</span>
            <h3 className="text-xl font-serif font-black mt-1 text-blue-600">{emAtendimento} Contatos</h3>
          </div>
          <Clock className="w-5 h-5 text-blue-500" />
        </div>
        <div className="bg-white p-5 rounded-2xl border border-zinc-200 flex justify-between items-center shadow-sm">
          <div>
            <span className="text-[10px] font-black uppercase text-zinc-400">Conversão de Pátio</span>
            <h3 className="text-xl font-serif font-black mt-1 text-emerald-700">{totalFaturados} Faturados</h3>
          </div>
          <CheckCircle className="w-5 h-5 text-emerald-600" />
        </div>
      </div>

      {/* 🎛️ ALTERNADOR DE ABAS CORPORATIVAS */}
      <div className="flex border-b border-zinc-200 gap-6 text-xs font-black uppercase tracking-wider pt-2">
        <button
          onClick={() => setAbaAtiva('prospeccao')}
          className={`pb-3 flex items-center gap-2 border-b-2 transition-all ${
            abaAtiva === 'prospeccao' 
              ? 'border-emerald-700 text-emerald-800' 
              : 'border-transparent text-zinc-400 hover:text-zinc-600'
          }`}
        >
          <Target className="w-4 h-4" />
          Prospecção de IA ({leadsProspeccao.length})
        </button>
        
        <button
          onClick={() => setAbaAtiva('newsletter')}
          className={`pb-3 flex items-center gap-2 border-b-2 transition-all ${
            abaAtiva === 'newsletter' 
              ? 'border-emerald-700 text-emerald-800' 
              : 'border-transparent text-zinc-400 hover:text-zinc-600'
          }`}
        >
          <Users className="w-4 h-4" />
          Newsletter do Site ({emailsNewsletter.length})
        </button>
      </div>

      {/* 📋 CONTEÚDO DA ABA 1: PROSPECÇÃO ATIVA DE CLIENTES (IA) */}
      {abaAtiva === 'prospeccao' && (
        <div className="space-y-6">
          {/* BARRA DE FILTROS */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex flex-col lg:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 w-4 h-4" />
                <input type="text" placeholder="Pesquisar registro: empresa, contato, telefone, e-mail ou localidade..." value={busca} onChange={e => setBusca(e.target.value)} className="w-full min-h-11 p-2.5 pl-10 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:border-emerald-500" />
              </div>
              <select aria-label="Filtrar por segmento" value={filtroSegmento} onChange={e => setFiltroSegmento(e.target.value)} className="min-h-11 p-2.5 bg-white border border-zinc-200 rounded-xl text-xs font-bold text-zinc-700 focus:outline-none lg:w-52">
                <option value="todos">🪵 Todos os Segmentos</option>
                {segmentosDisponiveis.map(segmento => (
                  <option key={segmento} value={segmento}>{segmento}</option>
                ))}
              </select>
              <select aria-label="Filtrar por status" value={filtroStatus} onChange={e => setFiltroStatus(e.target.value)} className="min-h-11 p-2.5 bg-white border border-zinc-200 rounded-xl text-xs font-bold text-zinc-700 focus:outline-none lg:w-44">
                <option value="todos">💼 Todos os Status</option>
                <option value="NEW">🆕 Novo Lead</option>
                <option value="CONTACTED">⏳ Em Atendimento</option>
                <option value="WON">✅ Pedido Ganho</option>
                <option value="LOST">❌ Perdido</option>
              </select>
              <select aria-label="Filtrar por origem" value={filtroOrigemLead} onChange={e => setFiltroOrigemLead(e.target.value)} className="min-h-11 p-2.5 bg-white border border-zinc-200 rounded-xl text-xs font-bold text-zinc-700 focus:outline-none lg:w-44">
                <option value="todas">Todas as origens</option>
                {origensLeadDisponiveis.map(origem => (
                  <option key={origem} value={origem}>{rotuloOrigemVenda(origem)}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={!busca.trim() && filtroSegmento === 'todos' && filtroStatus === 'todos' && filtroOrigemLead === 'todas'}
                onClick={() => { setBusca(''); setFiltroSegmento('todos'); setFiltroStatus('todos'); setFiltroOrigemLead('todas'); }}
                className="min-h-11 inline-flex items-center justify-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 disabled:opacity-40 text-zinc-700 text-xs font-bold px-4 rounded-xl transition-all"
              >
                <X className="w-4 h-4" /> Limpar filtros
              </button>
            </div>
            <p className="text-sm text-zinc-600 font-medium border-t border-zinc-100 pt-3">
              <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">
                Relatório rápido&nbsp;&nbsp;
              </span>
              <strong>{leadsFiltrados.length} lead(s)</strong> no filtro ·{' '}
              <strong>{leadsFiltrados.filter(l => l.status === 'NEW').length} novo(s)</strong> ·{' '}
              {leadsFiltrados.filter(l => l.status === 'CONTACTED').length} em atendimento ·{' '}
              {leadsFiltrados.filter(l => l.status === 'WON').length} ganho(s) ·{' '}
              {leadsFiltrados.filter(l => l.status === 'LOST').length} perdido(s)
              {leadsFiltrados.length > 0 && (
                <> · score médio <strong>{Math.round(leadsFiltrados.reduce((soma, l) => soma + (Number(l.aiScore) || 0), 0) / leadsFiltrados.length)}%</strong></>
              )}
              {(busca.trim() || filtroSegmento !== 'todos' || filtroStatus !== 'todos' || filtroOrigemLead !== 'todas') && (
                <span className="text-zinc-400"> · filtro ativo sobre {leadsProspeccao.length} lead(s) carregado(s)</span>
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Tabela de Oportunidades (modelo SG) */}
            <div className="lg:col-span-7 space-y-3 min-w-0">
              {leadsFiltrados.length === 0 ? (
                <p className="text-xs text-zinc-400 italic p-8 text-center border border-dashed rounded-xl bg-zinc-50/50">Nenhum alvo comercial localizado nos filtros selecionados.</p>
              ) : (
                <>
                  {paginacao('topo-leads', leadsFiltrados.length, paginaAtualLeads, totalPaginasLeads, setPaginaLeads)}
                  <div className="relative bg-white border border-zinc-200 rounded-2xl shadow-sm">
                    <div className="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-100">
                      <h3 className="font-serif text-base font-black text-emerald-950">Leads</h3>
                      <span className="text-xs font-bold text-zinc-400">
                        Selecione um lead para ver as ações · clique na linha abre a análise
                      </span>
                      {menuColunas(COLUNAS_LEADS, colunasOcultasLeads, setColunasOcultasLeads, menuColunasLeads, setMenuColunasLeads)}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[860px] text-sm">
                        <thead>
                          <tr className="bg-emerald-950 text-left text-[11px] font-black uppercase tracking-wider text-emerald-50">
                            <th className="w-12 px-3 py-3">
                              <input
                                type="checkbox"
                                aria-label="Selecionar leads desta página"
                                className="h-5 w-5 accent-amber-500"
                                checked={todosLeadsPaginaSelecionados}
                                onChange={e =>
                                  setSelecionadosLeads(v =>
                                    e.target.checked
                                      ? Array.from(new Set([...v, ...leadsPagina.map(l => l.id)]))
                                      : v.filter(id => !leadsPagina.some(l => l.id === id))
                                  )
                                }
                              />
                            </th>
                            {cabecalhoColunas(colunasVisiveisLeads, ordenacaoLeads, campo =>
                              alternarOrdenacao(campo, ordenacaoLeads, setOrdenacaoLeads)
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {leadsPagina.map(lead => {
                            const selecionado = selecionadosLeads.includes(lead.id);
                            return (
                              <tr
                                key={lead.id}
                                onClick={() => setLeadSelecionado(lead)}
                                className={`cursor-pointer border-b border-zinc-100 transition-colors hover:bg-emerald-50/60 ${
                                  selecionado || leadSelecionado?.id === lead.id ? 'bg-emerald-50' : 'bg-white'
                                }`}
                              >
                                <td className="px-3 py-3" onClick={e => e.stopPropagation()}>
                                  <input
                                    type="checkbox"
                                    aria-label={`Selecionar lead ${lead.companyName}`}
                                    className="h-5 w-5 accent-emerald-900"
                                    checked={selecionado}
                                    onChange={() => alternarSelecao(lead.id, setSelecionadosLeads)}
                                  />
                                </td>
                                {colunasVisiveisLeads.map(coluna => (
                                  <td key={coluna.id} className={`px-3 py-3 ${coluna.direita ? 'text-right' : ''}`}>
                                    {celulaLead(lead, coluna.id)}
                                  </td>
                                ))}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  {paginacao('baixo-leads', leadsFiltrados.length, paginaAtualLeads, totalPaginasLeads, setPaginaLeads)}
                </>
              )}
            </div>

            {/* Painel de Auditoria Lateral */}
            <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm space-y-4 sticky top-4">
              {leadSelecionado ? (
                <div className="space-y-4">
                  <div className="border-b pb-3 space-y-2">
                    <span className="text-[9px] font-black uppercase text-emerald-600 tracking-widest block">Justificativa de Prospecção</span>
                    <h4 className="font-serif font-black text-base text-zinc-900 tracking-tight">{leadSelecionado.companyName}</h4>
                    <p className="text-xs text-zinc-500 leading-relaxed">{leadSelecionado.aiJustification || 'Sem justificativa detalhada pela IA.'}</p>
                    
                    {/* 📄 BOTÃO PARA GERAR E BAIXAR O PDF DO ORÇAMENTO/SIMULAÇÃO */}
                    <button
                      type="button"
                      onClick={() => handleBaixarPdfAdmin(leadSelecionado)}
                      className="mt-3 w-full bg-emerald-800 hover:bg-emerald-900 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm"
                    >
                      <FileDown className="w-4 h-4" /> Baixar Orçamento PDF
                    </button>

                    {/* 💬 Follow-up: WhatsApp com mensagem pronta
                        (agradecer a simulação, pedir cidade/quantidade). */}
                    <a
                      href={linkCotacaoDoLead(leadSelecionado)}
                      className="mt-2 w-full bg-amber-600 hover:bg-amber-700 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm"
                    >
                      <Truck className="w-4 h-4" /> Gerar cotação de frete
                    </a>
                    {linkWhatsAppLead(leadSelecionado) && (
                      <a
                        href={linkWhatsAppLead(leadSelecionado) as string}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 w-full bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm"
                      >
                        <MessageCircle className="w-4 h-4" /> Chamar no WhatsApp
                      </a>
                    )}
                    {/* 👤 Ficha do cliente: tudo que existe deste telefone */}
                    <FichaClienteBotao
                      telefone={leadSelecionado.phone}
                      nome={leadSelecionado.contactName || leadSelecionado.companyName}
                      className="mt-2 w-full bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm"
                    />
                    {/* 👥 Cadastrar como cliente (pré-preenchido) */}
                    <a
                      href={linkCadastroClienteDoLead(leadSelecionado)}
                      className="mt-2 w-full min-h-11 bg-white border border-emerald-200 hover:bg-emerald-50 text-emerald-800 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm"
                    >
                      <UserCheck className="w-4 h-4" /> Cadastrar como cliente
                    </a>
                    {/* 🧾 Novo orçamento a partir do lead (Etapa 2) */}
                    <a
                      href={linkOrcamentoDoLead(leadSelecionado)}
                      className="mt-2 w-full min-h-11 bg-white border border-emerald-200 hover:bg-emerald-50 text-emerald-800 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm"
                    >
                      <FileText className="w-4 h-4" /> Novo orçamento
                    </a>
                    {/* 🗑️ Excluir lead (pede confirmação antes) */}
                    <button
                      type="button"
                      onClick={() => { setErroExclusao(null); setLeadParaExcluir(leadSelecionado); }}
                      className="mt-2 w-full min-h-11 bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm"
                    >
                      <Trash2 className="w-4 h-4" /> Excluir lead
                    </button>
                  </div>

                  <div className="space-y-2 text-xs">
                    <p className="text-zinc-400 font-medium">👤 Contato: <span className="text-zinc-800 font-bold">{leadSelecionado.contactName || 'Não Mapeado'}</span></p>
                    <p className="text-zinc-400 font-medium">📞 Telefone: <span className="text-zinc-900 font-mono font-bold select-all">{leadSelecionado.phone || 'Sem número'}</span></p>
                    <p className="text-zinc-400 font-medium">✉️ E-mail: <span className="text-zinc-900 font-mono font-medium select-all">{leadSelecionado.email || 'Sem e-mail'}</span></p>
                    <p className="text-zinc-400 font-medium">📣 Origem: <span className="text-zinc-800 font-bold">{rotuloOrigemVenda(leadSelecionado.origemVenda)}</span></p>
                  </div>
                </div>
              ) : (
                <div className="text-center py-20 px-4 text-zinc-400 text-xs font-medium border border-dashed rounded-xl bg-zinc-50/50 flex flex-col items-center justify-center gap-2">
                  <span>🕵️‍♂️</span>
                  <span className="max-w-sm break-words">Selecione uma empresa Prospectada na lista para escanear os canais de contato e a justificativa da IA.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 📊 CONTEÚDO DA ABA 2: LEADS DE CAPTURA DA NEWSLETTER INSTITUCIONAL */}
      {abaAtiva === 'newsletter' && (
        <div className="space-y-4">
          <div className="border border-zinc-200 bg-white rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <p className="text-xs text-zinc-500 font-medium">
                Inscritos do site para informativos e tabelas de preço.
                {' '}{newsletterValidos.length} válido(s)
                {newsletterInvalidos > 0 ? ` · ${newsletterInvalidos} inválido(s) marcado(s) na lista (exclua pela barra de ações ao selecionar)` : ''}.
              </p>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  onClick={copiarListaNewsletter}
                  disabled={newsletterValidos.length === 0}
                  className="inline-flex min-h-11 items-center gap-2 bg-zinc-950 hover:bg-zinc-800 disabled:bg-zinc-100 disabled:text-zinc-400 text-white font-bold text-[10px] uppercase tracking-wider px-4 rounded-xl transition-all shadow-sm whitespace-nowrap"
                >
                  {copiado ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiado ? 'Copiado!' : `Copiar válidos (${newsletterValidos.length})`}
                </button>
                <button
                  onClick={exportarNewsletterCsv}
                  disabled={newsletterFiltrada.length === 0}
                  className="inline-flex min-h-11 items-center gap-2 bg-white border border-zinc-200 hover:bg-zinc-100 disabled:opacity-50 text-zinc-700 font-bold text-[10px] uppercase tracking-wider px-4 rounded-xl transition-all shadow-sm whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" /> Exportar CSV ({newsletterFiltrada.length})
                </button>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 w-4 h-4" />
                <input
                  type="text"
                  placeholder="Pesquisar registro: e-mail ou origem..."
                  value={buscaNewsletter}
                  onChange={e => setBuscaNewsletter(e.target.value)}
                  className="w-full min-h-11 p-2.5 pl-10 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
              <select
                aria-label="Filtrar por situação"
                value={filtroSituacaoNews}
                onChange={e => setFiltroSituacaoNews(e.target.value as 'todas' | 'validos' | 'invalidos')}
                className="min-h-11 p-2.5 bg-white border border-zinc-200 rounded-xl text-xs font-bold text-zinc-700 focus:outline-none sm:w-44"
              >
                <option value="todas">Válidos e inválidos</option>
                <option value="validos">Só válidos</option>
                <option value="invalidos">Só inválidos</option>
              </select>
              <button
                type="button"
                disabled={!buscaNewsletter.trim() && filtroSituacaoNews === 'todas'}
                onClick={() => { setBuscaNewsletter(''); setFiltroSituacaoNews('todas'); }}
                className="min-h-11 inline-flex items-center justify-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 disabled:opacity-40 text-zinc-700 text-xs font-bold px-4 rounded-xl transition-all"
              >
                <X className="w-4 h-4" /> Limpar filtros
              </button>
            </div>
            <p className="text-sm text-zinc-600 font-medium border-t border-zinc-100 pt-3">
              <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">
                Relatório rápido&nbsp;&nbsp;
              </span>
              <strong>{newsletterFiltrada.length} inscrito(s)</strong> no filtro ·{' '}
              <strong>{newsletterValidos.length} válido(s)</strong> · {newsletterInvalidos} inválido(s)
              {(buscaNewsletter.trim() || filtroSituacaoNews !== 'todas') && (
                <span className="text-zinc-400"> · filtro ativo sobre {emailsNewsletter.length} inscrito(s) carregado(s)</span>
              )}
            </p>
          </div>

          {newsletterFiltrada.length === 0 ? (
            <p className="text-xs text-zinc-400 italic p-8 text-center border border-dashed rounded-xl bg-zinc-50/50">
              {buscaNewsletter.trim() || filtroSituacaoNews !== 'todas'
                ? 'Nenhum inscrito encontrado nesse filtro.'
                : 'Nenhum lead preencheu o campo da newsletter no site até o momento.'}
            </p>
          ) : (
            <div className="space-y-3">
              {paginacao('topo-news', newsletterFiltrada.length, paginaAtualNews, totalPaginasNews, setPaginaNews)}
              <div className="relative bg-white border border-zinc-200 rounded-2xl shadow-sm">
                <div className="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-100">
                  <h3 className="font-serif text-base font-black text-emerald-950">Inscritos</h3>
                  <span className="text-xs font-bold text-zinc-400">Selecione um inscrito para ver as ações, ou toque em Aceite para ver o consentimento</span>
                  {menuColunas(COLUNAS_NEWSLETTER, colunasOcultasNews, setColunasOcultasNews, menuColunasNews, setMenuColunasNews)}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead>
                      <tr className="bg-emerald-950 text-left text-[11px] font-black uppercase tracking-wider text-emerald-50">
                        <th className="w-12 px-3 py-3">
                          <input
                            type="checkbox"
                            aria-label="Selecionar inscritos desta página"
                            className="h-5 w-5 accent-amber-500"
                            checked={todosNewsPaginaSelecionados}
                            onChange={e =>
                              setSelecionadosNews(v =>
                                e.target.checked
                                  ? Array.from(new Set([...v, ...newsPagina.map(item => item.id)]))
                                  : v.filter(id => !newsPagina.some(item => item.id === id))
                              )
                            }
                          />
                        </th>
                        {cabecalhoColunas(colunasVisiveisNews, ordenacaoNews, campo =>
                          alternarOrdenacao(campo, ordenacaoNews, setOrdenacaoNews)
                        )}
                        {/* 🧶 Coluna fixa de ação (fora da engrenagem/ordenação):
                            detalhe do aceite por inscrito. */}
                        <th className="px-3 py-3 text-right">
                          <span className="sr-only">Ações</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {newsPagina.map(item => {
                        const selecionado = selecionadosNews.includes(item.id);
                        const valido = EMAIL_VALIDO.test(String(item.email || ''));
                        return (
                          <tr
                            key={item.id}
                            onClick={() => alternarSelecao(item.id, setSelecionadosNews)}
                            className={`cursor-pointer border-b border-zinc-100 transition-colors hover:bg-emerald-50/60 ${
                              selecionado ? 'bg-emerald-50' : valido ? 'bg-white' : 'bg-rose-50/50'
                            }`}
                          >
                            <td className="px-3 py-3" onClick={e => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                aria-label={`Selecionar inscrito ${item.email}`}
                                className="h-5 w-5 accent-emerald-900"
                                checked={selecionado}
                                onChange={() => alternarSelecao(item.id, setSelecionadosNews)}
                              />
                            </td>
                            {colunasVisiveisNews.map(coluna => (
                              <td key={coluna.id} className="px-3 py-3">
                                {celulaNewsletter(item, coluna.id)}
                              </td>
                            ))}
                            <td className="px-3 py-3 whitespace-nowrap text-right" onClick={e => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => setInscritoDetalhe(item)}
                                title={`Ver o aceite de ${item.email}`}
                                aria-label={`Ver o detalhe do aceite de ${item.email}`}
                                className="min-h-11 px-3 rounded-xl text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition-all inline-flex items-center justify-center gap-1.5 text-[11px] font-bold shadow-sm"
                              >
                                <Eye className="w-4 h-4" /> Aceite
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              {paginacao('baixo-news', newsletterFiltrada.length, paginaAtualNews, totalPaginasNews, setPaginaNews)}
            </div>
          )}
        </div>
      )}

      {/* Barra inferior de ações — leads (modelo SG) */}
      {abaAtiva === 'prospeccao' && selecionadosLeads.length > 0 && !leadParaExcluir && !leadsParaExcluir && (
        <div className="fixed inset-x-0 bottom-0 z-[70] px-3 pb-3 sm:px-6 sm:pb-5">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-2 rounded-3xl bg-emerald-950/95 p-3 shadow-2xl ring-1 ring-white/20 backdrop-blur">
            <span className="px-2 text-sm font-black text-white">
              {selecionadosLeads.length} lead(s) selecionado(s)
            </span>
            {leadUnicoSelecionado && (
              <>
                <button type="button" onClick={() => setLeadSelecionado(leadUnicoSelecionado)} className={botaoBarraPrimario}>
                  <Eye className="w-4 h-4" /> Analisar
                </button>
                {linkWhatsAppLead(leadUnicoSelecionado) && (
                  <a href={linkWhatsAppLead(leadUnicoSelecionado) as string} target="_blank" rel="noopener noreferrer" className={botaoBarra}>
                    <MessageCircle className="w-4 h-4" /> WhatsApp
                  </a>
                )}
                <a href={linkCotacaoDoLead(leadUnicoSelecionado)} className={botaoBarra}>
                  <Truck className="w-4 h-4" /> Cotação de frete
                </a>
                <a href={linkOrcamentoDoLead(leadUnicoSelecionado)} className={botaoBarra}>
                  <FileText className="w-4 h-4" /> Novo orçamento
                </a>
                <a href={linkCadastroClienteDoLead(leadUnicoSelecionado)} className={botaoBarra}>
                  <UserCheck className="w-4 h-4" /> Cadastrar como cliente
                </a>
                <button type="button" onClick={() => handleBaixarPdfAdmin(leadUnicoSelecionado)} className={botaoBarra}>
                  <FileDown className="w-4 h-4" /> Baixar PDF
                </button>
                <button
                  type="button"
                  onClick={() => { setErroExclusao(null); setLeadParaExcluir(leadUnicoSelecionado); }}
                  className={botaoBarra}
                >
                  <Trash2 className="w-4 h-4" /> Excluir
                </button>
              </>
            )}
            {leadsSelecionados.length > 1 && (
              <button
                type="button"
                onClick={() => { setErroExclusao(null); setLeadsParaExcluir(leadsSelecionados); }}
                className={botaoBarra}
              >
                <Trash2 className="w-4 h-4" /> Excluir selecionados ({leadsSelecionados.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelecionadosLeads([])}
              className="ml-auto min-h-11 inline-flex items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold text-emerald-50 hover:bg-white/10"
            >
              <X className="w-4 h-4" /> Limpar seleção
            </button>
          </div>
        </div>
      )}

      {/* Barra inferior de ações — newsletter (modelo SG) */}
      {abaAtiva === 'newsletter' && selecionadosNews.length > 0 && !inscritoParaExcluir && !inscritosParaExcluir && !inscritoDetalhe && (
        <div className="fixed inset-x-0 bottom-0 z-[70] px-3 pb-3 sm:px-6 sm:pb-5">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-2 rounded-3xl bg-emerald-950/95 p-3 shadow-2xl ring-1 ring-white/20 backdrop-blur">
            <span className="px-2 text-sm font-black text-white">
              {selecionadosNews.length} inscrito(s) selecionado(s)
            </span>
            {inscritosValidosSelecionados.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(inscritosValidosSelecionados.map(e => e.email).join(', '));
                  setCopiado(true);
                  setTimeout(() => setCopiado(false), 2000);
                }}
                className={botaoBarra}
              >
                {copiado ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiado ? 'Copiado!' : `Copiar e-mails válidos (${inscritosValidosSelecionados.length})`}
              </button>
            )}
            {inscritoUnicoSelecionado ? (
              <>
                <button
                  type="button"
                  onClick={() => setInscritoDetalhe(inscritoUnicoSelecionado)}
                  className={botaoBarraPrimario}
                >
                  <Eye className="w-4 h-4" /> Aceite
                </button>
                <button
                  type="button"
                  onClick={() => { setErroExclusaoNewsletter(null); setInscritoParaExcluir(inscritoUnicoSelecionado); }}
                  className={botaoBarra}
                >
                  <Trash2 className="w-4 h-4" /> Excluir
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => { setErroExclusaoNewsletter(null); setInscritosParaExcluir(inscritosSelecionados); }}
                className={botaoBarra}
              >
                <Trash2 className="w-4 h-4" /> Excluir selecionados ({inscritosSelecionados.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelecionadosNews([])}
              className="ml-auto min-h-11 inline-flex items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold text-emerald-50 hover:bg-white/10"
            >
              <X className="w-4 h-4" /> Limpar seleção
            </button>
          </div>
        </div>
      )}

      {/* Confirmação de exclusão de leads em lote */}
      {leadsParaExcluir && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-zinc-950/50 p-4" role="dialog" aria-modal="true" aria-label="Confirmar exclusão de leads">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl space-y-4">
            <div className="space-y-1">
              <h3 className="font-serif font-black text-base text-zinc-900">Excluir {leadsParaExcluir.length} lead(s)?</h3>
              <p className="text-xs text-zinc-500 leading-relaxed">
                Não tem volta. Só estes leads são apagados — pedidos, cotações e a newsletter ficam intactos.
              </p>
            </div>
            {erroExclusao && <p className="text-xs font-bold text-rose-600">{erroExclusao}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLeadsParaExcluir(null)}
                disabled={excluindoLead}
                className="flex-1 min-h-11 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-50 text-zinc-700 text-xs font-black uppercase tracking-wider transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleExcluirLeadsLote}
                disabled={excluindoLead}
                className="flex-1 min-h-11 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" /> {excluindoLead ? 'Excluindo…' : 'Sim, excluir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmação de exclusão de inscritos em lote */}
      {inscritosParaExcluir && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-zinc-950/50 p-4" role="dialog" aria-modal="true" aria-label="Confirmar exclusão de inscritos">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl space-y-4">
            <div className="space-y-1">
              <h3 className="font-serif font-black text-base text-zinc-900">Excluir {inscritosParaExcluir.length} inscrito(s)?</h3>
              <p className="text-xs text-zinc-500 leading-relaxed">
                Não tem volta. Só estes registros da newsletter são apagados — leads, pedidos e campanhas ficam intactos.
              </p>
            </div>
            {erroExclusaoNewsletter && <p className="text-xs font-bold text-rose-600">{erroExclusaoNewsletter}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setInscritosParaExcluir(null)}
                disabled={excluindoInscrito}
                className="flex-1 min-h-11 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-50 text-zinc-700 text-xs font-black uppercase tracking-wider transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleExcluirInscritosLote}
                disabled={excluindoInscrito}
                className="flex-1 min-h-11 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" /> {excluindoInscrito ? 'Excluindo…' : 'Sim, excluir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🗑️ Confirmação de exclusão de lead, na própria página */}
      {leadParaExcluir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-4" role="dialog" aria-modal="true" aria-label="Confirmar exclusão de lead">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl space-y-4">
            <div className="space-y-1">
              <h3 className="font-serif font-black text-base text-zinc-900">Excluir o lead “{leadParaExcluir.companyName}”?</h3>
              <p className="text-xs text-zinc-500 leading-relaxed">
                Não tem volta. Só este lead é apagado — pedidos, cotações e a newsletter ficam intactos.
              </p>
            </div>
            {erroExclusao && <p className="text-xs font-bold text-rose-600">{erroExclusao}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLeadParaExcluir(null)}
                disabled={excluindoLead}
                className="flex-1 min-h-11 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-50 text-zinc-700 text-xs font-black uppercase tracking-wider transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleExcluirLead}
                disabled={excluindoLead}
                className="flex-1 min-h-11 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" /> {excluindoLead ? 'Excluindo…' : 'Sim, excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 🧶 Detalhe do aceite do inscrito: o que a pessoa aceitou,
          quando e de onde — exatamente como gravado na captura.
          Somente leitura; excluir continua na barra de seleção. */}
      {inscritoDetalhe && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-zinc-950/50 p-4" role="dialog" aria-modal="true" aria-label="Detalhe do aceite do inscrito">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="space-y-1">
              <h3 className="font-serif font-black text-base text-zinc-900 break-all">{inscritoDetalhe.email}</h3>
              <p className="text-xs text-zinc-500">
                {inscritoDetalhe.nome ? `${inscritoDetalhe.nome} · ` : ''}
                Inscrito em {dataNewsletter(inscritoDetalhe)?.toLocaleDateString('pt-BR') || '—'}
                {' · '}Origem: {rotuloOrigemNewsletter(inscritoDetalhe.origem)}
              </p>
            </div>
            {inscritoDetalhe.aceite ? (
              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 space-y-1">
                  <p className="font-black uppercase tracking-wider text-[10px] text-emerald-700">Texto do aceite</p>
                  <p className="text-zinc-800 leading-relaxed">
                    {inscritoDetalhe.aceite.texto || 'Texto não gravado neste registro.'}
                  </p>
                </div>
                <p className="text-zinc-500">
                  Aceito em{' '}
                  <span className="font-bold text-zinc-800">{formatarDataHoraAceite(inscritoDetalhe.aceite.em)}</span>
                  {' · '}pelo formulário: {' '}
                  <span className="font-bold text-zinc-800">{rotuloOrigemNewsletter(inscritoDetalhe.aceite.origem || undefined)}</span>
                </p>
                {inscritoDetalhe.publicos && inscritoDetalhe.publicos.length > 0 && (
                  <p className="text-zinc-500">
                    Públicos:{' '}
                    <span className="font-bold text-zinc-800">
                      {inscritoDetalhe.publicos.map((pub) => ROTULO_PUBLICO[pub] || pub).join(', ')}
                    </span>
                  </p>
                )}
                <p className="text-zinc-400 leading-relaxed">
                  Este é o registro de consentimento gravado quando a pessoa marcou a caixinha
                  de aceite no site. É a prova de que ela pediu para receber — guarde para
                  qualquer questionamento (LGPD).
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs space-y-1">
                <p className="font-black uppercase tracking-wider text-[10px] text-amber-700">Sem aceite registrado</p>
                <p className="text-zinc-700 leading-relaxed">
                  Este e-mail veio da lista antiga do site, de antes do registro de
                  consentimento. Não há texto nem data de aceite gravados — por isso ele
                  não entra nos públicos de campanha. Se a pessoa se cadastrar de novo
                  pelo site, o aceite passa a ficar registrado aqui.
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setInscritoDetalhe(null)}
              className="w-full min-h-11 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-700 text-xs font-black uppercase tracking-wider transition-all"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
      {/* 🗑️ Confirmação de exclusão de inscrito, na própria página */}
      {inscritoParaExcluir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-4" role="dialog" aria-modal="true" aria-label="Confirmar exclusão de inscrito da newsletter">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl space-y-4">
        <div className="space-y-1">
              <h3 className="font-serif font-black text-base text-zinc-900">Excluir o inscrito “{inscritoParaExcluir.email}”?</h3>
              <p className="text-xs text-zinc-500 leading-relaxed">
                Não tem volta. Só este registro da newsletter é apagado — leads, pedidos e campanhas ficam intactos.
              </p>
            </div>
            {erroExclusaoNewsletter && <p className="text-xs font-bold text-rose-600">{erroExclusaoNewsletter}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setInscritoParaExcluir(null)}
                disabled={excluindoInscrito}
                className="flex-1 min-h-11 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-50 text-zinc-700 text-xs font-black uppercase tracking-wider transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleExcluirInscrito}
                disabled={excluindoInscrito}
                className="flex-1 min-h-11 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" /> {excluindoInscrito ? 'Excluindo…' : 'Sim, excluir'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
