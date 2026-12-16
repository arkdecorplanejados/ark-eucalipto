'use client';

import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import Header from '@/components/Header';
import BannerAviso from '@/components/BannerAviso';
// 📍 A3 (Pacote Admin 8): captura ?origem=/utm_source na chegada.
import { capturarOrigemDaUrl } from '@/lib/origem';
import Footer from '@/components/Footer';
// 🟢 ETAPA 4: Carrinho disponível em todas as páginas públicas
import { CarrinhoProvider } from '@/contexts/CarrinhoContext';

const NewsletterPopup = dynamic(() => import('@/components/NewsletterPopup'), {
  ssr: false,
});

// 🟢 Dados de fallback para Header e Footer renderizarem imediatamente no SSR
const CONFIG_LAYOUT_FALLBACK = {
  nome: 'Ark Eucalipto',
  whatsapp: '5577998060448',
  email: 'contato@arkeucalipto.com.br',
  endereco: 'Vitória da Conquista - BA',
  redes: {
    instagram: 'https://instagram.com/arkeucalipto',
  },
};

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  const [menuAberto, setMenuAberto] = useState(false);
  const [config, setConfig] = useState<any>(CONFIG_LAYOUT_FALLBACK);

  useEffect(() => {
    // 📍 A3: guarda a origem da visita na sessão (primeira vence).
    capturarOrigemDaUrl();
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

    fetch(`${apiUrl}/api/site/config`)
      .then((res) => res.json())
      .then((data) => {
        if (data && typeof data === 'object') {
          setConfig((prev: any) => ({ ...prev, ...data }));
        }
      })
      .catch((err) => console.error('Erro no barramento de dados do Layout:', err));
  }, []);

  // 🔧 CORREÇÃO TELEFONE (2026-12-06): o número da configuração vem no
  // formato nacional ("77 99806-0448" → 11 dígitos) e o wa.me exige o DDI
  // 55. Garante o DDI como a CalculadoraMadeira já faz, senão o link sai
  // como wa.me/77998060448 (DDD 77 interpretado como código de país).
  const digitosWhatsapp = config?.whatsapp?.replace(/\D/g, '') || '';
  const whatsappLimpo = digitosWhatsapp
    ? (digitosWhatsapp.startsWith('55') ? digitosWhatsapp : `55${digitosWhatsapp}`)
    : '5577998060448';

  return (
    <CarrinhoProvider>
    <div className="min-h-screen bg-stone-50 text-zinc-800 font-sans flex flex-col justify-between selection:bg-emerald-50 selection:text-emerald-800">
      {/* 📣 Banner de aviso editável no painel (só aparece ligado) */}
      <BannerAviso banner={config?.bannerAviso} />
      <Header 
        config={config} 
        whatsappLimpo={whatsappLimpo} 
        menuAberto={menuAberto} 
        setMenuAberto={setMenuAberto} 
      />

      <main className="flex-grow">
        {children}
      </main>

      <Footer dados={config} />

      <NewsletterPopup />
    </div>
    </CarrinhoProvider>
  );
}
