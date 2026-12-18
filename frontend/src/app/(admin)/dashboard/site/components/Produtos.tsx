'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { Plus, Trash2, Image, FileText, Check, Upload, Loader2, Edit2, X, Cloud, CloudOff, Eye, EyeOff, Minus, Package, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Settings, Search } from 'lucide-react';
import { apiFetch } from '@/services/api';
import Estoque from './Estoque';
import type { ResumoEstoque, AbrirFormulario } from './Estoque';
import { mapearCategoria, mapearEtiqueta } from '@/lib/produtos-padrao';
// 🏷️ G3 (Pacote Admin 10): promoção com prazo — mesma regra do
// site e do servidor (status/validação espelhados).
import { statusPromocao, formatarDataCompleta } from '@/lib/promocao';
import { precoTextoParaCentavos, formatarCentavos } from '@/lib/precos';

interface ProdutoVitrine {
  id: string;
  titulo: string;
  categoria: 'INNATURA' | 'TRATADO' | 'RURAL' | 'LENHA';
  descricao: string;
  imagemUrl: string;
  preco: string;
  etiqueta?: '' | 'promocao' | 'baixou-preco';
  // 🏷️ G3: promoção com prazo ('' = sem promoção/sem limite).
  precoPromocional?: string;
  promocaoInicio?: string;
  promocaoFim?: string;
  visivel?: boolean;
}

// Tabela modelo SG (varredura 18/12, padrão da Etapa 31):
// colunas só com dado real da vitrine/estoque — nada inventado.
const COLUNAS_PRODUTOS: { id: string; rotulo: string; direita?: boolean }[] = [
  { id: 'produto', rotulo: 'Produto' },
  { id: 'categoria', rotulo: 'Categoria' },
  { id: 'preco', rotulo: 'Preço', direita: true },
  { id: 'promocao', rotulo: 'Promoção' },
  { id: 'estoque', rotulo: 'Estoque', direita: true },
  { id: 'minimo', rotulo: 'Mínimo', direita: true },
  { id: 'previsao', rotulo: 'Previsão de ruptura' },
  { id: 'visibilidade', rotulo: 'Visibilidade' },
];
const PRODUTOS_POR_PAGINA = 20;

const ROTULO_CATEGORIA: Record<ProdutoVitrine['categoria'], string> = {
  TRATADO: '🪵 Tratado autoclave',
  INNATURA: '🌲 In natura',
  RURAL: '🚜 Mourão / construção',
  LENHA: '🔥 Lenha / biomassa',
};

