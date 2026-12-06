// ============================================================
// 🔒 ETAPA 3 SEGURANÇA (B1): cabeçalhos de segurança do site
// ============================================================
// O site não tinha nenhum cabeçalho de segurança (a auditoria
// comprovou ao vivo: sem Content-Security-Policy, sem
// X-Frame-Options, sem X-Content-Type-Options e sem
// Referrer-Policy). O principal risco era o clickjacking: o
// site podia ser embutido dentro de outro site.
//
// O QUE CADA CABEÇALHO FAZ
// - Content-Security-Policy: diz ao navegador de onde cada tipo
//   de recurso pode vir (scripts, imagens, conexões).
// - X-Frame-Options: SAMEORIGIN + frame-ancestors 'self': só o
//   próprio site pode embutir as páginas em iframe.
// - X-Content-Type-Options: nosniff — o navegador não tenta
//   "adivinhar" o tipo de um arquivo.
// - Referrer-Policy: limita o que o navegador conta ao outro
//   site quando o visitante clica num link de saída.
//
// POR QUE HÁ 'unsafe-inline' NA CSP (LEIA ANTES DE ENDURECER)
// A CSP ideal não permitiria scripts nem estilos inline. Mas
// este site usa Next.js App Router, que entrega os dados da
// página ao navegador através de scripts inline gerados pelo
// próprio Next.js, e o código usa atributos de estilo inline
// (style="...") em vários componentes. Sem 'unsafe-inline' o
// site quebraria: as páginas carregariam o HTML, mas a
// navegação e os componentes interativos (carrinho, checkout,
// painel) deixariam de funcionar. O passo seguinte, para tirar
// o 'unsafe-inline', é gerar um nonce por requisição com um
// middleware do Next.js (a forma documentada pelo Next.js) —
// fora do escopo desta etapa, registrado no README.
// Mesmo com 'unsafe-inline', a CSP continua valendo para o
// resto: object-src 'none', base-uri 'self', frame-ancestors
// 'self' e as listas de domínios abaixo.
//
// DOMÍNIOS LIBERADOS (só os que o site realmente usa)
// - Imagens: o próprio site, Cloudinary (fotos dos produtos)
//   e Unsplash (fotos de apoio dos slides e do parallax).
// - Conexões (fetch): o próprio site, o backend no Render e
//   ipapi.co (a página de contato consulta a localização
//   aproximada do visitante). O localhost:3001 é só para o
//   desenvolvimento local; em produção ele não é usado.
// - Fontes: só o próprio site (o site usa fontes do sistema).
// - Não há scripts de terceiros: o Pix do Mercado Pago é por
//   QR code e código copia e cola, sem script do Mercado Pago
//   no navegador; Facebook/Instagram/WhatsApp são só links.
//
// Os popups de impressão da calculadora e da aba de leads usam
// um <script> inline dentro do documento gerado — com
// 'unsafe-inline' eles continuam imprimindo sozinhos.

const csp = [
  "default-src 'self'",
  // 'unsafe-inline' é exigido pelo App Router (scripts inline de
  // dados da página) — ver o comentário acima.
  "script-src 'self' 'unsafe-inline'",
  // 'unsafe-inline' cobre os atributos style="..." do site.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://res.cloudinary.com https://images.unsplash.com",
  "connect-src 'self' https://ark-eucalipto-backend.onrender.com https://ipapi.co http://localhost:3001",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Content-Security-Policy', value: csp },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
