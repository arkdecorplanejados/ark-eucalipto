import { MetadataRoute } from 'next';
import {
  IDS_PRODUTOS_CONHECIDOS,
  SITE_URL,
  buscarProdutosVitrine,
} from '@/lib/seo';

// 🟢 SEO (A3/A4/A8): sitemap corrigido.
// - /sobre REMOVIDO: a página não existe (404) e desperdiçava
//   rastreamento do Google.
// - /faq e as 6 páginas de produto INCLUÍDAS.
// - lastModified com a data REAL da última alteração de cada
//   página (último commit no GitHub, conferido em 07/12/2026).
//   NUNCA usar new Date() aqui: o Google passa a ignorar o
//   lastmod quando ele muda a cada acesso. Ao alterar o conteúdo
//   de uma página, atualizar a data dela abaixo.
// - Produtos: data da última atualização conhecida da vitrine
//   (preços confirmados em 06/12/2026); atualizar quando a
//   vitrine mudar.
// 🟢 Google+IA (16/12/2026): 3 páginas de intenção de compra
// incluídas (in natura x tratado, quantos mourões/100 m e
// página local de Vitória da Conquista).
const ULTIMA_ALTERACAO: Record<string, string> = {
  '/': '2026-12-06',
  '/produtos': '2026-12-06',
  '/diferenciais': '2026-12-06',
  '/rodovias': '2026-12-06',
  '/contato': '2026-06-30',
  '/faq': '2026-12-06',
  '/guia-de-bitolas': '2026-12-15',
  '/mourao-in-natura-ou-tratado': '2026-12-16',
  '/quantos-mouroes-para-100-metros-de-cerca': '2026-12-16',
  '/mourao-de-eucalipto-em-vitoria-da-conquista': '2026-12-16',
  '/escora-de-eucalipto-para-laje': '2026-12-18',
  '/mourao-para-cercamento-de-rodovias-e-obras': '2026-12-18',
  '/mourao-para-cerca-de-gado': '2026-12-18',
  '/politica-de-privacidade': '2026-07-06',
  '/politica-de-devolucao': '2026-12-06',
};
const ULTIMA_ALTERACAO_PRODUTOS = '2026-12-06';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // 🟢 Ajustado para bater exatamente com o domínio principal na Vercel (com www)
  const baseUrl = SITE_URL;

  // URLs dos produtos: de preferência as do servidor (se um produto
  // novo entrar na vitrine, ele aparece no sitemap sozinho). Se o
  // backend não responder em 5s (Render adormecido), usa os 6 IDs
  // conhecidos — o sitemap nunca sai vazio.
  let idsProdutos = IDS_PRODUTOS_CONHECIDOS;
  try {
    const produtos = await buscarProdutosVitrine();
    if (produtos.length > 0) {
      idsProdutos = produtos.map((p) => p.id);
    }
  } catch {
    // mantém os IDs conhecidos
  }

  const paginas: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}`,
      lastModified: ULTIMA_ALTERACAO['/'],
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: `${baseUrl}/produtos`,
      lastModified: ULTIMA_ALTERACAO['/produtos'],
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    ...idsProdutos.map((id) => ({
      url: `${baseUrl}/produtos/${id}`,
      lastModified: ULTIMA_ALTERACAO_PRODUTOS,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    {
      url: `${baseUrl}/diferenciais`,
      lastModified: ULTIMA_ALTERACAO['/diferenciais'],
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/rodovias`,
      lastModified: ULTIMA_ALTERACAO['/rodovias'],
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/faq`,
      lastModified: ULTIMA_ALTERACAO['/faq'],
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/guia-de-bitolas`,
      lastModified: ULTIMA_ALTERACAO['/guia-de-bitolas'],
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/mourao-in-natura-ou-tratado`,
      lastModified: ULTIMA_ALTERACAO['/mourao-in-natura-ou-tratado'],
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/quantos-mouroes-para-100-metros-de-cerca`,
      lastModified: ULTIMA_ALTERACAO['/quantos-mouroes-para-100-metros-de-cerca'],
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/mourao-de-eucalipto-em-vitoria-da-conquista`,
      lastModified: ULTIMA_ALTERACAO['/mourao-de-eucalipto-em-vitoria-da-conquista'],
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/escora-de-eucalipto-para-laje`,
      lastModified: ULTIMA_ALTERACAO['/escora-de-eucalipto-para-laje'],
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/mourao-para-cercamento-de-rodovias-e-obras`,
      lastModified: ULTIMA_ALTERACAO['/mourao-para-cercamento-de-rodovias-e-obras'],
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/mourao-para-cerca-de-gado`,
      lastModified: ULTIMA_ALTERACAO['/mourao-para-cerca-de-gado'],
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/contato`,
      lastModified: ULTIMA_ALTERACAO['/contato'],
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/politica-de-privacidade`,
      lastModified: ULTIMA_ALTERACAO['/politica-de-privacidade'],
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    // 🟢 ETAPA 4: Política de devolução (exigida para a loja do Instagram)
    {
      url: `${baseUrl}/politica-de-devolucao`,
      lastModified: ULTIMA_ALTERACAO['/politica-de-devolucao'],
      changeFrequency: 'monthly',
      priority: 0.5,
    },
  ];

  return paginas;
}
