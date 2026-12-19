// ============================================================
// 👥 Administradores — permissões por área (lógica pura)
// ============================================================
// Este módulo NÃO importa Firebase nem Express: é só regra de
// negócio testável (ver backend/test/permissoes.test.ts).
//
// Contrato (19/12/2026):
// - Permissões: pedidos, produtos_estoque, comercial, fiscal,
//   financeiro, leads_campanhas, site, relatorios.
// - Papéis: dono | gerente | vendedor | patio | personalizado.
// - Atalhos (presets) Gerente/Vendedor/Pátio são só ponto de
//   partida: as caixinhas por área mandam. Financeiro e fiscal
//   ficam FORA dos atalhos (só o dono, por padrão), mas o dono
//   pode conceder a caixinha a uma pessoa específica — nesse
//   caso a lista de permissões gravada vale, mesmo com o papel
//   "gerente" (o papel vira rótulo, a caixinha é a verdade).
// - Dono tem todas as permissões, sempre, independente do que
//   estiver gravado no documento.

export const PERMISSOES = [
  'pedidos',
  'produtos_estoque',
  'comercial',
  'fiscal',
  'financeiro',
  'leads_campanhas',
  'site',
  'relatorios',
] as const;

export type Permissao = (typeof PERMISSOES)[number];

export const PAPEIS = ['dono', 'gerente', 'vendedor', 'patio', 'personalizado'] as const;

export type Papel = (typeof PAPEIS)[number];

// Atalhos prontos. Gerente NÃO inclui fiscal nem financeiro
// (decisão de Fabiano: essas áreas são só do dono por padrão;
// concessão é caixinha a caixinha, pessoa a pessoa).
export const PERMISSOES_POR_PAPEL: Record<Papel, Permissao[]> = {
  dono: [...PERMISSOES],
  gerente: ['pedidos', 'produtos_estoque', 'comercial', 'leads_campanhas', 'site', 'relatorios'],
  vendedor: ['pedidos', 'comercial', 'leads_campanhas'],
  patio: ['pedidos', 'produtos_estoque'],
  personalizado: [],
};

export interface PerfilAutenticado {
  uid: string;
  email?: string;
  nome?: string | null;
  papel: Papel;
  permissoes: Permissao[];
  dono: boolean;
}

export function papelValido(valor: unknown): valor is Papel {
  return typeof valor === 'string' && (PAPEIS as readonly string[]).includes(valor);
}

export function permissaoValida(valor: unknown): valor is Permissao {
  return typeof valor === 'string' && (PERMISSOES as readonly string[]).includes(valor);
}

export function normalizarEmail(valor: unknown): string {
  return String(valor ?? '').trim().toLowerCase();
}

