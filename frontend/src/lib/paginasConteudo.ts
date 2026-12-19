// ============================================================
// 📄 Páginas Guias + B2B editáveis — leitura do conteúdo
// ------------------------------------------------------------
// Busca o conteúdo publicado no painel
// (GET /api/paginas/:slug) e mescla com o padrão da página
// (paginasPadrao.ts), campo a campo:
//
// - Falha de rede, timeout (5 s), conteudo:null (página nunca
//   editada ou restaurada) ou resposta inválida = padrão do
//   código, palavra por palavra. A página nunca quebra e
//   nunca espera o backend acordar. Cache de 5 min
//   (revalidate: 300) com tag por página: publicar/restaurar
//   no painel chama /api/paginas/revalidar e invalida na
//   hora; sem isso, vale o teto de ~5 min da revalidação.
// - Campo vazio/inválido no documento = padrão daquele
//   campo. Só campo preenchido e válido substitui o texto.
// - Parágrafos mesclam por posição (slot): o parágrafo i
//   editado substitui o parágrafo i padrão; slot vazio ou
//   ausente volta ao padrão, e parágrafos além dos slots
//   padrão entram como extras ao fim do bloco. Apagar um
//   parágrafo não apaga o slot — volta ao texto do código
//   (a estrutura da página é fixa nesta v1).
// - FAQ editado (1+ itens válidos) substitui a lista
//   inteira; lista vazia/inválida = FAQ padrão. O FAQ final
//   alimenta a lista da página E o JSON-LD FAQPage: o
//   Google lê o que a página mostra.
// - Preço não passa por aqui: tabelas e contas continuam
//   lendo o catálogo como hoje. Introdução com preço na
//   frase (`introEditavel: false`) ignora qualquer texto
//   salvo — fica o JSX do código com o preço do catálogo.
// - Metadata/canonical/OG não passam por aqui: SEO fixo
//   no código nesta v1.
//
// As flags `*Editado(a)` e a comparação texto × padrão nas
// páginas preservam o JSX atual (negritos, links) quando o
// campo não foi editado: só onde houve edição o texto vira
// texto puro, no mesmo lugar e com as mesmas classes.
// ============================================================

import { PADROES_PAGINAS, type PaginaPadrao, type SecaoPadrao } from './paginasPadrao';

export type { PaginaPadrao, SecaoPadrao, FaqPadrao, FaixaPadrao } from './paginasPadrao';

// Mesma base das páginas/catálogo: sem env, o backend de
// produção — nunca localhost em página pública.
const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'https://ark-eucalipto-backend.onrender.com';

// Mesmo formato que o backend grava (validado lá); aqui tudo
// é tratado como não confiável de novo, por segurança.
export interface ConteudoEditado {
  banner?: {
    selo?: unknown;
    titulo?: unknown;
    subtitulo?: unknown;
    imagemUrl?: unknown;
    imagemAlt?: unknown;
  };
  intro?: { respostaDireta?: unknown; paragrafos?: unknown };
  secoes?: { id?: unknown; titulo?: unknown; paragrafos?: unknown }[];
  faixas?: { frase?: unknown; imagemUrl?: unknown }[];
  faq?: { pergunta?: unknown; resposta?: unknown }[];
  ctaFinal?: { titulo?: unknown; texto?: unknown };
}

export interface SecaoFinal {
  id: string;
  titulo: string;
  paragrafos: string[];
  // Slots padrão, para a página comparar slot a slot e só
  // trocar o JSX original por texto puro onde houve edição.
  paragrafosPadrao: string[];
  paragrafosEditados: boolean;
}

export interface ConteudoFinal {
  banner: {
    selo: string;
    titulo: string;
    subtitulo: string;
    imagemUrl: string;
    imagemAlt: string;
  };
  intro: {
    respostaDireta: string;
    respostaEditada: boolean;
    paragrafos: string[];
    paragrafosPadrao: string[];
    paragrafosEditados: boolean;
  };
  secoes: SecaoFinal[];
  faixas: { frase: string; imagemUrl: string }[];
  faq: { pergunta: string; resposta: string }[];
  ctaFinal: { titulo: string; texto: string };
}

