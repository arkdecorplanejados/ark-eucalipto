'use client';

// ============================================================
// 📧 CAMPANHAS DE E-MAIL (plano de 16/12/2026 —
// workspace/ark-melhorias/email-marketing/plano.md)
// ------------------------------------------------------------
// Tela do painel para os públicos (só quem pediu — opt-in),
// contatos, rascunhos, envio de teste e envio de verdade das
// campanhas da Ark. Regras da casa que esta tela protege:
//  - contato manual só entra com o aceite confirmado marcado;
//  - enviar pede confirmação na própria página, mostrando o
//    público, quantas pessoas recebem e o aviso de conferir
//    os preços no dia;
//  - campanha enviada não edita nem reenvia (só leitura +
//    métricas);
//  - no máximo 2 campanhas por mês (lembrete na confirmação).
//
// Contrato da API (base /api/email-marketing, via apiFetch):
//  GET    /publicos                 → { publicos: [...] }
//  GET    /contatos?publico=todos   → [contato, ...]
//  POST   /contatos                 → cadastro manual
//  DELETE /contatos/:id
//  GET    /campanhas                → [campanha, ...]
//  POST   /campanhas · PUT /campanhas/:id · DELETE (rascunho)
//  POST   /campanhas/:id/teste      { email }
//  POST   /campanhas/:id/enviar     { confirmacao: true }
//  POST   /campanhas/seed           → as 3 campanhas do plano
// O link de descadastro do e-mail aponta para
// /descadastrar?token=... (página pública, outro pacote).
// ============================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle,
  Clock,
  Edit2,
  Eye,
  Loader2,
  Mail,
  Megaphone,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '@/services/api';

const BASE = '/api/email-marketing';
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type PublicoId = 'newsletter' | 'leads' | 'compradores' | 'todos';

interface Publico {
  id: PublicoId;
  nome: string;
  total: number;
}

interface Contato {
  id: string;
  email: string;
  nome?: string | null;
  origem?: string | null;
  status?: string | null;
  aceiteEm?: string | number | { _seconds: number } | null;
  publicos?: string[] | null;
}

interface Metricas {
  entregues?: number;
  aberturas?: number;
  cliques?: number;
  bounces?: number;
  reclamacoes?: number;
}

interface Campanha {
  id: string;
  assunto: string;
  previa?: string | null;
  corpo?: string | null;
  botaoTexto?: string | null;
  botaoUrl?: string | null;
  publico: PublicoId | string;
  status: string;
  criadaEm?: string | number | { _seconds: number } | null;
  enviadaEm?: string | number | { _seconds: number } | null;
  totalDestinatarios?: number | null;
  metricas?: Metricas | null;
}

interface FormCampanha {
  assunto: string;
  previa: string;
  corpo: string;
  botaoTexto: string;
  botaoUrl: string;
  publico: PublicoId;
}

const PUBLICOS_PADRAO: Publico[] = [
  { id: 'newsletter', nome: 'Newsletter', total: 0 },
  { id: 'leads', nome: 'Leads com aceite', total: 0 },
  { id: 'compradores', nome: 'Compradores com aceite', total: 0 },
  { id: 'todos', nome: 'Todos', total: 0 },
];

const FORM_VAZIO: FormCampanha = {
  assunto: '',
  previa: '',
  corpo: '',
  botaoTexto: '',
  botaoUrl: '',
  publico: 'todos',
};

// ------------------------------------------------------------
// Auxiliares de leitura (datas vêm em formatos variados do
// servidor: ISO, número ou { _seconds } do Firestore).
// ------------------------------------------------------------
function dataFlexivel(bruto: unknown): Date | null {
  if (!bruto) return null;
  const d =
    typeof bruto === 'object' && bruto !== null && '_seconds' in (bruto as any)
      ? new Date(Number((bruto as any)._seconds) * 1000)
      : new Date(bruto as any);
  return Number.isFinite(d.getTime()) ? d : null;
}

function formatarData(bruto: unknown): string {
  const d = dataFlexivel(bruto);
  return d ? d.toLocaleDateString('pt-BR') : '—';
}

function formatarDataHora(bruto: unknown): string {
  const d = dataFlexivel(bruto);
  return d
    ? d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';
}

function rotuloOrigem(origem?: string | null): string {
  switch (origem) {
    case 'rodape': return 'Rodapé do site';
    case 'popup': return 'Pop-up do site';
    case 'guia': return 'Página de guia';
    case 'calculadora': return 'Calculadora';
    case 'checkout': return 'Checkout';
    case 'whatsapp-manual': return 'WhatsApp (manual)';
    case 'site': return 'Site';
    default: return origem ? String(origem) : 'Não registrada';
  }
}

