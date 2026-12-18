// ============================================================
// 🏙️ CÓDIGO IBGE DO MUNICÍPIO (Módulo Comercial, Etapa 20)
// ------------------------------------------------------------
// A Notaas exige `dest.endereco.codigoMunicipio` com 7
// dígitos (recusa de 18/12/2026 em homologação:
// "dest.endereco.codigoMunicipio deve ser um código IBGE de
// 7 dígitos") e NÃO resolve sozinha pelo CEP/cidade. Como o
// cadastro do cliente nem sempre tem o código, o backend
// resolve antes de testar/transmitir:
//
//   1. código já salvo (ajustes/cliente) com 7 dígitos: usa;
//   2. CEP (8 dígitos) via ViaCEP, campo `ibge`;
//   3. município/UF via API de localidades do IBGE.
//
// Resultado positivo fica em cache em memória (CEP e
// município/UF), então notas repetidas para a mesma cidade
// não consultam a rede de novo. Falha de rede ou endereço
// não encontrado devolve null — quem chama (Testar) barra
// com erro claro pedindo conferir CEP/cidade/UF, em vez de
// deixar a Notaas recusar. Nada aqui transmite nota nem
// gasta o plano: são consultas públicas de endereço.
// ============================================================

import { somenteDigitos } from './documento.js';

export interface EnderecoParaMunicipio {
  cep?: string | null;
  cidade?: string | null;
  uf?: string | null;
  codigoIbge?: string | null;
}

type FetchFn = typeof fetch;

const cache = new Map<string, string>();

const TIMEOUT_MS = 5000;

function normalizarNome(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function codigoValido(valor: unknown): string | null {
  const digitos = somenteDigitos(String(valor ?? ''));
  return digitos.length === 7 ? digitos : null;
}

async function buscarJson(url: string, fetchFn: FetchFn): Promise<any | null> {
  try {
    const resposta = await fetchFn(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!resposta.ok) return null;
    return await resposta.json();
  } catch {
    return null;
  }
}

async function peloCep(cep: string, fetchFn: FetchFn): Promise<string | null> {
  const chave = `cep:${cep}`;
  const emCache = cache.get(chave);
  if (emCache) return emCache;
  const dados = await buscarJson(`https://viacep.com.br/ws/${cep}/json/`, fetchFn);
  // ViaCEP responde { erro: true } para CEP inexistente.
  const codigo = dados && !dados.erro ? codigoValido(dados.ibge) : null;
  if (codigo) cache.set(chave, codigo);
  return codigo;
}

async function peloMunicipioUf(
  cidade: string,
  uf: string,
  fetchFn: FetchFn
): Promise<string | null> {
  const chave = `mun:${uf}|${normalizarNome(cidade)}`;
  const emCache = cache.get(chave);
  if (emCache) return emCache;
  const lista = await buscarJson(
    `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`,
    fetchFn
  );
  if (!Array.isArray(lista)) return null;
  const alvo = normalizarNome(cidade);
  const achado = lista.find(
    (m: any) => m && normalizarNome(String(m.nome || '')) === alvo
  );
  const codigo = achado ? codigoValido(achado.id) : null;
  if (codigo) cache.set(chave, codigo);
  return codigo;
}

// Resolve o código IBGE (7 dígitos) do endereço. Devolve
// null quando não consegue (sem CEP/cidade/UF utilizáveis,
// endereço não encontrado ou falha de rede) — nunca lança.
export async function resolverCodigoMunicipio(
  endereco: EnderecoParaMunicipio,
  fetchFn: FetchFn = fetch
): Promise<string | null> {
  const salvo = codigoValido(endereco?.codigoIbge);
  if (salvo) return salvo;

  const cep = somenteDigitos(endereco?.cep);
  if (cep.length === 8) {
    const peloCepResolvido = await peloCep(cep, fetchFn);
    if (peloCepResolvido) return peloCepResolvido;
  }

  const cidade = String(endereco?.cidade || '').trim();
  const uf = String(endereco?.uf || '').trim().toUpperCase();
  if (cidade && /^[A-Z]{2}$/.test(uf)) {
    return peloMunicipioUf(cidade, uf, fetchFn);
  }
  return null;
}
