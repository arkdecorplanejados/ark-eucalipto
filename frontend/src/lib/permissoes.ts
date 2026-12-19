// ============================================================
// 👥 ADMINISTRADORES (19/12/2026): perfil da sessão e
// permissões por área do painel.
//
// Contrato do backend:
//  - GET /api/auth/me e o login devolvem o usuário como
//    { uid, nome, email, papel, permissoes[], dono }.
//  - Permissões: pedidos, produtos_estoque, comercial, fiscal,
//    financeiro, leads_campanhas, site, relatorios.
//  - A autorização de verdade é do servidor (403 na API).
//    Aqui é só cosmética: menu filtrado e tela amigável quando
//    a rota é digitada na mão sem acesso à área.
//
// ⚠️ FALLBACK LEGADO (transição de deploy): se a resposta do
// /me vier SEM NENHUM dos campos novos (papel, permissoes e
// dono todos ausentes), é o backend antigo respondendo — por
// exemplo, frontend publicado minutos antes do backend. Nesse
// caso tratamos a sessão como "dono temporário" (menu
// completo, como era antes do pacote) para o dono atual não
// ficar sem menu durante a janela de publicação. A ordem
// correta de publicação continua sendo BACKEND PRIMEIRO; o
// fallback só cobre a janela e some sozinho assim que o
// backend novo responder com os campos. Se QUALQUER campo
// novo estiver presente, ele é respeitado à risca: permissão
// ausente = sem acesso, dono ausente/false = não é dono.
// ============================================================

export type Permissao =
  | 'pedidos'
  | 'produtos_estoque'
  | 'comercial'
  | 'fiscal'
  | 'financeiro'
  | 'leads_campanhas'
  | 'site'
  | 'relatorios';

export type Papel = 'dono' | 'gerente' | 'vendedor' | 'patio' | 'personalizado';

export interface PerfilSessao {
  uid: string;
  nome: string;
  email: string;
  papel: string;
  permissoes: Permissao[];
  dono: boolean;
  // true só no fallback do backend antigo (ver cabeçalho).
  legado?: boolean;
}

export const PERMISSOES: { id: Permissao; rotulo: string; descricao: string }[] = [
  { id: 'pedidos', rotulo: 'Pedidos', descricao: 'Pedidos da loja, cotações de frete, romaneio e recibo' },
  { id: 'produtos_estoque', rotulo: 'Produtos e estoque', descricao: 'Madeiras e Estoque, preços e promoções' },
  { id: 'comercial', rotulo: 'Comercial', descricao: 'Clientes e orçamentos' },
  { id: 'fiscal', rotulo: 'Fiscal', descricao: 'Notas Fiscais: emitir, cancelar e configuração fiscal' },
  { id: 'financeiro', rotulo: 'Financeiro', descricao: 'Fluxo Financeiro, DRE e conciliação' },
  { id: 'leads_campanhas', rotulo: 'Leads e campanhas', descricao: 'Gerenciar Leads, newsletter e Campanhas de e-mail' },
  { id: 'site', rotulo: 'Site', descricao: 'Gerenciar Site e Páginas do site' },
  { id: 'relatorios', rotulo: 'Relatórios', descricao: 'Painel Geral e resumos' },
];

export const TODAS_PERMISSOES: Permissao[] = PERMISSOES.map((p) => p.id);

export function rotuloPermissao(id: string): string {
  return PERMISSOES.find((p) => p.id === id)?.rotulo || id;
}

export function rotuloPapel(papel: string | null | undefined): string {
  switch (papel) {
    case 'dono':
      return 'Dono';
    case 'gerente':
      return 'Gerente';
    case 'vendedor':
      return 'Vendedor';
    case 'patio':
      return 'Pátio';
    case 'personalizado':
      return 'Personalizado';
    default:
      return papel ? papel : 'Administrador';
  }
}