function rotuloStatusContato(status?: string | null): { texto: string; classe: string } {
  switch (String(status || '').toLowerCase()) {
    case 'ativo':
      return { texto: 'Ativo', classe: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'descadastrado':
      return { texto: 'Descadastrado', classe: 'bg-zinc-100 text-zinc-500 border-zinc-200' };
    case 'bounce':
      return { texto: 'Bounce (voltou)', classe: 'bg-rose-50 text-rose-700 border-rose-200' };
    case 'reclamacao':
    case 'reclamação':
      return { texto: 'Reclamação de spam', classe: 'bg-rose-50 text-rose-700 border-rose-200' };
    case 'invalido':
    case 'inválido':
      return { texto: 'Inválido', classe: 'bg-rose-50 text-rose-700 border-rose-200' };
    default:
      return { texto: status ? String(status) : '—', classe: 'bg-zinc-50 text-zinc-600 border-zinc-200' };
  }
}

function rotuloStatusCampanha(status?: string | null): { texto: string; classe: string } {
  switch (String(status || '').toLowerCase()) {
    case 'rascunho':
      return { texto: 'Rascunho', classe: 'bg-amber-100 text-amber-800 border-amber-300' };
    case 'enviada':
      return { texto: 'Enviada', classe: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'enviando':
      return { texto: 'Enviando…', classe: 'bg-blue-50 text-blue-700 border-blue-200' };
    case 'erro':
      return { texto: 'Erro no envio', classe: 'bg-rose-50 text-rose-700 border-rose-200' };
    default:
      return { texto: status ? String(status) : '—', classe: 'bg-zinc-50 text-zinc-600 border-zinc-200' };
  }
}

function ehRascunho(c: Campanha): boolean {
  return String(c.status || '').toLowerCase() === 'rascunho';
}

// Mensagem de erro vinda do servidor, do jeito que ele mandou
// (ex.: "falta configurar o remetente"). Sem mensagem, cai no
// texto padrão da ação — nunca um erro genérico sem contexto.
function mensagemDoServidor(corpo: any, status: number, padrao: string): string {
  const msg =
    (typeof corpo?.error === 'string' && corpo.error) ||
    (typeof corpo?.erro === 'string' && corpo.erro) ||
    (typeof corpo?.message === 'string' && corpo.message) ||
    (typeof corpo?.mensagem === 'string' && corpo.mensagem) ||
    '';
  if (msg) return msg;
  if (status === 404) {
    return 'O servidor respondeu 404: o módulo de campanhas pode ainda não estar publicado no backend. Nada foi alterado.';
  }
  return `${padrao} (servidor respondeu ${status}).`;
}

async function chamarApi(caminho: string, init: RequestInit, padraoErro: string): Promise<any> {
  const res = await apiFetch(caminho, init);
  const corpo = await res.json().catch(() => null);
  if (!res.ok) throw new Error(mensagemDoServidor(corpo, res.status, padraoErro));
  return corpo;
}

function enviarJson(metodo: string, dados: unknown): RequestInit {
  return {
    method: metodo,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dados),
  };
}

// Pré-visualização do corpo: parágrafos separados por linha em
// branco, **negrito** simples e linhas começando com "•".
// Renderização em React (sem HTML cru) — o que o dono digita
// nunca vira código na tela.
function renderizarTrechoComNegrito(texto: string, chaveBase: string) {
  const partes = texto.split(/(\*\*[^*]+\*\*)/g);
  return partes.map((parte, i) =>
    parte.startsWith('**') && parte.endsWith('**') && parte.length > 4 ? (
      <strong key={`${chaveBase}-${i}`} className="font-bold text-zinc-900">
        {parte.slice(2, -2)}
      </strong>
    ) : (
      <span key={`${chaveBase}-${i}`}>{parte}</span>
    ),
  );
}

function CorpoEmailPreview({ corpo }: { corpo: string }) {
  const paragrafos = corpo.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (paragrafos.length === 0) {
    return <p className="text-sm italic text-zinc-400">O texto do e-mail aparece aqui conforme você escreve.</p>;
  }
  return (
    <div className="space-y-3 text-sm leading-relaxed text-zinc-700">
      {paragrafos.map((paragrafo, pi) => (
        <div key={pi} className="space-y-1">
          {paragrafo.split('\n').map((linha, li) => (
            <p key={li} className={linha.trim().startsWith('•') ? 'pl-4' : ''}>
              {renderizarTrechoComNegrito(linha, `${pi}-${li}`)}
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}

const CLASSE_INPUT =
  'w-full min-h-11 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-800 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-zinc-50 disabled:text-zinc-500';
const CLASSE_ROTULO = 'block text-[11px] font-black uppercase tracking-wider text-zinc-500 mb-1.5';

export default function CampanhasPage() {
  const [aba, setAba] = useState<'campanhas' | 'contatos'>('campanhas');
  const [carregando, setCarregando] = useState(true);
  const [recarregando, setRecarregando] = useState(false);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // Públicos e contatos
  const [publicos, setPublicos] = useState<Publico[]>(PUBLICOS_PADRAO);
  const [publicoSelecionado, setPublicoSelecionado] = useState<PublicoId>('todos');
  const [contatos, setContatos] = useState<Contato[]>([]);
  const [carregandoContatos, setCarregandoContatos] = useState(false);
  const [buscaContato, setBuscaContato] = useState('');
  const [filtroStatusContato, setFiltroStatusContato] = useState('todos');
  const [contatoParaExcluir, setContatoParaExcluir] = useState<Contato | null>(null);
  const [excluindoContato, setExcluindoContato] = useState(false);
  const [erroExcluirContato, setErroExcluirContato] = useState<string | null>(null);

  // Cadastro manual de contato
  const [novoEmail, setNovoEmail] = useState('');
  const [novoNome, setNovoNome] = useState('');
  const [aceiteConfirmado, setAceiteConfirmado] = useState(false);
  const [salvandoContato, setSalvandoContato] = useState(false);
  const [erroNovoContato, setErroNovoContato] = useState<string | null>(null);

  // Campanhas e editor
  const [campanhas, setCampanhas] = useState<Campanha[]>([]);
  const [criandoSugeridas, setCriandoSugeridas] = useState(false);
  const [editorAberto, setEditorAberto] = useState(false);
  const [campanhaEditando, setCampanhaEditando] = useState<Campanha | null>(null);
  const [form, setForm] = useState<FormCampanha>(FORM_VAZIO);
  const [formSalvo, setFormSalvo] = useState<FormCampanha>(FORM_VAZIO);
  const [salvandoCampanha, setSalvandoCampanha] = useState(false);
  const [erroEditor, setErroEditor] = useState<string | null>(null);
  const [campanhaParaExcluir, setCampanhaParaExcluir] = useState<Campanha | null>(null);
  const [excluindoCampanha, setExcluindoCampanha] = useState(false);
  const [erroExcluirCampanha, setErroExcluirCampanha] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);

  // Teste e envio de verdade
  const [emailTeste, setEmailTeste] = useState('');
  const [enviandoTeste, setEnviandoTeste] = useState(false);
  const [retornoTeste, setRetornoTeste] = useState<{ ok: boolean; texto: string } | null>(null);
  const [confirmandoEnvio, setConfirmandoEnvio] = useState(false);
  const [conferiuPrecos, setConferiuPrecos] = useState(false);
  const [enviandoCampanha, setEnviandoCampanha] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);

  const somenteLeitura = campanhaEditando !== null && !ehRascunho(campanhaEditando);
  const formAlterado = JSON.stringify(form) !== JSON.stringify(formSalvo);

  const nomePublico = useCallback(
    (id: string) => publicos.find((p) => p.id === id)?.nome || PUBLICOS_PADRAO.find((p) => p.id === id)?.nome || id,
    [publicos],
  );
  const totalPublico = useCallback(
    (id: string) => publicos.find((p) => p.id === id)?.total ?? 0,
    [publicos],
  );

  // ----------------------------------------------------------
  // Carregamento. Cada leitura falha por si: se uma cair, as
  // outras continuam na tela e o erro aparece no topo.
  // ----------------------------------------------------------
  const carregarPublicos = useCallback(async () => {
    const dados = await chamarApi(`${BASE}/publicos`, {}, 'Não foi possível carregar os públicos');
    const lista: Publico[] = Array.isArray(dados?.publicos) ? dados.publicos : Array.isArray(dados) ? dados : [];
    if (lista.length > 0) {
      // Mantém a ordem e os nomes do plano mesmo se o servidor
      // mandar parcial; a contagem é sempre a do servidor.
      setPublicos(
        PUBLICOS_PADRAO.map((padrao) => {
          const doServidor = lista.find((p) => p.id === padrao.id);
          return doServidor
            ? { id: padrao.id, nome: doServidor.nome || padrao.nome, total: Number(doServidor.total) || 0 }
            : padrao;
        }),
      );
    }
  }, []);

  const carregarContatos = useCallback(async (publico: PublicoId) => {
    setCarregandoContatos(true);
    try {
      const dados = await chamarApi(
        `${BASE}/contatos?publico=${encodeURIComponent(publico)}`,
        {},
        'Não foi possível carregar os contatos',
      );
      setContatos(Array.isArray(dados) ? dados : Array.isArray(dados?.contatos) ? dados.contatos : []);
    } finally {
      setCarregandoContatos(false);
    }
  }, []);

  const carregarCampanhas = useCallback(async (): Promise<Campanha[]> => {
    const dados = await chamarApi(`${BASE}/campanhas`, {}, 'Não foi possível carregar as campanhas');
    const lista: Campanha[] = Array.isArray(dados) ? dados : Array.isArray(dados?.campanhas) ? dados.campanhas : [];
    setCampanhas(lista);
    return lista;
  }, []);

  const carregarTudo = useCallback(async () => {
    setErroGeral(null);
    const resultados = await Promise.allSettled([
      carregarPublicos(),
      carregarCampanhas(),
      carregarContatos(publicoSelecionado),
    ]);
    const falhas = resultados
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .map((r) => (r.reason instanceof Error ? r.reason.message : 'Falha ao carregar.'));
    if (falhas.length > 0) setErroGeral([...new Set(falhas)].join(' '));
  }, [carregarPublicos, carregarCampanhas, carregarContatos, publicoSelecionado]);

  useEffect(() => {
    // E-mail de teste já preenchido com o do login, se houver.
    try {
      const usuario = JSON.parse(localStorage.getItem('ark_user') || 'null');
      if (usuario?.email) setEmailTeste(String(usuario.email));
    } catch {
      // Sem usuário guardado: o campo fica em branco.
    }
    carregarTudo().finally(() => setCarregando(false));
    // Só na abertura da tela; trocar de público recarrega só os contatos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const trocarPublico = async (publico: PublicoId) => {
    setPublicoSelecionado(publico);
    setAba('contatos');
    setErroGeral(null);
    try {
      await carregarContatos(publico);
    } catch (e: any) {
      setErroGeral(e?.message || 'Não foi possível carregar os contatos.');
    }
  };

  const recarregar = async () => {
    setRecarregando(true);
    setAviso(null);
    await carregarTudo();
    setRecarregando(false);
  };

  // ----------------------------------------------------------
  // Contatos: filtro local (busca + status) sobre a lista do
  // público escolhido.
  // ----------------------------------------------------------
  const statusPresentes = useMemo(
    () => [...new Set(contatos.map((c) => String(c.status || '').toLowerCase()).filter(Boolean))],
    [contatos],
  );

  const contatosFiltrados = useMemo(() => {
    const termo = buscaContato.trim().toLowerCase();
    return contatos.filter((c) => {
      if (filtroStatusContato !== 'todos' && String(c.status || '').toLowerCase() !== filtroStatusContato) return false;
      if (!termo) return true;
      return (
        String(c.email || '').toLowerCase().includes(termo) ||
        String(c.nome || '').toLowerCase().includes(termo) ||
        rotuloOrigem(c.origem).toLowerCase().includes(termo)
      );
    });
  }, [contatos, buscaContato, filtroStatusContato]);

  const adicionarContato = async () => {
    const email = novoEmail.trim().toLowerCase();
    if (!EMAIL_VALIDO.test(email) || !aceiteConfirmado || salvandoContato) return;
    setSalvandoContato(true);
    setErroNovoContato(null);
    setAviso(null);
    try {
      await chamarApi(
        `${BASE}/contatos`,
        enviarJson('POST', {
          email,
          ...(novoNome.trim() ? { nome: novoNome.trim() } : {}),
          origem: 'whatsapp-manual',
          aceiteConfirmado: true,
        }),
        'Não foi possível adicionar o contato',
      );
      setNovoEmail('');
      setNovoNome('');
      setAceiteConfirmado(false);
      setAviso(`Contato ${email} adicionado à lista, com o aceite registrado.`);
      await Promise.allSettled([carregarPublicos(), carregarContatos(publicoSelecionado)]);
    } catch (e: any) {
      setErroNovoContato(e?.message || 'Não foi possível adicionar o contato. Tente de novo.');
    } finally {
      setSalvandoContato(false);
    }
  };

  const excluirContato = async () => {
    if (!contatoParaExcluir || excluindoContato) return;
    setExcluindoContato(true);
    setErroExcluirContato(null);
    try {
      await chamarApi(
        `${BASE}/contatos/${encodeURIComponent(contatoParaExcluir.id)}`,
        { method: 'DELETE' },
        'Não foi possível excluir o contato',
      );
      setContatos((prev) => prev.filter((c) => c.id !== contatoParaExcluir.id));
      setAviso(`Contato ${contatoParaExcluir.email} excluído da lista.`);
      setContatoParaExcluir(null);
      carregarPublicos().catch(() => undefined);
    } catch (e: any) {
      setErroExcluirContato(e?.message || 'Não foi possível excluir o contato. Tente de novo.');
    } finally {
      setExcluindoContato(false);
    }
  };

  // ----------------------------------------------------------
  // Campanhas: seed, editor, teste, envio e exclusão.
  // ----------------------------------------------------------
  const criarSugeridas = async () => {
    if (criandoSugeridas) return;
    setCriandoSugeridas(true);
    setErroGeral(null);
    setAviso(null);
    try {
      await chamarApi(`${BASE}/campanhas/seed`, enviarJson('POST', {}), 'Não foi possível criar as campanhas sugeridas');
      await carregarCampanhas();
      setAviso('As 3 campanhas sugeridas foram criadas como rascunhos. Revise o texto e os preços antes de enviar qualquer uma.');
    } catch (e: any) {
      setErroGeral(e?.message || 'Não foi possível criar as campanhas sugeridas.');
    } finally {
      setCriandoSugeridas(false);
    }
  };

  const abrirEditor = (campanha: Campanha | null) => {
    setCampanhaEditando(campanha);
    const inicial: FormCampanha = campanha
      ? {
          assunto: campanha.assunto || '',
          previa: campanha.previa || '',
          corpo: campanha.corpo || '',
          botaoTexto: campanha.botaoTexto || '',
          botaoUrl: campanha.botaoUrl || '',
          publico: (PUBLICOS_PADRAO.some((p) => p.id === campanha.publico) ? campanha.publico : 'todos') as PublicoId,
        }
      : { ...FORM_VAZIO };
    setForm(inicial);
    setFormSalvo(inicial);
    setErroEditor(null);
    setRetornoTeste(null);
    setEditorAberto(true);
    // No celular o editor fica abaixo da lista: rola até ele.
    setTimeout(() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const fecharEditor = () => {
    setEditorAberto(false);
    setCampanhaEditando(null);
    setErroEditor(null);
    setRetornoTeste(null);
  };

  const validarForm = (): string | null => {
    if (!form.assunto.trim()) return 'Escreva o assunto do e-mail antes de salvar.';
    if (!form.corpo.trim()) return 'Escreva o texto do e-mail antes de salvar.';
    if ((form.botaoTexto.trim() && !form.botaoUrl.trim()) || (!form.botaoTexto.trim() && form.botaoUrl.trim())) {
      return 'Botão precisa de texto e endereço juntos — ou deixe os dois em branco.';
    }
    if (form.botaoUrl.trim() && !/^https?:\/\/[^\s]+$/i.test(form.botaoUrl.trim())) {
      return 'O endereço do botão precisa começar com https:// (ex.: https://www.arkeucalipto.com.br/guia-de-bitolas?origem=email).';
    }
    return null;
  };

  const salvarCampanha = async (): Promise<Campanha | null> => {
    if (salvandoCampanha || somenteLeitura) return null;
    const problema = validarForm();
    if (problema) {
      setErroEditor(problema);
      return null;
    }
    setSalvandoCampanha(true);
    setErroEditor(null);
    setAviso(null);
    const dados = {
      assunto: form.assunto.trim(),
      previa: form.previa.trim(),
      corpo: form.corpo,
      botaoTexto: form.botaoTexto.trim(),
      botaoUrl: form.botaoUrl.trim(),
      publico: form.publico,
    };
    try {
      const resposta = campanhaEditando
        ? await chamarApi(`${BASE}/campanhas/${encodeURIComponent(campanhaEditando.id)}`, enviarJson('PUT', dados), 'Não foi possível salvar o rascunho')
        : await chamarApi(`${BASE}/campanhas`, enviarJson('POST', dados), 'Não foi possível criar o rascunho');
      const listaNova = await carregarCampanhas();
      // A resposta pode trazer a campanha gravada (direta ou em
      // { campanha }). Sem ela, acha na lista recarregada: pelo
      // id na edição, ou o rascunho mais recente com este assunto
      // na criação — assim salvar de novo não duplica o rascunho.
      const daResposta: Campanha | null =
        resposta && typeof resposta === 'object' && resposta.id
          ? (resposta as Campanha)
          : resposta?.campanha?.id
            ? (resposta.campanha as Campanha)
            : null;
      const gravada: Campanha | null =
        daResposta ||
        (campanhaEditando
          ? listaNova.find((c) => c.id === campanhaEditando.id) || campanhaEditando
          : [...listaNova]
              .filter((c) => ehRascunho(c) && c.assunto === dados.assunto)
              .sort((a, b) => (dataFlexivel(b.criadaEm)?.getTime() || 0) - (dataFlexivel(a.criadaEm)?.getTime() || 0))[0] || null);
      const formLimpo: FormCampanha = {
        ...form,
        assunto: dados.assunto,
        previa: dados.previa,
        botaoTexto: dados.botaoTexto,
        botaoUrl: dados.botaoUrl,
      };
      setForm(formLimpo);
      setFormSalvo(formLimpo);
      if (gravada) setCampanhaEditando(gravada);
      setAviso('Rascunho salvo. Envie um teste para você antes de enviar para a lista.');
      return gravada;
    } catch (e: any) {
      setErroEditor(e?.message || 'Não foi possível salvar o rascunho. Tente de novo.');
      return null;
    } finally {
      setSalvandoCampanha(false);
    }
  };

  const excluirCampanha = async () => {
    if (!campanhaParaExcluir || excluindoCampanha) return;
    setExcluindoCampanha(true);
    setErroExcluirCampanha(null);
    try {
      await chamarApi(
        `${BASE}/campanhas/${encodeURIComponent(campanhaParaExcluir.id)}`,
        { method: 'DELETE' },
        'Não foi possível excluir o rascunho',
      );
      setCampanhas((prev) => prev.filter((c) => c.id !== campanhaParaExcluir.id));
      if (campanhaEditando?.id === campanhaParaExcluir.id) fecharEditor();
      setAviso(`Rascunho “${campanhaParaExcluir.assunto}” excluído.`);
      setCampanhaParaExcluir(null);
    } catch (e: any) {
      setErroExcluirCampanha(e?.message || 'Não foi possível excluir o rascunho. Tente de novo.');
    } finally {
      setExcluindoCampanha(false);
    }
  };

  const enviarTeste = async () => {
    const email = emailTeste.trim().toLowerCase();
    if (enviandoTeste || somenteLeitura) return;
    if (!campanhaEditando) {
      setRetornoTeste({ ok: false, texto: 'Salve o rascunho primeiro — o teste sai da campanha salva.' });
      return;
    }
    if (formAlterado) {
      setRetornoTeste({ ok: false, texto: 'Você alterou o texto e ainda não salvou. Salve antes do teste, para testar exatamente o que vai sair.' });
      return;
    }
    if (!EMAIL_VALIDO.test(email)) {
      setRetornoTeste({ ok: false, texto: 'Digite um e-mail válido para receber o teste.' });
      return;
    }
    setEnviandoTeste(true);
    setRetornoTeste(null);
    try {
      await chamarApi(
        `${BASE}/campanhas/${encodeURIComponent(campanhaEditando.id)}/teste`,
        enviarJson('POST', { email }),
        'Não foi possível enviar o teste',
      );
      setRetornoTeste({ ok: true, texto: `Teste enviado para ${email}. Confira a caixa de entrada (e o spam) antes de enviar para a lista.` });
    } catch (e: any) {
      setRetornoTeste({ ok: false, texto: e?.message || 'Não foi possível enviar o teste. Tente de novo.' });
    } finally {
      setEnviandoTeste(false);
    }
  };

  const enviarDeVerdade = async () => {
    if (!campanhaEditando || enviandoCampanha || !conferiuPrecos) return;
    setEnviandoCampanha(true);
    setErroEnvio(null);
    try {
      const resposta = await chamarApi(
        `${BASE}/campanhas/${encodeURIComponent(campanhaEditando.id)}/enviar`,
        enviarJson('POST', { confirmacao: true }),
        'Não foi possível enviar a campanha',
      );
      setConfirmandoEnvio(false);
      setConferiuPrecos(false);
      await Promise.allSettled([carregarCampanhas(), carregarPublicos()]);
      const total =
        typeof resposta?.totalDestinatarios === 'number'
          ? resposta.totalDestinatarios
          : typeof resposta?.campanha?.totalDestinatarios === 'number'
            ? resposta.campanha.totalDestinatarios
            : null;
      setAviso(
        total !== null
          ? `Campanha enviada para ${total} pessoa(s) do público ${nomePublico(form.publico)}. As métricas aparecem na lista conforme os e-mails forem entregues e abertos.`
          : `Campanha enviada para o público ${nomePublico(form.publico)}. As métricas aparecem na lista conforme os e-mails forem entregues e abertos.`,
      );
      // Fecha o editor: a campanha enviada volta na lista como
      // somente leitura, sem risco de reenvio pela tela aberta.
      fecharEditor();
    } catch (e: any) {
      setErroEnvio(e?.message || 'Não foi possível enviar a campanha. Nada foi enviado; tente de novo.');
    } finally {
      setEnviandoCampanha(false);
    }
  };

  if (carregando) {
    return (
      <div className="p-12 text-center text-zinc-400 text-xs animate-pulse font-medium">
        Carregando campanhas e públicos da Ark…
      </div>
    );
  }

  const totalReceberao = totalPublico(form.publico);

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 text-zinc-800">
      {/* 👑 TÍTULO DO MÓDULO */}
      <div className="border-b pb-4 min-w-0 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-serif font-black text-zinc-900 uppercase tracking-tight break-words flex items-center gap-2.5">
            <Megaphone className="w-6 h-6 text-emerald-800 shrink-0" />
            Campanhas de E-mail
          </h1>
          <p className="text-zinc-500 text-xs break-words mt-1">
            Só recebe quem pediu (aceite registrado). No máximo 2 campanhas por mês — lista pequena e interessada vale mais que lista grande e fria.
          </p>
        </div>
        <button
          type="button"
          onClick={recarregar}
          disabled={recarregando}
          className="inline-flex min-h-11 items-center justify-center gap-2 shrink-0 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-50 px-4 text-[11px] font-black uppercase tracking-wider text-zinc-700 transition-all shadow-sm"
        >
          {recarregando ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          Atualizar
        </button>
      </div>

      {/* ⚠️ Erro de carregamento/ação geral, sempre visível */}
      {erroGeral && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="font-bold">Algo não carregou ou não foi concluído.</p>
            <p className="text-xs leading-relaxed mt-0.5 break-words">{erroGeral}</p>
          </div>
          <button
            type="button"
            onClick={recarregar}
            className="min-h-11 shrink-0 rounded-xl bg-rose-600 hover:bg-rose-700 px-4 text-[11px] font-black uppercase tracking-wider text-white transition-all"
          >
            Tentar de novo
          </button>
        </div>
      )}

      {/* ✅ Confirmação da última ação */}
      {aviso && (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <CheckCircle className="w-5 h-5 shrink-0 mt-0.5 text-emerald-700" />
          <p className="min-w-0 flex-1 text-xs font-semibold leading-relaxed break-words">{aviso}</p>
          <button
            type="button"
            onClick={() => setAviso(null)}
            aria-label="Fechar aviso"
            className="min-h-11 min-w-11 shrink-0 rounded-xl text-emerald-800 hover:bg-emerald-100 flex items-center justify-center transition-all"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 👥 PÚBLICOS COM CONTAGEM (tocar abre os contatos dele) */}
      <section aria-label="Públicos" className="space-y-3">
        <h2 className="text-[11px] font-black uppercase tracking-widest text-zinc-400 flex items-center gap-2">
          <Users className="w-4 h-4" /> Públicos — só quem tem aceite registrado
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {publicos.map((publico) => {
            const selecionado = aba === 'contatos' && publicoSelecionado === publico.id;
            const destaque = publico.id === 'todos';
            return (
              <button
                key={publico.id}
                type="button"
                onClick={() => trocarPublico(publico.id)}
                aria-pressed={selecionado}
                className={`min-h-11 rounded-2xl border p-4 sm:p-5 text-left shadow-sm transition-all ${
                  destaque
                    ? 'bg-zinc-900 text-white border-zinc-900 hover:bg-zinc-800'
                    : 'bg-white border-zinc-200 hover:border-emerald-300'
                } ${selecionado ? 'ring-2 ring-emerald-700 border-transparent' : ''}`}
              >
                <span className={`block text-[10px] font-black uppercase tracking-wider ${destaque ? 'text-zinc-400' : 'text-zinc-400'}`}>
                  {publico.nome}
                </span>
                <span className={`block font-serif text-2xl sm:text-3xl font-black mt-1 ${destaque ? 'text-amber-400' : 'text-emerald-800'}`}>
                  {publico.total}
                </span>
                <span className={`block text-[11px] font-medium mt-0.5 ${destaque ? 'text-zinc-400' : 'text-zinc-500'}`}>
                  {publico.total === 1 ? 'pessoa recebe' : 'pessoas recebem'} · ver contatos
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 🎛️ ABAS: CAMPANHAS × CONTATOS */}
      <div className="flex border-b border-zinc-200 gap-4 sm:gap-6 text-xs font-black uppercase tracking-wider pt-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setAba('campanhas')}
          className={`min-h-11 pb-3 flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
            aba === 'campanhas' ? 'border-emerald-700 text-emerald-800' : 'border-transparent text-zinc-400 hover:text-zinc-600'
          }`}
        >
          <Mail className="w-4 h-4" />
          Campanhas ({campanhas.length})
        </button>
        <button
          type="button"
          onClick={() => setAba('contatos')}
          className={`min-h-11 pb-3 flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
            aba === 'contatos' ? 'border-emerald-700 text-emerald-800' : 'border-transparent text-zinc-400 hover:text-zinc-600'
          }`}
        >
          <Users className="w-4 h-4" />
          Contatos · {nomePublico(publicoSelecionado)} ({totalPublico(publicoSelecionado)})
        </button>
      </div>

      {/* 📧 ABA CAMPANHAS */}
      {aba === 'campanhas' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-xs text-zinc-500 font-medium">
              Rascunho não sai para ninguém. O envio pede confirmação mostrando o público e quantas pessoas recebem.
            </p>
            <button
              type="button"
              onClick={() => abrirEditor(null)}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 text-[11px] font-black uppercase tracking-wider text-white transition-all shadow-sm"
            >
              <Plus className="w-4 h-4" /> Nova campanha
            </button>
          </div>

          {/* 🌱 Sem campanhas: as 3 sugeridas do plano */}
          {campanhas.length === 0 && !editorAberto && (
            <div className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/60 p-6 sm:p-8 text-center space-y-3">
              <Sparkles className="w-8 h-8 mx-auto text-amber-500" />
              <h3 className="font-serif font-black text-lg text-zinc-900">Comece pelas 3 campanhas já escritas</h3>
              <p className="text-xs text-zinc-600 leading-relaxed max-w-xl mx-auto">
                Boas-vindas com a tabela de bitolas, “in natura ou tratado?” e “quantos mourões para 100 metros?”.
                Elas entram como <strong>rascunhos</strong> — nada é enviado. Você revisa o texto e confere os preços no dia antes de qualquer envio.
              </p>
              <button
                type="button"
                onClick={criarSugeridas}
                disabled={criandoSugeridas}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 px-5 text-xs font-black uppercase tracking-wider text-white transition-all shadow-sm"
              >
                {criandoSugeridas ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {criandoSugeridas ? 'Criando…' : 'Criar as 3 campanhas sugeridas'}
              </button>
            </div>
          )}

          {/* 📋 LISTA DE CAMPANHAS COM STATUS E MÉTRICAS */}
          <div className="space-y-3">
            {campanhas.map((campanha) => {
              const status = rotuloStatusCampanha(campanha.status);
              const m = campanha.metricas || {};
              const entregues = Number(m.entregues) || 0;
              const taxaAbertura = entregues > 0 ? Math.round(((Number(m.aberturas) || 0) / entregues) * 100) : null;
              const taxaClique = entregues > 0 ? Math.round(((Number(m.cliques) || 0) / entregues) * 100) : null;
              const metricas: Array<{ rotulo: string; valor: string }> = [
                { rotulo: 'Entregues', valor: String(entregues) },
                { rotulo: 'Aberturas', valor: taxaAbertura !== null ? `${Number(m.aberturas) || 0} (${taxaAbertura}%)` : String(Number(m.aberturas) || 0) },
                { rotulo: 'Cliques', valor: taxaClique !== null ? `${Number(m.cliques) || 0} (${taxaClique}%)` : String(Number(m.cliques) || 0) },
                { rotulo: 'Bounces', valor: String(Number(m.bounces) || 0) },
                { rotulo: 'Reclamações', valor: String(Number(m.reclamacoes) || 0) },
              ];
              return (
                <article
                  key={campanha.id}
                  className={`rounded-2xl border bg-white p-4 sm:p-5 shadow-sm space-y-3 min-w-0 ${
                    editorAberto && campanhaEditando?.id === campanha.id ? 'ring-2 ring-emerald-700 border-transparent' : 'border-zinc-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 min-w-0">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-serif font-black text-zinc-900 tracking-tight break-words">{campanha.assunto || '(sem assunto)'}</h3>
                        <span className={`text-[9px] font-black border px-1.5 py-0.5 rounded uppercase whitespace-nowrap ${status.classe}`}>
                          {status.texto}
                        </span>
                      </div>
                      {campanha.previa ? (
                        <p className="text-[11px] text-zinc-400 font-medium break-words">{campanha.previa}</p>
                      ) : null}
                      <p className="text-[11px] text-zinc-400 font-medium flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" /> {nomePublico(campanha.publico)}
                          {ehRascunho(campanha) ? ` · ${totalPublico(campanha.publico)} pessoa(s) receberiam hoje` : ''}
                        </span>
                        {campanha.enviadaEm ? (
                          <span className="inline-flex items-center gap-1">
                            <Send className="w-3.5 h-3.5" /> Enviada em {formatarDataHora(campanha.enviadaEm)}
                            {typeof campanha.totalDestinatarios === 'number' ? ` para ${campanha.totalDestinatarios} pessoa(s)` : ''}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" /> Criada em {formatarData(campanha.criadaEm)}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => abrirEditor(campanha)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 text-[11px] font-bold text-white transition-all shadow-sm"
                      >
                        {ehRascunho(campanha) ? <Edit2 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {ehRascunho(campanha) ? 'Editar' : 'Ver'}
                      </button>
                      {ehRascunho(campanha) && (
                        <button
                          type="button"
                          onClick={() => { setErroExcluirCampanha(null); setCampanhaParaExcluir(campanha); }}
                          title={`Excluir o rascunho “${campanha.assunto}”`}
                          aria-label={`Excluir o rascunho “${campanha.assunto}”`}
                          className="min-h-11 min-w-11 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center transition-all shadow-sm"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 📊 Métricas (rascunho mostra zerado, sem fingir envio) */}
                  <dl className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {metricas.map((metrica) => (
                      <div key={metrica.rotulo} className="rounded-xl bg-zinc-50 border border-zinc-100 px-3 py-2">
                        <dt className="text-[9px] font-black uppercase tracking-wider text-zinc-400">{metrica.rotulo}</dt>
                        <dd className={`font-serif text-base font-black ${ehRascunho(campanha) ? 'text-zinc-300' : 'text-zinc-800'}`}>
                          {ehRascunho(campanha) ? '—' : metrica.valor}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {!ehRascunho(campanha) && (Number(m.reclamacoes) || 0) > 0 && (
                    <p className="flex items-start gap-2 text-xs font-semibold text-rose-700">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      Houve reclamação de spam nesta campanha. Revise o motivo antes da próxima — quem reclamou já saiu da lista.
                    </p>
                  )}
                </article>
              );
            })}
          </div>

          {/* ✏️ EDITOR DE RASCUNHO + PRÉ-VISUALIZAÇÃO */}
          {editorAberto && (
            <div ref={editorRef} className="rounded-2xl border border-zinc-200 bg-white shadow-sm overflow-hidden scroll-mt-24">
              <div className="bg-emerald-950 px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
                <h3 className="font-serif font-black text-white tracking-tight break-words min-w-0">
                  {campanhaEditando
                    ? somenteLeitura
                      ? 'Campanha enviada — somente leitura'
                      : 'Editar rascunho'
                    : 'Nova campanha (rascunho)'}
                </h3>
                <button
                  type="button"
                  onClick={fecharEditor}
                  aria-label="Fechar editor"
                  className="min-h-11 min-w-11 shrink-0 rounded-xl text-emerald-200 hover:bg-emerald-900 flex items-center justify-center transition-all"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-6 space-y-5">
                {somenteLeitura && (
                  <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-900 leading-relaxed">
                    <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    Esta campanha já foi enviada{campanhaEditando?.enviadaEm ? ` em ${formatarDataHora(campanhaEditando.enviadaEm)}` : ''} e não pode ser editada nem reenviada. Para mandar algo parecido, crie uma campanha nova.
                  </p>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  {/* Formulário */}
                  <div className="space-y-4 min-w-0">
                    <div>
                      <label htmlFor="campanha-assunto" className={CLASSE_ROTULO}>Assunto</label>
                      <input
                        id="campanha-assunto"
                        type="text"
                        value={form.assunto}
                        disabled={somenteLeitura}
                        onChange={(e) => setForm((f) => ({ ...f, assunto: e.target.value }))}
                        placeholder="Ex.: Mourão in natura ou tratado: qual compensa para a sua cerca?"
                        className={CLASSE_INPUT}
                      />
                    </div>
                    <div>
                      <label htmlFor="campanha-previa" className={CLASSE_ROTULO}>Prévia (texto ao lado do assunto na caixa de entrada)</label>
                      <input
                        id="campanha-previa"
                        type="text"
                        value={form.previa}
                        disabled={somenteLeitura}
                        onChange={(e) => setForm((f) => ({ ...f, previa: e.target.value }))}
                        placeholder="Ex.: A conta em 40 mourões — e quando cada um vale a pena."
                        className={CLASSE_INPUT}
                      />
                    </div>
                    <div>
                      <label htmlFor="campanha-corpo" className={CLASSE_ROTULO}>Texto do e-mail</label>
                      <textarea
                        id="campanha-corpo"
                        value={form.corpo}
                        disabled={somenteLeitura}
                        onChange={(e) => setForm((f) => ({ ...f, corpo: e.target.value }))}
                        rows={14}
                        placeholder={'Olá! ...\n\nSepare os parágrafos com uma linha em branco.\nUse **negrito** assim e listas começando com •'}
                        className={`${CLASSE_INPUT} leading-relaxed resize-y`}
                      />
                      <p className="text-[11px] text-zinc-400 font-medium mt-1.5">
                        Confira preços e promessas no dia do envio. O rodapé com a identificação da Ark e o link de descadastro entram automaticamente.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="campanha-botao-texto" className={CLASSE_ROTULO}>Texto do botão (opcional)</label>
                        <input
                          id="campanha-botao-texto"
                          type="text"
                          value={form.botaoTexto}
                          disabled={somenteLeitura}
                          onChange={(e) => setForm((f) => ({ ...f, botaoTexto: e.target.value }))}
                          placeholder="Ex.: Ver o guia de bitolas"
                          className={CLASSE_INPUT}
                        />
                      </div>
                      <div>
                        <label htmlFor="campanha-botao-url" className={CLASSE_ROTULO}>Endereço do botão</label>
                        <input
                          id="campanha-botao-url"
                          type="url"
                          inputMode="url"
                          value={form.botaoUrl}
                          disabled={somenteLeitura}
                          onChange={(e) => setForm((f) => ({ ...f, botaoUrl: e.target.value }))}
                          placeholder="https://www.arkeucalipto.com.br/guia-de-bitolas?origem=email"
                          className={CLASSE_INPUT}
                        />
                      </div>
                    </div>
                    <p className="text-[11px] text-zinc-400 font-medium -mt-2">
                      Termine o endereço com <span className="font-mono font-bold text-zinc-600">?origem=email</span> para o lead/pedido aparecer no funil como vindo do e-mail.
                    </p>
                    <div>
                      <label htmlFor="campanha-publico" className={CLASSE_ROTULO}>Público que recebe</label>
                      <select
                        id="campanha-publico"
                        value={form.publico}
                        disabled={somenteLeitura}
                        onChange={(e) => setForm((f) => ({ ...f, publico: e.target.value as PublicoId }))}
                        className={`${CLASSE_INPUT} font-bold`}
                      >
                        {publicos.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nome} — {p.total} pessoa(s)
                          </option>
                        ))}
                      </select>
                    </div>

                    {erroEditor && (
                      <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800 leading-relaxed">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span className="break-words">{erroEditor}</span>
                      </p>
                    )}

                    {!somenteLeitura && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <button
                          type="button"
                          onClick={salvarCampanha}
                          disabled={salvandoCampanha}
                          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 px-4 text-xs font-black uppercase tracking-wider text-white transition-all shadow-sm"
                        >
                          {salvandoCampanha ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                          {salvandoCampanha ? 'Salvando…' : formAlterado ? 'Salvar rascunho *' : 'Salvar rascunho'}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setErroEnvio(null); setConferiuPrecos(false); setConfirmandoEnvio(true); }}
                          disabled={!campanhaEditando || formAlterado || salvandoCampanha}
                          title={
                            !campanhaEditando
                              ? 'Salve o rascunho antes de enviar'
                              : formAlterado
                                ? 'Salve as alterações antes de enviar'
                                : 'Enviar para o público escolhido'
                          }
                          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-zinc-100 disabled:text-zinc-400 px-4 text-xs font-black uppercase tracking-wider text-white transition-all shadow-sm"
                        >
                          <Send className="w-4 h-4" /> Enviar campanha
                        </button>
                      </div>
                    )}
                    {!somenteLeitura && (!campanhaEditando || formAlterado) && (
                      <p className="text-[11px] text-zinc-400 font-medium flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        {!campanhaEditando
                          ? 'Salve o rascunho para liberar o teste e o envio.'
                          : 'Há alterações não salvas (*) — salve para liberar o teste e o envio.'}
                      </p>
                    )}

                    {/* 🧪 ENVIO DE TESTE */}
                    {!somenteLeitura && (
                      <div className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-3">
                        <h4 className="text-[11px] font-black uppercase tracking-wider text-zinc-500 flex items-center gap-2">
                          <Mail className="w-4 h-4" /> Enviar teste só para você
                        </h4>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <label htmlFor="campanha-email-teste" className="sr-only">E-mail que recebe o teste</label>
                          <input
                            id="campanha-email-teste"
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            value={emailTeste}
                            onChange={(e) => setEmailTeste(e.target.value)}
                            placeholder="seu@email.com"
                            className={`${CLASSE_INPUT} flex-1`}
                          />
                          <button
                            type="button"
                            onClick={enviarTeste}
                            disabled={enviandoTeste}
                            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-white hover:bg-emerald-50 disabled:opacity-50 px-4 text-[11px] font-black uppercase tracking-wider text-emerald-800 transition-all shadow-sm"
                          >
                            {enviandoTeste ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                            {enviandoTeste ? 'Enviando teste…' : 'Enviar teste'}
                          </button>
                        </div>
                        {retornoTeste && (
                          <p
                            role={retornoTeste.ok ? 'status' : 'alert'}
                            className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-semibold leading-relaxed ${
                              retornoTeste.ok
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                : 'border-rose-200 bg-rose-50 text-rose-800'
                            }`}
                          >
                            {retornoTeste.ok ? (
                              <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            ) : (
                              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            )}
                            <span className="break-words">{retornoTeste.texto}</span>
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Pré-visualização simples do e-mail */}
                  <div className="min-w-0 lg:sticky lg:top-24 space-y-2">
                    <h4 className="text-[11px] font-black uppercase tracking-wider text-zinc-500 flex items-center gap-2">
                      <Eye className="w-4 h-4" /> Como o e-mail chega
                    </h4>
                    <div className="rounded-2xl border border-zinc-200 overflow-hidden shadow-sm bg-white">
                      <div className="border-b border-zinc-100 px-4 py-3 space-y-0.5">
                        <p className="text-sm font-bold text-zinc-900 break-words">{form.assunto.trim() || '(assunto do e-mail)'}</p>
                        {form.previa.trim() ? (
                          <p className="text-xs text-zinc-400 break-words">{form.previa.trim()}</p>
                        ) : null}
                        <p className="text-[11px] text-zinc-400 font-medium">Ark Eucalipto · para {nomePublico(form.publico)} ({totalReceberao} pessoa(s))</p>
                      </div>
                      <div className="bg-emerald-950 px-5 py-4 flex items-center gap-3">
                        <img src="/images/logo-ark.jpg" alt="Ark Eucalipto" className="h-10 w-10 rounded-full object-cover ring-1 ring-amber-400/50 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-serif font-bold text-white tracking-wide leading-tight">Ark Eucalipto</p>
                          <p className="text-[10px] font-black uppercase tracking-widest text-amber-400">Da natureza, extraímos valor</p>
                        </div>
                      </div>
                      <div className="px-5 py-5 space-y-4">
                        <CorpoEmailPreview corpo={form.corpo} />
                        {form.botaoTexto.trim() && form.botaoUrl.trim() && (
                          <p>
                            <a
                              href={form.botaoUrl.trim()}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 hover:bg-emerald-900 px-5 text-sm font-bold text-white transition-all shadow-sm break-words text-center"
                            >
                              {form.botaoTexto.trim()}
                            </a>
                          </p>
                        )}
                      </div>
                      <div className="border-t border-zinc-100 bg-zinc-50 px-5 py-4 text-[11px] leading-relaxed text-zinc-500">
                        <p className="font-bold text-zinc-700">Ark Eucalipto — Vitória da Conquista (BA)</p>
                        <p>Cotação no WhatsApp: (77) 99806-0448</p>
                        <p className="mt-2">
                          Você recebe no máximo 2 e-mails por mês.{' '}
                          <span className="font-semibold text-emerald-800 underline underline-offset-2">Descadastrar</span>{' '}
                          (link de 1 clique, entra automático no envio)
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 👥 ABA CONTATOS DO PÚBLICO ESCOLHIDO */}
      {aba === 'contatos' && (
        <div className="space-y-6">
          {/* Seletor de público (mesmos cartões do topo, em lista) */}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Escolher público">
            {publicos.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => trocarPublico(p.id)}
                aria-pressed={publicoSelecionado === p.id}
                className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-[11px] font-black uppercase tracking-wider transition-all shadow-sm ${
                  publicoSelecionado === p.id
                    ? 'bg-emerald-800 border-emerald-800 text-white'
                    : 'bg-white border-zinc-200 text-zinc-600 hover:bg-zinc-100'
                }`}
              >
                {p.nome} ({p.total})
              </button>
            ))}
          </div>

          {/* ➕ ADICIONAR CONTATO MANUAL (só com aceite confirmado) */}
          <section aria-label="Adicionar contato manual" className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
            <div>
              <h3 className="font-serif font-black text-base text-zinc-900">Adicionar contato do WhatsApp</h3>
              <p className="text-xs text-zinc-500 leading-relaxed mt-0.5">
                Só cadastre quem disse sim ao receber a tabela e dicas por e-mail. Sem aceite, não entra — é o que protege a lista e o domínio da Ark.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="novo-contato-email" className={CLASSE_ROTULO}>E-mail</label>
                <input
                  id="novo-contato-email"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  value={novoEmail}
                  onChange={(e) => setNovoEmail(e.target.value)}
                  placeholder="cliente@email.com"
                  className={CLASSE_INPUT}
                />
              </div>
              <div>
                <label htmlFor="novo-contato-nome" className={CLASSE_ROTULO}>Nome (opcional)</label>
                <input
                  id="novo-contato-nome"
                  type="text"
                  autoComplete="off"
                  value={novoNome}
                  onChange={(e) => setNovoNome(e.target.value)}
                  placeholder="Nome do cliente"
                  className={CLASSE_INPUT}
                />
              </div>
            </div>
            <label htmlFor="novo-contato-aceite" className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 cursor-pointer">
              <input
                id="novo-contato-aceite"
                type="checkbox"
                checked={aceiteConfirmado}
                onChange={(e) => setAceiteConfirmado(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-800"
              />
              <span className="text-xs font-semibold text-amber-900 leading-relaxed">
                A pessoa confirmou que quer receber e-mails da Ark (aceite no WhatsApp/atendimento). A data e a origem ficam registradas.
              </span>
            </label>
            {erroNovoContato && (
              <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800 leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="break-words">{erroNovoContato}</span>
              </p>
            )}
            <button
              type="button"
              onClick={adicionarContato}
              disabled={!EMAIL_VALIDO.test(novoEmail.trim()) || !aceiteConfirmado || salvandoContato}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-zinc-100 disabled:text-zinc-400 px-5 text-xs font-black uppercase tracking-wider text-white transition-all shadow-sm"
            >
              {salvandoContato ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              {salvandoContato ? 'Adicionando…' : 'Adicionar à lista'}
            </button>
            {(!EMAIL_VALIDO.test(novoEmail.trim()) || !aceiteConfirmado) && (
              <p className="text-[11px] text-zinc-400 font-medium">
                Para liberar: e-mail válido + caixa de aceite marcada.
              </p>
            )}
          </section>

          {/* 🔍 Busca e filtro de status */}
          <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
            <p className="text-xs text-zinc-500 font-medium">
              {carregandoContatos
                ? 'Carregando contatos…'
                : `${contatosFiltrados.length} de ${contatos.length} contato(s) em ${nomePublico(publicoSelecionado)}.`}
            </p>
            <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 w-4 h-4" />
                <label htmlFor="busca-contato" className="sr-only">Buscar contato</label>
                <input
                  id="busca-contato"
                  type="text"
                  placeholder="Buscar por nome, e-mail ou origem..."
                  value={buscaContato}
                  onChange={(e) => setBuscaContato(e.target.value)}
                  className="w-full min-h-11 pl-10 pr-3.5 bg-white border border-zinc-200 rounded-xl text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <label htmlFor="filtro-status-contato" className="sr-only">Filtrar por status</label>
              <select
                id="filtro-status-contato"
                value={filtroStatusContato}
                onChange={(e) => setFiltroStatusContato(e.target.value)}
                className="min-h-11 px-3.5 bg-white border border-zinc-200 rounded-xl text-sm font-bold text-zinc-700 focus:border-emerald-600 focus:outline-none"
              >
                <option value="todos">Todos os status</option>
                {statusPresentes.map((status) => (
                  <option key={status} value={status}>
                    {rotuloStatusContato(status).texto}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 📋 LISTA DE CONTATOS */}
          <div className="overflow-x-auto border border-zinc-200 rounded-2xl bg-white shadow-sm">
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200 text-[10px] font-black text-zinc-400 uppercase tracking-widest">
                  <th className="p-4">Contato</th>
                  <th className="p-4">Origem</th>
                  <th className="p-4">Aceite em</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Públicos</th>
                  <th className="p-4 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs font-semibold text-zinc-700">
                {contatosFiltrados.length > 0 ? (
                  contatosFiltrados.map((contato) => {
                    const status = rotuloStatusContato(contato.status);
                    return (
                      <tr key={contato.id} className="hover:bg-zinc-50/40 transition-colors">
                        <td className="p-4 min-w-0">
                          {contato.nome ? (
                            <span className="block font-bold text-zinc-900 break-words">{contato.nome}</span>
                          ) : null}
                          <span className="flex items-center gap-2 font-mono text-zinc-900 select-all break-all">
                            <Mail className="w-4 h-4 text-zinc-300 shrink-0" />
                            {contato.email}
                          </span>
                        </td>
                        <td className="p-4 text-zinc-500 font-normal whitespace-nowrap">{rotuloOrigem(contato.origem)}</td>
                        <td className="p-4 text-zinc-400 font-normal whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-zinc-300" />
                            {formatarData(contato.aceiteEm)}
                          </span>
                        </td>
                        <td className="p-4 whitespace-nowrap">
                          <span className={`text-[9px] font-black border px-1.5 py-0.5 rounded uppercase ${status.classe}`}>
                            {status.texto}
                          </span>
                        </td>
                        <td className="p-4">
                          <span className="flex flex-wrap gap-1">
                            {(contato.publicos && contato.publicos.length > 0 ? contato.publicos : []).map((p) => (
                              <span key={p} className="text-[9px] font-black bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.5 rounded uppercase whitespace-nowrap">
                                {nomePublico(p)}
                              </span>
                            ))}
                            {(!contato.publicos || contato.publicos.length === 0) && (
                              <span className="text-zinc-300 font-normal">—</span>
                            )}
                          </span>
                        </td>
                        <td className="p-4 text-right">
                          <button
                            type="button"
                            onClick={() => { setErroExcluirContato(null); setContatoParaExcluir(contato); }}
                            title={`Excluir o contato ${contato.email}`}
                            aria-label={`Excluir o contato ${contato.email}`}
                            className="min-h-11 min-w-11 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 inline-flex items-center justify-center transition-all shadow-sm"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="p-12 text-center text-zinc-400 font-normal">
                      {carregandoContatos
                        ? 'Carregando contatos…'
                        : buscaContato.trim() || filtroStatusContato !== 'todos'
                          ? 'Nenhum contato encontrado com essa busca/filtro neste público.'
                          : `Nenhum contato em ${nomePublico(publicoSelecionado)} ainda. A lista cresce pelas iscas do site e pelo cadastro manual acima — só com aceite.`}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 🗑️ Confirmação de exclusão de contato, na própria página */}
      {contatoParaExcluir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-4" role="dialog" aria-modal="true" aria-label="Confirmar exclusão de contato">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl space-y-4">
            <div className="space-y-1">
              <h3 className="font-serif font-black text-base text-zinc-900 break-words">Excluir {contatoParaExcluir.email} da lista?</h3>
              <p className="text-xs text-zinc-500 leading-relaxed">
                A pessoa sai de todos os públicos e não recebe mais campanhas. Ela só volta se pedir de novo. Pedidos e leads não são apagados.
              </p>
            </div>
            {erroExcluirContato && <p role="alert" className="text-xs font-bold text-rose-600 break-words">{erroExcluirContato}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setContatoParaExcluir(null)}
                disabled={excluindoContato}
                className="flex-1 min-h-11 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-50 text-zinc-700 text-xs font-black uppercase tracking-wider transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={excluirContato}
                disabled={excluindoContato}
                className="flex-1 min-h-11 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2"
              >
                {excluindoContato ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                {excluindoContato ? 'Excluindo…' : 'Sim, excluir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🗑️ Confirmação de exclusão de rascunho, na própria página */}
      {campanhaParaExcluir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-4" role="dialog" aria-modal="true" aria-label="Confirmar exclusão de rascunho">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl space-y-4">
            <div className="space-y-1">
              <h3 className="font-serif font-black text-base text-zinc-900 break-words">Excluir o rascunho “{campanhaParaExcluir.assunto}”?</h3>
              <p className="text-xs text-zinc-500 leading-relaxed">
                Não tem volta. Campanhas já enviadas não são tocadas — só este rascunho é apagado.
              </p>
            </div>
            {erroExcluirCampanha && <p role="alert" className="text-xs font-bold text-rose-600 break-words">{erroExcluirCampanha}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCampanhaParaExcluir(null)}
                disabled={excluindoCampanha}
                className="flex-1 min-h-11 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-50 text-zinc-700 text-xs font-black uppercase tracking-wider transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={excluirCampanha}
                disabled={excluindoCampanha}
                className="flex-1 min-h-11 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2"
              >
                {excluindoCampanha ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                {excluindoCampanha ? 'Excluindo…' : 'Sim, excluir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🚀 Confirmação de envio de verdade: público, quantas
          pessoas, aviso de preços — só então confirma. */}
      {confirmandoEnvio && campanhaEditando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-4" role="dialog" aria-modal="true" aria-label="Confirmar envio da campanha">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl overflow-hidden">
            <div className="bg-emerald-950 px-5 py-4">
              <h3 className="font-serif font-black text-white tracking-tight">Enviar esta campanha agora?</h3>
              <p className="text-[11px] font-medium text-emerald-300 mt-0.5">Depois de enviada, não dá para desfazer, editar ou reenviar.</p>
            </div>
            <div className="p-5 space-y-4">
              <dl className="space-y-2 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-[11px] font-black uppercase tracking-wider text-zinc-400 pt-0.5">Assunto</dt>
                  <dd className="font-bold text-zinc-900 text-right break-words min-w-0">{form.assunto}</dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-[11px] font-black uppercase tracking-wider text-zinc-400 pt-0.5">Público</dt>
                  <dd className="font-bold text-zinc-900 text-right">{nomePublico(form.publico)}</dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-[11px] font-black uppercase tracking-wider text-zinc-400 pt-0.5">Receberão</dt>
                  <dd className="font-serif font-black text-emerald-800 text-right">
                    {totalReceberao} {totalReceberao === 1 ? 'pessoa' : 'pessoas'}
                  </dd>
                </div>
              </dl>

              {totalReceberao === 0 && (
                <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800 leading-relaxed">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  Este público está vazio: ninguém receberia. Escolha outro público ou espere a lista crescer.
                </p>
              )}

              <label htmlFor="confirmar-precos" className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 cursor-pointer">
                <input
                  id="confirmar-precos"
                  type="checkbox"
                  checked={conferiuPrecos}
                  onChange={(e) => setConferiuPrecos(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-800"
                />
                <span className="text-xs font-semibold text-amber-900 leading-relaxed">
                  Conferi <strong>hoje</strong> os preços e o texto desta campanha, e já recebi o teste no meu e-mail. (Regra da casa: no máximo 2 campanhas por mês.)
                </span>
              </label>

              {erroEnvio && (
                <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800 leading-relaxed">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="break-words">{erroEnvio}</span>
                </p>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmandoEnvio(false)}
                  disabled={enviandoCampanha}
                  className="flex-1 min-h-11 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-50 text-zinc-700 text-xs font-black uppercase tracking-wider transition-all"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  onClick={enviarDeVerdade}
                  disabled={!conferiuPrecos || enviandoCampanha || totalReceberao === 0}
                  className="flex-1 min-h-11 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-zinc-100 disabled:text-zinc-400 text-white text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2"
                >
                  {enviandoCampanha ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {enviandoCampanha ? 'Enviando…' : `Sim, enviar para ${totalReceberao}`}
                </button>
              </div>
              {!conferiuPrecos && totalReceberao > 0 && (
                <p className="text-[11px] text-zinc-400 font-medium text-center">
                  Marque a conferência de preços para liberar o envio.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
