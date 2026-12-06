// ============================================================
// 🔒 ETAPA 2 SEGURANÇA (2026-12-06): chamadas autenticadas
// ============================================================
// O painel agora envia o idToken do Firebase no header
// `Authorization: Bearer <idToken>` em todas as chamadas de
// gestão (pedidos, leads, financeiro, configuração do site e
// upload). Rotas públicas do site continuam usando `fetch`
// direto, sem token.
//
// O idToken dura 1 hora. Quando o servidor devolve 401, este
// helper tenta renovar a sessão com o refreshToken guardado no
// login (POST /api/auth/refresh) e repete a chamada uma vez.
// Se a renovação falhar, a sessão é limpa e o usuário volta
// para a tela de login.
//
// Uso: apiFetch('/api/pedidos') ou
// apiFetch('/api/pedidos/abc/status', { method: 'PATCH', headers,
// body }). Para uploads com FormData, NÃO passe Content-Type:
// o navegador define o limite (boundary) sozinho.

export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const CHAVE_TOKEN = 'ark_token';
const CHAVE_REFRESH_TOKEN = 'ark_refresh_token';

export function obterToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(CHAVE_TOKEN);
}

export function salvarSessao(token: string, refreshToken?: string | null) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(CHAVE_TOKEN, token);
  if (refreshToken) localStorage.setItem(CHAVE_REFRESH_TOKEN, refreshToken);
}

export function limparSessao() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(CHAVE_TOKEN);
  localStorage.removeItem(CHAVE_REFRESH_TOKEN);
  localStorage.removeItem('ark_user');
  localStorage.removeItem('ark_session');
  localStorage.removeItem('firebase:authUser');
}

function irParaLogin() {
  if (typeof window === 'undefined') return;
  if (!window.location.pathname.startsWith('/login')) {
    window.location.href = '/login';
  }
}

// Troca o refreshToken por um idToken novo no backend.
// Devolve true só se a renovação funcionou.
async function renovarSessao(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const refreshToken = localStorage.getItem(CHAVE_REFRESH_TOKEN);
  if (!refreshToken) return false;

  try {
    const res = await fetch(`${API_URL}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return false;
    const dados = await res.json();
    if (!dados?.token) return false;
    salvarSessao(dados.token, dados.refreshToken || refreshToken);
    return true;
  } catch {
    return false;
  }
}

export async function apiFetch(caminho: string, init: RequestInit = {}): Promise<Response> {
  const montarCabecalhos = (token: string | null) => {
    const headers = new Headers(init.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return headers;
  };

  let resposta = await fetch(`${API_URL}${caminho}`, {
    ...init,
    headers: montarCabecalhos(obterToken()),
  });

  // 401 = token ausente, inválido ou expirado. Tenta renovar a
  // sessão uma vez e repete a chamada original.
  if (resposta.status === 401) {
    const renovado = await renovarSessao();
    if (renovado) {
      resposta = await fetch(`${API_URL}${caminho}`, {
        ...init,
        headers: montarCabecalhos(obterToken()),
      });
    }
  }

  // Se continua 401, a sessão não vale mais: limpa e volta ao login.
  if (resposta.status === 401) {
    limparSessao();
    irParaLogin();
  }

  return resposta;
}