// Atalhos prontos da tela de administradores. Gerente = tudo
// menos financeiro, fiscal e dono (decisão do plano);
// Vendedor = pedidos/comercial/leads; Pátio =
// produtos_estoque/pedidos. Personalizado = caixinhas livres.
export const ATALHOS_PAPEL: {
  id: Exclude<Papel, 'dono'>;
  rotulo: string;
  descricao: string;
  permissoes: Permissao[];
}[] = [
  {
    id: 'gerente',
    rotulo: 'Gerente',
    descricao: 'Tudo, menos Financeiro, Fiscal e o papel de dono.',
    permissoes: ['pedidos', 'produtos_estoque', 'comercial', 'leads_campanhas', 'site', 'relatorios'],
  },
  {
    id: 'vendedor',
    rotulo: 'Vendedor',
    descricao: 'Pedidos, Comercial (clientes e orçamentos) e Leads e campanhas.',
    permissoes: ['pedidos', 'comercial', 'leads_campanhas'],
  },
  {
    id: 'patio',
    rotulo: 'Pátio',
    descricao: 'Produtos e estoque e Pedidos.',
    permissoes: ['produtos_estoque', 'pedidos'],
  },
  {
    id: 'personalizado',
    rotulo: 'Personalizado',
    descricao: 'Escolha as áreas uma a uma nas caixinhas abaixo.',
    permissoes: [],
  },
];

function ehPermissaoValida(valor: unknown): valor is Permissao {
  return typeof valor === 'string' && (TODAS_PERMISSOES as string[]).includes(valor);
}

// Aceita a resposta do /me e do login nos dois formatos
// possíveis ({ usuario: {...} } ou o usuário direto) e devolve
// o perfil normalizado. Retorna null se não houver usuário
// aproveitável (sem nome nem e-mail).
export function normalizarPerfil(dados: unknown): PerfilSessao | null {
  if (!dados || typeof dados !== 'object') return null;
  const bruto: any = (dados as any).usuario && typeof (dados as any).usuario === 'object'
    ? (dados as any).usuario
    : dados;

  const nome = typeof bruto.nome === 'string' ? bruto.nome : '';
  const email = typeof bruto.email === 'string' ? bruto.email : '';
  if (!nome && !email) return null;

  const temCampoNovo =
    'papel' in bruto || 'permissoes' in bruto || 'dono' in bruto;

  if (!temCampoNovo) {
    // Backend antigo (ver FALLBACK LEGADO no cabeçalho).
    return {
      uid: typeof bruto.uid === 'string' ? bruto.uid : '',
      nome: nome || 'Administrador',
      email,
      papel: 'dono',
      permissoes: [...TODAS_PERMISSOES],
      dono: true,
      legado: true,
    };
  }

  const dono = bruto.dono === true || bruto.papel === 'dono';
  const permissoesBrutas: unknown[] = Array.isArray(bruto.permissoes)
    ? bruto.permissoes
    : [];
  return {
    uid: typeof bruto.uid === 'string' ? bruto.uid : '',
    nome: nome || 'Administrador',
    email,
    papel: typeof bruto.papel === 'string' && bruto.papel ? bruto.papel : dono ? 'dono' : 'personalizado',
    // Dono enxerga tudo no menu mesmo se a lista vier curta;
    // quem barra de verdade é o servidor.
    permissoes: dono ? [...TODAS_PERMISSOES] : permissoesBrutas.filter(ehPermissaoValida),
    dono,
  };
}

const CHAVE_USUARIO = 'ark_user';
export const EVENTO_PERFIL = 'ark-perfil-atualizado';

// Guarda o perfil da sessão (mesma chave ark_user que o painel
// já usava) e avisa o layout para remontar o menu na hora —
// usado pelo login, pela validação do /me e por "Meus dados".
export function guardarPerfil(perfil: PerfilSessao): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(CHAVE_USUARIO, JSON.stringify(perfil));
  window.dispatchEvent(new CustomEvent(EVENTO_PERFIL, { detail: perfil }));
}

