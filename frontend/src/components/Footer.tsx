'use client';

import { useState } from 'react';
import { Mail, Phone, MapPin, Trees, ArrowUpRight, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
// 📬 Isca de e-mail marketing (rota nova, com aceite registrado).
import { capturarEmail, TEXTO_ACEITE_EMAIL } from '@/components/CapturaEmail';

interface FooterProps {
  dados?: {
    descricaoSite?: string;
    whatsapp?: string;
    email?: string;
    endereco?: string;
  };
}

export default function Footer({ dados }: FooterProps) {
  const anoAtual = new Date().getFullYear();
  
  const [emailNews, setEmailNews] = useState('');
  const [aceiteNews, setAceiteNews] = useState(false);
  const [statusNews, setStatusNews] = useState<'ocioso' | 'carregando' | 'sucesso' | 'erro'>('ocioso');
  const [erroNews, setErroNews] = useState('');

  const descricao = dados?.descricaoSite || "Soluções sustentáveis em madeira bruta, escoramentos e biomassa, com entrega para todo o Brasil, direto do produtor em Vitória da Conquista (BA).";
  // 🔧 CORREÇÃO TELEFONE (2026-12-06): normaliza para o formato nacional
  // (DDD + número, 11 dígitos) antes de montar o link. O valor da
  // configuração pode vir com o DDI 55 ("5577998060448"); como o link
  // abaixo prefixa "55", sem isso o link saía com o 55 duplicado.
  // Número de cotação confirmado: (77) 99806-0448.
  const normalizarWhatsappNacional = (num: string) => {
    const digitos = num.replace(/\D/g, '');
    return digitos.replace(/^55(\d{11})$/, '$1');
  };
  const whatsappPuro = normalizarWhatsappNacional(dados?.whatsapp || "77998060448");
  const emailValido = dados?.email || "contato@arkdecor.com.br";
  const enderecoValido = dados?.endereco || "Vitória da Conquista - BA";

  const formatarWhatsapp = (num: string) => {
    const limpo = num.replace(/\D/g, '');
    if (limpo.length === 11) {
      return `(${limpo.substring(0, 2)}) ${limpo.substring(2, 7)}-${limpo.substring(7)}`;
    }
    return num;
  };

  const handleInscricaoNews = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNews.trim())) {
      setStatusNews('erro');
      setErroNews('Informe um e-mail válido para receber a tabela.');
      return;
    }
    if (!aceiteNews) {
      setStatusNews('erro');
      setErroNews('Marque a caixinha de aceite para confirmar que quer receber os e-mails.');
      return;
    }

    setStatusNews('carregando');
    setErroNews('');
    try {
      // 📬 Rota nova de captura: vai com aceite + texto aceito
      // (prova do consentimento), origem 'rodape'.
      await capturarEmail({ email: emailNews, origem: 'rodape' });
      setStatusNews('sucesso');
      setEmailNews('');
      setAceiteNews(false);
      setTimeout(() => setStatusNews('ocioso'), 6000);
    } catch (err) {
      console.error('❌ Falha na captura de e-mail do rodapé:', err);
      setStatusNews('erro');
      setErroNews('Não foi possível cadastrar agora. Confira o e-mail e tente de novo em instantes.');
    }
  };

  return (
    <footer className="bg-zinc-950 text-zinc-400 border-t border-zinc-900 antialiased font-sans">
      
      {/* 📬 BLOCO PREMIUM DE NEWSLETTER INTEGRADO */}
      <div className="border-b border-zinc-900/60 bg-zinc-950/40">
        <div className="max-w-7xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          
          <div className="md:col-span-5 space-y-1.5">
            <h3 className="text-xl font-serif font-light tracking-tight text-zinc-100 leading-tight">
              Receba a tabela de bitolas e preços por e-mail
            </h3>
            <p className="text-[11px] text-zinc-400 font-normal leading-relaxed max-w-xs">
              Mourões in natura e tratado, com preço — e dicas práticas para a sua cerca.
            </p>
          </div>

          <div className="md:col-span-7 space-y-2">
            <form onSubmit={handleInscricaoNews} noValidate className="flex flex-col gap-2.5 max-w-xl">
              <div className="flex flex-col sm:flex-row gap-2">
                <label htmlFor="email-newsletter" className="sr-only">
                  Seu melhor e-mail corporativo ou pessoal
                </label>
                <input
                  id="email-newsletter"
                  type="email"
                  required
                  value={emailNews}
                  onChange={(e) => setEmailNews(e.target.value)}
                  placeholder="Seu melhor e-mail"
                  className="flex-1 bg-zinc-900/40 border border-zinc-800/80 rounded-xl px-4 py-3 text-xs text-white placeholder-zinc-400 focus:outline-none focus:border-zinc-600 focus:ring-4 focus:ring-zinc-600/5 font-medium transition-all"
                />
                <button 
                  type="submit"
                  disabled={statusNews === 'carregando'}
                  className="bg-white hover:bg-zinc-200 text-zinc-950 font-bold text-[11px] uppercase tracking-wider px-6 h-11 sm:h-auto rounded-xl transition-all whitespace-nowrap disabled:bg-zinc-800 disabled:text-zinc-500"
                >
                  {statusNews === 'carregando' ? 'Enviando...' : 'Quero receber'}
                </button>
              </div>
              <label htmlFor="aceite-newsletter-rodape" className="flex items-start gap-2.5 cursor-pointer">
                <input
                  id="aceite-newsletter-rodape"
                  type="checkbox"
                  checked={aceiteNews}
                  onChange={(e) => setAceiteNews(e.target.checked)}
                  className="mt-0.5 w-4 h-4 shrink-0 accent-emerald-600"
                />
                <span className="text-[11px] text-zinc-400 leading-relaxed">
                  {TEXTO_ACEITE_EMAIL}
                </span>
              </label>
            </form>
            {statusNews === 'sucesso' && (
              <p role="status" className="text-[11px] text-emerald-400 font-medium animate-fadeIn">
                ✓ Pronto, você entrou para a lista! A tabela de bitolas e preços chega no seu e-mail.
              </p>
            )}
            {statusNews === 'erro' && (
              <p role="alert" className="text-[11px] text-rose-400 font-medium animate-fadeIn">
                {erroNews}
              </p>
            )}
          </div>
          
        </div>
      </div>

      {/* 🌲 SEÇÃO PRINCIPAL DO RODAPÉ */}
      <div className="max-w-7xl mx-auto px-6 py-12 md:py-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12">
          
          {/* COLUNA 1: LOGO E DESCRIÇÃO */}
          <div className="md:col-span-4 space-y-4">
            <div className="flex items-center gap-2 text-white font-serif font-black tracking-tight text-lg">
              <div className="w-8 h-8 bg-emerald-950 border border-emerald-800 rounded-lg flex items-center justify-center text-emerald-400 shadow-sm">
                <Trees className="w-4 h-4" />
              </div>
              <span>ARK EUCALIPTO</span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed font-normal max-w-sm">
              {descricao}
            </p>
          </div>

          {/* COLUNA 2: NAVEGAÇÃO / LINKS RÁPIDOS */}
          <div className="md:col-span-2 space-y-3">
            <h4 className="text-[10px] font-black uppercase text-zinc-200 tracking-widest border-b border-zinc-900 pb-1.5">
              Navegação
            </h4>
            <ul className="space-y-2 text-xs font-medium">
              {[
                { label: 'Início', href: '/' },
                { label: 'Produtos', href: '/produtos' },
                { label: 'Calculadora de mourões', href: '/#calculadora' },
                { label: 'Guia de bitolas', href: '/guia-de-bitolas' },
                { label: 'In natura ou tratado?', href: '/mourao-in-natura-ou-tratado' },
                { label: 'Quantos mourões p/ 100 m?', href: '/quantos-mouroes-para-100-metros-de-cerca' },
                { label: 'Mourão em Vitória da Conquista', href: '/mourao-de-eucalipto-em-vitoria-da-conquista' },
                { label: 'Escora para laje (empresas)', href: '/escora-de-eucalipto-para-laje' },
                { label: 'Cercamento de rodovias e obras', href: '/mourao-para-cercamento-de-rodovias-e-obras' },
                { label: 'Mourão para cerca de gado', href: '/mourao-para-cerca-de-gado' },
                { label: 'Acompanhar pedido', href: '/acompanhar' },
                { label: 'Diferenciais', href: '/diferenciais' },
                { label: 'Dúvidas (FAQ)', href: '/faq' },
                // 🟢 ADICIONADO: Link mapeado apontando para a nova rota institucional
                { label: 'Privacidade', href: '/politica-de-privacidade' },
                // 🟢 ETAPA 4: Política de devolução (exigida para a loja do Instagram)
                { label: 'Devoluções e Trocas', href: '/politica-de-devolucao' }
              ].map((link, idx) => (
                <li key={idx}>
                  <Link 
                    href={link.href} 
                    className="hover:text-emerald-400 transition-colors inline-flex items-center gap-0.5 group"
                  >
                    {link.label}
                    <ArrowUpRight className="w-2.5 h-2.5 opacity-0 group-hover:opacity-100 transition-opacity text-emerald-500" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* COLUNA 3: CONTATO COMERCIAL */}
          <div className="md:col-span-3 space-y-3">
            <h4 className="text-[10px] font-black uppercase text-zinc-200 tracking-widest border-b border-zinc-900 pb-1.5">
              Contato Comercial
            </h4>
            <ul className="space-y-2.5 text-xs font-medium">
              <li>
                <a 
                  href={`https://wa.me/55${whatsappPuro.replace(/\D/g, '')}`} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  aria-label={`Falar com suporte Ark Eucalipto pelo WhatsApp no número ${formatarWhatsapp(whatsappPuro)}`}
                  className="flex items-start gap-2 hover:text-white transition-colors group"
                >
                  <Phone className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                  <div className="space-y-0.5">
                    <span className="block text-[10px] text-zinc-600 font-black uppercase tracking-tight">WhatsApp</span>
                    <span className="text-zinc-300 font-mono">{formatarWhatsapp(whatsappPuro)}</span>
                  </div>
                </a>
              </li>
              <li>
                <a 
                  href={`mailto:${emailValido}`} 
                  aria-label={`Enviar e-mail corporativo para ${emailValido}`}
                  className="flex items-start gap-2 hover:text-white transition-colors group"
                >
                  <Mail className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                  <div className="space-y-0.5">
                    <span className="block text-[10px] text-zinc-600 font-black uppercase tracking-tight">E-mail</span>
                    <span className="text-zinc-300 font-mono select-all">{emailValido}</span>
                  </div>
                </a>
              </li>
            </ul>
          </div>

          {/* COLUNA 4: LOCALIZAÇÃO */}
          <div className="md:col-span-3 space-y-3">
            <h4 className="text-[10px] font-black uppercase text-zinc-200 tracking-widest border-b border-zinc-900 pb-1.5">
              Onde Estamos
            </h4>
            <div className="flex items-start gap-2 text-xs">
              <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="text-zinc-200 font-bold block">{enderecoValido}</span>
                {/* 🟢 SEO (A11): endereço completo (NAP) idêntico ao Perfil
                    da Empresa no Google — o site só mostrava a cidade.
                    Link para o Maps com o endereço do pátio. */}
                <a
                  href="https://www.google.com/maps/search/?api=1&query=Ark+Eucalipto+Rua+B+Ibirapuera+Vit%C3%B3ria+da+Conquista+BA"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-emerald-400 hover:text-emerald-300 font-medium leading-relaxed block"
                >
                  Rua B, quadra A, lote 06 — Ibirapuera, Vitória da Conquista, BA — CEP 45075-375 · Ver no Google Maps
                </a>
                <span className="text-[11px] text-zinc-500 font-normal leading-relaxed block">
                  Atendimento estratégico voltado a Canteiros de Obra, Construtoras e Indústrias da região.
                </span>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* 📑 DIREITOS AUTORAIS */}
      <div className="border-t border-zinc-900 bg-black/40 py-5 text-[10px] font-medium text-zinc-600 tracking-wide">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-zinc-700" />
            <span>&copy; {anoAtual} Ark Eucalipto. Todos os direitos reservados.</span>
          </div>
          <div className="flex items-center gap-1">
            <span>Desenvolvido por</span>
            <span className="text-zinc-500 font-black tracking-tighter hover:text-emerald-500 transition-colors cursor-pointer">
              Ark Decor Mídia
            </span>
          </div>
        </div>
      </div>

    </footer>
  );
      }
