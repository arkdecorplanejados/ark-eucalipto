'use client';

import { useState, useEffect } from 'react';
import { Mail, Copy, Check, Calendar, UserCheck, MessageSquare, MessageCircle, Trash2, CheckCircle, Clock, AlertCircle, Search, Target, Users, Eye, ArrowRight, History, FileDown, Truck } from 'lucide-react';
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
  origem?: string;
  dataInscricao?: {
    _seconds: number;
  } | string;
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
  
  // 📋 Estado de Cópia e Seleção
  const [leadSelecionado, setLeadSelecionado] = useState<LeadProspeccao | null>(null);
  // 🗑️ Exclusão de lead: confirmação na própria página (sem
  // confirm() nativo), erro visível e lista/contadores
  // atualizados sem recarregar.
  const [leadParaExcluir, setLeadParaExcluir] = useState<LeadProspeccao | null>(null);
  const [excluindoLead, setExcluindoLead] = useState(false);
  const [erroExclusao, setErroExclusao] = useState<string | null>(null);
  const [buscaNewsletter, setBuscaNewsletter] = useState('');
  // 🗑️ Exclusão de inscrito da newsletter: mesmo padrão da
  // exclusão de lead (confirmação na própria página).
  const [inscritoParaExcluir, setInscritoParaExcluir] = useState<LeadNewsletter | null>(null);
  const [excluindoInscrito, setExcluindoInscrito] = useState(false);
  const [erroExclusaoNewsletter, setErroExclusaoNewsletter] = useState<string | null>(null);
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
  const newsletterFiltrada = emailsNewsletter.filter(item => {
    const termo = buscaNewsletter.trim().toLowerCase();
    if (!termo) return true;
    return String(item.email || '').toLowerCase().includes(termo)
      || rotuloOrigemNewsletter(item.origem).toLowerCase().includes(termo);
  });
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

  // 🔄 Filtros dinâmicos aplicados na aba de prospecção ativa
  const leadsFiltrados = leadsProspeccao.filter(l => {
    const termo = busca.toLowerCase();
    const bateTexto = l.companyName.toLowerCase().includes(termo) || 
                      (l.contactName && l.contactName.toLowerCase().includes(termo));
    const bateSegmento = filtroSegmento === 'todos' || l.segment === filtroSegmento;
    const bateStatus = filtroStatus === 'todos' || l.status === filtroStatus;
    return bateTexto && bateSegmento && bateStatus;
  });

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
    <div className="space-y-6 max-w-7xl mx-auto p-4 text-zinc-800">
      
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
          <div className="bg-zinc-50 border rounded-2xl p-4 flex flex-col md:flex-row gap-3 justify-between items-center shadow-inner">
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 w-4 h-4" />
              <input type="text" placeholder="Buscar por empresa ou contato..." value={busca} onChange={e => setBusca(e.target.value)} className="w-full p-2.5 pl-10 bg-white border rounded-xl text-xs focus:outline-none" />
            </div>
            <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
              <select value={filtroSegmento} onChange={e => setFiltroSegmento(e.target.value)} className="p-2.5 bg-white border rounded-xl text-xs font-bold text-zinc-700 focus:outline-none">
                <option value="todos">🪵 Todos os Segmentos</option>
                <option value="CONSTRUTORA">🏗️ Construtoras / Obras</option>
                <option value="FAZENDA">🌾 Agronegócio / Rural</option>
                <option value="INDUSTRIA_CERCA">🏭 Distribuidores / Indústria</option>
              </select>
              <select value={filtroStatus} onChange={e => setFiltroStatus(e.target.value)} className="p-2.5 bg-white border rounded-xl text-xs font-bold text-zinc-700 focus:outline-none">
                <option value="todos">💼 Todos os Status</option>
                <option value="NEW">🆕 Novo Lead</option>
                <option value="CONTACTED">⏳ Em Atendimento</option>
                <option value="WON">✅ Pedido Ganho</option>
                <option value="LOST">❌ Perdido</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Tabela de Oportunidades */}
            <div className="lg:col-span-7 space-y-3">
              {leadsFiltrados.length === 0 ? (
                <p className="text-xs text-zinc-400 italic p-8 text-center border border-dashed rounded-xl bg-zinc-50/50">Nenhum alvo comercial localizado nos filtros selecionados.</p>
              ) : (
                leadsFiltrados.map((lead) => (
                  <div
                    key={lead.id}
                    className={`p-4 border rounded-2xl bg-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all min-w-0 ${
                      leadSelecionado?.id === lead.id ? 'ring-2 ring-emerald-700 border-transparent' : 'hover:border-zinc-300'
                    }`}
                  >
                    {/* 🎨 DESIGN: min-w-0 + flex-1 no lugar de max-w-[70%] e
                        localidade com truncate — antes o texto quebrava em
                        duas linhas e poluía a leitura. */}
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-serif font-black text-zinc-900 tracking-tight break-words">{lead.companyName}</h4>
                        <span className="text-[9px] font-black bg-zinc-100 text-zinc-500 border px-1.5 py-0.5 rounded uppercase whitespace-nowrap">{lead.segment}</span>
                        <span className={`text-[9px] font-black border px-1.5 py-0.5 rounded whitespace-nowrap ${lead.aiScore >= 75 ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-zinc-50 text-zinc-600'}`}>
                          🎯 Score: {lead.aiScore}%
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 font-medium truncate" title={lead.location}>Localidade: <span className="text-zinc-600 font-bold">{lead.location}</span>{lead.origemVenda ? <> · Origem: <span className="text-emerald-700 font-bold">{rotuloOrigemVenda(lead.origemVenda)}</span></> : null}</p>
                    </div>

                    <div className="flex items-center gap-2 justify-end shrink-0">
                      <span className={`px-2 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider border whitespace-nowrap ${
                        lead.status === 'NEW' ? 'bg-amber-100 text-amber-800 border-amber-300' :
                        lead.status === 'CONTACTED' ? 'bg-blue-50 text-blue-700 border-blue-200' :
                        lead.status === 'WON' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}>
                        {lead.status === 'NEW' ? '🆕 Novo' : lead.status === 'CONTACTED' ? '⏳ Contato' : lead.status === 'WON' ? '✅ Ganho' : '❌ Perdido'}
                      </span>
                      {/* 🎨 DESIGN: "Analisar" vira ação principal em verde
                          sólido — antes era cinza-claro e pequeno, com o
                          rótulo escondido no celular. */}
                      <button type="button" onClick={() => setLeadSelecionado(lead)} className="px-3.5 py-2 rounded-xl text-white bg-emerald-700 hover:bg-emerald-800 transition-all flex items-center gap-1.5 text-[11px] font-bold shadow-sm">
                        <Eye className="w-3.5 h-3.5" /> Analisar
                      </button>
                      {/* 💬 Follow-up rápido: WhatsApp com mensagem pronta. */}
                      <a
                        href={linkCotacaoDoLead(lead)}
                        title="Abrir cotação de frete pré-preenchida com os dados deste lead"
                        aria-label={`Gerar cotação de frete para ${lead.companyName}`}
                        className="px-3 py-2 rounded-xl text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 transition-all flex items-center gap-1.5 text-[11px] font-bold shadow-sm whitespace-nowrap"
                      >
                        <Truck className="w-3.5 h-3.5" /> Cotação
                      </a>
                      {linkWhatsAppLead(lead) && (
                        <a
                          href={linkWhatsAppLead(lead) as string}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Chamar no WhatsApp com mensagem pronta"
                          aria-label={`Chamar ${lead.companyName} no WhatsApp`}
                          className="px-3 py-2 rounded-xl text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition-all flex items-center gap-1.5 text-[11px] font-bold shadow-sm"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                        </a>
                      )}
                      {/* 🧾 Novo orçamento a partir do lead (Etapa 2) */}
                    <a
                      href={`/dashboard/orcamentos?novo=1&leadId=${leadSelecionado.id}&nome=${encodeURIComponent(leadSelecionado.contactName || leadSelecionado.companyName || '')}&telefone=${encodeURIComponent(leadSelecionado.phone || '')}&email=${encodeURIComponent(leadSelecionado.email || '')}${leadSelecionado.origemVenda ? `&origem=${encodeURIComponent(leadSelecionado.origemVenda)}` : ''}`}
                      className="mt-2 w-full min-h-11 bg-white border border-emerald-200 hover:bg-emerald-50 text-emerald-800 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm"
                    >
                      Novo orçamento
                    </a>
                    {/* 🗑️ Excluir lead (pede confirmação antes) */}
                      <button
                        type="button"
                        onClick={() => { setErroExclusao(null); setLeadParaExcluir(lead); }}
                        title={`Excluir o lead ${lead.companyName}`}
                        aria-label={`Excluir o lead ${lead.companyName}`}
                        className="min-h-11 min-w-11 px-3 rounded-xl text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition-all flex items-center justify-center shadow-sm"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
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
          <div className="border border-zinc-100 bg-zinc-50/50 rounded-xl p-4 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <p className="text-xs text-zinc-500 font-medium">
                Inscritos do site para informativos e tabelas de preço.
                {' '}{newsletterValidos.length} válido(s)
                {newsletterInvalidos > 0 ? ` · ${newsletterInvalidos} inválido(s) marcado(s) na lista (exclua pela lixeira na linha do inscrito)` : ''}.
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
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 w-4 h-4" />
              <input
                type="text"
                placeholder="Buscar por e-mail ou origem..."
                value={buscaNewsletter}
                onChange={e => setBuscaNewsletter(e.target.value)}
                className="w-full p-2.5 pl-10 bg-white border rounded-xl text-xs focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-zinc-200 rounded-2xl bg-white shadow-sm">
            <table className="w-full text-left border-collapse min-w-[560px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200 text-[10px] font-black text-zinc-400 uppercase tracking-widest">
                  <th className="p-4">E-mail de Contato Capturado</th>
                  <th className="p-4">Data de Ingresso</th>
                  <th className="p-4">Origem</th>
                  <th className="p-4">Situação</th>
                        <th className="p-4"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs font-semibold text-zinc-700">
                {newsletterFiltrada.length > 0 ? (
                  newsletterFiltrada.map((item, idx) => {
                    const valido = EMAIL_VALIDO.test(String(item.email || ''));
                    const data = dataNewsletter(item);
                    return (
                      <tr key={item.id || idx} className={`hover:bg-zinc-50/40 transition-colors ${valido ? '' : 'bg-rose-50/50'}`}>
                        <td className="p-4">
                          <span className="flex items-center gap-2.5 font-mono text-zinc-900 select-all break-all">
                            <Mail className="w-4 h-4 text-zinc-300 shrink-0" />
                            {item.email}
                          </span>
                        </td>
                        <td className="p-4 text-zinc-400 font-normal whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-zinc-300" />
                            {data ? data.toLocaleDateString('pt-BR') : '—'}
                          </span>
                        </td>
                        <td className="p-4 text-zinc-500 font-normal whitespace-nowrap">{rotuloOrigemNewsletter(item.origem)}</td>
                        <td className="p-4 whitespace-nowrap">
                          {valido ? (
                            <span className="text-[9px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded uppercase">Válido</span>
                          ) : (
                            <span className="text-[9px] font-black bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded uppercase">Inválido</span>
                          )}
                        </td>
                        <td className="p-4 whitespace-nowrap text-right">
                          <button
                            type="button"
                            onClick={() => { setErroExclusaoNewsletter(null); setInscritoParaExcluir(item); }}
                            title={`Excluir o inscrito ${item.email}`}
                            aria-label={`Excluir o inscrito ${item.email}`}
                            className="min-h-11 min-w-11 px-3 rounded-xl text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition-all inline-flex items-center justify-center shadow-sm"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={5} className="p-12 text-center text-zinc-400 font-normal">
                      {buscaNewsletter.trim()
                        ? `Nenhum inscrito encontrado para "${buscaNewsletter.trim()}".`
                        : 'Nenhum lead preencheu o campo da newsletter no site até o momento.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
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
