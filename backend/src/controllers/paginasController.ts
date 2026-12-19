// ============================================================
// 📄 Páginas Guias + B2B editáveis no painel (19/12/2026)
// ============================================================
// Conteúdo editável das 7 páginas de conteúdo do site (4 Guias
// + 3 Para Empresas), fora do documento site/config de
// propósito: um documento por página na coleção
// `paginas_conteudo` (ID = slug da rota), escrita isolada, sem
// risco de sobrescrever vitrine/menu/FAQ geral.
//
// Decisões do Fabiano (19/12/2026): SEO fixo no código (sem
// campo seo aqui), só editar as seções que já existem e
// publicar direto ao salvar (sem rascunho).
//
// Princípio central: campo vazio = texto padrão do código. O
// documento só guarda o que foi alterado; a página pública
// mescla campo a campo e, se o documento não existir (200 com
// conteudo:null), mostra exatamente o conteúdo atual do código.
// "Restaurar padrão" apaga o documento e mantém o histórico
// (subcoleção `historico`, uma cópia por versão publicada).
//
// Texto puro, sem HTML: o painel edita texto e a página monta
// o visual. Preços, contas, formulário B2B e links NÃO entram
// aqui — preço continua vindo do catálogo (produtosVitrine).

import { Request, Response } from 'express';
import { db } from '../lib/firebase.js';
import { registrarAuditoria } from '../lib/auditoria.js';

// As 7 rotas editáveis. Slug fora desta lista nunca cria
// documento por esta rota.
export const SLUGS_PAGINAS = [
  'guia-de-bitolas',
  'mourao-in-natura-ou-tratado',
  'quantos-mouroes-para-100-metros-de-cerca',
  'mourao-de-eucalipto-em-vitoria-da-conquista',
  'escora-de-eucalipto-para-laje',
  'mourao-para-cercamento-de-rodovias-e-obras',
  'mourao-para-cerca-de-gado',
] as const;

export type SlugPagina = (typeof SLUGS_PAGINAS)[number];

const COLECAO = 'paginas_conteudo';

// Limites validados no servidor (plano §3). Título ≤ 120,
// subtítulo/frase ≤ 160, parágrafo ≤ 1.500, FAQ ≤ 12 itens,
// pergunta ≤ 200, resposta ≤ 1.500.
const LIMITES = {
  selo: 60,
  titulo: 120,
  subtitulo: 160,
  imagemAlt: 200,
  respostaDireta: 1500,
  paragrafo: 1500,
  frase: 160,
  pergunta: 200,
  resposta: 1500,
  ctaTexto: 1500,
  paragrafosPorBloco: 20,
  secoes: 20,
  faixas: 6,
  faq: 12,
};

export interface ConteudoPagina {
  banner: {
    selo: string;
    titulo: string;
    subtitulo: string;
    imagemUrl: string;
    imagemAlt: string;
  };
  intro: {
    respostaDireta: string;
    paragrafos: string[];
  };
  secoes: { id: string; titulo: string; paragrafos: string[] }[];
  faixas: { frase: string; imagemUrl: string }[];
  faq: { pergunta: string; resposta: string }[];
  ctaFinal: { titulo: string; texto: string };
}

function conteudoVazio(): ConteudoPagina {
  return {
    banner: { selo: '', titulo: '', subtitulo: '', imagemUrl: '', imagemAlt: '' },
    intro: { respostaDireta: '', paragrafos: [] },
    secoes: [],
    faixas: [],
    faq: [],
    ctaFinal: { titulo: '', texto: '' },
  };
}

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

// Texto puro: tag HTML em qualquer campo recusa a publicação
// inteira (nada de código dentro do conteúdo).
const PADRAO_HTML = /<\/?[a-zA-Z][^>]*>|<!--/;

type ResultadoTexto = { texto: string } | { erro: string };

