'use client';

// ============================================================
// 📄 Páginas Guias + B2B editáveis — Etapa 3 (tela do painel)
// ------------------------------------------------------------
// Aba "Páginas do site" dentro de Gerenciar Site.
//
// - Lista das 7 páginas em tabela (padrão SG do painel):
//   nome, rota, grupo, status, última alteração, ações.
// - Editor por blocos na ordem visual da página, com prévia
//   dos blocos (banner, faixas e FAQ) dentro do editor.
// - Campo vazio = texto atual do site (placeholder cinza com
//   o padrão). Apagar o campo volta ao padrão; "Restaurar
//   padrão" volta a página inteira.
// - Publicar direto ao salvar, com confirmação na tela.
//   Publicar e restaurar invalidam o cache da página na hora
//   (POST /api/paginas/revalidar); se a invalidação falhar,
//   vale o teto de ~5 min da revalidação automática.
// - Travas anti-sobrescrita (padrão da vitrine): publicar só
//   depois de carregar o conteúdo atual do servidor; erro de
//   rede não perde o que foi digitado; sair com alteração
//   não salva pede confirmação.
// - Preço, tabela, conta, formulário, links, WhatsApp e SEO
//   NÃO são editáveis aqui — continuam no código/catálogo.
// - Upload de imagem reusa POST /api/site/upload (Cloudinary).
// ============================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, obterToken } from '@/services/api';
import { PADROES_PAGINAS, type PaginaPadrao } from '@/lib/paginasPadrao';

// Invalida o cache público da página logo após publicar ou
// restaurar, para a mudança aparecer em instantes (antes,
// restaurar podia ficar >1h servindo o conteúdo editado).
// Melhor esforço: se falhar, a revalidação automática de
// ~5 min cobre — nunca trava nem desfaz o que já foi salvo.
async function revalidarPaginaPublica(slug: string): Promise<void> {
  try {
    const token = obterToken();
    await fetch('/api/paginas/revalidar', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ slug }),
    });
  } catch {
    // Silencioso de propósito: o teto de ~5 min continua valendo.
  }
}

interface StatusPagina {
  slug: string;
  rota: string;
  editada: boolean;
  versao: number | null;
  atualizadoEm: string | null;
  atualizadoPor: string | null;
}

interface FaqItem {
  pergunta: string;
  resposta: string;
}

interface Rascunho {
  banner: {
    selo: string;
    titulo: string;
    subtitulo: string;
    imagemUrl: string;
    imagemAlt: string;
  };
  intro: { respostaDireta: string; paragrafos: string[] };
  secoes: { id: string; titulo: string; paragrafos: string[] }[];
  faixas: { frase: string; imagemUrl: string }[];
  faq: FaqItem[];
  ctaFinal: { titulo: string; texto: string };
}

const LIMITES = {
  selo: 60,
  titulo: 120,
  subtitulo: 160,
  frase: 160,
  imagemAlt: 160,
  paragrafo: 1500,
  faqItens: 12,
  faqPergunta: 200,
  faqResposta: 1500,
  ctaTitulo: 120,
  ctaTexto: 1500,
};

function textoSalvo(valor: unknown): string {
  return typeof valor === 'string' ? valor : '';
}

function paragrafosSalvos(valor: unknown): string[] {
  return Array.isArray(valor)
    ? valor.filter((p): p is string => typeof p === 'string')
    : [];
}

// Rascunho a partir do conteúdo salvo no servidor. Campo
// ausente/vazio continua vazio (= padrão, placeholder).
// FAQ e parágrafos abrem preenchidos com o padrão quando
// nunca foram editados, para adicionar/remover itens; ao
// publicar, o que estiver igual ao padrão volta a ser vazio
// (ver limparIguaisAoPadrao) e não congela o texto do código.
function montarRascunho(padrao: PaginaPadrao, salvo: any): Rascunho {
  const secoesSalvas: any[] = Array.isArray(salvo?.secoes) ? salvo.secoes : [];
  const faixasSalvas: any[] = Array.isArray(salvo?.faixas) ? salvo.faixas : [];
  const faqSalvo: any[] = Array.isArray(salvo?.faq) ? salvo.faq : [];
  const paragrafosIntro = paragrafosSalvos(salvo?.intro?.paragrafos);
  return {
    banner: {
      selo: textoSalvo(salvo?.banner?.selo),
      titulo: textoSalvo(salvo?.banner?.titulo),
      subtitulo: textoSalvo(salvo?.banner?.subtitulo),
      imagemUrl: textoSalvo(salvo?.banner?.imagemUrl),
      imagemAlt: textoSalvo(salvo?.banner?.imagemAlt),
    },
    intro: {
      respostaDireta: textoSalvo(salvo?.intro?.respostaDireta),
      paragrafos:
        paragrafosIntro.length > 0
          ? paragrafosIntro
          : [...padrao.introParagrafos],
    },
    secoes: padrao.secoes.map((secaoPadrao) => {
      const salva = secoesSalvas.find((s) => s?.id === secaoPadrao.id);
      const paragrafos = paragrafosSalvos(salva?.paragrafos);
      return {
        id: secaoPadrao.id,
        titulo: textoSalvo(salva?.titulo),
        paragrafos:
          paragrafos.length > 0 ? paragrafos : [...secaoPadrao.paragrafos],
      };
    }),
    faixas: padrao.faixas.map((_, i) => ({
      frase: textoSalvo(faixasSalvas[i]?.frase),
      imagemUrl: textoSalvo(faixasSalvas[i]?.imagemUrl),
    })),
    faq:
      faqSalvo.length > 0
        ? faqSalvo.map((item) => ({
            pergunta: textoSalvo(item?.pergunta),
            resposta: textoSalvo(item?.resposta),
          }))
        : padrao.faq.map((item) => ({ ...item })),
    ctaFinal: {
      titulo: textoSalvo(salvo?.ctaFinal?.titulo),
      texto: textoSalvo(salvo?.ctaFinal?.texto),
    },
  };
}

