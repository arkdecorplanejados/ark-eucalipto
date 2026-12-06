'use client';

// ============================================================
// 🛒 Carrinho — contexto global, persistido no navegador
// ============================================================
// O carrinho vive no localStorage (chave ark_eucalipto_carrinho)
// e vale só neste navegador. Os preços aqui são só exibição: ao
// fechar o pedido, o servidor recalcula tudo a partir dos preços
// salvos no Firestore — o navegador nunca decide o valor.
// Produtos sem preço ("Sob Consulta") não entram no carrinho.

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { precoTextoParaCentavos } from '@/lib/precos';

export interface ItemCarrinho {
  id: string;
  titulo: string;
  imagemUrl: string;
  precoTexto: string;
  precoCentavos: number;
  quantidade: number;
}

export interface ProdutoParaCarrinho {
  id: string;
  titulo: string;
  imagemUrl: string;
  preco: string;
}

interface CarrinhoContexto {
  itens: ItemCarrinho[];
  totalItens: number;
  totalCentavos: number;
  adicionar: (produto: ProdutoParaCarrinho, quantidade?: number) => boolean;
  remover: (id: string) => void;
  alterarQuantidade: (id: string, quantidade: number) => void;
  limpar: () => void;
}

const CHAVE_CARRINHO = 'ark_eucalipto_carrinho';

// Valor padrão (carrinho vazio): o Header usa o contexto e pode
// ser renderizado fora do provider sem quebrar a página.
const valorPadrao: CarrinhoContexto = {
  itens: [],
  totalItens: 0,
  totalCentavos: 0,
  adicionar: () => false,
  remover: () => {},
  alterarQuantidade: () => {},
  limpar: () => {},
};

const CarrinhoContext = createContext<CarrinhoContexto>(valorPadrao);

export function useCarrinho(): CarrinhoContexto {
  return useContext(CarrinhoContext);
}

function carregarCarrinho(): ItemCarrinho[] {
  if (typeof window === 'undefined') return [];
  try {
    const salvo = localStorage.getItem(CHAVE_CARRINHO);
    if (!salvo) return [];
    const lista = JSON.parse(salvo) as ItemCarrinho[];
    if (!Array.isArray(lista)) return [];
    return lista.filter(
      (i) => i && typeof i.id === 'string' && Number.isInteger(i.quantidade) && i.quantidade > 0
    );
  } catch {
    return [];
  }
}

export function CarrinhoProvider({ children }: { children: ReactNode }) {
  const [itens, setItens] = useState<ItemCarrinho[]>([]);

  // Carrega do navegador na primeira renderização (evita erro de hidratação)
  useEffect(() => {
    setItens(carregarCarrinho());
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(itens));
    } catch {
      // Navegador sem espaço ou com localStorage bloqueado: o carrinho
      // continua valendo só nesta sessão.
    }
  }, [itens]);

  const adicionar = (produto: ProdutoParaCarrinho, quantidade = 1): boolean => {
    const precoCentavos = precoTextoParaCentavos(produto.preco);
    // Sem preço no servidor, não há como vender: o cliente cota no WhatsApp.
    if (precoCentavos === null) return false;
    const qtd = Math.max(1, Math.min(999, Math.floor(quantidade) || 1));
    setItens((atuais) => {
      const existente = atuais.find((i) => i.id === produto.id);
      if (existente) {
        return atuais.map((i) =>
          i.id === produto.id
            ? { ...i, quantidade: Math.min(999, i.quantidade + qtd), precoCentavos, precoTexto: produto.preco }
            : i
        );
      }
      return [
        ...atuais,
        {
          id: produto.id,
          titulo: produto.titulo,
          imagemUrl: produto.imagemUrl,
          precoTexto: produto.preco,
          precoCentavos,
          quantidade: qtd,
        },
      ];
    });
    return true;
  };

  const remover = (id: string) => {
    setItens((atuais) => atuais.filter((i) => i.id !== id));
  };

  const alterarQuantidade = (id: string, quantidade: number) => {
    const qtd = Math.floor(quantidade);
    if (qtd <= 0) {
      remover(id);
      return;
    }
    setItens((atuais) =>
      atuais.map((i) => (i.id === id ? { ...i, quantidade: Math.min(999, qtd) } : i))
    );
  };

  const limpar = () => setItens([]);

  const valor = useMemo<CarrinhoContexto>(() => {
    const totalItens = itens.reduce((s, i) => s + i.quantidade, 0);
    const totalCentavos = itens.reduce((s, i) => s + i.precoCentavos * i.quantidade, 0);
    return { itens, totalItens, totalCentavos, adicionar, remover, alterarQuantidade, limpar };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itens]);

  return <CarrinhoContext.Provider value={valor}>{children}</CarrinhoContext.Provider>;
}