// Campo ausente/vazio é válido (= padrão do código). Tipo
// errado, HTML ou acima do limite recusa com mensagem clara.
function validarTexto(
  valor: unknown,
  campo: string,
  limite: number
): ResultadoTexto {
  if (valor === undefined || valor === null) return { texto: '' };
  if (typeof valor !== 'string') {
    return { erro: `O campo "${campo}" precisa ser texto.` };
  }
  const texto = valor.trim();
  if (PADRAO_HTML.test(texto)) {
    return {
      erro: `O campo "${campo}" não aceita HTML. Escreva só o texto, sem tags.`,
    };
  }
  if (texto.length > limite) {
    return {
      erro: `O campo "${campo}" passou de ${limite} caracteres (tem ${texto.length}). Encurte o texto e tente de novo.`,
    };
  }
  return { texto };
}

// Imagem: vazia (= imagem atual do código) ou URL https do
// Cloudinary, que é de onde o upload do painel
// (POST /api/site/upload) devolve a URL.
function validarImagemUrl(valor: unknown, campo: string): ResultadoTexto {
  const base = validarTexto(valor, campo, 1000);
  if ('erro' in base) return base;
  if (!base.texto) return base;
  let url: URL;
  try {
    url = new URL(base.texto);
  } catch {
    return { erro: `O campo "${campo}" precisa ser uma URL válida ou ficar vazio.` };
  }
  if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com') {
    return {
      erro: `O campo "${campo}" só aceita imagem enviada pelo painel (Cloudinary) ou vazio para usar a imagem atual do site.`,
    };
  }
  return base;
}

function validarParagrafos(
  valor: unknown,
  campo: string
): { paragrafos: string[] } | { erro: string } {
  if (valor === undefined || valor === null) return { paragrafos: [] };
  if (!Array.isArray(valor)) {
    return { erro: `O campo "${campo}" precisa ser uma lista de parágrafos.` };
  }
  if (valor.length > LIMITES.paragrafosPorBloco) {
    return {
      erro: `O campo "${campo}" aceita no máximo ${LIMITES.paragrafosPorBloco} parágrafos.`,
    };
  }
  const paragrafos: string[] = [];
  for (let i = 0; i < valor.length; i++) {
    const r = validarTexto(valor[i], `${campo} (parágrafo ${i + 1})`, LIMITES.paragrafo);
    if ('erro' in r) return r;
    paragrafos.push(r.texto);
  }
  return { paragrafos };
}

