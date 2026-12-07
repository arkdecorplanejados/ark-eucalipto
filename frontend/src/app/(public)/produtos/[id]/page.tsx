// 🟢 SSR (A5): o produto é buscado NO SERVIDOR e renderizado
// no HTML inicial — o Google vê título (H1), descrição, preço,
// foto e "Outros produtos" sem precisar de JavaScript. Antes, o
// HTML inicial trazia só "Carregando produto...".
//
// A interatividade (quantidade, carrinho, WhatsApp) continua no
// componente cliente ProdutoDetalheCliente, que recebe o produto
// como prop e mantém o mesmo comportamento de antes (efeito de
// atualização + localStorage + padrão). O CarrinhoProvider
// continua acima na árvore ((public)/layout-client), então
// "Adicionar ao carrinho" funciona igual.
//
// Fallback: se o backend não responder, o servidor usa os 3
// produtos padrão (p1/p2/p3) quando o id é um deles; para os
// demais ids (os 3 mourões Black Friday), o HTML inicial traz o
// estado de carregamento e o cliente tenta de novo no navegador
// — mesma cadeia de fallback de antes. O layout da rota já busca
// o mesmo produto para metadados/JSON-LD; como buscarProdutoPorId
// usa cache() do React, layout + página fazem UM fetch por request.
//
// Renderização dinâmica: o HTML é montado a cada requisição e o
// fetch do backend tem cache de 1h (mesmo da lib/seo).
import { buscarProdutoPorId, buscarProdutosVitrine, paraProdutoVitrine } from '@/lib/seo';
import { DADOS_INICIAIS } from '@/lib/produtos-padrao';
import ProdutoDetalheCliente from './ProdutoDetalheCliente';

export const dynamic = 'force-dynamic';

export default async function ProdutoDetalhePage({ params }: { params: { id: string } }) {
  const produto = await buscarProdutoPorId(params.id);
  const todos = await buscarProdutosVitrine();
  const base = todos.length > 0 ? todos.map(paraProdutoVitrine) : DADOS_INICIAIS;
  const inicial = produto
    ? paraProdutoVitrine(produto)
    : base.find((p) => p.id === params.id) || null;
  const outros = base.filter((p) => p.id !== params.id);

  return (
    <ProdutoDetalheCliente
      id={params.id}
      produtoInicial={inicial}
      outrosIniciais={outros}
      origemServidor={produto !== null}
    />
  );
}