export function obterPerfilGuardado(): PerfilSessao | null {
  if (typeof window === 'undefined') return null;
  try {
    const bruto = localStorage.getItem(CHAVE_USUARIO);
    if (!bruto) return null;
    return normalizarPerfil(JSON.parse(bruto));
  } catch {
    return null;
  }
}

export function temPermissao(perfil: PerfilSessao | null, permissao: Permissao): boolean {
  if (!perfil) return false;
  return perfil.dono || perfil.permissoes.includes(permissao);
}

// ------------------------------------------------------------
// Mapa rota -> acesso exigido. 'dono' = só o dono;
// lista = basta UMA das permissões; null = rota fora do mapa
// (dentro de /dashboard, só o dono passa — tela nova sem mapa
// não vaza para quem tem acesso limitado).
// ------------------------------------------------------------
export type AcessoRota = 'dono' | Permissao[] | null;

export function acessoDaRota(pathname: string): AcessoRota {
  if (pathname === '/dashboard') return ['relatorios'];
  if (pathname.startsWith('/dashboard/administradores')) return 'dono';
  if (pathname.startsWith('/dashboard/configuracoes')) return 'dono';
  if (pathname.startsWith('/dashboard/financeiro')) return ['financeiro'];
  if (pathname.startsWith('/dashboard/leads')) return ['leads_campanhas'];
  if (pathname.startsWith('/dashboard/campanhas')) return ['leads_campanhas'];
  if (pathname.startsWith('/dashboard/clientes')) return ['comercial'];
  if (pathname.startsWith('/dashboard/orcamentos')) return ['comercial'];
  if (pathname.startsWith('/dashboard/notas-fiscais')) return ['fiscal'];
  if (pathname.startsWith('/dashboard/fiscal')) return ['fiscal'];
  if (pathname.startsWith('/dashboard/produtos')) return ['produtos_estoque'];
  if (pathname.startsWith('/dashboard/recibo')) return ['pedidos'];
  if (pathname.startsWith('/dashboard/romaneio')) return ['pedidos'];
  // Gerenciar Site mistura áreas: as abas de conteúdo são
  // 'site', Pedidos/Cotações de frete são 'pedidos' e a aba
  // Notas Fiscais é 'fiscal'. A página filtra as abas; aqui
  // basta ter uma das três para entrar.
  if (pathname.startsWith('/dashboard/site')) return ['site', 'pedidos', 'fiscal'];
  return null;
}

export function podeAcessarRota(perfil: PerfilSessao | null, pathname: string): boolean {
  if (!perfil) return false;
  if (perfil.dono) return true;
  const acesso = acessoDaRota(pathname);
  if (!acesso || acesso === 'dono') return false;
  return acesso.some((p) => perfil.permissoes.includes(p));
}

// Primeira tela que a pessoa pode abrir — destino do login e
// do botão da tela "sem acesso". Ordem: Painel Geral, depois
// as áreas na ordem do menu. Null = nenhuma área liberada.
export function primeiraRotaPermitida(perfil: PerfilSessao | null): string | null {
  if (!perfil) return null;
  const candidatas: { href: string; permissao: Permissao }[] = [
    { href: '/dashboard', permissao: 'relatorios' },
    { href: '/dashboard/site?aba=pedidos', permissao: 'pedidos' },
    { href: '/dashboard/clientes', permissao: 'comercial' },
    { href: '/dashboard/produtos', permissao: 'produtos_estoque' },
    { href: '/dashboard/leads', permissao: 'leads_campanhas' },
    { href: '/dashboard/notas-fiscais', permissao: 'fiscal' },
    { href: '/dashboard/financeiro', permissao: 'financeiro' },
    { href: '/dashboard/site', permissao: 'site' },
  ];
  const achada = candidatas.find((c) => temPermissao(perfil, c.permissao));
  return achada ? achada.href : null;
}
