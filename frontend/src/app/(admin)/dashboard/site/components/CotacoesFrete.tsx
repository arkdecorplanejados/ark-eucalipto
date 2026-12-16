'use client';

// ============================================================
// 🚚 Cotações de frete — aba do painel (Módulo de Gestão Central)
// ============================================================
// Fluxo "frete primeiro": a Ark cota o frete no WhatsApp ANTES
// da compra e cria a cotação aqui; o painel gera o código
// FRETE-XXXXXX (válido 7 dias) e o cliente digita o código no
// checkout. O Pix já sai com produtos + frete juntos.
// Segue o mesmo padrão visual de Pedidos.tsx (cards brancos,
// pílulas de filtro, apiFetch de @/services/api).
// A aba NÃO participa do "Publicar Mudanças": gerencia o
// próprio estado via API, como Pedidos.
// 🚚 PACOTE ADMIN 4 (D1): vindo de um lead (botão "Cotação" na
// tela de Leads), o formulário abre pré-preenchido pelos
// parâmetros da URL (nome, telefone, cidade, uf, itens, obs).
// Nenhuma cotação é criada automaticamente — o dono revisa,
// completa destino e valor, e gera o código quando quiser.
// 📍 PACOTE ADMIN 8 (A3): campo manual opcional "Origem da
// venda" — o pedido criado com o código herda essa origem.

import { useState, useEffect, useCallback } from 'react';
import { Truck, RefreshCw, Copy, Check, RotateCcw, Phone, X } from 'lucide-react';
import { apiFetch } from '@/services/api';
import { ORIGENS_VENDA, normalizarOrigemVenda, rotuloOrigemVenda } from '@/lib/origem';

const STATUS_PILULA: Record<string, { texto: string; classe: string }> = {
  ATIVA: { texto: 'Ativa', classe: 'bg-emerald-50 text-emerald-800 border-emerald-100' },
  USADA: { texto: 'Usada', classe: 'bg-sky-50 text-sky-800 border-sky-100' },
  EXPIRADA: { texto: 'Expirada', classe: 'bg-amber-50 text-amber-800 border-amber-100' },
  CANCELADA: { texto: 'Cancelada', classe: 'bg-rose-50 text-rose-800 border-rose-100' },
};

const FILTROS = [
  { id: 'TODAS', label: 'Todas' },
  { id: 'ATIVA', label: 'Ativas' },
  { id: 'USADA', label: 'Usadas' },
  { id: 'EXPIRADA', label: 'Expiradas' },
  { id: 'CANCELADA', label: 'Canceladas' },
];

const TETO_VALOR_REAIS = 100000;
const PESO_MAX_TONELADAS = 100;

