// ============================================================
// 🔍 SEO — dados compartilhados (só leitura, sem segredos)
// ============================================================
// Funções de SERVIDOR para metadados e JSON-LD (sitemap, layouts
// de produto e FAQ). Tudo aqui é dado público da vitrine e da
// empresa: preços, produtos, endereço e telefone comerciais.
// Nenhum token, chave ou senha — nunca colocar segredo aqui.
//
// Uso: importar de layouts (Server Components) e do sitemap.ts.
// NÃO importar de componentes 'use client'.

import { cache } from 'react';
import { formatarCentavos } from './precos';
// 🏷️ G3 (Pacote Admin 10): preço efetivo (promoção vigente ou
// normal) para metadados/JSON-LD mostrarem o mesmo valor da
// vitrine e do checkout.
import { infoPrecoProduto } from './promocao';
// 🟢 SSR (A5): mapeamento de categoria e tipo da vitrine vivem
// no módulo puro ./produtos-padrao (importável do servidor e do
// cliente). O tipo é só tipo — não cria ciclo em tempo de execução.
import type { EtiquetaPromocao, ProdutoVitrine } from './produtos-padrao';
import { mapearCategoria, mapearEtiqueta } from './produtos-padrao';

export const SITE_URL = 'https://www.arkeucalipto.com.br';
export const OG_IMAGE = '/images/og-ark-eucalipto.jpg';
export const OG_IMAGE_ALT =
  'Ark Eucalipto — Mourões de eucalipto in natura e tratado em Vitória da Conquista (BA)';

export const EMPRESA = {
  nome: 'Ark Eucalipto',
  telefone: '+55-77-99806-0448',
  telefoneExibicao: '(77) 99806-0448',
  email: 'contato@arkeucalipto.com.br',
  rua: 'Rua B, quadra A, lote 06 — Ibirapuera',
  cidade: 'Vitória da Conquista',
  estado: 'BA',
  cep: '45075-375',
  // Link "Ver no Google Maps" (busca pelo endereço; sem place_id fixo)
  mapsUrl:
    'https://www.google.com/maps/search/?api=1&query=Ark+Eucalipto+Rua+B+Ibirapuera+Vit%C3%B3ria+da+Conquista+BA',
  // Sem latitude/longitude: as coordenadas antigas eram do escritório
  // (Av. Guanambi, 3583). Adicionar o geo do pátio quando ele estiver
  // marcado no Google Maps.
};

export interface ProdutoSeo {
  id: string;
  titulo: string;
  // 🟢 SSR (A5): categoria no vocabulário da vitrine, para as
  // páginas servidoras montarem os cards sem um segundo mapeamento.
  categoria: ProdutoVitrine['categoria'];
  descricao: string;
  imagemUrl: string;
  precoTexto: string; // preço normal cru, ex.: "7,00"
  // Preço que vale agora (promocional vigente ou normal).
  precoCentavos: number | null;
  precoFormatado: string | null; // ex.: "R$ 7,00"
  // 🏷️ G3: campos da promoção, para a vitrine montar o "de/por".
  precoOriginalCentavos: number | null;
  emPromocao: boolean;
  precoPromocional: string;
  promocaoInicio: string;
  promocaoFim: string;
  visivel: boolean;
  etiqueta?: EtiquetaPromocao;
}

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'https://ark-eucalipto-backend.onrender.com';

function normalizarProduto(p: any): ProdutoSeo {
  const info = infoPrecoProduto(p || {});
  return {
    id: String(p?.id || ''),
    titulo: String(p?.nome || p?.titulo || 'Produto Ark Eucalipto'),
    categoria: mapearCategoria(p?.categoria),
    etiqueta: mapearEtiqueta(p?.etiqueta),
    descricao: String(p?.descricao || ''),
    imagemUrl: String(p?.imagemUrl || ''),
    precoTexto: String(p?.preco || ''),
    precoCentavos: info.efetivoCentavos,
    precoFormatado: info.efetivoCentavos === null ? null : formatarCentavos(info.efetivoCentavos),
    precoOriginalCentavos: info.originalCentavos,
    emPromocao: info.emPromocao,
    precoPromocional: String(p?.precoPromocional || ''),
    promocaoInicio: String(p?.promocaoInicio || ''),
    promocaoFim: String(p?.promocaoFim || ''),
    visivel: p?.visivel !== false,
  };
}

