'use client';

import { useState, useEffect } from 'react';
import { X, Mail, ShieldCheck } from 'lucide-react';
// 📬 Isca de e-mail marketing (rota nova, com aceite registrado).
import { capturarEmail, TEXTO_ACEITE_EMAIL } from '@/components/CapturaEmail';

export default function NewsletterPopup() {
  const [aberto, setAberto] = useState(false);
  const [email, setEmail] = useState('');
  const [aceite, setAceite] = useState(false);
  const [status, setStatus] = useState<'ocioso' | 'carregando' | 'sucesso' | 'erro'>('ocioso');
  const [erro, setErro] = useState('');

  useEffect(() => {
    // 📱 Bloqueio Mobile: Se for celular (tela menor que 768px), nem ativa o pop-up
    if (window.innerWidth < 768) return;

    const jaInteragiu = localStorage.getItem('ark_newsletter_popup');
    if (!jaInteragiu) {
      // ⏱️ Gatilho Inteligente: Ativa o pop-up após 5 segundos de navegação
      const timer = setTimeout(() => setAberto(true), 5000);
      return () => clearTimeout(timer);
    }
  }, []);

  const fecharPopup = () => {
    setAberto(false);
    localStorage.setItem('ark_newsletter_popup', 'fechado');
  };

  const handleInscricao = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setStatus('erro');
      setErro('Informe um e-mail válido para receber a tabela.');
      return;
    }
    if (!aceite) {
      setStatus('erro');
      setErro('Marque a caixinha de aceite para confirmar que quer receber os e-mails.');
      return;
    }

    setStatus('carregando');
    setErro('');
    try {
      // 📬 Rota nova de captura: vai com aceite + texto aceito
      // (prova do consentimento), origem 'popup'.
      await capturarEmail({ email, origem: 'popup' });
      setStatus('sucesso');
      localStorage.setItem('ark_newsletter_popup', 'inscrito');
      setTimeout(() => setAberto(false), 3000);
    } catch (err) {
      console.error('❌ Falha na captura de e-mail do pop-up:', err);
      setStatus('erro');
      setErro('Não foi possível cadastrar agora. Confira o e-mail e tente de novo em instantes.');
    }
  };

  if (!aberto) return null;

  return (
    <div className="fixed inset-0 bg-zinc-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fadeIn">
      <div className="bg-white border border-zinc-200 w-full max-w-lg rounded-2xl overflow-hidden shadow-2xl grid grid-cols-1 md:grid-cols-12 relative">
        
        <button 
          onClick={fecharPopup}
          className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-950 transition-colors z-10"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Bloco Monólito Assimétrico Premium */}
        <div className="hidden md:flex md:col-span-4 bg-zinc-950 p-6 flex-col justify-between border-r border-zinc-900 relative">
          <span className="w-2 h-2 rounded-full bg-emerald-400 block shadow-md shadow-emerald-400/50" />
          <p className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest leading-tight">
            Ark // Inteligência
          </p>
        </div>

        <div className="col-span-12 md:col-span-8 p-8 flex flex-col justify-center">
          {status === 'sucesso' ? (
            <div className="text-center space-y-3 py-6 animate-fadeIn">
              <div className="w-12 h-12 bg-emerald-50 rounded-full flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6 text-emerald-600" />
              </div>
              <h4 className="text-base font-serif font-bold text-zinc-900">Pronto, você entrou para a lista!</h4>
              <p className="text-[11px] text-zinc-500">A tabela de bitolas e preços chega no seu e-mail. No máximo 2 e-mails por mês.</p>
            </div>
          ) : (
            <form onSubmit={handleInscricao} noValidate className="space-y-5">
              <div className="space-y-1">
                <span className="text-[9px] font-black uppercase text-emerald-700 tracking-widest bg-emerald-50 px-2 py-0.5 rounded">
                  Tabela de bitolas e preços
                </span>
                <h3 className="text-xl font-serif font-medium text-zinc-900 tracking-tight pt-1">
                  Receba a tabela de bitolas e preços por e-mail
                </h3>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Mourões in natura e tratado, com preço — e dicas práticas para a sua cerca, direto na sua caixa de entrada.
                </p>
              </div>

              <div className="space-y-3">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Seu melhor e-mail"
                  className="w-full bg-white border border-zinc-200 rounded-xl px-4 py-3 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-zinc-950 focus:ring-4 focus:ring-zinc-950/5 font-medium"
                />

                <label htmlFor="aceite-newsletter-popup" className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    id="aceite-newsletter-popup"
                    type="checkbox"
                    checked={aceite}
                    onChange={(e) => setAceite(e.target.checked)}
                    className="mt-0.5 w-4 h-4 shrink-0 accent-emerald-800"
                  />
                  <span className="text-[11px] text-zinc-500 leading-relaxed">
                    {TEXTO_ACEITE_EMAIL}
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={status === 'carregando'}
                  className="w-full h-11 bg-zinc-950 hover:bg-zinc-800 text-white font-bold text-[11px] uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Mail className="w-3.5 h-3.5" />
                  {status === 'carregando' ? 'Enviando...' : 'Quero receber'}
                </button>

                {status === 'erro' && (
                  <p role="alert" className="text-[11px] font-bold text-rose-600">
                    {erro}
                  </p>
                )}
              </div>
            </form>
          )}
        </div>

      </div>
    </div>
  );
}