export function emailValido(valor: unknown): boolean {
  const email = normalizarEmail(valor);
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Normaliza uma lista vinda do painel/banco: só permissões
// conhecidas, sem duplicata, na ordem canônica do contrato.
// Devolve null se a entrada não for uma lista (para a rota
// distinguir "não informado" de "lista inválida" quando importa).
export function normalizarPermissoes(valor: unknown): Permissao[] | null {
  if (!Array.isArray(valor)) return null;
  const conjunto = new Set<Permissao>();
  for (const item of valor) {
    if (permissaoValida(item)) conjunto.add(item);
  }
  return PERMISSOES.filter((p) => conjunto.has(p));
}

// Há item inválido na lista enviada? (A rota recusa com 400 em
// vez de gravar silenciosamente outra coisa.)
export function permissoesContemInvalidas(valor: unknown): boolean {
  if (!Array.isArray(valor)) return true;
  return valor.some((item) => !permissaoValida(item));
}

// Resolve as permissões efetivas de um papel:
// - dono: todas, sempre;
// - com lista informada (caixinhas): a lista manda, inclusive
//   concedendo fiscal/financeiro a gerente/vendedor/pátio;
// - sem lista: o atalho do papel (personalizado = nenhuma,
//   a rota exige ao menos uma caixinha nesse caso).
export function resolverPermissoes(papel: Papel, informadas?: unknown): Permissao[] {
  if (papel === 'dono') return [...PERMISSOES];
  const normalizadas = normalizarPermissoes(informadas);
  if (normalizadas) return normalizadas;
  return [...PERMISSOES_POR_PAPEL[papel]];
}

// Basta UMA das permissões exigidas (as rotas declaram uma só;
// a lista existe para áreas compartilhadas no futuro).
// Dono passa sempre.
export function temPermissao(
  perfil: Pick<PerfilAutenticado, 'permissoes' | 'dono'> | null | undefined,
  ...exigidas: Permissao[]
): boolean {
  if (!perfil) return false;
  if (perfil.dono) return true;
  if (exigidas.length === 0) return true;
  return exigidas.some((p) => perfil.permissoes.includes(p));
}

// ============================================================
// 🛟 Bootstrap do dono (anti-trancamento)
// ============================================================
// O dono é reconhecido por variável de ambiente
// (ADMIN_DONO_UID e/ou ADMIN_DONO_EMAIL no Render). SOMENTE se
// nenhuma das duas estiver configurada vale o fallback
// conhecido abaixo — assim, configurar a env aposenta o
// fallback na hora, e sem env ninguém fica trancado fora na
// primeira publicação (quando ainda não existe documento em
// usuarios_admin). Quem é dono por bootstrap entra como dono
// mesmo sem documento; o documento é criado/reparado em
// seguida, best-effort (ver lib/usuariosAdmin.ts).

export const DONO_FALLBACK_UID = 'RZk3744JSmSGrBEmbYGf3qcXDmy1';
export const DONO_FALLBACK_EMAIL = 'fabio.biano@hotmail.com';

export interface EnvDono {
  ADMIN_DONO_UID?: string;
  ADMIN_DONO_EMAIL?: string;
}

export function ehDonoBootstrap(
  uid: string | null | undefined,
  email: string | null | undefined,
  env: EnvDono = process.env,
): boolean {
  const envUid = String(env.ADMIN_DONO_UID || '').trim();
  const envEmail = normalizarEmail(env.ADMIN_DONO_EMAIL);
  const emailNorm = normalizarEmail(email);

  if (envUid || envEmail) {
    // Env configurada manda sozinha: o fallback NÃO vale.
    if (envUid && uid && uid === envUid) return true;
    if (envEmail && emailNorm && emailNorm === envEmail) return true;
    return false;
  }

  if (uid && uid === DONO_FALLBACK_UID) return true;
  if (emailNorm && emailNorm === DONO_FALLBACK_EMAIL) return true;
  return false;
}

// ============================================================
// 🔒 Travas de gestão de administradores
// ============================================================
// Regras que impedem o dono de se trancar fora ou de a empresa
// ficar sem dono. Devolvem a mensagem de erro ou null (ok).
// A rota traduz para HTTP; aqui é só regra pura.

export interface AlvoAdmin {
  uid: string;
  papel: Papel;
  ativo: boolean;
}

// Criar/promover dono pela API: proibido. Dono é um só
// (bootstrap + documento); papel "dono" no contrato descreve
// o perfil do Fabiano, não um convite possível.
export function erroCriarOuPromoverDono(papel: Papel): string | null {
  if (papel === 'dono') {
    return 'O papel dono não pode ser criado nem concedido pela tela de administradores.';
  }
  return null;
}

export function erroEditarAdmin(
  atorUid: string,
  alvo: AlvoAdmin,
  novoPapel: Papel,
): string | null {
  const promover = erroCriarOuPromoverDono(novoPapel);
  // Editar o próprio dono mantendo papel dono é só nome
  // (tratado na rota); qualquer outro caso com papel dono
  // de destino é promoção — proibida.
  if (promover && !(alvo.papel === 'dono' && novoPapel === 'dono')) return promover;
  if (alvo.papel === 'dono' && novoPapel !== 'dono') {
    return 'Não é possível retirar o papel de dono.';
  }
  if (alvo.papel === 'dono' && atorUid !== alvo.uid) {
    return 'Outro administrador dono não pode ser editado por aqui.';
  }
  return null;
}

export function erroAlterarStatusAdmin(
  atorUid: string,
  alvo: AlvoAdmin,
  novoAtivo: boolean,
): string | null {
  if (!novoAtivo && atorUid === alvo.uid) {
    return 'Você não pode desativar o próprio acesso.';
  }
  if (!novoAtivo && alvo.papel === 'dono') {
    return 'O dono não pode ser desativado. Precisa existir sempre um dono ativo.';
  }
  return null;
}

export function erroRemoverAdmin(atorUid: string, alvo: AlvoAdmin): string | null {
  if (atorUid === alvo.uid) {
    return 'Você não pode remover o próprio acesso.';
  }
  if (alvo.papel === 'dono') {
    return 'O dono não pode ser removido. Precisa existir sempre um dono ativo.';
  }
  return null;
}

// Comparação de conjuntos de permissões (ex.: dono editando a
// si mesmo pela rota /:uid só pode mexer no nome).
export function mesmasPermissoes(a: Permissao[], b: Permissao[]): boolean {
  const na = normalizarPermissoes(a) || [];
  const nb = normalizarPermissoes(b) || [];
  return na.length === nb.length && na.every((p, i) => p === nb[i]);
}