// Mesmos limites do servidor (backend/src/lib/paginas.ts).
const LIMITES = {
  selo: 60,
  titulo: 120,
  subtitulo: 160,
  fraseFaixa: 160,
  imagemAlt: 160,
  paragrafo: 1500,
  paragrafosIntro: 4,
  paragrafosPorSecao: 6,
  faqItens: 12,
  faqPergunta: 200,
  faqResposta: 1500,
  ctaTitulo: 120,
  ctaTexto: 1500,
  imagemUrl: 500,
} as const;

const REGEX_HTML = /<\s*\/?\s*[a-zA-Z][^>]*>/;

// Texto editado válido: string não vazia, sem HTML, dentro
// do limite. Senão, null (= usa o padrão do código).
function textoEditado(valor: unknown, maximo: number): string | null {
  if (typeof valor !== 'string') return null;
  const limpo = valor.trim();
  if (limpo === '' || limpo.length > maximo || REGEX_HTML.test(limpo)) {
    return null;
  }
  return limpo;
}

function campo(valor: unknown, maximo: number, padrao: string): string {
  return textoEditado(valor, maximo) ?? padrao;
}

// Imagem editada: só Cloudinary https (destino do upload do
// painel), com f_auto,q_auto na entrega — mesmo tratamento
// que o Header já aplica às imagens do Cloudinary. Qualquer
// outra URL é ignorada e fica a imagem atual do código.
function imagemEditada(valor: unknown): string | null {
  const url = textoEditado(valor, LIMITES.imagemUrl);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'res.cloudinary.com') {
      return null;
    }
  } catch {
    return null;
  }
  return url.includes('/image/upload/') && !url.includes('f_auto')
    ? url.replace('/image/upload/', '/image/upload/f_auto,q_auto/')
    : url;
}

// Merge por slot: posição i editada válida substitui a
// posição i padrão; vazia/inválida/ausente volta ao padrão.
// Extras além dos slots padrão só entram se válidos.
function mesclarParagrafos(
  valor: unknown,
  padrao: string[],
  maximoItens: number
): { paragrafos: string[]; editados: boolean } {
  const editados: (string | null)[] = Array.isArray(valor)
    ? valor
        .slice(0, maximoItens)
        .map((p) => textoEditado(p, LIMITES.paragrafo))
    : [];
  const total = Math.max(padrao.length, editados.length);
  const paragrafos: string[] = [];
  let houveEdicao = false;
  for (let i = 0; i < total; i++) {
    const editado = editados[i] ?? null;
    if (editado !== null) {
      paragrafos.push(editado);
      if (editado !== padrao[i]) houveEdicao = true;
    } else if (i < padrao.length) {
      paragrafos.push(padrao[i]);
    }
  }
  return { paragrafos, editados: houveEdicao };
}

function mesclarFaq(
  valor: unknown,
  padrao: PaginaPadrao['faq']
): PaginaPadrao['faq'] {
  if (!Array.isArray(valor)) return padrao.map((item) => ({ ...item }));
  const itens: PaginaPadrao['faq'] = [];
  for (const bruto of valor.slice(0, LIMITES.faqItens)) {
    const pergunta = textoEditado(
      (bruto as { pergunta?: unknown })?.pergunta,
      LIMITES.faqPergunta
    );
    const resposta = textoEditado(
      (bruto as { resposta?: unknown })?.resposta,
      LIMITES.faqResposta
    );
    if (pergunta !== null && resposta !== null) {
      itens.push({ pergunta, resposta });
    }
  }
  return itens.length > 0 ? itens : padrao.map((item) => ({ ...item }));
}