// URL do backend (Render em produção, localhost em desenvolvimento)
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function ProdutosComponent() {
  const [produtos, setProdutos] = useState<ProdutoVitrine[]>([]);
  const [carregandoImagem, setCarregandoImagem] = useState(false);
  const [carregandoProdutos, setCarregandoProdutos] = useState(true);
  const [erroCarregamento, setErroCarregamento] = useState<string | null>(null);
  const [resumo, setResumo] = useState<ResumoEstoque[] | null>(null);
  const [erroResumo, setErroResumo] = useState<string | null>(null);
  const [abrirFormulario, setAbrirFormulario] = useState<AbrirFormulario | null>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [nuvemOk, setNuvemOk] = useState<boolean | null>(null);
  const [idEmEdicao, setIdEmEdicao] = useState<string | null>(null);
  // Tabela modelo SG: busca/filtros, seleção, paginação,
  // ordenação e colunas persistidas.
  const [busca, setBusca] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState('todas');
  const [filtroSituacao, setFiltroSituacao] = useState('todas');
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [pagina, setPagina] = useState(1);
  const [ordenacao, setOrdenacao] = useState<{ campo: string; direcao: 1 | -1 }>({
    campo: 'produto',
    direcao: 1,
  });
  const [colunasOcultas, setColunasOcultas] = useState<string[]>(() => {
    try {
      const salvo = window.localStorage.getItem('ark-produtos-colunas-ocultas');
      return salvo ? JSON.parse(salvo) : [];
    } catch {
      return [];
    }
  });
  const [menuColunasAberto, setMenuColunasAberto] = useState(false);
  useEffect(() => {
    try {
      window.localStorage.setItem('ark-produtos-colunas-ocultas', JSON.stringify(colunasOcultas));
    } catch {
      // Sem persistência, a escolha vale só nesta visita.
    }
  }, [colunasOcultas]);
  useEffect(() => {
    setPagina(1);
  }, [busca, filtroCategoria, filtroSituacao]);

  // 🔒 PACOTE ADMIN 3: só permite gravar depois de carregar a lista
  // do servidor com sucesso. Sem isso, um erro de carregamento
  // deixava a tela com lista vazia e salvar um produto sobrescrevia
  // os 6 produtos do servidor com uma lista de 1.
  const carregouDoServidorRef = useRef(false);

  const arquivoInputRef = useRef<HTMLInputElement>(null);
  // Guarda o objeto original de cada produto como veio do servidor,
  // para o save preservar campos que o painel não gerencia.
  const servidorPorIdRef = useRef<Record<string, any>>({});

  // ☁️ Sincroniza a lista de produtos com o servidor (Firestore), para que
  // a vitrine pública mostre os mesmos produtos em qualquer navegador.
  // Usa a rota que já existe: GET/POST /api/site/config e /api/site/config/atualizar.
  const sincronizarComNuvem = async (lista: ProdutoVitrine[]) => {
    setSincronizando(true);
    try {
      // 🔒 PACOTE ADMIN 3: nunca gravar "no escuro". Se não der para
      // ler a config atual do servidor, aborta em vez de publicar
      // uma lista montada sem referência do que já existe lá.
      const resGet = await fetch(`${API_URL}/api/site/config`);
      if (!resGet.ok) throw new Error('Não foi possível ler o servidor antes de salvar');
      const configAtual = await resGet.json();
      const produtosNuvem = lista.map(p => ({
        // Preserva qualquer campo que já exista no servidor (ex.:
        // campos que o painel não gerencia) — o mapa explícito
        // abaixo sobrescreve os campos que o painel gerencia.
        ...(servidorPorIdRef.current[p.id] || {}),
        id: p.id,
        nome: p.titulo,
        categoria: p.categoria.toLowerCase(),
        descricao: p.descricao,
        imagemUrl: p.imagemUrl,
        // 💲 Preço em campo próprio (etapa 3, loja do Instagram).
        // Vazio = "Sob Consulta" no servidor e na página pública.
        preco: (p.preco || '').trim() ? (p.preco || '').trim() : 'Sob Consulta',
        etiqueta: p.etiqueta || '',
        precoPromocional: (p.precoPromocional || '').trim(),
        promocaoInicio: (p.promocaoInicio || '').trim(),
        promocaoFim: (p.promocaoFim || '').trim(),
        visivel: p.visivel !== false,
      }));
      const payload = { ...configAtual, produtosVitrine: produtosNuvem };
      // 🔒 ETAPA 2 SEGURANÇA: escrita de gestão com idToken.
      const res = await apiFetch('/api/site/config/atualizar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('Falha ao salvar no servidor');
      produtosNuvem.forEach((p: any) => { servidorPorIdRef.current[p.id] = p; });
      setNuvemOk(true);
    } catch (error) {
      console.error('Erro ao sincronizar produtos com a nuvem:', error);
      setNuvemOk(false);
      alert('NÃO foi possível publicar no servidor — nada foi alterado na vitrine. Verifique a conexão, recarregue a página e tente novamente.');
    } finally {
      setSincronizando(false);
    }
  };

  // 🔄 1. CARREGAMENTO INICIAL DO SERVIDOR (nunca do localStorage)
  // A lista de produtos vem de GET /api/site/config (público) e o
  // resumo de estoque de GET /api/estoque/resumo (autenticado).
  // Os 3 produtos fixos de exemplo e a leitura de
  // 'ark_eucalipto_produtos' foram removidos: num navegador limpo
  // eles apareciam no lugar dos 6 produtos do servidor, e salvar
  // ali sobrescrevia o servidor com os 3 exemplos.
  const carregarProdutos = async () => {
    setCarregandoProdutos(true);
    setErroCarregamento(null);
    try {
      const res = await fetch(`${API_URL}/api/site/config`);
      if (!res.ok) throw new Error('Falha ao carregar produtos do servidor');
      const config = await res.json();
      const lista: any[] = Array.isArray(config?.produtosVitrine) ? config.produtosVitrine : [];
      carregouDoServidorRef.current = true;
      const mapa: Record<string, any> = {};
      lista.forEach((p: any) => { if (p?.id) mapa[String(p.id)] = p; });
      servidorPorIdRef.current = mapa;
      setProdutos(lista.map((p: any) => ({
        id: String(p.id),
        titulo: String(p.nome ?? p.titulo ?? ''),
        categoria: mapearCategoria(String(p.categoria || '')),
        descricao: String(p.descricao || ''),
        imagemUrl: String(p.imagemUrl || ''),
        preco: String(p.preco || ''),
        etiqueta: mapearEtiqueta(p.etiqueta) ?? '',
        precoPromocional: String(p.precoPromocional || ''),
        promocaoInicio: String(p.promocaoInicio || ''),
        promocaoFim: String(p.promocaoFim || ''),
        visivel: p.visivel !== false,
      })));
    } catch (error) {
      console.error('Erro ao carregar produtos do servidor:', error);
      carregouDoServidorRef.current = false;
      setErroCarregamento('Não foi possível carregar os produtos do servidor.');
    } finally {
      setCarregandoProdutos(false);
    }
  };

  const carregarResumo = async () => {
    setErroResumo(null);
    try {
      const res = await apiFetch('/api/estoque/resumo');
      if (!res.ok) throw new Error('Falha ao carregar o resumo de estoque');
      const dados = await res.json();
      setResumo(Array.isArray(dados) ? dados : []);
    } catch (error) {
      console.error('Erro ao carregar resumo de estoque:', error);
      setErroResumo('Não foi possível carregar o estoque.');
      setResumo(null);
    }
  };

  useEffect(() => {
    // 🧹 PACOTE ADMIN 3: apaga a cópia antiga da vitrine guardada no
    // navegador (chave do modelo anterior). Ela não é mais lida em
    // lugar nenhum do painel; remover evita qualquer reaproveitamento
    // futuro de uma lista desatualizada.
    try { localStorage.removeItem('ark_eucalipto_produtos'); } catch { /* navegador sem storage */ }
    carregarProdutos();
    carregarResumo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [novo, setNovo] = useState({ titulo: '', categoria: 'INNATURA' as 'INNATURA' | 'TRATADO' | 'RURAL' | 'LENHA', descricao: '', imagemUrl: '', preco: '', etiqueta: '' as '' | 'promocao' | 'baixou-preco', precoPromocional: '', promocaoInicio: '', promocaoFim: '' });

  // 🗜️ COMPRESSOR AUTOMÁTICO DE IMAGENS (Evita estouro de limite "entity too large" no Node)
  const comprimirImagem = (base64Str: string, callback: (resultado: string) => void) => {
    const img = new window.Image();
    img.src = base64Str;
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const MAX_WIDTH = 1200; 
      let width = img.width;
      let height = img.height;

      if (width > MAX_WIDTH) {
        height = Math.round((height * MAX_WIDTH) / width);
        width = MAX_WIDTH;
      }
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        callback(canvas.toDataURL('image/jpeg', 0.7));
      }
    };
  };

  // ☁️ Envia a foto para o servidor (Cloudinary) e devolve a URL pública.
  // Se o envio falhar, volta a usar a foto comprimida em base64 (só neste navegador).
  const enviarFotoParaNuvem = async (arquivo: File): Promise<string | null> => {
    try {
      const formData = new FormData();
      formData.append('file', arquivo);
      // 🔒 ETAPA 2 SEGURANÇA: upload de gestão com idToken.
      const res = await apiFetch('/api/site/upload', { method: 'POST', body: formData });
      if (!res.ok) return null;
      const data = await res.json();
      return data.url || null;
    } catch {
      return null;
    }
  };

  const handleTratarArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;

    setCarregandoImagem(true);
    const urlNuvem = await enviarFotoParaNuvem(arquivo);
    if (urlNuvem) {
      setNovo(prev => ({ ...prev, imagemUrl: urlNuvem }));
      setCarregandoImagem(false);
      return;
    }
    const leitor = new FileReader();
    leitor.onloadend = () => {
      comprimirImagem(leitor.result as string, (resultadoCompactado) => {
        setNovo(prev => ({ ...prev, imagemUrl: resultadoCompactado }));
        setCarregandoImagem(false);
      });
    };
    leitor.readAsDataURL(arquivo);
  };
  // 🔒 PACOTE ADMIN 3: trava comum de escrita. Sem a lista do
  // servidor carregada, nenhuma ação grava — é o que impede a
  // sobrescrita do catálogo a partir de uma tela vazia/com erro.
  const podeGravar = (): boolean => {
    if (carregandoProdutos || !carregouDoServidorRef.current) {
      alert('A lista de produtos ainda não carregou do servidor. Aguarde o carregamento (ou toque em "Tentar novamente") antes de salvar — assim nada é sobrescrito.');
      return false;
    }
    return true;
  };

  const handleSalvarProduto = async () => {
    if (!podeGravar()) return;
    if (!novo.titulo.trim() || !novo.descricao.trim()) {
      return alert('Por favor, preencha ao menos o título e a descrição técnica do produto.');
    }

    // 🏷️ G3: valida a promoção antes de publicar (o servidor
    // valida de novo ao gravar). Sem preço promocional, as datas
    // são limpas — promoção pela metade não entra.
    const precoPromocional = novo.precoPromocional.trim();
    const promocaoInicio = precoPromocional ? novo.promocaoInicio.trim() : '';
    const promocaoFim = precoPromocional ? novo.promocaoFim.trim() : '';
    if (precoPromocional) {
      const normalCentavos = precoTextoParaCentavos(novo.preco);
      const promocionalCentavos = precoTextoParaCentavos(precoPromocional);
      if (promocionalCentavos === null) {
        return alert('Preço promocional inválido. Use o formato 29,90 — ou apague o campo para ficar sem promoção.');
      }
      if (normalCentavos === null) {
        return alert('Promoção exige preço normal definido. Preencha o preço do produto (não pode ser "Sob Consulta").');
      }
      if (promocionalCentavos >= normalCentavos) {
        return alert('O preço promocional precisa ser menor que o preço normal.');
      }
      if (promocaoInicio && promocaoFim && promocaoFim < promocaoInicio) {
        return alert('A promoção termina antes de começar. Confira as datas de início e fim.');
      }
    }

    let listaAtualizada: ProdutoVitrine[] = [];

    if (idEmEdicao) {
      listaAtualizada = produtos.map(p => 
        p.id === idEmEdicao 
          ? { ...p, titulo: novo.titulo, categoria: novo.categoria, descricao: novo.descricao, imagemUrl: novo.imagemUrl, preco: novo.preco.trim(), etiqueta: novo.etiqueta || '', precoPromocional, promocaoInicio, promocaoFim }
          : p
      );
      setIdEmEdicao(null);
    } else {
      const novoItem: ProdutoVitrine = {
        id: `prod_${Date.now()}`,
        titulo: novo.titulo,
        categoria: novo.categoria,
        descricao: novo.descricao,
        imagemUrl: novo.imagemUrl.trim(),
        preco: novo.preco.trim(), etiqueta: novo.etiqueta || '', precoPromocional, promocaoInicio, promocaoFim, visivel: true
      };
      listaAtualizada = [novoItem, ...produtos];
    }

    // ✅ Confirmação mostrando o que muda antes de publicar: a
    // gravação substitui a lista inteira no servidor, então o
    // resumo deixa claro quantos produtos vão ficar na vitrine.
    const acao = idEmEdicao ? `Salvar as alterações de "${novo.titulo.trim()}"` : `Adicionar "${novo.titulo.trim()}" à vitrine`;
    if (!confirm(`${acao}?\n\nA vitrine publicada ficará com ${listaAtualizada.length} produto(s).`)) return;

    setProdutos(listaAtualizada);
    setNovo({ titulo: '', categoria: 'INNATURA', descricao: '', imagemUrl: '', preco: '', etiqueta: '', precoPromocional: '', promocaoInicio: '', promocaoFim: '' });
    // ☁️ Publica a lista no servidor para todos os visitantes verem
    await sincronizarComNuvem(listaAtualizada);
    // O resumo de estoque reflete nomes/visibilidade — recarrega.
    await carregarResumo();
  };

  const handlePrepararEdicao = (prod: ProdutoVitrine) => {
    setIdEmEdicao(prod.id);
    setNovo({
      titulo: prod.titulo,
      categoria: prod.categoria,
      descricao: prod.descricao,
      imagemUrl: prod.imagemUrl,
      preco: prod.preco || '', etiqueta: prod.etiqueta || '',
      precoPromocional: prod.precoPromocional || '', promocaoInicio: prod.promocaoInicio || '', promocaoFim: prod.promocaoFim || ''
    });
    window.scrollTo({ top: 380, behavior: 'smooth' });
  };

  const handleCancelarEdicao = () => {
    setIdEmEdicao(null);
    setNovo({ titulo: '', categoria: 'INNATURA', descricao: '', imagemUrl: '', preco: '', etiqueta: '', precoPromocional: '', promocaoInicio: '', promocaoFim: '' });
  };

  const handleDeletar = async (id: string) => {
    if (!podeGravar()) return;
    const alvo = produtos.find(p => p.id === id);
    if (confirm(`Remover "${alvo?.titulo || 'este produto'}" do catálogo da vitrine?\n\nA vitrine publicada ficará com ${produtos.length - 1} produto(s).`)) {
      const listaFiltrada = produtos.filter(p => p.id !== id);
      setProdutos(listaFiltrada);
      setSelecionados(prev => prev.filter(x => x !== id));
      if (idEmEdicao === id) handleCancelarEdicao();
      await sincronizarComNuvem(listaFiltrada);
      await carregarResumo();
    }
  };

  // 👁️ Alterna Visível/Oculto de um produto e publica na hora
  // (mesmo comportamento do botão que só existia na tela antiga
  // "Estoque da Vitrine"). Oculto some do site público.
  const handleAlternarVisivel = async (id: string) => {
    if (!podeGravar()) return;
    const listaAtualizada = produtos.map(p =>
      p.id === id ? { ...p, visivel: p.visivel === false } : p
    );
    setProdutos(listaAtualizada);
    await sincronizarComNuvem(listaAtualizada);
    await carregarResumo();
  };

  // 📦 Abre o formulário de estoque já com produto e tipo.
  const handleAbrirMovimentacao = (produtoId: string, tipo: 'ENTRADA' | 'SAIDA') => {
    setAbrirFormulario({ produtoId, tipo });
  };

  // Mapa produtoId → resumo, para as colunas de estoque da tabela.
  const resumoPorId: Record<string, ResumoEstoque> = {};
  (resumo || []).forEach((r) => { resumoPorId[r.produtoId] = r; });

  // 👁️ Mostrar/ocultar vários de uma vez: UMA publicação só,
  // com a mesma trava (podeGravar), a mesma confirmação
  // mostrando o resultado e a mesma sincronização que aborta
  // sem ler o servidor. Nada de publicar produto por produto.
  const handleAlternarVisivelLote = async (visivel: boolean) => {
    if (!podeGravar()) return;
    const alvos = produtos.filter(p => selecionados.includes(p.id) && (p.visivel !== false) !== visivel);
    if (alvos.length === 0) return;
    if (!confirm(`${visivel ? 'Mostrar' : 'Ocultar'} ${alvos.length} produto(s) ${visivel ? 'no' : 'do'} site público?\n\nA vitrine publicada continuará com ${produtos.length} produto(s).`)) return;
    const ids = new Set(alvos.map(p => p.id));
    const listaAtualizada = produtos.map(p => (ids.has(p.id) ? { ...p, visivel } : p));
    setProdutos(listaAtualizada);
    setSelecionados([]);
    await sincronizarComNuvem(listaAtualizada);
    await carregarResumo();
  };

  // 🗑️ Excluir vários de uma vez: mesma trava, mesma
  // confirmação com a contagem final e uma publicação só.
  const handleDeletarLote = async () => {
    if (!podeGravar()) return;
    const alvos = produtos.filter(p => selecionados.includes(p.id));
    if (alvos.length === 0) return;
    if (!confirm(`Remover ${alvos.length} produto(s) do catálogo da vitrine?\n\nA vitrine publicada ficará com ${produtos.length - alvos.length} produto(s).`)) return;
    const ids = new Set(alvos.map(p => p.id));
    const listaFiltrada = produtos.filter(p => !ids.has(p.id));
    setProdutos(listaFiltrada);
    setSelecionados([]);
    if (idEmEdicao && ids.has(idEmEdicao)) handleCancelarEdicao();
    await sincronizarComNuvem(listaFiltrada);
    await carregarResumo();
  };

  const produtosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const lista = produtos.filter(prod => {
      if (filtroCategoria !== 'todas' && prod.categoria !== filtroCategoria) return false;
      const item = resumoPorId[prod.id];
      switch (filtroSituacao) {
        case 'visiveis':
          if (prod.visivel === false) return false;
          break;
        case 'ocultos':
          if (prod.visivel !== false) return false;
          break;
        case 'abaixo-minimo':
          if (!(item && item.estoqueAtual !== null && item.estoqueAtual >= 0 && item.abaixoDoMinimo)) return false;
          break;
        case 'sem-estoque':
          if (!(item && item.estoqueAtual === 0)) return false;
          break;
        case 'saldo-negativo':
          if (!(item && item.estoqueAtual !== null && item.estoqueAtual < 0)) return false;
          break;
        case 'sem-cadastro':
          if (!(item && item.estoqueAtual === null)) return false;
          break;
        case 'promocao-vigente':
          if (statusPromocao(prod) !== 'vigente') return false;
          break;
        default:
          break;
      }
      if (!termo) return true;
      return `${prod.titulo} ${prod.descricao} ${ROTULO_CATEGORIA[prod.categoria]}`.toLowerCase().includes(termo);
    });
    const valor = (prod: ProdutoVitrine): string | number => {
      const item = resumoPorId[prod.id];
      switch (ordenacao.campo) {
        case 'categoria':
          return ROTULO_CATEGORIA[prod.categoria];
        case 'preco':
          return precoTextoParaCentavos(prod.preco) ?? -1;
        case 'promocao':
          return statusPromocao(prod) || '';
        case 'estoque':
          return item?.estoqueAtual ?? Number.NEGATIVE_INFINITY;
        case 'minimo':
          return item?.estoqueMinimo ?? -1;
        case 'previsao':
          return item?.previsaoRupturaDias ?? Number.POSITIVE_INFINITY;
        case 'visibilidade':
          return prod.visivel === false ? 'Oculto' : 'Visível';
        default:
          return prod.titulo.toLowerCase();
      }
    };
    return [...lista].sort((a, b) => {
      const va = valor(a);
      const vb = valor(b);
      const cmp = typeof va === 'number' && typeof vb === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), 'pt-BR');
      return cmp * ordenacao.direcao;
    });
    // resumoPorId é refeito a cada render a partir de `resumo`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produtos, resumo, busca, filtroCategoria, filtroSituacao, ordenacao]);

  const totalPaginas = Math.max(1, Math.ceil(produtosFiltrados.length / PRODUTOS_POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const produtosPagina = produtosFiltrados.slice(
    (paginaAtual - 1) * PRODUTOS_POR_PAGINA,
    paginaAtual * PRODUTOS_POR_PAGINA
  );
  const colunasVisiveis = COLUNAS_PRODUTOS.filter(c => !colunasOcultas.includes(c.id));
  const produtosSelecionados = produtos.filter(p => selecionados.includes(p.id));
  const produtoSelecionado = produtosSelecionados.length === 1 ? produtosSelecionados[0] : null;
  const todosPaginaSelecionados =
    produtosPagina.length > 0 && produtosPagina.every(p => selecionados.includes(p.id));
  const temFiltro = Boolean(busca.trim()) || filtroCategoria !== 'todas' || filtroSituacao !== 'todas';
  function alternarSelecao(id: string) {
    setSelecionados(v => (v.includes(id) ? v.filter(x => x !== id) : [...v, id]));
  }
  function alternarOrdenacao(campo: string) {
    setOrdenacao(v =>
      v.campo === campo
        ? { campo, direcao: v.direcao === 1 ? -1 : 1 }
        : { campo, direcao: campo === 'estoque' || campo === 'preco' ? -1 : 1 }
    );
  }
  const botaoBarra =
    'min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-bold text-emerald-50 hover:bg-white/20 transition-all disabled:opacity-50';
  const botaoBarraPrimario =
    'min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-black uppercase tracking-wider text-emerald-950 hover:bg-amber-400 transition-all disabled:opacity-50';
  const paginacao = (posicao: string) => (
    <div key={posicao} className="flex flex-wrap items-center gap-2 text-sm text-zinc-600">
      <span className="font-medium">
        {produtosFiltrados.length === 0
          ? '0 itens'
          : `${(paginaAtual - 1) * PRODUTOS_POR_PAGINA + 1}–${Math.min(paginaAtual * PRODUTOS_POR_PAGINA, produtosFiltrados.length)} de ${produtosFiltrados.length} itens`}
      </span>
      <span className="ml-auto inline-flex items-center gap-1.5">
        <button
          type="button"
          aria-label="Página anterior"
          disabled={paginaAtual <= 1}
          onClick={() => setPagina(paginaAtual - 1)}
          className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full border border-stone-200 bg-white disabled:opacity-40 hover:border-emerald-700/40"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="px-1 font-bold text-emerald-950">{paginaAtual} / {totalPaginas}</span>
        <button
          type="button"
          aria-label="Próxima página"
          disabled={paginaAtual >= totalPaginas}
          onClick={() => setPagina(paginaAtual + 1)}
          className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full border border-stone-200 bg-white disabled:opacity-40 hover:border-emerald-700/40"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </span>
    </div>
  );
  const celulaProduto = (prod: ProdutoVitrine, id: string) => {
    const item = resumoPorId[prod.id];
    switch (id) {
      case 'produto':
        return (
          <span className="flex min-w-[220px] items-center gap-3">
            {prod.imagemUrl ? (
              <img src={prod.imagemUrl} alt={prod.titulo} className="h-11 w-11 shrink-0 rounded-xl border border-zinc-100 object-cover" />
            ) : (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-100 bg-zinc-50 text-zinc-300">
                <Image className="w-5 h-5" />
              </span>
            )}
            <span className="min-w-0">
              <span className="block font-serif font-black text-zinc-900 break-words">{prod.titulo}</span>
              <span className="block max-w-[320px] truncate text-xs text-zinc-500" title={prod.descricao}>
                {prod.descricao}
              </span>
            </span>
          </span>
        );
      case 'categoria':
        return (
          <span className={`whitespace-nowrap text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded border ${
            prod.categoria === 'INNATURA' ? 'bg-teal-50 text-teal-700 border-teal-100' :
            prod.categoria === 'TRATADO' ? 'bg-emerald-50 text-emerald-800 border-emerald-100' :
            prod.categoria === 'RURAL' ? 'bg-amber-50 text-amber-800 border-amber-100' :
            'bg-orange-50 text-orange-800 border-orange-100'
          }`}>
            {ROTULO_CATEGORIA[prod.categoria]}
          </span>
        );
      case 'preco': {
        const v = String(prod.preco || '').trim();
        const preco = v && v.toLowerCase() !== 'sob consulta' ? (v.startsWith('R$') ? v : `R$ ${v}`) : null;
        return preco ? (
          <span className="whitespace-nowrap font-black text-emerald-800">
            {preco}{' '}<span className="text-[11px] font-bold text-zinc-500">a peça</span>
          </span>
        ) : (
          <span className="whitespace-nowrap text-xs font-bold text-zinc-500">Sob consulta</span>
        );
      }
      case 'promocao': {
        const status = statusPromocao(prod);
        if (!status && !prod.etiqueta) return <span className="text-zinc-300">—</span>;
        const promoCentavos = precoTextoParaCentavos(prod.precoPromocional);
        const precoPromo = promoCentavos !== null ? formatarCentavos(promoCentavos) : prod.precoPromocional;
        const periodo = [
          formatarDataCompleta(prod.promocaoInicio) ? `de ${formatarDataCompleta(prod.promocaoInicio)}` : '',
          formatarDataCompleta(prod.promocaoFim) ? `até ${formatarDataCompleta(prod.promocaoFim)}` : '',
        ].filter(Boolean).join(' ');
        const rotulo = status === 'vigente' ? '🏷️ Vigente'
          : status === 'agendada' ? '🗓️ Agendada'
          : status === 'encerrada' ? 'Encerrada'
          : status ? '⚠️ Inválida — confira'
          : prod.etiqueta === 'promocao' ? '🏷️ Promoção (etiqueta)' : '📉 Baixou preço (etiqueta)';
        const cor = status === 'vigente' || (!status && prod.etiqueta)
          ? 'bg-amber-100 text-amber-800 border-amber-200'
          : status === 'agendada' ? 'bg-sky-100 text-sky-800 border-sky-200'
          : status === 'encerrada' ? 'bg-zinc-100 text-zinc-500 border-zinc-200'
          : 'bg-rose-100 text-rose-800 border-rose-200';
        return (
          <span className={`inline-block whitespace-nowrap text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded border ${cor}`}>
            {rotulo}{status ? `: ${precoPromo}` : ''}{periodo ? ` · ${periodo}` : ''}
          </span>
        );
      }
      case 'estoque': {
        if (!resumo) {
          return (
            <span className="whitespace-nowrap text-[11px] font-bold text-zinc-400">
              {erroResumo ? 'Indisponível' : 'Carregando...'}
              {erroResumo && (
                <button type="button" onClick={e => { e.stopPropagation(); carregarResumo(); }} className="ml-2 text-emerald-700 underline">
                  Tentar novamente
                </button>
              )}
            </span>
          );
        }
        if (!item) return <span className="text-zinc-300">—</span>;
        return (
          <span className="whitespace-nowrap">
            <span className="font-black text-zinc-800">
              {item.estoqueAtual === null ? 'Sem cadastro' : `${item.estoqueAtual} un.`}
            </span>
            {item.estoqueAtual !== null && item.estoqueAtual < 0 && (
              <span className="ml-2 text-[9px] font-black uppercase px-2 py-0.5 rounded border bg-rose-100 text-rose-800 border-rose-200">Saldo negativo</span>
            )}
            {item.estoqueAtual === 0 && (
              <span className="ml-2 text-[9px] font-black uppercase px-2 py-0.5 rounded border bg-rose-100 text-rose-800 border-rose-200">Sem estoque</span>
            )}
            {item.estoqueAtual !== null && item.estoqueAtual > 0 && item.abaixoDoMinimo && (
              <span className="ml-2 text-[9px] font-black uppercase px-2 py-0.5 rounded border bg-amber-100 text-amber-800 border-amber-200">Abaixo do mínimo</span>
            )}
          </span>
        );
      }
      case 'minimo':
        return item ? (
          <span className="whitespace-nowrap font-bold text-zinc-600">{item.estoqueMinimo} un.</span>
        ) : (
          <span className="text-zinc-300">—</span>
        );
      case 'previsao':
        return item && typeof item.previsaoRupturaDias === 'number' ? (
          <span className={`whitespace-nowrap text-[11px] font-bold ${item.previsaoRupturaDias <= 15 ? 'text-rose-600' : item.previsaoRupturaDias <= 45 ? 'text-amber-700' : 'text-zinc-500'}`}>
            📉 ~{item.previsaoRupturaDias} {item.previsaoRupturaDias === 1 ? 'dia' : 'dias'} ({item.saidasUltimos30Dias} saídas/30d)
          </span>
        ) : (
          <span className="text-zinc-300">—</span>
        );
      case 'visibilidade':
        return prod.visivel === false ? (
          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wider bg-zinc-200 text-zinc-600 border border-zinc-300">
            <EyeOff className="w-3.5 h-3.5" /> Oculto
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Eye className="w-3.5 h-3.5" /> Visível
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className={`space-y-8 animate-fadeIn text-zinc-800 ${selecionados.length > 0 ? 'pb-32' : ''}`}>
      
      {/* FORMULÁRIO DE CADASTRO / EDIÇÃO */}
      <div className={`border rounded-2xl p-5 space-y-4 transition-all duration-300 ${idEmEdicao ? 'bg-amber-50/40 border-amber-300 shadow-inner' : 'bg-zinc-50 border-zinc-200'}`}>
        <div className="flex justify-between items-center">
          <h4 className="text-xs font-black uppercase text-zinc-700 tracking-wide flex items-center gap-1.5">
            {idEmEdicao ? (
              <>
                <Edit2 className="w-4 h-4 text-amber-600" />
                <span className="text-amber-800">Editando Produto Selecionado</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4 text-emerald-700" /> 
                <span>Cadastrar Produto na Vitrine do Pátio</span>
              </>
            )}
          </h4>
          
          {idEmEdicao && (
            <button 
              onClick={handleCancelarEdicao}
              className="text-[10px] bg-white border border-amber-200 hover:bg-zinc-100 text-amber-800 font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg flex items-center gap-1"
            >
              <X className="w-3 h-3" /> Cancelar Edição
            </button>
          )}
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-2 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Classificação / Tratamento</label>
            <select 
              value={novo.categoria} 
              onChange={e => setNovo({...novo, categoria: e.target.value as any})} 
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-bold text-zinc-700"
            >
              <option value="INNATURA">🌲 In Natura</option>
              <option value="TRATADO">🪵 Tratado (Autoclave)</option>
              <option value="RURAL">🚜 Mourão / Construção</option>
              <option value="LENHA">🔥 Lenha / Biomassa</option>
            </select>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Nome Comercial do Produto</label>
            <input 
              type="text" 
              placeholder="Ex: Mourão Autoclavado 10 a 12cm" 
              value={novo.titulo} 
              onChange={e => setNovo({...novo, titulo: e.target.value})} 
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-bold" 
            />
          </div>

          {/* 💲 Preço em campo próprio (etapa 3, loja do Instagram).
              Vazio = "Sob Consulta". O valor vai para o campo de preço
              do produto, e não mais só no texto da descrição. */}
          <div className="md:col-span-2 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Preço (R$ por peça)</label>
            <input 
              type="text" 
              placeholder="Ex: 35,00" 
              value={novo.preco} 
              onChange={e => setNovo({...novo, preco: e.target.value})} 
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-bold" 
            />
          </div>

          <div className="md:col-span-2 space-y-1">
          <label className="text-[9px] font-black uppercase text-zinc-400">Etiqueta de promoção</label>
          <select
            value={novo.etiqueta}
            onChange={e => setNovo({ ...novo, etiqueta: e.target.value as '' | 'promocao' | 'baixou-preco' })}
            className="w-full p-2.5 bg-white border rounded-xl text-xs font-bold text-zinc-700"
            >
          <option value="">Sem etiqueta</option>
          <option value="promocao">🏷️ Promoção</option>
          <option value="baixou-preco">📉 Baixou preço</option>
          </select>
          </div>
          {/* 🏷️ G3: promoção com prazo. Preço promocional vazio =
              sem promoção. Datas vazias = sem limite daquele lado.
              Fora do período, o site e o checkout voltam sozinhos
              ao preço normal. */}
          <div className="md:col-span-2 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Preço promocional (opcional)</label>
            <input
              type="text"
              placeholder="Ex: 29,90"
              value={novo.precoPromocional}
              onChange={e => setNovo({...novo, precoPromocional: e.target.value})}
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-bold"
            />
          </div>
          <div className="md:col-span-2 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Promoção começa</label>
            <input
              type="date"
              value={novo.promocaoInicio}
              onChange={e => setNovo({...novo, promocaoInicio: e.target.value})}
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-bold text-zinc-700"
            />
          </div>
          <div className="md:col-span-2 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Promoção termina</label>
            <input
              type="date"
              value={novo.promocaoFim}
              onChange={e => setNovo({...novo, promocaoFim: e.target.value})}
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-bold text-zinc-700"
            />
          </div>
          <div className="md:col-span-3 space-y-1">
          <label className="text-[9px] font-black uppercase text-zinc-400">Foto do Lote / Produto</label>
            <div className="flex gap-2">
              <input type="file" ref={arquivoInputRef} accept="image/*" onChange={handleTratarArquivo} className="hidden" />
              <button
                type="button"
                disabled={carregandoImagem}
                onClick={() => arquivoInputRef.current?.click()}
                className="flex bg-white hover:bg-zinc-100 border border-zinc-200 text-zinc-700 text-xs font-bold px-4 py-2.5 rounded-xl items-center justify-center gap-2 transition-all disabled:opacity-50 shrink-0"
              >
                {carregandoImagem ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                    <span>Lendo...</span>
                  </>
                ) : novo.imagemUrl ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span className="text-emerald-700">Foto Escolhida!</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4 text-zinc-500" />
                    <span>Escolher Arquivo</span>
                  </>
                )}
              </button>
              <input type="text" readOnly placeholder="Nenhum arquivo enviado" value={novo.imagemUrl ? "Foto enviada" : ""} className="flex-1 min-w-0 p-2.5 bg-zinc-100/50 border border-zinc-200 rounded-xl text-xs font-medium text-zinc-400 pointer-events-none truncate" />
            </div>
          </div>

          <div className="md:col-span-12 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Especificações Técnicas</label>
            <div className="relative">
              <FileText className="absolute left-3 top-3 text-zinc-400 w-3.5 h-3.5" />
              <textarea 
                rows={2}
                placeholder="Descreva as dimensões, o tipo de tratamento em autoclave e os diferenciais de durabilidade do material..." 
                value={novo.descricao} 
                onChange={e => setNovo({...novo, descricao: e.target.value})} 
                className="w-full p-2.5 pl-9 bg-white border rounded-xl text-xs resize-none focus:outline-none" 
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button 
            type="button" 
            onClick={handleSalvarProduto}
            disabled={sincronizando || carregandoProdutos || !!erroCarregamento}
            className={`w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-2 shadow-sm text-white disabled:opacity-50 ${idEmEdicao ? 'bg-amber-600 hover:bg-amber-700' : 'bg-zinc-900 hover:bg-emerald-800'}`}
          >
            <Check className="w-4 h-4" /> {sincronizando ? 'Publicando...' : idEmEdicao ? 'Salvar Alterações' : 'Fixar na Vitrine'}
          </button>
        </div>
      </div>

      {/* VITRINE DE PRODUTOS — tabela modelo SG */}
      <div className="space-y-3">
        <h4 className="text-xs font-black uppercase text-zinc-400 tracking-wider border-b pb-2 flex flex-wrap items-center gap-2">
          Visualização do Catálogo Ativo ({produtos.length} Materiais)
          {sincronizando && <span className="text-amber-600 normal-case">Sincronizando com o servidor...</span>}
          {!sincronizando && nuvemOk === true && <span className="text-emerald-600 normal-case flex items-center gap-1"><Cloud className="w-3.5 h-3.5" /> Publicado para todos</span>}
          {!sincronizando && nuvemOk === false && <span className="text-rose-600 normal-case flex items-center gap-1"><CloudOff className="w-3.5 h-3.5" /> Só neste navegador — falha ao publicar</span>}
        </h4>

        {/* Busca, filtros e relatório rápido */}
        <div className="bg-white border border-zinc-200 rounded-2xl shadow-sm p-4 space-y-3">
          <div className="flex flex-col lg:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={busca}
                onChange={e => setBusca(e.target.value)}
                placeholder="Pesquisar registro: produto, descrição ou categoria"
                className="w-full min-h-11 px-3 py-2.5 pl-9 rounded-xl border border-zinc-200 bg-white text-base sm:text-sm text-zinc-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
            </div>
            <select
              aria-label="Filtrar por categoria"
              value={filtroCategoria}
              onChange={e => setFiltroCategoria(e.target.value)}
              className="min-h-11 px-3 py-2.5 rounded-xl border border-zinc-200 bg-white text-sm font-bold text-zinc-700 outline-none focus:border-emerald-500 lg:w-52"
            >
              <option value="todas">Todas as categorias</option>
              <option value="INNATURA">🌲 In Natura</option>
              <option value="TRATADO">🪵 Tratado (Autoclave)</option>
              <option value="RURAL">🚜 Mourão / Construção</option>
              <option value="LENHA">🔥 Lenha / Biomassa</option>
            </select>
            <select
              aria-label="Filtrar por situação"
              value={filtroSituacao}
              onChange={e => setFiltroSituacao(e.target.value)}
              className="min-h-11 px-3 py-2.5 rounded-xl border border-zinc-200 bg-white text-sm font-bold text-zinc-700 outline-none focus:border-emerald-500 lg:w-52"
            >
              <option value="todas">Todas as situações</option>
              <option value="visiveis">Visíveis no site</option>
              <option value="ocultos">Ocultos do site</option>
              <option value="abaixo-minimo">Abaixo do mínimo</option>
              <option value="sem-estoque">Sem estoque</option>
              <option value="saldo-negativo">Saldo negativo</option>
              <option value="sem-cadastro">Sem estoque cadastrado</option>
              <option value="promocao-vigente">Promoção vigente</option>
            </select>
            <button
              type="button"
              disabled={!temFiltro}
              onClick={() => { setBusca(''); setFiltroCategoria('todas'); setFiltroSituacao('todas'); }}
              className="min-h-11 inline-flex items-center justify-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 disabled:opacity-40 text-zinc-700 text-xs font-bold px-4 rounded-xl transition-all"
            >
              <X className="w-4 h-4" /> Limpar filtros
            </button>
          </div>
          <p className="text-sm text-zinc-600 font-medium border-t border-zinc-100 pt-3">
            <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500">
              Relatório rápido&nbsp;&nbsp;
            </span>
            <strong>{produtosFiltrados.length} produto(s)</strong> no filtro ·{' '}
            <strong>
              {produtosFiltrados.reduce((soma, prod) => soma + (resumoPorId[prod.id]?.estoqueAtual ?? 0), 0)} un.
            </strong>{' '}
            em estoque ·{' '}
            {produtosFiltrados.filter(prod => { const i = resumoPorId[prod.id]; return i && i.estoqueAtual !== null && i.estoqueAtual >= 0 && i.abaixoDoMinimo; }).length} abaixo do mínimo ·{' '}
            {produtosFiltrados.filter(prod => resumoPorId[prod.id]?.estoqueAtual === 0).length} sem estoque ·{' '}
            {produtosFiltrados.filter(prod => resumoPorId[prod.id]?.estoqueAtual === null).length} sem cadastro ·{' '}
            {produtosFiltrados.filter(prod => prod.visivel === false).length} oculto(s)
            {temFiltro && (
              <span className="text-zinc-400"> · filtro ativo sobre {produtos.length} produto(s) carregado(s)</span>
            )}
          </p>
        </div>

        {carregandoProdutos && (
          <div className="text-center py-12 text-zinc-400 text-xs font-medium border border-dashed rounded-2xl bg-zinc-50/50 animate-pulse">
            Carregando produtos do servidor...
          </div>
        )}
        {!carregandoProdutos && erroCarregamento && (
          <div className="text-center py-12 text-rose-600 text-xs font-medium border border-dashed border-rose-200 rounded-2xl bg-rose-50/50 space-y-3">
            <p>{erroCarregamento}</p>
            <button type="button" onClick={() => carregarProdutos()} className="bg-zinc-900 text-white px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider hover:bg-emerald-800 transition-colors">
              Tentar novamente
            </button>
          </div>
        )}
        {!carregandoProdutos && !erroCarregamento && produtos.length === 0 && (
          <div className="text-center py-12 text-zinc-400 text-xs font-medium border border-dashed rounded-2xl bg-zinc-50/50">
            Nenhum produto cadastrado na vitrine.
          </div>
        )}
        {!carregandoProdutos && !erroCarregamento && produtos.length > 0 && produtosFiltrados.length === 0 && (
          <div className="text-center py-12 text-zinc-400 text-xs font-medium border border-dashed rounded-2xl bg-zinc-50/50">
            Nenhum produto encontrado nesse filtro. Limpe os filtros para ver o catálogo inteiro.
          </div>
        )}
        {!carregandoProdutos && !erroCarregamento && produtosFiltrados.length > 0 && (
          <div className="space-y-3">
            {paginacao('topo')}
            <div className="relative bg-white border border-zinc-200 rounded-2xl shadow-sm">
              <div className="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-100">
                <h3 className="font-serif text-base font-black text-emerald-950">Madeiras e Estoque</h3>
                <span className="text-xs font-bold text-zinc-400">
                  Selecione um produto para ver as ações · clique na linha abre a edição
                </span>
                <div className="relative ml-auto">
                  <button
                    type="button"
                    aria-label="Mostrar ou ocultar colunas"
                    title="Mostrar ou ocultar colunas"
                    onClick={() => setMenuColunasAberto(v => !v)}
                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full border border-stone-200 bg-white text-stone-600 hover:border-emerald-700/40 hover:text-emerald-950"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                  {menuColunasAberto && (
                    <div className="absolute right-0 top-full z-30 mt-2 w-64 rounded-2xl border border-zinc-200 bg-white p-3 shadow-xl space-y-1">
                      <p className="px-1 pb-1 text-[11px] font-black uppercase tracking-wider text-zinc-500">
                        Colunas visíveis
                      </p>
                      {COLUNAS_PRODUTOS.map(coluna => (
                        <label
                          key={coluna.id}
                          className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-2 text-sm font-medium text-zinc-700 hover:bg-emerald-50"
                        >
                          <input
                            type="checkbox"
                            className="h-5 w-5 accent-emerald-900"
                            checked={!colunasOcultas.includes(coluna.id)}
                            onChange={e =>
                              setColunasOcultas(v =>
                                e.target.checked ? v.filter(x => x !== coluna.id) : [...v, coluna.id]
                              )
                            }
                          />
                          {coluna.rotulo}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1020px] text-sm">
                  <thead>
                    <tr className="bg-emerald-950 text-left text-[11px] font-black uppercase tracking-wider text-emerald-50">
                      <th className="w-12 px-3 py-3">
                        <input
                          type="checkbox"
                          aria-label="Selecionar produtos desta página"
                          className="h-5 w-5 accent-amber-500"
                          checked={todosPaginaSelecionados}
                          onChange={e =>
                            setSelecionados(v =>
                              e.target.checked
                                ? Array.from(new Set([...v, ...produtosPagina.map(prod => prod.id)]))
                                : v.filter(id => !produtosPagina.some(prod => prod.id === id))
                            )
                          }
                        />
                      </th>
                      {colunasVisiveis.map(coluna => (
                        <th key={coluna.id} className={`px-3 py-3 ${coluna.direita ? 'text-right' : ''}`}>
                          <button
                            type="button"
                            onClick={() => alternarOrdenacao(coluna.id)}
                            className={`inline-flex min-h-8 items-center gap-1 uppercase tracking-wider hover:text-amber-400 ${coluna.direita ? 'flex-row-reverse' : ''}`}
                            title={`Ordenar por ${coluna.rotulo}`}
                          >
                            {coluna.rotulo}
                            {ordenacao.campo === coluna.id &&
                              (ordenacao.direcao === 1 ? (
                                <ArrowUp className="w-3.5 h-3.5 text-amber-400" />
                              ) : (
                                <ArrowDown className="w-3.5 h-3.5 text-amber-400" />
                              ))}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {produtosPagina.map(prod => {
                      const selecionado = selecionados.includes(prod.id);
                      return (
                        <tr
                          key={prod.id}
                          onClick={() => handlePrepararEdicao(prod)}
                          className={`cursor-pointer border-b border-zinc-100 transition-colors hover:bg-emerald-50/60 ${
                            selecionado ? 'bg-emerald-50' : 'bg-white'
                          } ${idEmEdicao === prod.id ? 'ring-2 ring-inset ring-amber-400/40' : ''}`}
                        >
                          <td className="px-3 py-3" onClick={e => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`Selecionar produto ${prod.titulo}`}
                              className="h-5 w-5 accent-emerald-900"
                              checked={selecionado}
                              onChange={() => alternarSelecao(prod.id)}
                            />
                          </td>
                          {colunasVisiveis.map(coluna => (
                            <td key={coluna.id} className={`px-3 py-3 ${coluna.direita ? 'text-right' : ''}`}>
                              {celulaProduto(prod, coluna.id)}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            {paginacao('baixo')}
          </div>
        )}
      </div>

      {/* Barra inferior de ações ao selecionar (modelo SG).
          Escritas passam pelas mesmas travas de sempre:
          podeGravar + confirmação + sincronização que aborta
          sem ler o servidor antes de publicar. */}
      {selecionados.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-[70] px-3 pb-3 sm:px-6 sm:pb-5">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-2 rounded-3xl bg-emerald-950/95 p-3 shadow-2xl ring-1 ring-white/20 backdrop-blur">
            <span className="px-2 text-sm font-black text-white">
              {selecionados.length} produto(s) selecionado(s)
            </span>
            {produtoSelecionado && (
              <>
                <button type="button" onClick={() => handlePrepararEdicao(produtoSelecionado)} className={botaoBarraPrimario}>
                  <Edit2 className="w-4 h-4" /> Editar item
                </button>
                {!resumoPorId[produtoSelecionado.id] ? null : resumoPorId[produtoSelecionado.id].estoqueAtual === null ? (
                  <button
                    type="button"
                    onClick={() => handleAbrirMovimentacao(produtoSelecionado.id, 'ENTRADA')}
                    className={botaoBarra}
                  >
                    <Package className="w-4 h-4" /> Cadastrar estoque
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleAbrirMovimentacao(produtoSelecionado.id, 'ENTRADA')}
                      className={botaoBarra}
                    >
                      <Plus className="w-4 h-4" /> Entrada
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAbrirMovimentacao(produtoSelecionado.id, 'SAIDA')}
                      className={botaoBarra}
                    >
                      <Minus className="w-4 h-4" /> Saída
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => handleAlternarVisivel(produtoSelecionado.id)}
                  disabled={sincronizando}
                  className={botaoBarra}
                >
                  {produtoSelecionado.visivel === false ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  {produtoSelecionado.visivel === false ? 'Mostrar no site' : 'Ocultar do site'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeletar(produtoSelecionado.id)}
                  disabled={sincronizando}
                  className={botaoBarra}
                >
                  <Trash2 className="w-4 h-4" /> Excluir
                </button>
              </>
            )}
            {produtosSelecionados.length > 1 && produtosSelecionados.some(prod => prod.visivel === false) && (
              <button type="button" onClick={() => handleAlternarVisivelLote(true)} disabled={sincronizando} className={botaoBarra}>
                <Eye className="w-4 h-4" /> Mostrar ocultos ({produtosSelecionados.filter(prod => prod.visivel === false).length})
              </button>
            )}
            {produtosSelecionados.length > 1 && produtosSelecionados.some(prod => prod.visivel !== false) && (
              <button type="button" onClick={() => handleAlternarVisivelLote(false)} disabled={sincronizando} className={botaoBarra}>
                <EyeOff className="w-4 h-4" /> Ocultar visíveis ({produtosSelecionados.filter(prod => prod.visivel !== false).length})
              </button>
            )}
            {produtosSelecionados.length > 1 && (
              <button type="button" onClick={handleDeletarLote} disabled={sincronizando} className={botaoBarra}>
                <Trash2 className="w-4 h-4" /> Excluir selecionados ({produtosSelecionados.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelecionados([])}
              className="ml-auto min-h-11 inline-flex items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold text-emerald-50 hover:bg-white/10"
            >
              <X className="w-4 h-4" /> Limpar seleção
            </button>
          </div>
        </div>
      )}

      {/* 📦 Estoque do pátio — resumo, movimentações, mínimo e histórico */}
      <Estoque resumo={resumo} erroResumo={erroResumo} aoAtualizar={carregarResumo} abrirPara={abrirFormulario} aoAbrirConsumido={() => setAbrirFormulario(null)} />

    </div>
  );
}
