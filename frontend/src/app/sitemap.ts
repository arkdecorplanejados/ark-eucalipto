import { MetadataRoute } from 'next';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // 🟢 Ajustado para bater exatamente com o domínio principal na Vercel (com www)
  const baseUrl = 'https://www.arkeucalipto.com.br'; 

  return [
    {
      url: `${baseUrl}`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1.0, 
    },
    {
      url: `${baseUrl}/produtos`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.9, 
    },
    {
      url: `${baseUrl}/diferenciais`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.8, 
    },
    {
      url: `${baseUrl}/rodovias`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.8, 
    },
    {
      url: `${baseUrl}/sobre`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.7, 
    },
    {
      url: `${baseUrl}/contato`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.7, 
    },
    {
      url: `${baseUrl}/politica-de-privacidade`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.5, 
    },
    // 🟢 ETAPA 4: Política de devolução (exigida para a loja do Instagram)
    {
      url: `${baseUrl}/politica-de-devolucao`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.5, 
    },
  ];
}
