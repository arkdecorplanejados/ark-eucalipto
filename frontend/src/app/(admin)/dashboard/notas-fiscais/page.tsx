'use client';

// ============================================================
// 🧾 NOTAS FISCAIS — emissão NF-e via Notaas (Módulo
// Comercial, Etapa 4)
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
// ============================================================

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle,
  Download,
  FileText,
  Loader2,
  Mail,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  X,
} from 'lucide-react';
import { apiFetch } from '@/services/api';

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
    email: string | null;
    telefone: string | null;
    endereco: { cidade: string; uf: string };
  };
  itens: ItemNota[];
  subtotalCentavos: number;
  descontoCentavos: number;
  freteCentavos: number;
  totalCentavos: number;
  motivoSefaz: string | null;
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
  const [painelAcao, setPainelAcao] = useState<{ notaId: string; tipo: 'cancelar' | 'correcao' } | null>(null);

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

  async function acaoNota(nota: Nota, tipo: 'consultar' | 'cancelar' | 'correcao' | 'email' | 'whatsapp') {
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
      } else {
        const dados = await chamar(`/api/notas-fiscais/${encodeURIComponent(nota.id)}/reenviar`, { canal: 'whatsapp' });
        if (dados.link) window.open(dados.link, '_blank', 'noopener,noreferrer');
      }
      await carregar();
    } catch (e: any) {
      setAviso(e.message);
    } finally {
      setAcaoEmCurso(null);
    }
  }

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
            <h2 className="text-base font-black text-zinc-900">
              Conferência — pedido {conferencia.pedido.numero || conferencia.pedido.id}
            </h2>
            <SeloAmbiente ambiente={conferencia.nota.ambiente} />
            <span className="text-xs font-bold text-zinc-500">Série {conferencia.nota.serie}</span>
          </div>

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

          <div className="flex flex-wrap gap-2">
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
                    <div className="flex flex-wrap gap-2">
                      {nota.linkDanfe && (
                        <a href={nota.linkDanfe} target="_blank" rel="noopener noreferrer" className={botaoSecundario}>
                          <Download className="w-4 h-4" /> DANFE (PDF)
                        </a>
                      )}
                      {nota.linkXml && (
                        <a href={nota.linkXml} target="_blank" rel="noopener noreferrer" className={botaoSecundario}>
                          <Download className="w-4 h-4" /> XML
                        </a>
                      )}
                      <button type="button" onClick={() => acaoNota(nota, 'consultar')} disabled={acaoEmCurso !== null} className={botaoSecundario}>
                        {acaoEmCurso === `consultar-${nota.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                        Consultar status
                      </button>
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
    </div>
  );
}