function iguais(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v.trim() === b[i].trim());
}

// Antes de publicar: campo igual ao padrão vira vazio, para
// o documento guardar só o que foi realmente alterado.
function limparIguaisAoPadrao(padrao: PaginaPadrao, r: Rascunho): Rascunho {
  const limpo = (valor: string, padraoTexto: string) =>
    valor.trim() === padraoTexto.trim() ? '' : valor;
  return {
    banner: {
      selo: limpo(r.banner.selo, padrao.banner.selo),
      titulo: limpo(r.banner.titulo, padrao.banner.titulo),
      subtitulo: limpo(r.banner.subtitulo, padrao.banner.subtitulo),
      imagemUrl: r.banner.imagemUrl,
      imagemAlt: limpo(r.banner.imagemAlt, padrao.banner.imagemAlt),
    },
    intro: {
      respostaDireta: padrao.introEditavel
        ? limpo(r.intro.respostaDireta, padrao.introRespostaDireta)
        : '',
      paragrafos: iguais(r.intro.paragrafos, padrao.introParagrafos)
        ? []
        : r.intro.paragrafos,
    },
    secoes: r.secoes.map((secao, i) => ({
      id: secao.id,
      titulo: limpo(secao.titulo, padrao.secoes[i].titulo),
      paragrafos: iguais(secao.paragrafos, padrao.secoes[i].paragrafos)
        ? []
        : secao.paragrafos,
    })),
    faixas: r.faixas.map((faixa, i) => ({
      frase: limpo(faixa.frase, padrao.faixas[i].frase),
      imagemUrl: faixa.imagemUrl,
    })),
    faq:
      r.faq.length === padrao.faq.length &&
      r.faq.every(
        (item, i) =>
          item.pergunta.trim() === padrao.faq[i].pergunta.trim() &&
          item.resposta.trim() === padrao.faq[i].resposta.trim()
      )
        ? []
        : r.faq,
    ctaFinal: {
      titulo: limpo(r.ctaFinal.titulo, padrao.ctaFinal.titulo),
      texto:
        padrao.ctaFinal.texto === ''
          ? ''
          : limpo(r.ctaFinal.texto, padrao.ctaFinal.texto),
    },
  };
}

function formatarData(iso: string | null): string {
  if (!iso) return '—';
  const data = new Date(iso);
  return Number.isNaN(data.getTime())
    ? '—'
    : data.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
}

const classeInput =
  'w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20';
const classeRotulo =
  'text-[11px] font-black uppercase tracking-wider text-zinc-500';

function Campo({
  rotulo,
  valor,
  padrao,
  limite,
  onChange,
  multilinha = false,
  ajuda,
}: {
  rotulo: string;
  valor: string;
  padrao: string;
  limite: number;
  onChange: (valor: string) => void;
  multilinha?: boolean;
  ajuda?: string;
}) {
  const props = {
    value: valor,
    maxLength: limite,
    placeholder: padrao || 'Vazio = texto atual do site',
    onChange: (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => onChange(e.target.value),
    className: classeInput,
  };
  return (
    <label className="block space-y-1.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className={classeRotulo}>{rotulo}</span>
        <span className="text-[11px] font-bold text-zinc-400">
          {valor.length}/{limite}
        </span>
      </span>
      {multilinha ? <textarea {...props} rows={4} /> : <input {...props} />}
      {ajuda ? <span className="block text-xs text-zinc-500">{ajuda}</span> : null}
    </label>
  );
}

function Bloco({
  titulo,
  children,
  abertoInicial = false,
}: {
  titulo: string;
  children: React.ReactNode;
  abertoInicial?: boolean;
}) {
  const [aberto, setAberto] = useState(abertoInicial);
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-3 text-left"
        aria-expanded={aberto}
      >
        <span className="text-sm font-black uppercase tracking-wider text-emerald-950">
          {titulo}
        </span>
        <span aria-hidden="true" className="text-zinc-400">
          {aberto ? '▾' : '▸'}
        </span>
      </button>
      {aberto ? (
        <div className="space-y-4 border-t border-zinc-100 px-4 py-4">
          {children}
        </div>
      ) : null}
    </section>
  );
}

