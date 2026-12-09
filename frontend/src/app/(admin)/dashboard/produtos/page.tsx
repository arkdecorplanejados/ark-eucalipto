import Produtos from '../site/components/Produtos'; // caminho relativo: site/components/Produtos.tsx

// A tela única de produtos + estoque vive no componente Produtos.
// Esta página só a renderiza, sem estado próprio. O menu lateral
// ("Madeiras e Estoque") continua apontando para /dashboard/produtos.
export default function ProdutosPage() {
  return <Produtos />;
}
