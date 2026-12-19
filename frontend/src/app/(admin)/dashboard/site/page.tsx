'use client';

import { useState, useEffect } from 'react';
import Geral from './components/Geral';
import Slides from './components/Slides';
import TopoProdutos from './components/TopoProdutos';
import Pedidos from './components/Pedidos'; // 🟢 ETAPA 4: Visão de pedidos da loja
import CotacoesFrete from './components/CotacoesFrete'; // 🚚 Frete primeiro: cotações de frete (C3)
import NotasFiscais from './components/NotasFiscais';
import Calendario from './components/Calendario'; 
import Diferenciais from './components/Diferenciais'; 
import FAQAdmin from './components/FAQ'; 
import NavbarAdmin from './components/NavbarAdmin'; // 🟢 Importação do Gestor de Navbar
import PaginasSite from './components/PaginasSite'; // 📄 Páginas Guias + B2B editáveis
import { apiFetch } from '@/services/api';
import { obterPerfilGuardado, temPermissao, type PerfilSessao, type Permissao } from '@/lib/permissoes';

// 🟢 URL DINÂMICA NO TOPO: Detecta automaticamente se deve usar a Render ou o localhost
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function CMSPage() {
  // Define 'geral' como a aba padrão inicial
  const [abaAtiva, setAbaAtiva] = useState<string>('geral');

  // 👥 ADMINISTRADORES: cada aba exige a permissão da sua área
  // (conteúdo = site, Pedidos/Frete = pedidos, Notas Fiscais =
  // fiscal). Quem só tem 'pedidos' entra direto nas abas de
  // pedidos, sem ver o editor do site. O perfil vem da sessão
  // guardada no login/validação do layout.
  const [perfil, setPerfil] = useState<PerfilSessao | null>(null);
  const permissaoDaAba: Record<string, Permissao> = {
    geral: 'site',
    navbar: 'site',
    notas: 'fiscal',
    calendario: 'site',
    topo: 'site',
    pedidos: 'pedidos',
    frete: 'pedidos',
    slides: 'site',
    diferenciais: 'site',
    faq: 'site',
    paginas: 'site',
  };
  const abaPermitida = (id: string, quem: PerfilSessao | null = perfil) =>
    temPermissao(quem, permissaoDaAba[id] || 'site');

  // 🧭 PACOTE ADMIN 1: permite abrir direto numa aba pelo link
  // (ex.: /dashboard/site?aba=pedidos vindo da fila "Precisa de
  // você" do Painel Geral). Só aceita abas conhecidas — e, com
  // permissões, só as da área da pessoa; sem aba no link (ou
  // com aba proibida), abre na primeira aba permitida.
  useEffect(() => {
    const quem = obterPerfilGuardado();
    setPerfil(quem);
    const aba = new URLSearchParams(window.location.search).get('aba');
    const ordem = ['geral', 'navbar', 'notas', 'calendario', 'topo', 'pedidos', 'frete', 'slides', 'diferenciais', 'faq', 'paginas'];
    if (aba && ordem.includes(aba) && abaPermitida(aba, quem)) {
      setAbaAtiva(aba);
    } else {
      const primeira = ordem.find((id) => abaPermitida(id, quem));
      if (primeira) setAbaAtiva(primeira);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [dados, setDados] = useState<any>({
    logoUrl: '', whatsapp: '', email: '', endereco: '', descricaoSite: '',
    menu: [], slides: [], diferenciais: [], setores: [],
    parallax: {
      logistica: { titulo: '', subtitulo: '', imagemUrl: '' },
      catalogo: { titulo: '', subtitulo: '', imagemUrl: '' }
    },
    faq: []
  });
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  // 📡 Sincroniza dados com o pátio central na nuvem
  useEffect(() => {
    fetch(`${API_URL}/api/site/config`)
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data) {
          // A lista de produtos vive na tela única /dashboard/produtos
          // e não entra no estado do Gerenciar Site.
          const { produtosVitrine: _produtosIgnorados, ...resto } = data;
          setDados({
            ...resto,
            menu: data.menu || [], // 🟢 Garante sincronia do menu do Navbar
            parallax: data.parallax || {
              logistica: { titulo: '', subtitulo: '', imagemUrl: '' },
              catalogo: { titulo: '', subtitulo: '', imagemUrl: '' }
            }
          });
        }
        setCarregando(false);
      })
      .catch(err => {
        console.error("❌ Erro ao conectar no backend:", err);
        setCarregando(false);
      });
  }, []);

  // 💾 Salva as abas de layout no Firebase remoto
  // A lista de produtos NÃO vai neste payload: ela é gerenciada
  // na tela única /dashboard/produtos. O updateConfig usa
  // set(..., { merge: true }), então omitir produtosVitrine
  // preserva a lista do servidor (e nunca regrava por cima dela
  // uma cópia desatualizada).
  const handleSalvar = async () => {
    setSalvando(true);
    try {
      const { produtosVitrine: _produtosIgnorados, ...payload } = dados;
      // 🔒 ETAPA 2 SEGURANÇA: escrita de gestão com idToken.
      const res = await apiFetch('/api/site/config/atualizar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error();
      alert('✅ Alterações do site salvas com sucesso!');
    } catch (error) {
      alert('❌ Erro ao salvar alterações.');
    } finally {
      setSalvando(false);
    }
  };

  if (carregando) {
    return (
      <div className="p-8 text-emerald-800 font-black animate-pulse flex items-center gap-2">
        <span>🔋</span> Sincronizando Módulos do Pátio...
      </div>
    );
  }

  // 🟢 Abas ajustadas com a adição do Navbar Admin
  const abas = [
    { id: 'geral', label: 'Informações Gerais' },
    { id: 'navbar', label: '🧭 Menu (Navbar)' }, // 🟢 Nova aba adicionada
    { id: 'notas', label: '📑 Notas Fiscais' }, 
    { id: 'calendario', label: '🗓️ Agenda & Atividades' },
    { id: 'topo', label: 'Topo da página de produtos' },
    { id: 'pedidos', label: '🛒 Pedidos' }, // 🟢 ETAPA 4: Pedidos da loja (Pix)
    { id: 'frete', label: '🚚 Cotações de frete' }, // 🚚 Frete primeiro (C3)
    { id: 'slides', label: 'Slides/Banners (Hero)' },
    { id: 'diferenciais', label: 'Diferenciais' },
    { id: 'faq', label: 'FAQ' },
    { id: 'paginas', label: '📄 Páginas do site' } // 📄 Guias + B2B editáveis
  ];

  return (
    // 🎨 DESIGN (06/12/2026): w-full + min-w-0 impedem que o conteúdo
    // force a página para além da janela (transbordo horizontal).
    <div className="space-y-6 w-full min-w-0 max-w-7xl mx-auto p-2">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4 border-b border-zinc-100 pb-5">
        <div className="min-w-0">
          <h1 className="text-2xl font-serif font-black text-zinc-900 uppercase tracking-tight break-words">Módulo de Gestão Central</h1>
          <p className="text-zinc-500 text-xs mt-0.5">Administração da Ark Eucalipto: Infraestrutura institucional e fluxo analítico.</p>
        </div>
        {['geral', 'navbar', 'calendario', 'topo', 'slides', 'diferenciais', 'faq'].includes(abaAtiva) && abaPermitida(abaAtiva) && (
        <button
          onClick={handleSalvar}
          disabled={salvando}
          className="w-full sm:w-auto shrink-0 bg-emerald-700 text-white px-6 py-3 rounded-xl font-black text-xs uppercase tracking-wider hover:bg-emerald-800 transition-all shadow-md disabled:opacity-50"
        >
          {salvando ? 'Salvando...' : 'Publicar Mudanças'}
        </button>
        )}
      </div>

      {/* Navegação por Abas */}
      {/* 🎨 DESIGN: as abas não quebram mais em 2-3 linhas com alturas
          diferentes — cada uma fica inteira (whitespace-nowrap) e a
          fileira rola por dentro quando não cabe (overflow-x-auto). */}
      <div className="flex flex-nowrap gap-2 overflow-x-auto pb-1 scrollbar-none border-b border-zinc-200">
        {abas.filter(aba => abaPermitida(aba.id)).map(aba => (
          <button
            key={aba.id}
            onClick={() => {
              // 📄 Editor de páginas com alteração não publicada:
              // trocar de aba descartaria o texto digitado.
              if (
                abaAtiva === 'paginas' &&
                aba.id !== 'paginas' &&
                (window as any).__arkPaginasNaoSalvo &&
                !window.confirm(
                  'Você tem alterações não publicadas na página. Sair sem publicar?'
                )
              ) {
                return;
              }
              setAbaAtiva(aba.id);
            }}
            className={`min-h-11 px-4 py-2.5 rounded-t-xl text-xs font-black uppercase tracking-wider transition-all border-t border-x -mb-[1px] whitespace-nowrap shrink-0 ${
              abaAtiva === aba.id
                ? 'bg-white border-zinc-200 border-b-white text-emerald-700 shadow-sm'
                : 'bg-zinc-50/50 border-transparent text-zinc-400 hover:text-zinc-600'
            }`}
          >
            {aba.label}
          </button>
        ))}
      </div>

      {/* Container Dinâmico Isolado */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-6 md:p-8 shadow-sm min-w-0 w-full overflow-x-clip">
        {abaAtiva === 'geral' && abaPermitida('geral') && <Geral dados={dados} setDados={setDados} />}
        {abaAtiva === 'navbar' && abaPermitida('navbar') && <NavbarAdmin dados={dados} setDados={setDados} />} {/* 🟢 Renderiza o gestor do menu */}
        {abaAtiva === 'notas' && abaPermitida('notas') && <NotasFiscais />}
        {abaAtiva === 'calendario' && abaPermitida('calendario') && <Calendario />}
        {abaAtiva === 'slides' && abaPermitida('slides') && <Slides dados={dados} setDados={setDados} />}
        {abaAtiva === 'topo' && abaPermitida('topo') && <TopoProdutos dados={dados} setDados={setDados} />}
        {abaAtiva === 'pedidos' && abaPermitida('pedidos') && <Pedidos />} {/* 🟢 ETAPA 4: Pedidos da loja */}
        {abaAtiva === 'frete' && abaPermitida('frete') && <CotacoesFrete />} {/* 🚚 Frete primeiro (C3) */}
        {abaAtiva === 'diferenciais' && abaPermitida('diferenciais') && <Diferenciais dados={dados} setDados={setDados} />}
        {abaAtiva === 'faq' && abaPermitida('faq') && <FAQAdmin dados={dados} setDados={setDados} />}
        {abaAtiva === 'paginas' && abaPermitida('paginas') && <PaginasSite />}
      </div>
    </div>
  );
}