export default function PaginasSite() {
  const [status, setStatus] = useState<StatusPagina[] | null>(null);
  const [erroLista, setErroLista] = useState('');
  const [slugEditando, setSlugEditando] = useState<string | null>(null);
  const [restaurandoSlug, setRestaurandoSlug] = useState<string | null>(null);
  const [confirmandoRestaurar, setConfirmandoRestaurar] = useState<string | null>(null);
  const [mensagemLista, setMensagemLista] = useState('');

  const carregarLista = useCallback(async () => {
    setErroLista('');
    try {
      const res = await apiFetch('/api/paginas');
      if (!res.ok) throw new Error();
      const dados = await res.json();
      setStatus(Array.isArray(dados?.paginas) ? dados.paginas : []);
    } catch {
      setStatus(null);
      setErroLista(
        'Não foi possível carregar as páginas do servidor. Confira a conexão e tente de novo — nada foi alterado.'
      );
    }
  }, []);

  useEffect(() => {
    carregarLista();
  }, [carregarLista]);

  // Restaurar direto da tabela (só página editada, com
  // confirmação na própria linha). Histórico fica guardado.
  const restaurarDaLista = async (slug: string) => {
    setRestaurandoSlug(slug);
    setMensagemLista('');
    try {
      const res = await apiFetch(`/api/paginas/${slug}`, { method: 'DELETE' });
      const dados = await res.json().catch(() => null);
      if (!res.ok) throw new Error(dados?.error || 'Erro ao restaurar o padrão.');
      await revalidarPaginaPublica(slug);
      setConfirmandoRestaurar(null);
      setMensagemLista(
        'Página restaurada para o texto padrão do site. Já aparece na próxima visita (no máximo ~5 minutos).'
      );
      await carregarLista();
    } catch (e) {
      setErroLista(
        e instanceof Error ? e.message : 'Erro ao restaurar o padrão.'
      );
    } finally {
      setRestaurandoSlug(null);
    }
  };

  if (slugEditando) {
    return (
      <EditorPagina
        slug={slugEditando}
        onVoltar={() => {
          setSlugEditando(null);
          carregarLista();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-serif font-black text-zinc-900">
          Páginas do site
        </h2>
        <p className="text-sm text-zinc-500">
          Guias e páginas Para Empresas editáveis por blocos. Campo vazio
          mantém o texto atual do site. Preços, tabelas, formulário e SEO
          continuam no código/catálogo.
        </p>
      </div>

      {mensagemLista ? (
        <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-900">
          {mensagemLista}
        </p>
      ) : null}

      {erroLista ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
          {erroLista}
          <button
            type="button"
            onClick={carregarLista}
            className="ml-3 min-h-11 rounded-xl bg-rose-700 px-4 py-2 text-xs font-black uppercase tracking-wider text-white"
          >
            Tentar de novo
          </button>
        </div>
      ) : status === null ? (
        <p className="animate-pulse p-4 font-black text-emerald-800">
          Carregando páginas…
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-zinc-200">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-emerald-950 text-emerald-50">
              <tr>
                <th scope="col" className="px-4 py-3 font-black">Página</th>
                <th scope="col" className="px-4 py-3 font-black">Grupo</th>
                <th scope="col" className="px-4 py-3 font-black">Status</th>
                <th scope="col" className="px-4 py-3 font-black">
                  Última alteração
                </th>
                <th scope="col" className="px-4 py-3 font-black">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {status.map((pagina) => {
                const padrao = PADROES_PAGINAS[pagina.slug];
                return (
                  <tr key={pagina.slug} className="bg-white">
                    <td className="px-4 py-3">
                      <span className="font-bold text-zinc-900">
                        {padrao?.nome || pagina.slug}
                      </span>
                      <span className="block text-xs text-zinc-500">
                        {pagina.rota}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      {padrao?.grupo || '—'}
                    </td>
                    <td className="px-4 py-3">
                      {pagina.editada ? (
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-black text-amber-900">
                          Editada v{pagina.versao ?? 1}
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-black text-emerald-900">
                          Padrão do site
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      {pagina.editada
                        ? `${formatarData(pagina.atualizadoEm)}${
                            pagina.atualizadoPor
                              ? ` · ${pagina.atualizadoPor}`
                              : ''
                          }`
                        : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setSlugEditando(pagina.slug)}
                          className="min-h-11 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-black uppercase tracking-wider text-white hover:bg-emerald-800"
                        >
                          Editar
                        </button>
                        <a
                          href={pagina.rota}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center rounded-xl border border-zinc-300 px-4 py-2 text-xs font-black uppercase tracking-wider text-zinc-700 hover:bg-zinc-50"
                        >
                          Ver no site
                        </a>
                        {pagina.editada &&
                        confirmandoRestaurar !== pagina.slug ? (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmandoRestaurar(pagina.slug)
                            }
                            className="min-h-11 rounded-xl border border-rose-300 px-4 py-2 text-xs font-black uppercase tracking-wider text-rose-700"
                          >
                            Restaurar padrão
                          </button>
                        ) : null}
                      </div>
                      {confirmandoRestaurar === pagina.slug ? (
                        <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
                          <p className="text-xs font-bold text-amber-950">
                            Restaurar para o texto padrão do site? As
                            edições saem do ar, mas o histórico fica
                            guardado.
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={restaurandoSlug === pagina.slug}
                              onClick={() => restaurarDaLista(pagina.slug)}
                              className="min-h-11 rounded-xl bg-rose-700 px-4 py-2 text-xs font-black uppercase tracking-wider text-white disabled:opacity-50"
                            >
                              {restaurandoSlug === pagina.slug
                                ? 'Restaurando…'
                                : 'Sim, restaurar'}
                            </button>
                            <button
                              type="button"
                              disabled={restaurandoSlug === pagina.slug}
                              onClick={() => setConfirmandoRestaurar(null)}
                              className="min-h-11 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-black uppercase tracking-wider text-zinc-700"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function EditorPagina({
  slug,
  onVoltar,
}: {
  slug: string;
  onVoltar: () => void;
}) {
  const padrao = PADROES_PAGINAS[slug];
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [carregouDoServidor, setCarregouDoServidor] = useState(false);
  const carregouRef = useRef(false);
  const [editada, setEditada] = useState(false);
  const [versao, setVersao] = useState<number | null>(null);
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [publicando, setPublicando] = useState(false);
  const [confirmando, setConfirmando] = useState<
    'publicar' | 'restaurar' | 'sair' | null
  >(null);
  const [subindoImagem, setSubindoImagem] = useState('');
  const [mostrarPrevia, setMostrarPrevia] = useState(true);
  const rascunhoInicialRef = useRef('');

  const carregar = useCallback(async () => {
    setErro('');
    try {
      const res = await apiFetch(`/api/paginas/admin/${slug}`);
      if (!res.ok) throw new Error();
      const dados = await res.json();
      const novo = montarRascunho(padrao, dados?.conteudo ?? null);
      setRascunho(novo);
      rascunhoInicialRef.current = JSON.stringify(novo);
      setEditada(Boolean(dados?.editada));
      setVersao(dados?.versao ?? null);
      carregouRef.current = true;
      setCarregouDoServidor(true);
    } catch {
      // Trava anti-sobrescrita: sem ler o servidor, não publica.
      carregouRef.current = false;
      setCarregouDoServidor(false);
      setErro(
        'Não foi possível carregar o conteúdo atual do servidor. Por segurança, publicar fica bloqueado até carregar — tente de novo.'
      );
    }
  }, [padrao, slug]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const sujo = useMemo(
    () =>
      rascunho !== null &&
      JSON.stringify(rascunho) !== rascunhoInicialRef.current,
    [rascunho]
  );

  useEffect(() => {
    if (!sujo) return;
    const avisar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [sujo]);

  // Trocar de aba desmonta o editor sem passar pelo botão
  // Voltar: a flag avisa o page.tsx para pedir confirmação
  // antes de sair com alteração não publicada.
  useEffect(() => {
    (window as any).__arkPaginasNaoSalvo = sujo;
    return () => {
      (window as any).__arkPaginasNaoSalvo = false;
    };
  }, [sujo]);

  if (!padrao) {
    return (
      <p className="p-4 font-bold text-rose-800">
        Página desconhecida: {slug}
      </p>
    );
  }

  const atualizar = (fn: (r: Rascunho) => Rascunho) =>
    setRascunho((atual) => (atual ? fn(structuredClone(atual)) : atual));

  const enviarImagem = async (
    arquivo: File | undefined,
    aplicar: (url: string) => void,
    chave: string
  ) => {
    if (!arquivo) return;
    setSubindoImagem(chave);
    setErro('');
    try {
      const formData = new FormData();
      formData.append('file', arquivo);
      // Mesmo upload das outras telas (Cloudinary, até 5 MB).
      const res = await apiFetch('/api/site/upload', {
        method: 'POST',
        body: formData,
      });
      const dados = await res.json().catch(() => null);
      if (!res.ok || !dados?.url) throw new Error();
      aplicar(dados.url);
      setMensagem(
        'Imagem enviada. Ela só entra no site quando você publicar a página.'
      );
    } catch {
      setErro('Erro ao enviar a imagem. Confira o arquivo (até 5 MB) e tente de novo.');
    } finally {
      setSubindoImagem('');
    }
  };

  const publicar = async () => {
    if (!rascunho || !carregouRef.current) return;
    setPublicando(true);
    setErro('');
    setMensagem('');
    try {
      const res = await apiFetch(`/api/paginas/${slug}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(limparIguaisAoPadrao(padrao, rascunho)),
      });
      const dados = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          dados?.error || 'Erro ao publicar. Nada foi alterado no site.'
        );
      }
      await revalidarPaginaPublica(slug);
      setConfirmando(null);
      setMensagem(
        `Página publicada (versão ${dados?.versao ?? ''}). Já aparece na próxima visita (no máximo ~5 minutos).`
      );
      await carregar();
    } catch (e) {
      // O texto digitado fica na tela para corrigir e tentar de novo.
      setConfirmando(null);
      setErro(
        e instanceof Error
          ? e.message
          : 'Erro ao publicar. O texto digitado foi mantido aqui.'
      );
    } finally {
      setPublicando(false);
    }
  };

  const restaurar = async () => {
    if (!carregouRef.current) return;
    setPublicando(true);
    setErro('');
    setMensagem('');
    try {
      const res = await apiFetch(`/api/paginas/${slug}`, {
        method: 'DELETE',
      });
      const dados = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(dados?.error || 'Erro ao restaurar o padrão.');
      }
      await revalidarPaginaPublica(slug);
      setConfirmando(null);
      setMensagem(
        'Página restaurada para o texto padrão do site. Já aparece na próxima visita (no máximo ~5 minutos).'
      );
      await carregar();
    } catch (e) {
      setConfirmando(null);
      setErro(
        e instanceof Error ? e.message : 'Erro ao restaurar o padrão.'
      );
    } finally {
      setPublicando(false);
    }
  };

  const campoImagem = (
    rotulo: string,
    urlAtual: string,
    urlPadrao: string,
    aplicar: (url: string) => void,
    chave: string
  ) => (
    <div className="space-y-2">
      <span className={classeRotulo}>{rotulo}</span>
      <img
        src={urlAtual || urlPadrao}
        alt=""
        className="h-36 w-full rounded-xl border border-zinc-200 object-cover"
      />
      <p className="text-xs text-zinc-500">
        {urlAtual
          ? 'Imagem nova (entra ao publicar).'
          : 'Imagem atual do site. Envie outra para trocar.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-zinc-900 px-4 py-2 text-xs font-black uppercase tracking-wider text-white">
          {subindoImagem === chave ? 'Enviando…' : 'Enviar imagem'}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            disabled={subindoImagem !== ''}
            onChange={(e) => {
              enviarImagem(e.target.files?.[0], aplicar, chave);
              e.target.value = '';
            }}
          />
        </label>
        {urlAtual ? (
          <button
            type="button"
            onClick={() => aplicar('')}
            className="min-h-11 rounded-xl border border-rose-300 px-4 py-2 text-xs font-black uppercase tracking-wider text-rose-700"
          >
            Voltar à imagem atual
          </button>
        ) : null}
      </div>
    </div>
  );

  const previaBanner = rascunho && (
    <div
      className="relative flex h-44 items-center justify-center overflow-hidden rounded-2xl bg-cover bg-center text-center"
      style={{
        backgroundImage: `url('${rascunho.banner.imagemUrl || padrao.banner.imagemUrl}')`,
      }}
    >
      <div className="absolute inset-0 bg-black/55" />
      <div className="relative space-y-1.5 px-4">
        <span className="inline-block rounded-full border border-emerald-600 bg-emerald-800/80 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-emerald-200">
          {rascunho.banner.selo || padrao.banner.selo}
        </span>
        <p className="font-serif text-xl font-black uppercase leading-tight text-white">
          {rascunho.banner.titulo || padrao.banner.titulo}
        </p>
        <p className="text-xs font-medium text-zinc-200">
          {rascunho.banner.subtitulo || padrao.banner.subtitulo}
        </p>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => (sujo ? setConfirmando('sair') : onVoltar())}
            className="min-h-11 text-xs font-black uppercase tracking-wider text-emerald-800"
          >
            ← Voltar para a lista
          </button>
          <h2 className="text-lg font-serif font-black text-zinc-900">
            {padrao.nome}
          </h2>
          <p className="text-sm text-zinc-500">
            /{slug} · {padrao.grupo} ·{' '}
            {editada ? `Editada v${versao ?? 1}` : 'Padrão do site'}
            {sujo ? ' · alterações não publicadas' : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/${slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center rounded-xl border border-zinc-300 px-4 py-2 text-xs font-black uppercase tracking-wider text-zinc-700"
          >
            Ver no site
          </a>
          {editada ? (
            <button
              type="button"
              disabled={!carregouDoServidor || publicando}
              onClick={() => setConfirmando('restaurar')}
              className="min-h-11 rounded-xl border border-rose-300 px-4 py-2 text-xs font-black uppercase tracking-wider text-rose-700 disabled:opacity-50"
            >
              Restaurar padrão
            </button>
          ) : null}
          <button
            type="button"
            disabled={!carregouDoServidor || publicando || !rascunho}
            onClick={() => {
              const incompleto = rascunho?.faq.findIndex(
                (item) =>
                  (item.pergunta.trim() === '') !==
                  (item.resposta.trim() === '')
              );
              if (incompleto !== undefined && incompleto >= 0) {
                setErro(
                  `A pergunta ${incompleto + 1} do FAQ está incompleta: preencha pergunta e resposta, ou remova o item.`
                );
                return;
              }
              setErro('');
              setConfirmando('publicar');
            }}
            className="min-h-11 rounded-xl bg-emerald-700 px-5 py-2 text-xs font-black uppercase tracking-wider text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {publicando ? 'Publicando…' : 'Publicar página'}
          </button>
        </div>
      </div>

      <p className="rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-950">
        Campo vazio = texto atual do site (mostrado em cinza). Apagar um
        campo volta ao texto original. Publicar muda só esta página e pode
        levar até ~5 minutos para aparecer no site.
      </p>

      {erro ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
          {erro}
          {!carregouDoServidor ? (
            <button
              type="button"
              onClick={carregar}
              className="ml-3 min-h-11 rounded-xl bg-rose-700 px-4 py-2 text-xs font-black uppercase tracking-wider text-white"
            >
              Tentar carregar de novo
            </button>
          ) : null}
        </div>
      ) : null}
      {mensagem ? (
        <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-900">
          {mensagem}
        </p>
      ) : null}

      {confirmando ? (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
          <p className="font-bold text-amber-950">
            {confirmando === 'publicar' &&
              `Publicar a página "${padrao.nome}"? Ela muda no site (pode levar até ~5 minutos para aparecer).`}
            {confirmando === 'restaurar' &&
              `Restaurar "${padrao.nome}" para o texto padrão do site? As edições saem do ar, mas o histórico fica guardado.`}
            {confirmando === 'sair' &&
              'Você tem alterações não publicadas. Sair sem publicar?'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={publicando}
              onClick={() => {
                if (confirmando === 'publicar') publicar();
                else if (confirmando === 'restaurar') restaurar();
                else onVoltar();
              }}
              className="min-h-11 rounded-xl bg-emerald-700 px-5 py-2 text-xs font-black uppercase tracking-wider text-white disabled:opacity-50"
            >
              {confirmando === 'publicar' && 'Sim, publicar'}
              {confirmando === 'restaurar' && 'Sim, restaurar'}
              {confirmando === 'sair' && 'Sair sem publicar'}
            </button>
            <button
              type="button"
              disabled={publicando}
              onClick={() => setConfirmando(null)}
              className="min-h-11 rounded-xl border border-zinc-300 bg-white px-5 py-2 text-xs font-black uppercase tracking-wider text-zinc-700"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {!rascunho ? (
        <p className="animate-pulse p-4 font-black text-emerald-800">
          Carregando conteúdo atual…
        </p>
      ) : (
        <>
          <label className="flex min-h-11 items-center gap-2 text-sm font-bold text-zinc-700">
            <input
              type="checkbox"
              checked={mostrarPrevia}
              onChange={(e) => setMostrarPrevia(e.target.checked)}
              className="h-5 w-5 accent-emerald-700"
            />
            Mostrar prévia dos blocos (banner, faixas e FAQ)
          </label>
          {mostrarPrevia ? previaBanner : null}

          <Bloco titulo="Banner" abertoInicial>
            <Campo
              rotulo="Selo"
              valor={rascunho.banner.selo}
              padrao={padrao.banner.selo}
              limite={LIMITES.selo}
              onChange={(v) => atualizar((r) => ((r.banner.selo = v), r))}
            />
            <Campo
              rotulo="Título"
              valor={rascunho.banner.titulo}
              padrao={padrao.banner.titulo}
              limite={LIMITES.titulo}
              onChange={(v) => atualizar((r) => ((r.banner.titulo = v), r))}
            />
            <Campo
              rotulo="Subtítulo"
              valor={rascunho.banner.subtitulo}
              padrao={padrao.banner.subtitulo}
              limite={LIMITES.subtitulo}
              onChange={(v) =>
                atualizar((r) => ((r.banner.subtitulo = v), r))
              }
            />
            {campoImagem(
              'Imagem do banner',
              rascunho.banner.imagemUrl,
              padrao.banner.imagemUrl,
              (url) => atualizar((r) => ((r.banner.imagemUrl = url), r)),
              'banner'
            )}
            <Campo
              rotulo="Texto alternativo da imagem"
              valor={rascunho.banner.imagemAlt}
              padrao={padrao.banner.imagemAlt}
              limite={LIMITES.imagemAlt}
              ajuda="Descrição curta da foto para acessibilidade. Vazio mantém o atual."
              onChange={(v) =>
                atualizar((r) => ((r.banner.imagemAlt = v), r))
              }
            />
          </Bloco>

          <Bloco titulo="Introdução">
            {padrao.introEditavel ? (
              <Campo
                rotulo="Resposta direta (cartão abaixo do banner)"
                valor={rascunho.intro.respostaDireta}
                padrao={padrao.introRespostaDireta}
                limite={LIMITES.paragrafo}
                multilinha
                onChange={(v) =>
                  atualizar((r) => ((r.intro.respostaDireta = v), r))
                }
              />
            ) : (
              <p className="text-sm text-zinc-600">
                A introdução desta página tem preço do catálogo dentro da
                frase, por isso fica no código — assim o preço nunca fica
                velho num texto editado. Os demais blocos são editáveis.
              </p>
            )}
            {padrao.introParagrafos.length > 0
              ? rascunho.intro.paragrafos.map((paragrafo, i) => (
                  <Campo
                    key={i}
                    rotulo={`Parágrafo ${i + 1} da introdução`}
                    valor={paragrafo}
                    padrao={padrao.introParagrafos[i] || ''}
                    limite={LIMITES.paragrafo}
                    multilinha
                    onChange={(v) =>
                      atualizar(
                        (r) => ((r.intro.paragrafos[i] = v), r)
                      )
                    }
                  />
                ))
              : null}
          </Bloco>

          {padrao.secoes.map((secaoPadrao, i) => (
            <Bloco key={secaoPadrao.id} titulo={`Seção: ${secaoPadrao.titulo}`}>
              <Campo
                rotulo="Título da seção"
                valor={rascunho.secoes[i].titulo}
                padrao={secaoPadrao.titulo}
                limite={LIMITES.titulo}
                onChange={(v) =>
                  atualizar((r) => ((r.secoes[i].titulo = v), r))
                }
              />
              {secaoPadrao.paragrafos.length > 0 ? (
                <>
                  {rascunho.secoes[i].paragrafos.map((paragrafo, j) => (
                    <div key={j} className="space-y-2">
                      <Campo
                        rotulo={`Parágrafo ${j + 1}`}
                        valor={paragrafo}
                        padrao={secaoPadrao.paragrafos[j] || ''}
                        limite={LIMITES.paragrafo}
                        multilinha
                        onChange={(v) =>
                          atualizar(
                            (r) => ((r.secoes[i].paragrafos[j] = v), r)
                          )
                        }
                      />
                      {rascunho.secoes[i].paragrafos.length > 1 ? (
                        <button
                          type="button"
                          onClick={() =>
                            atualizar(
                              (r) => (
                                r.secoes[i].paragrafos.splice(j, 1), r
                              )
                            )
                          }
                          className="min-h-11 text-xs font-black uppercase tracking-wider text-rose-700"
                        >
                          Remover parágrafo
                        </button>
                      ) : null}
                    </div>
                  ))}
                  {rascunho.secoes[i].paragrafos.length < 6 ? (
                    <button
                      type="button"
                      onClick={() =>
                        atualizar(
                          (r) => (r.secoes[i].paragrafos.push(''), r)
                        )
                      }
                      className="min-h-11 rounded-xl border border-zinc-300 px-4 py-2 text-xs font-black uppercase tracking-wider text-zinc-700"
                    >
                      Adicionar parágrafo
                    </button>
                  ) : null}
                  <p className="text-xs text-zinc-500">
                    Apagar todos os parágrafos (deixar vazios) volta ao texto
                    atual do site.
                  </p>
                </>
              ) : (
                <p className="text-sm text-zinc-600">
                  O conteúdo desta seção (tabela, conta, cards ou lista)
                  continua no código para não quebrar preço nem estrutura.
                  Nesta versão, só o título é editável.
                </p>
              )}
            </Bloco>
          ))}

          {padrao.faixas.map((faixaPadrao, i) => (
            <Bloco key={i} titulo={`Faixa de foto ${i + 1}`}>
              {mostrarPrevia ? (
                <div
                  className="relative flex h-28 items-center justify-center overflow-hidden rounded-2xl bg-cover bg-center"
                  style={{
                    backgroundImage: `url('${rascunho.faixas[i].imagemUrl || faixaPadrao.imagemUrl}')`,
                  }}
                >
                  <div className="absolute inset-0 bg-black/60" />
                  <p className="relative px-4 text-center font-serif text-lg font-black uppercase text-white">
                    {rascunho.faixas[i].frase || faixaPadrao.frase}
                  </p>
                </div>
              ) : null}
              <Campo
                rotulo="Frase da faixa"
                valor={rascunho.faixas[i].frase}
                padrao={faixaPadrao.frase}
                limite={LIMITES.frase}
                onChange={(v) =>
                  atualizar((r) => ((r.faixas[i].frase = v), r))
                }
              />
              {campoImagem(
                'Imagem da faixa',
                rascunho.faixas[i].imagemUrl,
                faixaPadrao.imagemUrl,
                (url) =>
                  atualizar((r) => ((r.faixas[i].imagemUrl = url), r)),
                `faixa-${i}`
              )}
            </Bloco>
          ))}

          <Bloco titulo="Perguntas frequentes (FAQ)">
            <p className="text-sm text-zinc-600">
              Pode adicionar, remover e reordenar até {LIMITES.faqItens}{' '}
              perguntas. O FAQ publicado é o mesmo que o Google lê na página.
            </p>
            {rascunho.faq.map((item, i) => (
              <div
                key={i}
                className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4"
              >
                <Campo
                  rotulo={`Pergunta ${i + 1}`}
                  valor={item.pergunta}
                  padrao=""
                  limite={LIMITES.faqPergunta}
                  onChange={(v) =>
                    atualizar((r) => ((r.faq[i].pergunta = v), r))
                  }
                />
                <Campo
                  rotulo={`Resposta ${i + 1}`}
                  valor={item.resposta}
                  padrao=""
                  limite={LIMITES.faqResposta}
                  multilinha
                  onChange={(v) =>
                    atualizar((r) => ((r.faq[i].resposta = v), r))
                  }
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={i === 0}
                    onClick={() =>
                      atualizar((r) => {
                        const [movido] = r.faq.splice(i, 1);
                        r.faq.splice(i - 1, 0, movido);
                        return r;
                      })
                    }
                    className="min-h-11 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-black text-zinc-700 disabled:opacity-40"
                  >
                    ↑ Subir
                  </button>
                  <button
                    type="button"
                    disabled={i === rascunho.faq.length - 1}
                    onClick={() =>
                      atualizar((r) => {
                        const [movido] = r.faq.splice(i, 1);
                        r.faq.splice(i + 1, 0, movido);
                        return r;
                      })
                    }
                    className="min-h-11 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-black text-zinc-700 disabled:opacity-40"
                  >
                    ↓ Descer
                  </button>
                  {rascunho.faq.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        atualizar((r) => (r.faq.splice(i, 1), r))
                      }
                      className="min-h-11 rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-black uppercase tracking-wider text-rose-700"
                    >
                      Remover pergunta
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
            {rascunho.faq.length < LIMITES.faqItens ? (
              <button
                type="button"
                onClick={() =>
                  atualizar(
                    (r) => (r.faq.push({ pergunta: '', resposta: '' }), r)
                  )
                }
                className="min-h-11 rounded-xl border border-zinc-300 px-4 py-2 text-xs font-black uppercase tracking-wider text-zinc-700"
              >
                Adicionar pergunta
              </button>
            ) : null}
            {mostrarPrevia ? (
              <div className="space-y-2 rounded-2xl border border-zinc-200 p-4">
                <p className={classeRotulo}>Prévia do FAQ</p>
                {rascunho.faq
                  .filter((item) => item.pergunta.trim() && item.resposta.trim())
                  .map((item, i) => (
                    <div key={i}>
                      <p className="font-serif font-black text-zinc-900">
                        {item.pergunta}
                      </p>
                      <p className="text-sm text-zinc-600">{item.resposta}</p>
                    </div>
                  ))}
              </div>
            ) : null}
          </Bloco>

          <Bloco titulo="Chamada final">
            <Campo
              rotulo={
                padrao.ctaFinal.texto
                  ? 'Título da chamada'
                  : 'Título do formulário de orçamento'
              }
              valor={rascunho.ctaFinal.titulo}
              padrao={padrao.ctaFinal.titulo}
              limite={LIMITES.ctaTitulo}
              onChange={(v) =>
                atualizar((r) => ((r.ctaFinal.titulo = v), r))
              }
            />
            {padrao.ctaFinal.texto ? (
              <Campo
                rotulo="Texto da chamada"
                valor={rascunho.ctaFinal.texto}
                padrao={padrao.ctaFinal.texto}
                limite={LIMITES.ctaTexto}
                multilinha
                onChange={(v) =>
                  atualizar((r) => ((r.ctaFinal.texto = v), r))
                }
              />
            ) : (
              <p className="text-sm text-zinc-600">
                O formulário de orçamento em si não muda nesta tela — só o
                título dele.
              </p>
            )}
          </Bloco>

          <p className="rounded-2xl bg-zinc-50 p-3 text-sm text-zinc-600">
            Título e descrição do Google (SEO) ficam fixos no código nesta
            versão, para não mexer no ranking sem querer.
          </p>
        </>
      )}
    </div>
  );
}
