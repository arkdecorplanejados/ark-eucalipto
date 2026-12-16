// ============================================================
// 🛒 Vitrine — dados padrão e tipos compartilhados (só leitura)
// ============================================================
// Módulo PURO (sem fetch, sem 'react', sem segredos): pode ser
// importado tanto de Server Components (páginas e @/lib/seo)
// quanto de componentes 'use client'. É a única fonte dos 3
// produtos padrão e do mapeamento de categoria — antes, os dois
// existiam duplicados em /produtos e em /produtos/[id].
//
// 🟢 SSR (A5): as páginas servidoras usam estes mesmos dados
// como fallback quando o backend não responde, para o HTML
// inicial nunca sair vazio.

export interface ProdutoVitrine {
  id: string;
  titulo: string;
  categoria: 'INNATURA' | 'TRATADO' | 'RURAL' | 'LENHA';
  descricao: string;
  imagemUrl: string;
  // Preço normal como texto do servidor ("35,00" / "Sob Consulta").
  preco: string;
  etiqueta?: EtiquetaPromocao;
  // 🏷️ G3 (Pacote Admin 10): promoção com prazo. O preço que
  // vale é calculado por @/lib/promocao (infoPrecoProduto) —
  // promocional só dentro do período e menor que o normal.
  precoPromocional?: string;
  promocaoInicio?: string; // "AAAA-MM-DD" ou ''
  promocaoFim?: string; // "AAAA-MM-DD" ou ''
}

// Mesmos padrões das páginas, para o caso de não haver nada no
// servidor nem no navegador. As fotos estão em
// frontend/public/images/produtos/
export const DADOS_INICIAIS: ProdutoVitrine[] = [
  { id: 'p1', titulo: 'Escora de Eucalipto In Natura 3m', categoria: 'INNATURA', descricao: 'Material selecionado de alta resistência, ideal para escoramento de lajes e estruturas de concreto na construção civil.', imagemUrl: '/images/produtos/escora-in-natura.jpg', preco: 'R$ 12,50' },
  { id: 'p2', titulo: 'Mourão de Eucalipto Autoclavado 2,20m', categoria: 'TRATADO', descricao: 'Madeira tratada in autoclave com CCA, garantindo imunidade contra cupins, brocas e apodrecimento por umidade.', imagemUrl: '/images/produtos/mourao-autoclavado.jpg', preco: 'R$ 35,00' },
  { id: 'p3', titulo: 'Poste de Eucalipto Duplo B Rural', categoria: 'RURAL', descricao: 'Postes robustos para eletrificação rural, estruturação de galpões e cercamentos de grande porte.', imagemUrl: '/images/produtos/poste-duplo-b-rural.jpg', preco: 'R$ 150,00' },
];

// Converte a categoria que vem do servidor (minúscula) para a da vitrine
export const mapearCategoria = (cat: string): ProdutoVitrine['categoria'] => {
  const c = (cat || '').toLowerCase();
  if (c === 'tratado') return 'TRATADO';
  if (c === 'rural') return 'RURAL';
  if (c === 'lenha') return 'LENHA';
  return 'INNATURA';
};

export type EtiquetaPromocao = 'promocao' | 'baixou-preco';
export function mapearEtiqueta(v: unknown): EtiquetaPromocao | undefined {

  if (v === 'promocao' || v === 'baixou-preco') return v;
return undefined;}
// Rótulo legível da categoria para os selos (a categoria crua
// 'INNATURA' aparecia sem espaço no selo do produto).
export const rotuloCategoria = (cat: ProdutoVitrine['categoria']): string =>
  ({ INNATURA: 'In Natura', TRATADO: 'Tratado Autoclave', RURAL: 'Rural', LENHA: 'Lenha' })[cat] || cat;