// Mescla o conteúdo salvo (ou null) com o padrão da página.
// Exportada para teste; as páginas usam buscarConteudoPagina.
export function mesclarConteudo(
  padrao: PaginaPadrao,
  editado: ConteudoEditado | null
): ConteudoFinal {
  const salvo: ConteudoEditado = editado ?? {};
  const secoesSalvas = Array.isArray(salvo.secoes) ? salvo.secoes : [];
  const faixasSalvas = Array.isArray(salvo.faixas) ? salvo.faixas : [];

  const respostaSalva = padrao.introEditavel
    ? textoEditado(salvo.intro?.respostaDireta, LIMITES.paragrafo)
    : null;
  const introParagrafos = mesclarParagrafos(
    salvo.intro?.paragrafos,
    padrao.introParagrafos,
    LIMITES.paragrafosIntro
  );

  return {
    banner: {
      selo: campo(salvo.banner?.selo, LIMITES.selo, padrao.banner.selo),
      titulo: campo(salvo.banner?.titulo, LIMITES.titulo, padrao.banner.titulo),
      subtitulo: campo(
        salvo.banner?.subtitulo,
        LIMITES.subtitulo,
        padrao.banner.subtitulo
      ),
      imagemUrl: imagemEditada(salvo.banner?.imagemUrl) ?? padrao.banner.imagemUrl,
      imagemAlt: campo(
        salvo.banner?.imagemAlt,
        LIMITES.imagemAlt,
        padrao.banner.imagemAlt
      ),
    },
    intro: {
      respostaDireta: respostaSalva ?? padrao.introRespostaDireta,
      respostaEditada:
        respostaSalva !== null && respostaSalva !== padrao.introRespostaDireta,
      paragrafos: introParagrafos.paragrafos,
      paragrafosPadrao: [...padrao.introParagrafos],
      paragrafosEditados: introParagrafos.editados,
    },
    secoes: padrao.secoes.map((secaoPadrao) => {
      const salva = secoesSalvas.find((s) => s?.id === secaoPadrao.id);
      const paragrafos = mesclarParagrafos(
        salva?.paragrafos,
        secaoPadrao.paragrafos,
        LIMITES.paragrafosPorSecao
      );
      return {
        id: secaoPadrao.id,
        titulo: campo(salva?.titulo, LIMITES.titulo, secaoPadrao.titulo),
        paragrafos: paragrafos.paragrafos,
        paragrafosPadrao: [...secaoPadrao.paragrafos],
        paragrafosEditados: paragrafos.editados,
      };
    }),
    faixas: padrao.faixas.map((faixaPadrao, i) => ({
      frase: campo(faixasSalvas[i]?.frase, LIMITES.fraseFaixa, faixaPadrao.frase),
      imagemUrl: imagemEditada(faixasSalvas[i]?.imagemUrl) ?? faixaPadrao.imagemUrl,
    })),
    faq: mesclarFaq(salvo.faq, padrao.faq),
    ctaFinal: {
      titulo: campo(salvo.ctaFinal?.titulo, LIMITES.ctaTitulo, padrao.ctaFinal.titulo),
      // B2B: texto padrão vazio = formulário sem texto de
      // chamada; texto salvo é ignorado para não criar um
      // bloco que a página não tem.
      texto:
        padrao.ctaFinal.texto === ''
          ? ''
          : campo(salvo.ctaFinal?.texto, LIMITES.ctaTexto, padrao.ctaFinal.texto),
    },
  };
}

// Seção final pelo id fixo; o merge garante que ela existe.
export function secaoPorId(conteudo: ConteudoFinal, id: string): SecaoFinal {
  const secao = conteudo.secoes.find((s) => s.id === id);
  if (!secao) throw new Error(`Seção desconhecida nesta página: ${id}`);
  return secao;
}

// Busca o conteúdo publicado e devolve já mesclado com o
// padrão. Qualquer problema (rede, timeout, conteudo:null de
// página no padrão, JSON inválido, slug desconhecido)
// devolve 100% o padrão — sem erro na tela.
export async function buscarConteudoPagina(
  slug: string
): Promise<ConteudoFinal> {
  const padrao = PADROES_PAGINAS[slug];
  if (!padrao) {
    throw new Error(`Página editável desconhecida: ${slug}`);
  }
  try {
    const res = await fetch(`${API_URL}/api/paginas/${slug}`, {
      next: { revalidate: 300, tags: [`pagina-conteudo-${slug}`] },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return mesclarConteudo(padrao, null);
    const dados: unknown = await res.json();
    // Envelope do backend: { slug, editada, versao, conteudo }.
    // Aceita também o conteúdo direto, por tolerância.
    const conteudo =
      dados && typeof dados === 'object' && 'conteudo' in dados
        ? (dados as { conteudo?: unknown }).conteudo
        : dados;
    return mesclarConteudo(
      padrao,
      conteudo && typeof conteudo === 'object'
        ? (conteudo as ConteudoEditado)
        : null
    );
  } catch {
    return mesclarConteudo(padrao, null);
  }
}