function formatarReais(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarDataHora(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

function formatarDataCurta(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return '—';
  }
}

const somenteDigitos = (v: string) => (v || '').replace(/\D/g, '');

// 🗺️ D3 (Pacote Admin 7): compara cidade sem acento/caixa
// ("Vitória da Conquista" == "vitoria da conquista").
const normalizarCidade = (v: string) =>
  (v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

function formatarCep(cep: string): string {
  const d = somenteDigitos(cep);
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : cep || '—';
}

// Converte "180", "180,00" ou "R$ 1.800,50" para número (reais).
// Devolve null quando não é um valor válido.
function valorTextoParaNumero(texto: string): number | null {
  const limpo = (texto || '').replace(/[R$\s]/g, '');
  if (!limpo) return null;
  let normalizado = limpo;
  if (normalizado.includes(',')) {
    normalizado = normalizado.replace(/\./g, '').replace(',', '.');
  }
  const n = Number(normalizado);
  if (!Number.isFinite(n)) return null;
  return n;
}

// Telefone para o link wa.me: o servidor grava só dígitos.
// Se já vier com o código do país (55), não duplica.
function telefoneWhatsApp(digitos: string): string {
  if (digitos.length > 11 && digitos.startsWith('55')) return digitos;
  return `55${digitos}`;
}

// Mensagem exata aprovada (plano §6.1): o valor já vem com "R$"
// de formatarReais, então não repetir o símbolo aqui.
function mensagemWhatsApp(cotacao: any): string {
  return `Olá! Aqui é da Ark Eucalipto. Sua cotação de frete: ${formatarReais(cotacao.valorCentavos || 0)} (código ${cotacao.codigo}, válido até ${formatarDataCurta(cotacao.expiraEm)}). Digite o código no checkout para finalizar a compra com a entrega.`;
}

const FORM_VAZIO = {
  valor: '',
  clienteNome: '',
  clienteTelefone: '',
  cep: '',
  logradouro: '',
  numero: '',
  complemento: '',
  bairro: '',
  cidade: '',
  uf: '',
  itensResumo: '',
  pesoToneladas: '',
  observacao: '',
  origemVenda: '',
};

const inputClasse =
  'w-full min-h-11 p-2.5 bg-white border border-zinc-200 rounded-xl text-base sm:text-sm text-zinc-800 placeholder:text-zinc-400 focus:outline-none focus:border-emerald-600';

const rotuloClasse = 'block text-[10px] font-black uppercase tracking-wider text-zinc-400 mb-1';

export default function CotacoesFrete() {
  const [cotacoes, setCotacoes] = useState<any[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [filtro, setFiltro] = useState('TODAS');

  const [form, setForm] = useState(FORM_VAZIO);
  const [criando, setCriando] = useState(false);
  const [erroForm, setErroForm] = useState('');
  const [criada, setCriada] = useState<any | null>(null);

  const [copiado, setCopiado] = useState<string | null>(null);
  const [veioDoLead, setVeioDoLead] = useState(false);
  const [agindo, setAgindo] = useState<string | null>(null);

  const setCampo = (campo: keyof typeof FORM_VAZIO, valor: string) =>
    setForm((f) => ({ ...f, [campo]: valor }));

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const res = await apiFetch('/api/frete/cotacoes?limite=100');
      if (!res.ok) throw new Error('Falha ao carregar cotações.');
      const dados = await res.json();
      setCotacoes(Array.isArray(dados) ? dados : []);
    } catch (e) {
      setErro('Não foi possível carregar as cotações. Verifique se o backend está no ar.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // 🚚 Pré-preenchimento a partir do lead: lê os parâmetros uma
  // única vez ao abrir a aba e limpa a URL, para um F5 não
  // re-preencher por cima do que o dono já editou.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nome = params.get('nome');
    if (!nome && !params.get('telefone') && !params.get('itens')) return;
    setForm((f) => ({
      ...f,
      clienteNome: nome || f.clienteNome,
      clienteTelefone: params.get('telefone') || f.clienteTelefone,
      cidade: params.get('cidade') || f.cidade,
      uf: (params.get('uf') || f.uf).toUpperCase().slice(0, 2),
      itensResumo: (params.get('itens') || f.itensResumo).slice(0, 300),
      observacao: (params.get('obs') || f.observacao).slice(0, 200),
      // 📍 A3: origem que veio com o lead, se houver.
      origemVenda: normalizarOrigemVenda(params.get('origemVenda')) || f.origemVenda,
    }));
    setVeioDoLead(true);
    window.history.replaceState(null, '', '/dashboard/site?aba=frete');
  }, []);

  const copiarCodigo = async (codigo: string) => {
    try {
      await navigator.clipboard.writeText(codigo);
    } catch {
      // Fallback para navegadores sem acesso à área de transferência.
      const area = document.createElement('textarea');
      area.value = codigo;
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
      } catch {
        // Sem fallback disponível: o código continua visível na tela.
      }
      document.body.removeChild(area);
    }
    setCopiado(codigo);
    setTimeout(() => setCopiado((atual) => (atual === codigo ? null : atual)), 2000);
  };

  const validarFormulario = (): string | null => {
    const valor = valorTextoParaNumero(form.valor);
    if (valor === null || valor <= 0) return 'Informe o valor do frete (ex.: 180 ou 180,00).';
    if (valor > TETO_VALOR_REAIS) return 'O valor do frete deve ser de no máximo R$ 100.000,00.';
    if (form.clienteNome.trim().length < 2) return 'Informe o nome do cliente da cotação.';
    if (somenteDigitos(form.clienteTelefone).length < 10) return 'Informe o telefone/WhatsApp do cliente com DDD.';
    if (somenteDigitos(form.cep).length !== 8) return 'CEP do destino inválido. Use 8 dígitos.';
    const faltando = [
      ['logradouro', 'logradouro'],
      ['numero', 'número'],
      ['bairro', 'bairro'],
      ['cidade', 'cidade'],
    ].filter(([campo]) => !(form as any)[campo].trim());
    if (faltando.length > 0) return `Destino incompleto para a cotação. Falta: ${faltando.map(([, rotulo]) => rotulo).join(', ')}.`;
    if (!/^[A-Za-z]{2}$/.test(form.uf.trim())) return 'UF do destino inválida. Use 2 letras.';
    if (form.itensResumo.trim().length > 300) return 'O resumo dos produtos deve ter no máximo 300 caracteres.';
    if (form.observacao.trim().length > 200) return 'A observação deve ter no máximo 200 caracteres.';
    if (form.pesoToneladas.trim()) {
      const peso = Number(form.pesoToneladas.trim().replace(',', '.'));
      if (!Number.isFinite(peso) || peso <= 0 || peso > PESO_MAX_TONELADAS) {
        return `O peso estimado da carga deve ser um número maior que 0 e de no máximo ${PESO_MAX_TONELADAS} toneladas.`;
      }
    }
    return null;
  };

  const handleCriar = async (e: React.FormEvent) => {
    e.preventDefault();
    const erroValidacao = validarFormulario();
    if (erroValidacao) {
      setErroForm(erroValidacao);
      return;
    }
    setErroForm('');
    setCriando(true);
    try {
      const body: any = {
        valorFrete: form.valor.trim(),
        clienteNome: form.clienteNome.trim(),
        clienteTelefone: somenteDigitos(form.clienteTelefone),
        destino: {
          cep: somenteDigitos(form.cep),
          logradouro: form.logradouro.trim(),
          numero: form.numero.trim(),
          complemento: form.complemento.trim(),
          bairro: form.bairro.trim(),
          cidade: form.cidade.trim(),
          uf: form.uf.trim().toUpperCase(),
        },
      };
      if (form.itensResumo.trim()) body.itensResumo = form.itensResumo.trim();
      if (form.observacao.trim()) body.observacao = form.observacao.trim();
      if (form.origemVenda) body.origemVenda = form.origemVenda;
      if (form.pesoToneladas.trim()) body.pesoToneladas = Number(form.pesoToneladas.trim().replace(',', '.'));

      const res = await apiFetch('/api/frete/cotacoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const dados = await res.json().catch(() => ({}));
        throw new Error(dados?.error || 'Falha ao criar a cotação.');
      }
      const nova = await res.json();
      setCriada(nova);
      setCotacoes((atuais) => [nova, ...atuais]);
      setForm(FORM_VAZIO);
    } catch (err: any) {
      setErroForm(err?.message || 'Erro ao criar a cotação.');
    } finally {
      setCriando(false);
    }
  };

  const handleCancelar = async (codigo: string) => {
    if (!window.confirm('Cancelar esta cotação? O código não poderá mais ser usado no checkout.')) return;
    setAgindo(codigo);
    try {
      const res = await apiFetch(`/api/frete/cotacoes/${codigo}/cancelar`, { method: 'PATCH' });
      if (!res.ok) {
        const dados = await res.json().catch(() => ({}));
        throw new Error(dados?.error || 'Falha ao cancelar a cotação.');
      }
      const atualizada = await res.json();
      setCotacoes((atuais) => atuais.map((c) => (c.id === codigo ? atualizada : c)));
    } catch (err: any) {
      alert(err?.message || 'Erro ao cancelar a cotação.');
    } finally {
      setAgindo(null);
    }
  };

  const handleLiberar = async (codigo: string) => {
    if (
      !window.confirm(
        'Liberar esta cotação? O código volta a ficar ativo e pode ser usado de novo no checkout.'
      )
    )
      return;
    setAgindo(codigo);
    try {
      const res = await apiFetch(`/api/frete/cotacoes/${codigo}/liberar`, { method: 'PATCH' });
      if (!res.ok) {
        const dados = await res.json().catch(() => ({}));
        throw new Error(dados?.error || 'Falha ao liberar a cotação.');
      }
      const atualizada = await res.json();
      setCotacoes((atuais) => atuais.map((c) => (c.id === codigo ? atualizada : c)));
    } catch (err: any) {
      alert(err?.message || 'Erro ao liberar a cotação.');
    } finally {
      setAgindo(null);
    }
  };

  const cotacoesFiltradas = cotacoes.filter((c) => filtro === 'TODAS' || c.statusCalculado === filtro);

  // 🗺️ D3: últimas cotações para a cidade/UF digitada no
  // formulário, como referência de valor. Só mostra — nunca
  // preenche o valor automaticamente.
  const cidadeDigitada = normalizarCidade(form.cidade);
  const ufDigitada = form.uf.trim().toUpperCase();
  const referenciasRegiao =
    cidadeDigitada.length >= 3
      ? cotacoes
          .filter(
            (c) =>
              normalizarCidade(c.destino?.cidade || '') === cidadeDigitada &&
              (!ufDigitada || (c.destino?.uf || '').toUpperCase() === ufDigitada)
          )
          .slice(0, 5)
      : [];
  const valoresReferencia = referenciasRegiao.map((c) => c.valorCentavos || 0).filter((v) => v > 0);

  return (
    <div className="space-y-6 animate-fadeIn text-zinc-800">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <h4 className="text-xs font-black uppercase text-zinc-700 tracking-wide flex items-center gap-1.5">
          <Truck className="w-4 h-4 text-emerald-700" /> Cotações de frete ({cotacoes.length})
        </h4>
        <button
          type="button"
          onClick={carregar}
          disabled={carregando}
          className="bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 transition-all disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
          {carregando ? 'Carregando...' : 'Atualizar lista'}
        </button>
      </div>

      {/* Código gerado — aparece logo após criar a cotação */}
      {criada && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">Código gerado</p>
              <p className="text-xl font-mono font-black text-emerald-900 break-all">{criada.codigo}</p>
              <p className="text-xs text-emerald-800 mt-1">
                Frete {formatarReais(criada.valorCentavos || 0)} · válido até {formatarDataCurta(criada.expiraEm)} ·{' '}
                {criada.clienteNome}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCriada(null)}
              className="text-emerald-700 hover:text-emerald-900 shrink-0"
              aria-label="Fechar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => copiarCodigo(criada.codigo)}
              className="bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-emerald-800 transition-all flex items-center gap-2"
            >
              {copiado === criada.codigo ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiado === criada.codigo ? 'Copiado!' : 'Copiar código'}
            </button>
            <a
              href={`https://wa.me/${telefoneWhatsApp(somenteDigitos(criada.clienteTelefone || ''))}?text=${encodeURIComponent(
                mensagemWhatsApp(criada)
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-white border border-emerald-300 text-emerald-800 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-emerald-100 transition-all flex items-center gap-2"
            >
              <Phone className="w-3.5 h-3.5" /> Enviar no WhatsApp
            </a>
          </div>
        </div>
      )}

      {/* Formulário — nova cotação */}
      <form onSubmit={handleCriar} className="bg-white border border-zinc-200 rounded-2xl shadow-sm p-5 space-y-4">
        <h5 className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Nova cotação</h5>
        {veioDoLead && (
          <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
            🚚 Pré-preenchido a partir do lead — confira os dados, complete o valor do frete e o endereço
            de destino. Nenhum código foi gerado ainda.
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="frete-valor" className={rotuloClasse}>Valor do frete (R$) *</label>
            <input
              id="frete-valor"
              type="text"
              inputMode="decimal"
              value={form.valor}
              onChange={(e) => setCampo('valor', e.target.value)}
              placeholder="180 ou 180,00"
              className={inputClasse}
            />
            <p className="text-[11px] text-zinc-400 mt-1">Aceita 180, 180,00 ou R$ 180,00. Máximo R$ 100.000,00.</p>
          </div>
          <div>
            <label htmlFor="frete-peso" className={rotuloClasse}>Peso estimado da carga (toneladas)</label>
            <input
              id="frete-peso"
              type="text"
              inputMode="decimal"
              value={form.pesoToneladas}
              onChange={(e) => setCampo('pesoToneladas', e.target.value)}
              placeholder="Ex.: 12,5"
              className={inputClasse}
            />
            <p className="text-[11px] text-zinc-400 mt-1">Opcional — as transportadoras cobram por tonelada.</p>
          </div>
          <div>
            <label htmlFor="frete-nome" className={rotuloClasse}>Nome do cliente *</label>
            <input
              id="frete-nome"
              type="text"
              value={form.clienteNome}
              onChange={(e) => setCampo('clienteNome', e.target.value)}
              placeholder="Quem pediu a cotação no WhatsApp"
              className={inputClasse}
            />
          </div>
          <div>
            <label htmlFor="frete-telefone" className={rotuloClasse}>Telefone / WhatsApp *</label>
            <input
              id="frete-telefone"
              type="tel"
              value={form.clienteTelefone}
              onChange={(e) => setCampo('clienteTelefone', e.target.value)}
              placeholder="(77) 99806-0448"
              className={inputClasse}
            />
          </div>
          <div>
            <label htmlFor="frete-cep" className={rotuloClasse}>CEP do destino *</label>
            <input
              id="frete-cep"
              type="text"
              inputMode="numeric"
              value={form.cep}
              onChange={(e) => setCampo('cep', e.target.value)}
              placeholder="45075-375"
              className={inputClasse}
            />
          </div>
          <div>
            <label htmlFor="frete-logradouro" className={rotuloClasse}>Logradouro *</label>
            <input
              id="frete-logradouro"
              type="text"
              value={form.logradouro}
              onChange={(e) => setCampo('logradouro', e.target.value)}
              placeholder="Rua B"
              className={inputClasse}
            />
          </div>
          <div>
            <label htmlFor="frete-numero" className={rotuloClasse}>Número *</label>
            <input
              id="frete-numero"
              type="text"
              value={form.numero}
              onChange={(e) => setCampo('numero', e.target.value)}
              placeholder="06"
              className={inputClasse}
            />
          </div>
          <div>
            <label htmlFor="frete-complemento" className={rotuloClasse}>Complemento</label>
            <input
              id="frete-complemento"
              type="text"
              value={form.complemento}
              onChange={(e) => setCampo('complemento', e.target.value)}
              placeholder="Opcional"
              className={inputClasse}
            />
          </div>
          <div>
            <label htmlFor="frete-bairro" className={rotuloClasse}>Bairro *</label>
            <input
              id="frete-bairro"
              type="text"
              value={form.bairro}
              onChange={(e) => setCampo('bairro', e.target.value)}
              placeholder="Ibirapuera"
              className={inputClasse}
            />
          </div>
          <div>
            <label htmlFor="frete-cidade" className={rotuloClasse}>Cidade *</label>
            <input
              id="frete-cidade"
              type="text"
              value={form.cidade}
              onChange={(e) => setCampo('cidade', e.target.value)}
              placeholder="Vitória da Conquista"
              className={inputClasse}
            />
          </div>
          <div>
            <label htmlFor="frete-uf" className={rotuloClasse}>UF *</label>
            <input
              id="frete-uf"
              type="text"
              value={form.uf}
              onChange={(e) => setCampo('uf', e.target.value.toUpperCase())}
              placeholder="BA"
              maxLength={2}
              className={inputClasse}
            />
          </div>
          {referenciasRegiao.length > 0 && (
            <div className="sm:col-span-2 bg-sky-50 border border-sky-200 rounded-xl p-3.5 space-y-1.5">
              <p className="text-[10px] font-black uppercase tracking-wider text-sky-800">
                🗺️ Referência — últimas cotações para {form.cidade.trim()}{ufDigitada ? `/${ufDigitada}` : ''}
                {valoresReferencia.length > 1 &&
                  ` · de ${formatarReais(Math.min(...valoresReferencia))} a ${formatarReais(Math.max(...valoresReferencia))}`}
              </p>
              {referenciasRegiao.map((c) => (
                <p key={c.id} className="text-xs text-sky-900">
                  <span className="font-black">{formatarReais(c.valorCentavos || 0)}</span>
                  {' · '}{formatarDataCurta(c.criadoEm)}
                  {c.pesoToneladas ? ` · ${String(c.pesoToneladas).replace('.', ',')} t` : ''}
                  {' · '}{(STATUS_PILULA[c.statusCalculado]?.texto || c.statusCalculado || '').toLowerCase()}
                  {c.itensResumo ? ` · ${c.itensResumo}` : ''}
                </p>
              ))}
              <p className="text-[11px] text-sky-700">Só referência do histórico — confira o valor atual antes de gerar o código.</p>
            </div>
          )}
          <div className="sm:col-span-2">
            <label htmlFor="frete-itens" className={rotuloClasse}>Resumo dos produtos</label>
            <textarea
              id="frete-itens"
              value={form.itensResumo}
              onChange={(e) => setCampo('itensResumo', e.target.value)}
              placeholder="Ex.: 2x Mourão BT 6-8 2,20m + 1x Escora 3m"
              maxLength={300}
              rows={2}
              className={`${inputClasse} resize-none`}
            />
            <p className="text-[11px] text-zinc-400 mt-1">Opcional — só para lembrar o que foi cotado. Máximo 300 caracteres.</p>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="frete-obs" className={rotuloClasse}>Observação</label>
            <input
              id="frete-obs"
              type="text"
              value={form.observacao}
              onChange={(e) => setCampo('observacao', e.target.value)}
              placeholder="Ex.: caminhão truck, prazo 5 dias"
              maxLength={200}
              className={inputClasse}
            />
            <p className="text-[11px] text-zinc-400 mt-1">Opcional. Máximo 200 caracteres.</p>
          </div>
          <div>
            <label htmlFor="frete-origem" className={rotuloClasse}>Origem da venda</label>
            <select
              id="frete-origem"
              value={form.origemVenda}
              onChange={(e) => setCampo('origemVenda', e.target.value)}
              className={inputClasse}
            >
              <option value="">Não sei / não registrada</option>
              {ORIGENS_VENDA.map((origem) => (
                <option key={origem.valor} value={origem.valor}>{origem.rotulo}</option>
              ))}
            </select>
            <p className="text-[11px] text-zinc-400 mt-1">Opcional — de onde o cliente veio. O pedido com este código herda a origem.</p>
          </div>
        </div>
        {erroForm && (
          <p className="text-sm font-bold text-rose-600 bg-rose-50 border border-rose-100 rounded-xl p-4">{erroForm}</p>
        )}
        <button
          type="submit"
          disabled={criando}
          className="bg-emerald-700 text-white px-6 py-3 rounded-xl font-black text-xs uppercase tracking-wider hover:bg-emerald-800 transition-all shadow-md disabled:opacity-50"
        >
          {criando ? 'Gerando código...' : 'Gerar código'}
        </button>
      </form>

      {/* Filtros por status */}
      <div className="flex flex-wrap gap-2 pb-2 border-b border-zinc-100">
        {FILTROS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFiltro(f.id)}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider whitespace-nowrap transition-all border ${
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

      {carregando && cotacoes.length === 0 && (
        <p className="text-center py-12 text-zinc-400 text-xs font-medium">Carregando cotações...</p>
      )}

      {!carregando && cotacoesFiltradas.length === 0 && (
        <div className="text-center py-12 text-zinc-400 text-xs font-medium border border-dashed rounded-2xl bg-zinc-50/50">
          Nenhuma cotação {filtro === 'TODAS' ? 'ainda' : 'com este status'}. Crie a primeira no formulário acima.
        </div>
      )}

      <div className="space-y-4">
        {cotacoesFiltradas.map((cotacao) => {
          const status = STATUS_PILULA[cotacao.statusCalculado] || {
            texto: cotacao.statusCalculado || '—',
            classe: 'bg-zinc-50 text-zinc-700 border-zinc-200',
          };
          const ocupado = agindo === cotacao.codigo;
          return (
            <div key={cotacao.id} className="bg-white border border-zinc-200 rounded-2xl shadow-sm overflow-hidden">
              <div className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="text-sm font-mono font-black text-zinc-900 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="break-all">{cotacao.codigo}</span>
                      <span className="text-zinc-300 font-normal" aria-hidden="true">·</span>
                      <span className="text-xs font-normal text-zinc-400 whitespace-nowrap">
                        criada em {formatarDataHora(cotacao.criadoEm)}
                      </span>
                    </p>
                    <p className="text-xs text-zinc-500 truncate">
                      {cotacao.clienteNome} · {cotacao.clienteTelefone}
                    </p>
                    <p className="text-xs text-zinc-500">
                      {cotacao.destino?.cidade}/{cotacao.destino?.uf} · CEP {formatarCep(cotacao.destino?.cep || '')}
                      {cotacao.destino?.logradouro ? ` · ${cotacao.destino.logradouro}, ${cotacao.destino.numero}` : ''}
                    </p>
                  </div>
                  <span
                    className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full border whitespace-nowrap shrink-0 ${status.classe}`}
                  >
                    {status.texto}
                  </span>
                  <span className="text-base font-black text-emerald-800 whitespace-nowrap shrink-0">
                    {formatarReais(cotacao.valorCentavos || 0)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
                  <span>
                    Válida até <span className="font-bold text-zinc-700">{formatarDataCurta(cotacao.expiraEm)}</span>
                  </span>
                  {cotacao.pedidoNumero && (
                    <span>
                      Pedido <span className="font-bold text-zinc-700">{cotacao.pedidoNumero}</span>
                    </span>
                  )}
                  {cotacao.pesoToneladas ? (
                    <span>
                      Peso estimado{' '}
                      <span className="font-bold text-zinc-700">
                        {String(cotacao.pesoToneladas).replace('.', ',')} t
                      </span>
                    </span>
                  ) : null}
                </div>

                {cotacao.origemVenda && (
                  <p className="text-xs text-zinc-500">
                    Origem: <span className="font-bold text-zinc-700">{rotuloOrigemVenda(cotacao.origemVenda)}</span>
                  </p>
                )}
                {cotacao.itensResumo && <p className="text-xs text-zinc-500">Produtos: {cotacao.itensResumo}</p>}
                {cotacao.observacao && <p className="text-xs text-zinc-500">Obs.: {cotacao.observacao}</p>}

                <div className="flex flex-wrap gap-2 pt-1 border-t border-zinc-100">
                  <button
                    type="button"
                    onClick={() => copiarCodigo(cotacao.codigo)}
                    className="bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 transition-all"
                  >
                    {copiado === cotacao.codigo ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiado === cotacao.codigo ? 'Copiado!' : 'Copiar código'}
                  </button>
                  {cotacao.statusCalculado === 'ATIVA' && (
                    <button
                      type="button"
                      onClick={() => handleCancelar(cotacao.codigo)}
                      disabled={ocupado}
                      className="bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 transition-all disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" /> {ocupado ? 'Cancelando...' : 'Cancelar'}
                    </button>
                  )}
                  {cotacao.statusCalculado === 'USADA' && (
                    <button
                      type="button"
                      onClick={() => handleLiberar(cotacao.codigo)}
                      disabled={ocupado}
                      className="bg-white border border-sky-200 hover:bg-sky-50 text-sky-700 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 transition-all disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> {ocupado ? 'Liberando...' : 'Liberar'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