// 🟢 SSR (A5): converte o produto do servidor para o formato que
// os componentes clientes já usam hoje (mesmos campos, mesma ordem
// de exibição). O preço vai como texto cru ("7,00") — a formatação
// "R$ 7,00" continua sendo feita no cliente, como antes.
export function paraProdutoVitrine(p: ProdutoSeo): ProdutoVitrine {
  return {
    id: p.id,
    titulo: p.titulo,
    categoria: p.categoria,
    descricao: p.descricao,
    imagemUrl: p.imagemUrl,
    preco: p.precoTexto,
    etiqueta: p.etiqueta,
    precoPromocional: p.precoPromocional,
    promocaoInicio: p.promocaoInicio,
    promocaoFim: p.promocaoFim,
  };
}

async function buscarConfig(): Promise<any | null> {
  try {
    const res = await fetch(`${API_URL}/api/site/config`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// 🟢 SSR (A5): expõe a config crua do servidor para as páginas
// servidoras que precisam de campos fora da vitrine (ex.:
// /rodovias usa `whatsapp` e a lista completa de produtos para
// filtrar a categoria 'infraestrutura'). Mesmo cache de 1h e
// timeout de 5s de buscarProdutosVitrine — null quando o backend
// não responde, e quem chama usa o fallback.
export const buscarConfigSite = cache(async (): Promise<any | null> => {
  return buscarConfig();
});

// Lista da vitrine no servidor (só visíveis). Com cache de 1h e
// timeout de 5s: se o backend (Render) estiver adormecido, quem
// chama recebe [] e usa o fallback — nunca trava a página.
export const buscarProdutosVitrine = cache(async (): Promise<ProdutoSeo[]> => {
  const config = await buscarConfig();
  const lista = (config?.produtosVitrine || []).filter((p: any) => p?.visivel !== false);
  return lista.map(normalizarProduto).filter((p) => p.id);
});

export const buscarProdutoPorId = cache(
  async (id: string): Promise<ProdutoSeo | null> => {
    const lista = await buscarProdutosVitrine();
    return lista.find((p) => p.id === id) || null;
  }
);

// IDs da vitrine confirmados no servidor em 07/12/2026 — fallback
// quando o backend não responde, para sitemap e metadados nunca
// ficarem vazios. Atualizar se um produto for criado ou removido.
export const IDS_PRODUTOS_CONHECIDOS = [
  'prod_1796525583031', // Mourão In Natura BT 6-8 2,20m — R$ 7,00
  'prod_1796525553699', // Mourão In Natura BT 8-10 2,20m — R$ 9,00
  'prod_1796525523985', // Mourão In Natura BT 10-12 2,20m — R$ 12,00
  'p1', // Escora In Natura BT 8-10 3m — R$ 12,50
  'p2', // Mourão Autoclavado BT 10-12 2,20m — R$ 35,00
  'p3', // Poste Duplo B Rural — R$ 150,00
];

// Preço numérico para o JSON-LD (schema.org exige número, ex.: 7.00)
export function precoParaJsonLd(centavos: number | null): string | null {
  if (centavos === null) return null;
  return (centavos / 100).toFixed(2);
}

// ------------------------------------------------------------
// JSON-LD LocalBusiness — empresa + pátio (endereço, telefone,
// horários e área atendida). Horários e coordenadas conferidos
// no Perfil da Empresa no Google (07/12/2026).
// ------------------------------------------------------------
export function jsonLdLocalBusiness() {
  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: EMPRESA.nome,
    description:
      'Mourões de eucalipto in natura e tratado, escoras e postes para cercas, currais, galpões e construção civil. Retirada no pátio em Vitória da Conquista (BA) ou entrega para todo o Brasil.',
    url: SITE_URL,
    telephone: EMPRESA.telefone,
    email: EMPRESA.email,
    address: {
      '@type': 'PostalAddress',
      streetAddress: EMPRESA.rua,
      addressLocality: EMPRESA.cidade,
      addressRegion: EMPRESA.estado,
      postalCode: EMPRESA.cep,
      addressCountry: 'BR',
    },
    // Sem bloco geo: as coordenadas antigas eram do escritório
    // (Av. Guanambi, 3583). Adicionar quando o pátio estiver marcado
    // no Google Maps.
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        opens: '08:00',
        closes: '18:00',
      },
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: 'Saturday',
        opens: '08:00',
        closes: '12:00',
      },
    ],
    areaServed: {
      '@type': 'AdministrativeArea',
      name: 'Brasil',
    },
    priceRange: 'R$ 7 - R$ 150',
    sameAs: [
      'https://www.instagram.com/arkeucalipto',
      'https://www.facebook.com/arkeucalipto',
    ],
  };
}

