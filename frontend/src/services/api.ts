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
//
// ------------------------------------------------------------
// ⏰ SERVIDOR DORMINDO (2026-12-16): o backend fica numa
// instância que dorme sem uso e demora a acordar. Antes, as
// buscas do painel falhavam em rajada ("Não foi possível
// carregar: leads, pedidos, vitrine, estoque, financeiro") e
// só voltavam na tentativa manual seguinte. Agora:
//  - a primeira leitura (GET) "acorda" o servidor com um ping
//    leve numa rota pública, compartilhado entre as buscas
//    paralelas; se ele já estiver acordado, o ping responde
//    rápido e não segura a tela;
//  - leituras (GET/HEAD) têm timeout generoso por tentativa
//    e repetem em falha de rede, timeout ou erro 5xx, com
//    espera crescente;
//  - escritas (POST/PATCH/PUT/DELETE) NUNCA repetem sozinhas
//    nem ganham timeout novo: repetir uma escrita que talvez
//    já tenha gravado criaria duplicidade. A única repetição
//    de escrita continua sendo a de antes: depois de um 401
//    com a sessão renovada (a primeira foi recusada, não
//    gravou nada);
//  - a renovação de sessão também repete em falha de rede/5xx,
//    para o servidor acordando não derrubar o login à toa.
// ------------------------------------------------------------

export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const CHAVE_TOKEN = 'ark_token';
const CHAVE_REFRESH_TOKEN = 'ark_refresh_token';

// Tempo máximo de cada tentativa de leitura. Acordar a
// instância pode levar dezenas de segundos; 60s cobre a
// acordada sem deixar a tela pendurada para sempre.
const TIMEOUT_LEITURA_MS = 60_000;
// Esperas entre repetições de leitura (e da renovação de
// sessão): até 3 repetições depois da primeira tentativa.
const ESPERAS_REPETICAO_MS = [2_000, 5_000, 10_000];
// Se o ping de "acordar" responder dentro disto, o servidor já
// estava acordado e a leitura segue sem espera extra.
const PING_RAPIDO_MS = 800;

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

function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// fetch com timeout próprio, respeitando um AbortSignal que o
// chamador já tenha passado (cancelamento dele continua
// valendo e não vira repetição).
async function fetchComTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controlador = new AbortController();
  const sinalDoChamador = init.signal;
  let estourouTimeout = false;

  const aoAbortarChamador = () => controlador.abort(sinalDoChamador?.reason);
  if (sinalDoChamador) {
    if (sinalDoChamador.aborted) {
      controlador.abort(sinalDoChamador.reason);
    } else {
      sinalDoChamador.addEventListener('abort', aoAbortarChamador, { once: true });
    }
  }

  const relogio = setTimeout(() => {
    estourouTimeout = true;
    controlador.abort();
  }, timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controlador.signal });
  } catch (erro) {
    if (estourouTimeout && !sinalDoChamador?.aborted) {
      throw new Error('O servidor demorou demais para responder.');
    }
    throw erro;
  } finally {
    clearTimeout(relogio);
    sinalDoChamador?.removeEventListener('abort', aoAbortarChamador);
  }
}

// Repete uma chamada de LEITURA em falha de rede, timeout ou
// erro 5xx (resposta típica enquanto a instância acorda).
// Erro 4xx é resposta definitiva: devolve na hora, sem repetir.
async function repetirLeitura(
  fazerChamada: () => Promise<Response>,
  sinalDoChamador?: AbortSignal | null,
): Promise<Response> {
  let ultimoErro: unknown = null;

  for (let tentativa = 0; tentativa <= ESPERAS_REPETICAO_MS.length; tentativa++) {
    if (tentativa > 0) {
      await esperar(ESPERAS_REPETICAO_MS[tentativa - 1]);
      if (sinalDoChamador?.aborted) throw ultimoErro;
    }
    try {
      const resposta = await fazerChamada();
      if (resposta.status < 500 || tentativa === ESPERAS_REPETICAO_MS.length) {
        return resposta;
      }
      // Libera a conexão antes de tentar de novo.
      resposta.body?.cancel().catch(() => undefined);
      ultimoErro = new Error(`Servidor respondeu ${resposta.status}.`);
    } catch (erro) {
      if (sinalDoChamador?.aborted) throw erro;
      ultimoErro = erro;
      if (tentativa === ESPERAS_REPETICAO_MS.length) throw erro;
    }
  }

  throw ultimoErro;
}

