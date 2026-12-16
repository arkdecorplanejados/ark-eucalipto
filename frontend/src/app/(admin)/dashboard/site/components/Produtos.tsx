'use client';

import { useState, useEffect, useRef } from 'react';
import { Plus, Trash2, Image, FileText, Check, Upload, Loader2, Edit2, X, Cloud, CloudOff, Eye, EyeOff, Minus, Package } from 'lucide-react';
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

  // Mapa produtoId → resumo, para a coluna de estoque dos cartões.
  const resumoPorId: Record<string, ResumoEstoque> = {};
  (resumo || []).forEach((r) => { resumoPorId[r.produtoId] = r; });

  return (
    <div className="space-y-8 animate-fadeIn text-zinc-800">
      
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

      {/* VITRINE DE PRODUTOS */}
      <div className="space-y-3">
        <h4 className="text-xs font-black uppercase text-zinc-400 tracking-wider border-b pb-2 flex items-center gap-2">
          Visualização do Catálogo Ativo ({produtos.length} Materiais)
          {sincronizando && <span className="text-amber-600 normal-case">Sincronizando com o servidor...</span>}
          {!sincronizando && nuvemOk === true && <span className="text-emerald-600 normal-case flex items-center gap-1"><Cloud className="w-3.5 h-3.5" /> Publicado para todos</span>}
          {!sincronizando && nuvemOk === false && <span className="text-rose-600 normal-case flex items-center gap-1"><CloudOff className="w-3.5 h-3.5" /> Só neste navegador — falha ao publicar</span>}
        </h4>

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
        {!carregandoProdutos && !erroCarregamento && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 min-w-0">
          {produtos.map((prod) => (
            <div
              key={prod.id}
              className={`bg-white border rounded-2xl overflow-hidden shadow-sm hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group min-w-0 ${idEmEdicao === prod.id ? 'border-amber-400 ring-2 ring-amber-400/20' : 'border-zinc-200'}`}
            >
              <div className="h-44 w-full bg-zinc-50 overflow-hidden relative border-b border-zinc-100 flex items-center justify-center text-zinc-300">
                {prod.imagemUrl ? (
                  <img 
                    src={prod.imagemUrl} 
                    alt={prod.titulo}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1.5">
                    <Image className="w-6 h-6 stroke-[1.5] text-zinc-400" />
                    <span className="text-[10px] font-bold text-zinc-400 tracking-wide uppercase">Sem foto do lote</span>
                  </div>
                )}
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-2.5">
                  <div>
                    <span className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded border ${
                      prod.categoria === 'INNATURA' ? 'bg-teal-50 text-teal-700 border-teal-100' :
                      prod.categoria === 'TRATADO' ? 'bg-emerald-50 text-emerald-800 border-emerald-100 font-extrabold' :
                      prod.categoria === 'RURAL' ? 'bg-amber-50 text-amber-800 border-amber-100' : 
                      'bg-orange-50 text-orange-800 border-orange-100'
                    }`}>
                      {prod.categoria === 'TRATADO' ? '🪵 TRATADO AUTOCLAVE' : 
                       prod.categoria === 'INNATURA' ? '🌲 IN NATURA' :
                       prod.categoria === 'RURAL' ? '🚜 MOURÃO / CONSTRUÇÃO' : '🔥 LENHA / BIOMASSA'}
                    </span>
                    {prod.etiqueta === 'promocao' && (
              <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded border bg-amber-100 text-amber-800 border-amber-200">
              🏷️ Promoção</span>
              )}
                    {prod.etiqueta === 'baixou-preco' && (
              <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded border bg-emerald-100 text-emerald-800 border-emerald-200">
              📉 Baixou preço</span>
              )}
                    {prod.visivel === false && (
                      <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded border bg-zinc-200 text-zinc-600 border-zinc-300">
                        Oculto
                      </span>
                    )}
                  </div>

                  <h5 className="text-sm font-serif font-black text-zinc-900 leading-tight group-hover:text-emerald-800 transition-colors break-words">
                    {prod.titulo}
                  </h5>

                  <p className="text-[11px] text-zinc-500 font-normal leading-relaxed break-words">
                    {prod.descricao}
                  </p>

                  {/* 💲 Preço em campo próprio (etapa 3) */}
                  {/* 🎨 DESIGN: espaço explícito {' '} entre o valor e
                      "a peça" — antes alguns cartões mostravam
                      "R$ 7,00a peça" sem espaço. */}
                  {(() => { const v = String(prod.preco || '').trim(); const preco = v && v.toLowerCase() !== 'sob consulta' ? (v.startsWith('R$') ? v : `R$ ${v}`) : null; return preco ? (
                    <p className="text-base font-black text-emerald-800 leading-none pt-1">
                      {preco}{' '}<span className="text-[11px] font-bold text-zinc-500">a peça</span>
                    </p>
                  ) : (
                    <p className="text-xs font-bold text-zinc-500 pt-1">Sob consulta</p>
                  ); })()}
                  {/* 🏷️ G3: situação da promoção cadastrada */}
                  {(() => {
                    const status = statusPromocao(prod);
                    if (!status) return null;
                    const promoCentavos = precoTextoParaCentavos(prod.precoPromocional);
                    const precoPromo = promoCentavos !== null ? formatarCentavos(promoCentavos) : prod.precoPromocional;
                    const periodo = [
                      formatarDataCompleta(prod.promocaoInicio) ? `de ${formatarDataCompleta(prod.promocaoInicio)}` : '',
                      formatarDataCompleta(prod.promocaoFim) ? `até ${formatarDataCompleta(prod.promocaoFim)}` : '',
                    ].filter(Boolean).join(' ');
                    const rotulo = status === 'vigente' ? '🏷️ Promoção vigente'
                      : status === 'agendada' ? '🗓️ Promoção agendada'
                      : status === 'encerrada' ? 'Promoção encerrada'
                      : '⚠️ Promoção inválida — confira preço/datas';
                    const cor = status === 'vigente' ? 'bg-amber-100 text-amber-800 border-amber-200'
                      : status === 'agendada' ? 'bg-sky-100 text-sky-800 border-sky-200'
                      : status === 'encerrada' ? 'bg-zinc-100 text-zinc-500 border-zinc-200'
                      : 'bg-rose-100 text-rose-800 border-rose-200';
                    return (
                      <p className={`inline-block text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded border ${cor}`}>
                        {rotulo}: {precoPromo}{periodo ? ` · ${periodo}` : ''}
                      </p>
                    );
                  })()}
                </div>

                {/* 📦 Estoque do pátio (resumo de GET /api/estoque/resumo) */}
                {(() => {
                  const item = resumoPorId[prod.id];
                  if (!resumo) {
                    return (
                      <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-[11px] font-bold text-zinc-400">
                        {erroResumo ? 'Estoque indisponível.' : 'Carregando estoque...'}
                        {erroResumo && (
                          <button type="button" onClick={() => carregarResumo()} className="ml-2 text-emerald-700 underline">Tentar novamente</button>
                        )}
                      </div>
                    );
                  }
                  if (!item) return null;
                  return (
                    <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-zinc-600 flex items-center gap-1.5">
                          <Package className="w-3.5 h-3.5 text-zinc-400" />
                          Estoque: {item.estoqueAtual === null ? '—' : `${item.estoqueAtual} un.`}
                        </span>
                        {item.estoqueAtual !== null && item.estoqueAtual < 0 && (
                          <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded border bg-rose-100 text-rose-800 border-rose-200">Saldo negativo</span>
                        )}
                        {item.estoqueAtual !== null && item.estoqueAtual >= 0 && item.abaixoDoMinimo && (
                          <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded border bg-amber-100 text-amber-800 border-amber-200">Abaixo do mínimo</span>
                        )}
                        {item.estoqueAtual === 0 && (
                          <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded border bg-rose-100 text-rose-800 border-rose-200">Sem estoque</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {item.estoqueAtual === null ? (
                          <button type="button" onClick={() => handleAbrirMovimentacao(prod.id, 'ENTRADA')} className="flex-1 bg-emerald-700 text-white hover:bg-emerald-800 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors">
                            Cadastrar estoque
                          </button>
                        ) : (
                          <>
                            <button type="button" onClick={() => handleAbrirMovimentacao(prod.id, 'ENTRADA')} className="flex-1 bg-white border border-zinc-200 hover:border-emerald-600 hover:text-emerald-800 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-1">
                              <Plus className="w-3 h-3" /> Entrada
                            </button>
                            <button type="button" onClick={() => handleAbrirMovimentacao(prod.id, 'SAIDA')} className="flex-1 bg-white border border-zinc-200 hover:border-rose-500 hover:text-rose-700 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-1">
                              <Minus className="w-3 h-3" /> Saída
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })()}

                <div className="flex items-center gap-2 pt-1">
                  <button 
                    type="button" 
                    onClick={() => handlePrepararEdicao(prod)}
                    className="flex-1 bg-zinc-100 text-zinc-800 hover:bg-zinc-900 hover:text-white py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Edit2 className="w-3 h-3" /> Editar Item
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAlternarVisivel(prod.id)}
                    title={prod.visivel === false ? 'Mostrar no site público' : 'Ocultar do site público'}
                    className="p-1.5 text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100 border border-transparent hover:border-zinc-200 rounded-xl transition-all"
                  >
                    {prod.visivel === false ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <button 
                    type="button" 
                    onClick={() => handleDeletar(prod.id)}
                    className="p-1.5 text-zinc-300 hover:text-rose-500 hover:bg-rose-50 border border-transparent hover:border-rose-100 rounded-xl transition-all"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}

          {produtos.length === 0 && (
            <div className="col-span-full text-center py-12 text-zinc-400 text-xs font-medium border border-dashed rounded-2xl bg-zinc-50/50">
              Nenhum produto cadastrado na vitrine.
            </div>
          )}
        </div>
        )}
      </div>

      {/* 📦 Estoque do pátio — resumo, movimentações, mínimo e histórico */}
      <Estoque resumo={resumo} erroResumo={erroResumo} aoAtualizar={carregarResumo} abrirPara={abrirFormulario} aoAbrirConsumido={() => setAbrirFormulario(null)} />

    </div>
  );
}
