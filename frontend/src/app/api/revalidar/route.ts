// ============================================================
// 🔄 Revalidação imediata das páginas editáveis (19/12/2026)
// ------------------------------------------------------------
// Publicar/restaurar no painel grava no backend (Render), mas
// quem serve a página pública é o Next (Vercel), com o fetch
// do conteúdo em Data Cache (revalidate: 300 + tag por
// página, em lib/paginasConteudo.ts). Sem esta rota, a
// mudança só aparece na próxima revalidação (~5 min, e só
// quando alguém visita a página).
//
// O painel chama esta rota logo após o PUT/DELETE dar certo;
// ela invalida a tag do conteúdo e o caminho da página, e a
// próxima visita já lê o estado novo do backend — publicar e
// restaurar refletem em instantes, igual.
//
// Segurança: só invalida com o token do painel válido. O
// token é conferido no backend (GET /api/paginas/admin/:slug,
// rota autenticarAdmin) — esta rota não guarda segredo novo
// nem confia só no corpo da requisição. Slug fora das 7
// páginas editáveis é recusado sem tocar no cache.
// ============================================================

import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'https://ark-eucalipto-backend.onrender.com';

// Mesmas 7 rotas editáveis do backend (SLUGS_PAGINAS).
const SLUGS_PAGINAS = [
  'guia-de-bitolas',
  'mourao-in-natura-ou-tratado',
  'quantos-mouroes-para-100-metros-de-cerca',
  'mourao-de-eucalipto-em-vitoria-da-conquista',
  'escora-de-eucalipto-para-laje',
  'mourao-para-cercamento-de-rodovias-e-obras',
  'mourao-para-cerca-de-gado',
] as const;

export async function POST(request: Request) {
  try {
    const corpo: unknown = await request.json().catch(() => null);
    const slug =
      corpo && typeof corpo === 'object' && 'slug' in corpo
        ? String((corpo as { slug?: unknown }).slug || '')
        : '';
    if (!(SLUGS_PAGINAS as readonly string[]).includes(slug)) {
      return NextResponse.json({ error: 'Página não encontrada.' }, { status: 404 });
    }

    const autorizacao = request.headers.get('authorization') || '';
    if (!autorizacao.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
    }

    // Confere o token no backend: só admin logado revalida.
    const conferencia = await fetch(`${API_URL}/api/paginas/admin/${slug}`, {
      headers: { Authorization: autorizacao },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });
    if (!conferencia.ok) {
      return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
    }

    revalidateTag(`pagina-conteudo-${slug}`);
    revalidatePath(`/${slug}`);
    return NextResponse.json({ slug, revalidado: true });
  } catch {
    return NextResponse.json(
      { error: 'Erro ao revalidar a página.' },
      { status: 500 }
    );
  }
}
