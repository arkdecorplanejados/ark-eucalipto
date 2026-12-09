'use client';

import { useState, useRef } from 'react';
import { Upload, Loader2, Save, Layout } from 'lucide-react';

interface ParallaxConfig {
  titulo: string;
  subtitulo: string;
  imagemUrl: string;
}

// 🟢 CORRIGIDO: Tipagem flexível na interface para aceitar todas as ramificações de Parallax do CMS
interface ComponenteProps {
  dados: {
    parallax?: {
      logistica?: ParallaxConfig;
      catalogo?: ParallaxConfig;
      faq?: ParallaxConfig;
      [key: string]: any;
    };
  };
  setDados: React.Dispatch<React.SetStateAction<any>>;
}

// Topo da página pública de produtos (banner/parallax).
// Antes vivia dentro de Produtos.tsx; na unificação (Opção A) virou
// aba própria do Gerenciar Site. O comportamento é o mesmo de antes:
// editar aqui muda o estado do Gerenciar Site e o botão
// "Publicar Mudanças" publica no servidor.
export default function TopoProdutos({ dados, setDados }: ComponenteProps) {
  const [carregandoBanner, setCarregandoBanner] = useState(false);
  const [salvandoLocal, setSalvandoLocal] = useState(false);

  const bannerInputRef = useRef<HTMLInputElement>(null);

  // Configurações atuais do banner do catálogo, vindas do estado do Gerenciar Site.
  const configBanner = dados?.parallax?.catalogo || { titulo: 'NOSSO CATÁLOGO', subtitulo: 'Madeira selecionada direto do pátio para a sua estrutura', imagemUrl: '' };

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

  const handleMudarBanner = (campo: keyof ParallaxConfig, valor: string) => {
    setDados((prev: any) => ({
      ...prev,
      parallax: {
        ...prev?.parallax,
        catalogo: {
          ...prev?.parallax?.catalogo,
          [campo]: valor
        }
      }
    }));
  };

  const handleTratarBanner = (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;

    setCarregandoBanner(true);
    const leitor = new FileReader();
    leitor.onloadend = () => {
      comprimirImagem(leitor.result as string, (resultadoCompactado) => {
        handleMudarBanner('imagemUrl', resultadoCompactado);
        setCarregandoBanner(false);
      });
    };
    leitor.readAsDataURL(arquivo);
  };

  const handleSalvarBannerDireto = () => {
    setSalvandoLocal(true);
try {
  const configExistente = localStorage.getItem('ark_eucalipto_config') || '{}';
  const objCompleto = JSON.parse(configExistente);

  const dadosAtualizados = {
    ...objCompleto,
    parallax: {
      ...objCompleto?.parallax,
      catalogo: configBanner
    }
  };

  localStorage.setItem('ark_eucalipto_config', JSON.stringify(dadosAtualizados));
  alert('Configurações do Parallax do Catálogo salvas com sucesso! A página pública já reflete a nova foto do topo.');
} catch (error) {
  alert('Erro ao salvar no banco local do navegador.');
} finally {
  setSalvandoLocal(false);
}
  };
  return (
    <div className="space-y-8 animate-fadeIn text-zinc-800">
      {/* CONFIGURAR TOPO PARALLAX */}
      <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-5 space-y-4">
        <h4 className="text-xs font-black uppercase text-zinc-700 tracking-wide flex items-center gap-1.5">
          <Layout className="w-4 h-4 text-emerald-700" /> Configurar Topo Parallax (Página de Produtos Públicos)
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Título Principal do Banner</label>
            <input 
              type="text" 
              placeholder="Ex: NOSSO CATÁLOGO" 
              value={configBanner.titulo} 
              onChange={e => handleMudarBanner('titulo', e.target.value)} 
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-bold" 
            />
          </div>
          <div className="md:col-span-8 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Subtítulo descritivo / Slogan</label>
            <input 
              type="text" 
              placeholder="Ex: Eucalipto de alta performance e durabilidade estrutural" 
              value={configBanner.subtitulo} 
              onChange={e => handleMudarBanner('subtitulo', e.target.value)} 
              className="w-full p-2.5 bg-white border rounded-xl text-xs font-medium" 
            />
          </div>
          <div className="md:col-span-12 space-y-1">
            <label className="text-[9px] font-black uppercase text-zinc-400">Imagem de Fundo do Parallax</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input type="file" ref={bannerInputRef} accept="image/*" onChange={handleTratarBanner} className="hidden" />
              <button 
                type="button" 
                disabled={carregandoBanner} 
                onClick={() => bannerInputRef.current?.click()} 
                className="flex bg-white hover:bg-zinc-100 border border-zinc-200 text-zinc-700 text-xs font-bold px-4 py-2.5 rounded-xl items-center justify-center gap-2 transition-all disabled:opacity-50 shrink-0"
              >
                {carregandoBanner ? <Loader2 className="w-4 h-4 animate-spin text-emerald-700" /> : <Upload className="w-4 h-4 text-zinc-500" />}
                <span>{configBanner.imagemUrl ? 'Fundo Carregado!' : 'Escolher Imagem do PC'}</span>
              </button>
              {/* 🎨 DESIGN: texto curto de status (antes a frase longa era
                  cortada) e flex-1 min-w-0 para o campo não empurrar o
                  botão para fora da tela. */}
              <input type="text" readOnly placeholder="Nenhum arquivo enviado" value={configBanner.imagemUrl ? "Imagem carregada" : ""} className="flex-1 min-w-0 p-2.5 bg-zinc-100/50 border border-zinc-200 rounded-xl text-xs font-medium text-zinc-400 pointer-events-none truncate select-none" />
            </div>
          </div>
        </div>
        <div className="flex justify-end pt-2 border-t border-zinc-200/60">
          <button 
            type="button" 
            disabled={salvandoLocal || carregandoBanner} 
            onClick={handleSalvarBannerDireto} 
            className="w-full sm:w-auto bg-zinc-900 text-white hover:bg-emerald-700 px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> {salvandoLocal ? 'Gravando...' : 'Salvar Configurações do Topo'}
          </button>
        </div>
      </div>
    </div>
  );
}
