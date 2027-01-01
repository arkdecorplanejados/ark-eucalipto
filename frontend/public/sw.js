/* Ark Eucalipto — service worker (etapa 1 PWA)
   Regras de segurança:
   - NUNCA cacheia API (backend Render ou /api), painel, login, checkout,
     carrinho, acompanhar/pedido nem qualquer requisição que não seja GET.
   - Páginas públicas: rede primeiro; cache só como reserva offline.
   - Arquivos estáticos versionados do Next e imagens: cache primeiro. */
const VERSAO = 'ark-pwa-v1';
const CACHE_PAGINAS = `${VERSAO}-paginas`;
const CACHE_ESTATICO = `${VERSAO}-estatico`;
const PRE_CACHE = ['/offline.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];
const ROTAS_PROIBIDAS = ['/dashboard', '/login', '/checkout', '/carrinho', '/acompanhar', '/pedido', '/api', '/orcamento', '/descadastrar'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_ESTATICO).then((cache) => cache.addAll(PRE_CACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((chaves) => Promise.all(chaves.filter((c) => !c.startsWith(VERSAO)).map((c) => caches.delete(c))))
      .then(() => self.clients.claim())
  );
});

function rotaProibida(pathname) {
  return ROTAS_PROIBIDAS.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Só mesma origem: API do backend (Render) e terceiros nunca entram no cache.
  if (url.origin !== self.location.origin) return;
  if (rotaProibida(url.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((resposta) => {
          if (resposta.ok) {
            const copia = resposta.clone();
            caches.open(CACHE_PAGINAS).then((cache) => cache.put(request, copia));
          }
          return resposta;
        })
        .catch(async () => (await caches.match(request)) || caches.match('/offline.html'))
    );
    return;
  }

  const estatico =
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/images/') ||
    /\.(?:png|jpe?g|webp|svg|ico|woff2?)$/.test(url.pathname);
  if (estatico) {
    event.respondWith(
      caches.match(request).then(
        (emCache) =>
          emCache ||
          fetch(request).then((resposta) => {
            if (resposta.ok) {
              const copia = resposta.clone();
              caches.open(CACHE_ESTATICO).then((cache) => cache.put(request, copia));
            }
            return resposta;
          })
      )
    );
  }
});
