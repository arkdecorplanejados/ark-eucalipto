'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

interface Produto {
  id: string;
  nome: string;
  categoria: string;
  visivel: boolean;
}

interface ConfigSite {
  whatsapp?: string;
  produtosVitrine?: Produto[];
}

interface RodoviasClienteProps {
  // 🟢 SSR (A5): WhatsApp já normalizado (só dígitos, com DDI 55)
  // e produtos de infraestrutura que o servidor já buscou. O
  // estado inicial é ESTE — não mais null/carregando — então o
  // H1, os diferenciais B2B e a lista já estão no HTML inicial.
  whatsappLimpoInicial: string;
  produtosInfraIniciais: { id: string; nome: string }[];
}

export default function RodoviasCliente({ whatsappLimpoInicial, produtosInfraIniciais }: RodoviasClienteProps) {
  const [config, setConfig] = useState<ConfigSite | null>({
    whatsapp: whatsappLimpoInicial,
    produtosVitrine: produtosInfraIniciais.map((p) => ({
      id: p.id,
      nome: p.nome,
      categoria: 'infraestrutura',
      visivel: true,
    })),
  });
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

    fetch(`${apiUrl}/api/site/config`)
      .then(res => res.json())
      .then(data => {
        setConfig(data);
        setCarregando(false);
      })
      .catch(err => {
        console.error("Erro ao carregar configurações de infraestrutura:", err);
        setCarregando(false);
      });
  }, []);

  if (carregando) {
    return (
      <div className="p-10 text-center font-black text-xs uppercase tracking-widest text-emerald-800 bg-stone-50 min-h-screen flex items-center justify-center animate-pulse">
        Carregando Soluções Industriais...
      </div>
    );
  }


  // Fallback configurado diretamente para a conta corporativa da Ark Eucalipto
  // 🔧 CORREÇÃO TELEFONE (2026-12-06): o número da configuração vem no
  // formato nacional ("77 99806-0448" → 11 dígitos) e o wa.me exige o DDI
  // 55. Garante o DDI como a CalculadoraMadeira já faz, senão o link sai
  // como wa.me/77998060448 (DDD 77 interpretado como código de país).
  const digitosWhatsapp = config?.whatsapp ? config.whatsapp.replace(/\D/g, '') : '';
  const whatsappLimpo = digitosWhatsapp
    ? (digitosWhatsapp.startsWith('55') ? digitosWhatsapp : `55${digitosWhatsapp}`)
    : '5577998060448';

  return (
    <div className="min-h-screen bg-stone-50 text-zinc-800 py-16 px-6 antialiased selection:bg-emerald-50 selection:text-emerald-900">
      <div className="max-w-5xl mx-auto space-y-12">

        {/* Header de Autoridade Corporativa */}
        <div className="space-y-4 text-center md:text-left">
          <Link
            href="/"
            className="text-xs font-black uppercase tracking-wider text-emerald-800 hover:text-emerald-900 inline-flex items-center gap-1 transition-colors"
          >
            ← Voltar para o Site Comercial
          </Link>
          <h1 className="text-4xl md:text-5xl font-serif font-black text-zinc-950 tracking-tight leading-tight">
            Atendimento a Construtoras e Obras Viárias
          </h1>
          <p className="text-zinc-600 max-w-3xl text-xs md:text-sm font-normal leading-relaxed">
            Fornecemos estacas de contenção, escoramentos pesados, pontaletes e pilares de eucalipto in natura de alta densidade para engenharia civil. Atendendo eixos logísticos da Bahia com faturamento direto do produtor, emissão de Nota Fiscal e total conformidade ambiental através do Documento de Origem Florestal (DOF).
          </p>
        </div>

        {/* Diferenciais B2B */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 bg-white p-8 rounded-3xl border border-stone-200/60 shadow-sm">
          <div className="space-y-1">
            <h4 className="font-black text-zinc-900 text-xs uppercase tracking-wider flex items-center gap-2">Cargas Fechadas</h4>
            <p className="text-xs text-zinc-500 font-normal leading-relaxed">Logística pesada e pátio centralizado para entrega contínua em frentes de obra rodoviárias.</p>
          </div>
          <div className="space-y-1">
            <h4 className="font-black text-zinc-900 text-xs uppercase tracking-wider flex items-center gap-2">Rigor Ambiental</h4>
            <p className="text-xs text-zinc-500 font-normal leading-relaxed">Segurança jurídica total para construtoras. Todo o volume transportado acompanha o selo ativo do DOF.</p>
          </div>
          <div className="space-y-1">
            <h4 className="font-black text-zinc-900 text-xs uppercase tracking-wider flex items-center gap-2">Densidade Mecânica</h4>
            <p className="text-xs text-zinc-500 font-normal leading-relaxed">Madeira bruta selecionada na fonte com excelente rigidez mecânica natural, ideal para suportar cargas estruturais.</p>
          </div>
        </div>
        {/* CTA — cotação corporativa via WhatsApp */}
        <div className="text-center">
          <a
            href={`https://wa.me/${whatsappLimpo}?text=${encodeURIComponent('Olá! Solicito cotação corporativa B2B para obra viária.')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="bg-emerald-800 text-white text-xs font-black uppercase tracking-wider px-8 py-4 rounded-xl hover:bg-emerald-900 transition-colors shadow-sm inline-block"
          >
            Solicitar cotação corporativa
          </a>
        </div>


      </div>
    </div>
  );
}
