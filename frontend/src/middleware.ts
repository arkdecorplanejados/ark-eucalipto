import { NextRequest, NextResponse } from 'next/server';

/**
 * Separação por host — admin.arkeucalipto.com.br (plano
 * admin-subdominio, etapa 1; aprovado por Fabiano em 01/01/2027).
 *
 * - Host admin: só login, painel e APIs próprias do Next.
 *   Qualquer rota pública redireciona para a loja no www.
 *   Sem PWA da loja (manifesto/sw respondem 404) e com
 *   X-Robots-Tag noindex em tudo.
 * - Host público (www/apex): loja normal. O redirect de
 *   /login e /dashboard para o subdomínio só liga quando a
 *   variável ADMIN_SUBDOMINIO_ATIVO=1 existir na Vercel —
 *   isso só acontece na etapa 4, depois do login provado no
 *   admin. Até lá, publicar este código não muda nada para
 *   ninguém (o DNS do admin ainda nem existe).
 * - Localhost e preview da Vercel: sem interceptação, para
 *   manutenção e diagnóstico continuarem funcionando.
 */

const HOST_ADMIN = 'admin.arkeucalipto.com.br';
const ORIGEM_ADMIN = `https://${HOST_ADMIN}`;
const ORIGEM_PUBLICA = 'https://www.arkeucalipto.com.br';
const HOSTS_PUBLICOS = new Set(['www.arkeucalipto.com.br', 'arkeucalipto.com.br']);

function hostDaRequisicao(req: NextRequest): string {
  const bruto =
    req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  return bruto.split(',')[0].trim().toLowerCase().split(':')[0];
}

function ehRotaAdmin(pathname: string): boolean {
  return (
    pathname === '/login' ||
    pathname === '/dashboard' ||
    pathname.startsWith('/dashboard/')
  );
}

function comNoindex(resposta: NextResponse): NextResponse {
  resposta.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return resposta;
}

export function middleware(req: NextRequest) {
  const host = hostDaRequisicao(req);
  const { pathname, search } = req.nextUrl;

  if (host === HOST_ADMIN) {
    // PWA é só da loja: no admin não há manifesto nem service worker.
    if (pathname === '/manifest.webmanifest' || pathname === '/sw.js') {
      return comNoindex(new NextResponse('Not found', { status: 404 }));
    }
    if (pathname === '/robots.txt') {
      return comNoindex(
        new NextResponse('User-agent: *\nDisallow: /\n', {
          headers: { 'Content-Type': 'text/plain' },
        }),
      );
    }
    // Raiz do admin: painel (o layout do dashboard manda para
    // /login quando não há sessão).
    if (pathname === '/') {
      return comNoindex(
        NextResponse.redirect(new URL('/dashboard', ORIGEM_ADMIN), 308),
      );
    }
    if (ehRotaAdmin(pathname) || pathname.startsWith('/api/')) {
      return comNoindex(NextResponse.next());
    }
    // Rota pública digitada no admin: vai para a loja equivalente.
    return NextResponse.redirect(
      new URL(`${pathname}${search}`, ORIGEM_PUBLICA),
      308,
    );
  }

  if (HOSTS_PUBLICOS.has(host)) {
    // Etapa 4: só fecha o painel no domínio público depois do
    // login provado no subdomínio (flag na Vercel + redeploy).
    if (
      process.env.ADMIN_SUBDOMINIO_ATIVO === '1' &&
      ehRotaAdmin(pathname)
    ) {
      return NextResponse.redirect(
        new URL(`${pathname}${search}`, ORIGEM_ADMIN),
        308,
      );
    }
    return NextResponse.next();
  }

  // Localhost, preview e qualquer outro host: comportamento atual.
  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|images/|icons/).*)',
  ],
};