// ------------------------------------------------------------
// JSON-LD Product + Offer — preço e disponibilidade do produto.
// Sem preço no servidor ("Sob Consulta"), emite só o Product.
// ------------------------------------------------------------
export function jsonLdProduto(p: ProdutoSeo) {
  const preco = precoParaJsonLd(p.precoCentavos);
  const produto: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.titulo,
    description:
      p.descricao ||
      `${p.titulo} — Ark Eucalipto, Vitória da Conquista (BA). Retirada no pátio ou entrega para todo o Brasil.`,
    brand: { '@type': 'Brand', name: 'Ark Eucalipto' },
  };
  if (p.imagemUrl && p.imagemUrl.startsWith('http')) {
    produto.image = p.imagemUrl;
  }
  if (preco !== null) {
    produto.offers = {
      '@type': 'Offer',
      url: `${SITE_URL}/produtos/${p.id}`,
      priceCurrency: 'BRL',
      price: preco,
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
    };
  }
  return produto;
}

// ------------------------------------------------------------
// JSON-LD FAQPage — as 4 perguntas exibidas na página /faq
// (texto idêntico ao da página; se mudar a página, mudar aqui).
// ------------------------------------------------------------
export const FAQ_ITENS = [
  {
    pergunta: 'Qual a durabilidade média do eucalipto tratado em autoclave?',
    resposta:
      'O tratamento em autoclave (vácuo-pressão) com composto CCA protege a madeira contra fungos, cupins e brocas, e é a opção indicada para uso permanente em contato com o solo. A durabilidade na prática depende da aplicação e das condições do local — fale com a gente no WhatsApp (77) 99806-0448 para avaliar o seu caso.',
  },
  {
    pergunta: 'Vocês trabalham com entrega direta no pátio ou na obra?',
    resposta:
      'Sim. A retirada é gratuita no pátio em Vitória da Conquista (BA), em qualquer quantidade. Para entrega, combine o frete no WhatsApp (77) 99806-0448 antes de comprar: entregamos para todo o Brasil a partir de uma carga de caminhão truck, e a descarga é por conta do comprador.',
  },
  {
    pergunta: 'Qual a diferença entre a madeira In Natura e a Tratada?',
    resposta:
      'A madeira in natura é o eucalipto bruto, sem tratamento químico, indicada para usos temporários e rápidos na construção civil, como escoramentos de laje. A madeira tratada passa pelo tratamento industrial em autoclave com CCA, que protege contra fungos, cupins e brocas, e é a indicada para estruturas permanentes, como mourões de cerca, postes e fundações.',
  },
  {
    pergunta: 'Como funcionam as formas de pagamento?',
    resposta:
      'No site, o pagamento é por Pix, gerado no fechamento do pedido. No pátio, aceitamos Pix, cartão de crédito e cartão de débito. Se for entrega, combine o frete no WhatsApp (77) 99806-0448 antes de comprar: o código de frete entra no checkout e o Pix já sai com produtos + frete.',
  },
];

export function jsonLdFaq() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITENS.map((item) => ({
      '@type': 'Question',
      name: item.pergunta,
      acceptedAnswer: { '@type': 'Answer', text: item.resposta },
    })),
  };
}

// Serializa JSON-LD com segurança para dentro de <script>
// (escapa "<" para o JSON não conseguir fechar a tag).
export function serializarJsonLd(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}
