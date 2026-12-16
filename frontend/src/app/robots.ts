import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = 'https://www.arkeucalipto.com.br';

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // /acompanhar fica fora daqui de propósito: ele tem noindex e o
        // Google precisa conseguir ler a página para respeitar o noindex.
        disallow: ['/api/', '/dashboard', '/dashboard/', '/carrinho', '/checkout'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}