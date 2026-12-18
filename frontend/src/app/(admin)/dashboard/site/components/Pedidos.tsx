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

import { useState, useEffect, useCallback } from 'react';
import { ShoppingCart, RefreshCw, ChevronDown, ChevronUp, Store, Truck, Phone, Mail, Printer, MessageCircle, Star, Search, FileDown, ClipboardList } from 'lucide-react';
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

const FILTROS = [
  { id: 'TODOS', label: 'Todos' },
  { id: 'AGUARDANDO_PAGAMENTO', label: 'Aguardando pagamento' },
  { id: 'PAGAMENTO_CONFIRMADO', label: 'Pagamento confirmado' },
  { id: 'EM_PREPARO', label: 'Em preparo' },
  { id: 'PRONTO_RETIRADA', label: 'Pronto p/ retirada' },
  { id: 'EM_ENTREGA', label: 'A caminho' },
  { id: 'ENTREGUE', label: 'Entregues' },
  { id: 'CANCELADO', label: 'Cancelados' },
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
  const [filtro, setFiltro] = useState('TODOS');
  const [busca, setBusca] = useState('');
  const [expandido, setExpandido] = useState<string | null>(null);
  const [atualizandoId, setAtualizandoId] = useState<string | null>(null);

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

  const pedidosFiltrados = pedidos.filter(
    (p) => (filtro === 'TODOS' || p.status === filtro) && pedidoBateBusca(p, busca)
  );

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

      {/* 🔍 Busca livre + exportação do filtro atual */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 w-4 h-4" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por número ARK, nome ou telefone..."
            className="w-full p-2.5 pl-10 bg-white border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-emerald-600"
          />
        </div>
        <button
          type="button"
          onClick={() => exportarPedidosCsv(pedidosFiltrados)}
          disabled={pedidosFiltrados.length === 0}
          className="bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold min-h-11 px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 transition-all disabled:opacity-50"
        >
          <FileDown className="w-3.5 h-3.5" /> Exportar CSV ({pedidosFiltrados.length})
        </button>
      </div>

      {/* Filtros por status */}
      {/* 🎨 DESIGN: as pílulas quebram em linhas em vez de ganhar uma
          barra de rolagem própria — todas ficam visíveis. */}
      <div className="flex flex-wrap gap-2 pb-2 border-b border-zinc-100">
        {FILTROS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFiltro(f.id)}
            className={`min-h-11 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider whitespace-nowrap transition-all border ${
              filtro === f.id
                ? 'bg-zinc-900 border-zinc-900 text-white shadow-sm'
                : 'bg-zinc-50 border-zinc-200 text-zinc-500 hover:text-zinc-800'
            }`}
          >
            {f.label}
          </button>
        ))}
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
            : `Nenhum pedido ${filtro === 'TODOS' ? 'ainda' : 'com este status'}. Os pedidos do checkout Pix aparecem aqui.`}
        </div>
      )}

      <div className="space-y-4">
        {pedidosFiltrados.map((pedido) => {
          const status = STATUS_LABEL[pedido.status] || { texto: pedido.status, classe: 'bg-zinc-50 text-zinc-700 border-zinc-200' };
          const aberto = expandido === pedido.id;
          const mensagemStatus = mensagemPorStatus(pedido);
          const linkStatus = mensagemStatus ? linkWhatsApp(pedido.comprador?.telefone, mensagemStatus) : null;
          const linkAvaliacao = pedido.status === 'ENTREGUE'
            ? linkWhatsApp(pedido.comprador?.telefone, mensagemAvaliacaoGoogle(pedido))
            : null;
          const linkChamarCliente = linkWhatsApp(
            pedido.comprador?.telefone,
            `Olá! Aqui é da Ark Eucalipto, sobre o pedido ${pedido.numero}.`
          );
          return (
            <div key={pedido.id} className="bg-white border border-zinc-200 rounded-2xl shadow-sm overflow-hidden">
              <button
                type="button"
                onClick={() => setExpandido(aberto ? null : pedido.id)}
                className="w-full p-5 flex flex-col sm:flex-row sm:items-center gap-3 text-left hover:bg-zinc-50/50 transition-colors"
              >
                <div className="flex-1 min-w-0 space-y-1">
                  {/* 🎨 DESIGN: número e data separados com "·" e em
                      elementos próprios — antes apareciam colados
                      ("ARK-20261206-941406/12/2026"). */}
                  <p className="text-sm font-serif font-black text-zinc-900 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="break-all">{pedido.numero}</span>
                    <span className="text-zinc-300 font-normal" aria-hidden="true">·</span>
                    <span className="text-xs font-normal text-zinc-400 whitespace-nowrap">{formatarData(pedido.criadoEm)}</span>
                  </p>
                  <p className="text-xs text-zinc-500 truncate">
                    {pedido.comprador?.nome} · {pedido.comprador?.telefone}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {pedido.entrega === 'RETIRADA' ? 'Retirada no pátio' : 'Entrega'}
                    {/* 🚚 Frete primeiro (C6): resumo mostra o frete real do
                        pedido novo de entrega; pedido antigo mantém
                        "frete a combinar"; retirada não tem sufixo. */}
                    {pedido.entrega === 'RETIRADA'
                      ? ''
                      : pedido.freteACombinar
                        ? ' · frete a combinar'
                        : (pedido.freteCentavos || 0) > 0
                          ? ` · frete ${formatarReais(pedido.freteCentavos)}`
                          : ' · frete incluído'}
                  </p>
                </div>
                <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full border whitespace-nowrap shrink-0 ${status.classe}`}>
                  {status.texto}
                </span>
                <span className="text-base font-black text-emerald-800 whitespace-nowrap shrink-0">
                  {formatarReais(pedido.totalCentavos || 0)}
                </span>
                {/* 🎨 DESIGN: ação explícita — antes a linha inteira era
                    um botão gigante sem deixar óbvio que abria detalhes. */}
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 whitespace-nowrap shrink-0">
                  Ver detalhes
                  {aberto ? <ChevronUp className="w-4 h-4 text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-zinc-400" />}
                </span>
              </button>

              {aberto && (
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
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