// Valida e reconstrói o conteúdo só com os campos conhecidos
// (qualquer campo extra do payload, inclusive um eventual
// "seo", é descartado — SEO fica fixo no código). Bloco
// ausente vira bloco vazio (= padrão do código na página).
export function validarConteudoPagina(
  entrada: unknown
): { conteudo: ConteudoPagina } | { erro: string } {
  if (!ehObjeto(entrada)) {
    return { erro: 'Envie o conteúdo da página para publicar.' };
  }
  const conteudo = conteudoVazio();

  // Banner
  const banner = entrada.banner ?? {};
  if (!ehObjeto(banner)) return { erro: 'O bloco "banner" está inválido.' };
  const camposBanner: [keyof ConteudoPagina['banner'], string, number][] = [
    ['selo', 'selo do banner', LIMITES.selo],
    ['titulo', 'título do banner', LIMITES.titulo],
    ['subtitulo', 'subtítulo do banner', LIMITES.subtitulo],
    ['imagemAlt', 'texto alternativo da imagem do banner', LIMITES.imagemAlt],
  ];
  for (const [chave, rotulo, limite] of camposBanner) {
    const r = validarTexto(banner[chave], rotulo, limite);
    if ('erro' in r) return r;
    conteudo.banner[chave] = r.texto;
  }
  const imagemBanner = validarImagemUrl(banner.imagemUrl, 'imagem do banner');
  if ('erro' in imagemBanner) return imagemBanner;
  conteudo.banner.imagemUrl = imagemBanner.texto;

  // Introdução
  const intro = entrada.intro ?? {};
  if (!ehObjeto(intro)) return { erro: 'O bloco "intro" está inválido.' };
  const respostaDireta = validarTexto(
    intro.respostaDireta,
    'resposta direta da introdução',
    LIMITES.respostaDireta
  );
  if ('erro' in respostaDireta) return respostaDireta;
  conteudo.intro.respostaDireta = respostaDireta.texto;
  const paragrafosIntro = validarParagrafos(intro.paragrafos, 'parágrafos da introdução');
  if ('erro' in paragrafosIntro) return paragrafosIntro;
  conteudo.intro.paragrafos = paragrafosIntro.paragrafos;

  // Seções existentes (id fixo definido no código da página;
  // aqui só conferimos o formato e que não repete).
  const secoes = entrada.secoes ?? [];
  if (!Array.isArray(secoes)) return { erro: 'O bloco "secoes" precisa ser uma lista.' };
  if (secoes.length > LIMITES.secoes) {
    return { erro: `A página aceita no máximo ${LIMITES.secoes} seções.` };
  }
  const idsVistos = new Set<string>();
  for (let i = 0; i < secoes.length; i++) {
    const secao = secoes[i];
    if (!ehObjeto(secao)) return { erro: `A seção ${i + 1} está inválida.` };
    const id = typeof secao.id === 'string' ? secao.id.trim() : '';
    if (!/^[a-z0-9-]{1,60}$/.test(id)) {
      return { erro: `A seção ${i + 1} está sem identificação válida.` };
    }
    if (idsVistos.has(id)) {
      return { erro: `A seção "${id}" aparece mais de uma vez.` };
    }
    idsVistos.add(id);
    const titulo = validarTexto(secao.titulo, `título da seção "${id}"`, LIMITES.titulo);
    if ('erro' in titulo) return titulo;
    const paragrafos = validarParagrafos(secao.paragrafos, `parágrafos da seção "${id}"`);
    if ('erro' in paragrafos) return paragrafos;
    conteudo.secoes.push({ id, titulo: titulo.texto, paragrafos: paragrafos.paragrafos });
  }

  // Faixas parallax entre as seções
  const faixas = entrada.faixas ?? [];
  if (!Array.isArray(faixas)) return { erro: 'O bloco "faixas" precisa ser uma lista.' };
  if (faixas.length > LIMITES.faixas) {
    return { erro: `A página aceita no máximo ${LIMITES.faixas} faixas.` };
  }
  for (let i = 0; i < faixas.length; i++) {
    const faixa = faixas[i];
    if (!ehObjeto(faixa)) return { erro: `A faixa ${i + 1} está inválida.` };
    const frase = validarTexto(faixa.frase, `frase da faixa ${i + 1}`, LIMITES.frase);
    if ('erro' in frase) return frase;
    const imagem = validarImagemUrl(faixa.imagemUrl, `imagem da faixa ${i + 1}`);
    if ('erro' in imagem) return imagem;
    conteudo.faixas.push({ frase: frase.texto, imagemUrl: imagem.texto });
  }

  // FAQ (também alimenta o JSON-LD FAQPage da página)
  const faq = entrada.faq ?? [];
  if (!Array.isArray(faq)) return { erro: 'O bloco "faq" precisa ser uma lista.' };
  if (faq.length > LIMITES.faq) {
    return { erro: `O FAQ aceita no máximo ${LIMITES.faq} perguntas.` };
  }
  for (let i = 0; i < faq.length; i++) {
    const item = faq[i];
    if (!ehObjeto(item)) return { erro: `A pergunta ${i + 1} do FAQ está inválida.` };
    const pergunta = validarTexto(item.pergunta, `pergunta ${i + 1} do FAQ`, LIMITES.pergunta);
    if ('erro' in pergunta) return pergunta;
    const resposta = validarTexto(item.resposta, `resposta ${i + 1} do FAQ`, LIMITES.resposta);
    if ('erro' in resposta) return resposta;
    conteudo.faq.push({ pergunta: pergunta.texto, resposta: resposta.texto });
  }

  // Chamada final
  const ctaFinal = entrada.ctaFinal ?? {};
  if (!ehObjeto(ctaFinal)) return { erro: 'O bloco "ctaFinal" está inválido.' };
  const ctaTitulo = validarTexto(ctaFinal.titulo, 'título da chamada final', LIMITES.titulo);
  if ('erro' in ctaTitulo) return ctaTitulo;
  const ctaTexto = validarTexto(ctaFinal.texto, 'texto da chamada final', LIMITES.ctaTexto);
  if ('erro' in ctaTexto) return ctaTexto;
  conteudo.ctaFinal = { titulo: ctaTitulo.texto, texto: ctaTexto.texto };

  return { conteudo };
}

