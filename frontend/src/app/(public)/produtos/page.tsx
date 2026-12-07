// 🟢 SSR (A5): a lista da vitrine agora é buscada NO SERVIDOR
// e renderizada no HTML inicial — o Google vê nomes, descrições,
// preços e links dos 6 produtos sem precisar de JavaScript.
// Antes, o HTML inicial trazia o grid vazio ("Nenhum material
// disponível") e os produtos só apareciam depois do fetch do
// navegador.
//
// A interatividade (filtros, WhatsApp, atualização do painel)
// continua no componente cliente ProdutosCliente, que recebe os
// produtos como props e mantém o mesmo comportamento de antes
// (efeito de atualização + localStorage + padrão).
//
// Renderização dinâmica: o HTML é montado a cada requisição e o
// fetch do backend tem cache de 1h (mesmo da lib/seo). Sem isso,
// o build da Vercel poderia "congelar" o fallback caso o Render
// estivesse adormecido na hora do deploy.
import { buscarProdutosVitrine, paraProdutoVitrine } from '@/lib/seo';
import { DADOS_INICIAIS } from '@/lib/produtos-padrao';
import ProdutosCliente from './ProdutosCliente';

export const dynamic = 'force-dynamic';

export default async function ProdutosPublicoPage() {
  const doServidor = await buscarProdutosVitrine();
  const produtos =
    doServidor.length > 0 ? doServidor.map(paraProdutoVitrine) : DADOS_INICIAIS;

  return (
    <ProdutosCliente
      produtosIniciais={produtos}
      origemServidor={doServidor.length > 0}
    />
  );
}