// ------------------------------------------------------------
// Acordar o servidor: um único ping compartilhado. Qualquer
// resposta HTTP (mesmo erro) prova que ele acordou; só falha
// de rede/timeout mantém a espera. Se o ping desistir, a
// leitura segue mesmo assim e as repetições dela cuidam do
// resto — o ping nunca vira um novo ponto de falha.
// ------------------------------------------------------------
let promessaAcordar: Promise<boolean> | null = null;

function acordarServidor(): Promise<boolean> {
  if (!promessaAcordar) {
    promessaAcordar = (async () => {
      for (let tentativa = 0; tentativa <= ESPERAS_REPETICAO_MS.length; tentativa++) {
        if (tentativa > 0) await esperar(ESPERAS_REPETICAO_MS[tentativa - 1]);
        try {
          await fetchComTimeout(
            `${API_URL}/api/site/config`,
            { method: 'HEAD' },
            TIMEOUT_LEITURA_MS,
          );
          return true;
        } catch {
          // Ainda acordando (ou fora do ar): tenta de novo.
        }
      }
      return false;
    })().then((acordou) => {
      // Se não acordou, libera para a próxima leitura tentar
      // o ping outra vez em vez de reutilizar o fracasso.
      if (!acordou) promessaAcordar = null;
      return acordou;
    });
  }
  return promessaAcordar;
}

// Espera o servidor acordar só quando ele está dormindo: se o
// ping responder rápido, segue sem segurar a tela; se demorar,
// é a acordada — espera terminar antes das buscas autenticadas
// (que antes falhavam todas juntas nesse intervalo).
async function aguardarServidorAcordado(): Promise<void> {
  if (typeof window === 'undefined') return;
  const acordar = acordarServidor();
  const respondeuRapido = await Promise.race([
    acordar.then(() => true),
    esperar(PING_RAPIDO_MS).then(() => false),
  ]);
  if (!respondeuRapido) {
    await acordar;
  }
}

// Troca o refreshToken por um idToken novo no backend.
// Devolve true só se a renovação funcionou. Falha de rede ou
// 5xx (servidor acordando) repete com espera crescente; recusa
// definitiva (4xx) não repete.
async function renovarSessao(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const refreshToken = localStorage.getItem(CHAVE_REFRESH_TOKEN);
  if (!refreshToken) return false;

  for (let tentativa = 0; tentativa <= ESPERAS_REPETICAO_MS.length; tentativa++) {
    if (tentativa > 0) await esperar(ESPERAS_REPETICAO_MS[tentativa - 1]);
    try {
      const res = await fetchComTimeout(
        `${API_URL}/api/auth/refresh`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        },
        TIMEOUT_LEITURA_MS,
      );
      if (res.status >= 500 && tentativa < ESPERAS_REPETICAO_MS.length) {
        res.body?.cancel().catch(() => undefined);
        continue;
      }
      if (!res.ok) return false;
      const dados = await res.json();
      if (!dados?.token) return false;
      salvarSessao(dados.token, dados.refreshToken || refreshToken);
      return true;
    } catch {
      if (tentativa === ESPERAS_REPETICAO_MS.length) return false;
    }
  }
  return false;
}

export async function apiFetch(caminho: string, init: RequestInit = {}): Promise<Response> {
  const metodo = (init.method || 'GET').toUpperCase();
  const ehLeitura = metodo === 'GET' || metodo === 'HEAD';

  const montarCabecalhos = (token: string | null) => {
    const headers = new Headers(init.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return headers;
  };

  const fazerChamada = (): Promise<Response> => {
    const chamada: RequestInit = {
      ...init,
      headers: montarCabecalhos(obterToken()),
    };
    // Leitura ganha timeout generoso; escrita mantém o
    // comportamento de antes (sem timeout novo), para nunca
    // abortar uma gravação lenta que ainda pode concluir.
    return ehLeitura
      ? fetchComTimeout(`${API_URL}${caminho}`, chamada, TIMEOUT_LEITURA_MS)
      : fetch(`${API_URL}${caminho}`, chamada);
  };

  const executar = (): Promise<Response> =>
    ehLeitura ? repetirLeitura(fazerChamada, init.signal) : fazerChamada();

  if (ehLeitura) {
    await aguardarServidorAcordado();
  }

  let resposta = await executar();

  // 401 = token ausente, inválido ou expirado. Tenta renovar a
  // sessão uma vez e repete a chamada original.
  if (resposta.status === 401) {
    const renovado = await renovarSessao();
    if (renovado) {
      resposta = await executar();
    }
  }

  // Se continua 401, a sessão não vale mais: limpa e volta ao login.
  if (resposta.status === 401) {
    limparSessao();
    irParaLogin();
  }

  return resposta;
}