function slugValido(valor: unknown): SlugPagina | null {
  const slug = String(valor || '');
  return (SLUGS_PAGINAS as readonly string[]).includes(slug)
    ? (slug as SlugPagina)
    : null;
}

// GET /api/paginas/:slug — público. Página nunca editada (ou
// restaurada) devolve 200 com conteudo:null e a página usa o
// texto padrão do código; nunca página quebrada.
//
// CORREÇÃO DE CACHE (19/12/2026): antes era 404 limpo. O
// Data Cache do Next (fetch com revalidate: 300) só substitui
// a entrada cacheada numa revalidação bem-sucedida (200):
// publicar (200) aparecia rápido, mas restaurar (404) era
// tratado como revalidação que falhou e a entrada antiga —
// o conteúdo editado — continuava sendo servida por tempo
// indeterminado (>1h observado). Com 200 + conteudo:null a
// revalidação sucede e o padrão entra no cache igual ao
// publicar. Slug inválido continua 404.
export async function obterPaginaPublica(req: Request, res: Response) {
  try {
    const slug = slugValido(req.params.slug);
    if (!slug) {
      return res.status(404).json({ error: 'Página não encontrada.' });
    }
    const snap = await db.collection(COLECAO).doc(slug).get();
    if (!snap.exists) {
      return res
        .status(200)
        .json({ slug, editada: false, versao: null, conteudo: null });
    }
    const dados = snap.data() || {};
    return res.status(200).json({
      slug,
      editada: true,
      versao: Number(dados.versao) || 0,
      conteudo: dados.conteudo || conteudoVazio(),
    });
  } catch (error) {
    console.error('Erro ao ler conteúdo da página:', error);
    return res.status(500).json({ error: 'Erro interno ao ler o conteúdo da página.' });
  }
}

// GET /api/paginas/admin/:slug — admin. Editor do painel: distingue
// "padrão confirmado" (editada:false) de falha de rede (trava
// anti-sobrescrita); nunca 404 para slug válido.
export async function obterPaginaAdmin(req: Request, res: Response) {
  try {
    const slug = slugValido(req.params.slug);
    if (!slug) {
      return res.status(404).json({ error: 'Página não encontrada.' });
    }
    const snap = await db.collection(COLECAO).doc(slug).get();
    if (!snap.exists) {
      return res.status(200).json({ slug, editada: false, versao: null, conteudo: null });
    }
    const dados = snap.data() || {};
    return res.status(200).json({
      slug,
      editada: true,
      versao: Number(dados.versao) || 0,
      atualizadoEm: dados.atualizadoEm || null,
      atualizadoPor: dados.atualizadoPor || null,
      conteudo: dados.conteudo || conteudoVazio(),
    });
  } catch (error) {
    console.error('Erro ao ler página para o painel:', error);
    return res.status(500).json({ error: 'Erro interno ao ler o conteúdo da página.' });
  }
}

// GET /api/paginas — admin. As 7 páginas com status para a
// tabela do painel (padrão/editada, versão, quem/quando).
export async function listarPaginasAdmin(_req: Request, res: Response) {
  try {
    const refs = SLUGS_PAGINAS.map((slug) => db.collection(COLECAO).doc(slug));
    const snaps = await db.getAll(...refs);
    const paginas = snaps.map((snap, i) => {
      const slug = SLUGS_PAGINAS[i];
      if (!snap.exists) {
        return {
          slug,
          status: 'padrao' as const,
          versao: null,
          atualizadoEm: null,
          atualizadoPor: null,
        };
      }
      const dados = snap.data() || {};
      return {
        slug,
        status: 'editada' as const,
        versao: Number(dados.versao) || 0,
        atualizadoEm: dados.atualizadoEm || null,
        atualizadoPor: dados.atualizadoPor || null,
      };
    });
    return res.status(200).json({ paginas });
  } catch (error) {
    console.error('Erro ao listar páginas editáveis:', error);
    return res.status(500).json({ error: 'Erro interno ao listar as páginas.' });
  }
}

// PUT /api/paginas/:slug — admin. Publica direto (decisão do
// Fabiano), só esta página: valida, versão+1, cópia no
// histórico e auditoria. Transação para duas publicações ao
// mesmo tempo não gerarem a mesma versão.
export async function publicarPagina(req: Request, res: Response) {
  try {
    const slug = slugValido(req.params.slug);
    if (!slug) {
      return res.status(404).json({ error: 'Página não encontrada.' });
    }
    // O painel pode mandar o conteúdo direto ou dentro de
    // { conteudo: ... }; os dois formatos são aceitos.
    const entrada = ehObjeto(req.body) && 'conteudo' in req.body
      ? (req.body as Record<string, unknown>).conteudo
      : req.body;
    const resultado = validarConteudoPagina(entrada);
    if ('erro' in resultado) {
      return res.status(400).json({ error: resultado.erro });
    }

    const atualizadoEm = new Date().toISOString();
    const atualizadoPor = req.usuario?.email || null;
    const ref = db.collection(COLECAO).doc(slug);

    const versao = await db.runTransaction(async (tx) => {
      const atual = await tx.get(ref);
      const novaVersao = (atual.exists ? Number(atual.data()?.versao) || 0 : 0) + 1;
      const documento = {
        slug,
        versao: novaVersao,
        atualizadoEm,
        atualizadoPor,
        conteudo: resultado.conteudo,
      };
      tx.set(ref, documento);
      // Cópia da versão publicada para voltar atrás. ID com
      // zeros à esquerda para listar em ordem.
      tx.set(
        ref.collection('historico').doc(`v${String(novaVersao).padStart(6, '0')}`),
        documento
      );
      return novaVersao;
    });

    await registrarAuditoria(
      'PAGINA_EDITADA',
      `Página "${slug}" publicada (versão ${versao})`,
      `Slug: ${slug} · Versão: ${versao}`,
      req.usuario
    );

    return res.status(200).json({
      slug,
      versao,
      atualizadoEm,
      atualizadoPor,
      conteudo: resultado.conteudo,
    });
  } catch (error) {
    console.error('Erro ao publicar página:', error);
    return res.status(500).json({ error: 'Erro interno ao publicar a página.' });
  }
}

// DELETE /api/paginas/:slug — admin. Restaura o padrão do
// código apagando o documento. A subcoleção `historico` NÃO é
// apagada junto (apagar o documento não apaga subcoleções no
// Firestore), então dá para recuperar uma versão antiga.
// Página já no padrão: responde sucesso sem auditar de novo.
export async function restaurarPagina(req: Request, res: Response) {
  try {
    const slug = slugValido(req.params.slug);
    if (!slug) {
      return res.status(404).json({ error: 'Página não encontrada.' });
    }
    const ref = db.collection(COLECAO).doc(slug);
    const snap = await ref.get();
    if (!snap.exists) {
      return res.status(200).json({ slug, status: 'padrao', jaEstavaPadrao: true });
    }
    const versaoApagada = Number(snap.data()?.versao) || 0;
    await ref.delete();

    await registrarAuditoria(
      'PAGINA_RESTAURADA',
      `Página "${slug}" restaurada ao padrão do site`,
      `Slug: ${slug} · Versão apagada: ${versaoApagada} (histórico mantido)`,
      req.usuario
    );

    return res.status(200).json({ slug, status: 'padrao', jaEstavaPadrao: false });
  } catch (error) {
    console.error('Erro ao restaurar página:', error);
    return res.status(500).json({ error: 'Erro interno ao restaurar a página.' });
  }
}
