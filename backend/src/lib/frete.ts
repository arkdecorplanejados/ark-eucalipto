// ============================================================
// 🚚 Frete — cotações "frete primeiro"
// ============================================================
// O cliente combina o frete no WhatsApp ANTES de comprar; a Ark
// cria a cotação no painel e o painel gera um código de uso
// único (FRETE-XXXXXX, válido por 7 dias). O cliente digita o
// código no checkout e o Pix já sai com produtos + frete juntos
// (ver plano em workspace/frete-ark/plano.md).
//
// O ID do documento em `cotacoes_frete` É o código — a criação
// usa .create(), que falha se o código já existir, o que garante
// unicidade atômica. O consumo do código (na criação do pedido)
// acontece em C2, na mesma transação que cria o pedido.
//
// O peso estimado da carga (pesoToneladas) é registrado na
// cotação porque o frete é cobrado por tonelada e a carga é
// pesada: serve só para a Ark lembrar a base do valor cotado.
// Não entra em nenhum cálculo de preço ou de Pix.

import crypto from 'node:crypto';
import { db } from './firebase.js';

export const PREFIXO_CODIGO = 'FRETE-';
export const VALIDADE_DIAS = 7;
// Alfabeto sem 0/O/1/I/L para não confundir na digitação.
export const ALFABETO_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const TAMANHO_CODIGO = 6;
// Teto de sanidade do valor da cotação (R$ 100.000,00).
export const TETO_VALOR_CENTAVOS = 10_000_000;
// Teto de sanidade do peso estimado da carga, em toneladas.
// (Teto de sanidade — confirmar com o Fabiano, ver APLICAR.md.)
export const PESO_MAX_TONELADAS = 100;

// Gera um código novo: FRETE- + 6 caracteres aleatórios.
export function gerarCodigoFrete(): string {
  let codigo = '';
  for (let i = 0; i < TAMANHO_CODIGO; i++) {
    codigo += ALFABETO_CODIGO[crypto.randomInt(ALFABETO_CODIGO.length)];
  }
  return `${PREFIXO_CODIGO}${codigo}`;
}

// Normaliza o código digitado: sem espaços, em maiúsculas.
export function normalizarCodigo(codigo: unknown): string {
  return String(codigo || '').trim().toUpperCase();
}

// Converte Timestamp/Date/string para millis (mesmo padrão de
// paraMillis() em estoqueController.ts).
function paraMillis(valor: any): number {
  if (!valor) return 0;
  if (typeof valor.toMillis === 'function') return valor.toMillis();
  if (valor instanceof Date) return valor.getTime();
  const n = new Date(valor).getTime();
  return Number.isFinite(n) ? n : 0;
}

// true quando a cotação já passou da validade.
export function codigoExpirado(expiraEm: any): boolean {
  const fim = paraMillis(expiraEm);
  if (!fim) return true;
  return Date.now() > fim;
}

// Status calculado: "Expirada" não é gravada — é derivada na
// leitura (status ATIVA + agora > expiraEm).
export type StatusCotacaoCalculado = 'ATIVA' | 'USADA' | 'CANCELADA' | 'EXPIRADA';

export function statusCalculadoCotacao(dados: any): StatusCotacaoCalculado {
  const status = dados?.status;
  if (status === 'USADA' || status === 'CANCELADA') return status;
  if (status !== 'ATIVA') return 'ATIVA';
  return codigoExpirado(dados?.expiraEm) ? 'EXPIRADA' : 'ATIVA';
}

// Confere se o endereço do pedido é o endereço da cotação: o
// CEP é a regra dura (só dígitos); cidade e UF conferem após
// trim + lowercase. Não remove acento (ver plano §12.4).
export function destinoConfere(cotacao: any, endereco: any): boolean {
  const destino = cotacao?.destino || {};
  const soDigitos = (v: unknown) => String(v || '').replace(/\D/g, '');
  const normalizar = (v: unknown) => String(v || '').trim().toLowerCase();
  if (soDigitos(destino.cep) !== soDigitos(endereco?.cep)) return false;
  if (normalizar(destino.cidade) !== normalizar(endereco?.cidade)) return false;
  if (normalizar(destino.uf) !== normalizar(endereco?.uf)) return false;
  return true;
}

// Libera o código de um pedido cancelado antes do pagamento:
// volta para ATIVA (com pedidoId/pedidoNumero/usadoEm limpos),
// desde que ainda não tenha expirado. Só reverte se o código
// estiver USADA e vinculado a este pedido. Nunca lança erro: o
// cancelamento do pedido não pode falhar por causa do código
// (mesmo padrão do try/catch do abate/estorno de estoque).
// Devolve true quando liberou, false nos demais casos.
export async function liberarCodigoFreteDoPedido(
  pedidoId: string,
  pedido: any
): Promise<boolean> {
  try {
    const codigo = pedido?.freteCotacaoId || pedido?.freteCodigo;
    if (!codigo || !pedidoId) return false;
    const ref = db.collection('cotacoes_frete').doc(String(codigo));
    const snap = await ref.get();
    if (!snap.exists) return false;
    const dados: any = snap.data();
    if (dados.status !== 'USADA') return false;
    if (String(dados.pedidoId || '') !== String(pedidoId)) return false;
    if (codigoExpirado(dados.expiraEm)) return false;
    await ref.update({
      status: 'ATIVA',
      pedidoId: null,
      pedidoNumero: null,
      usadoEm: null,
    });
    console.log(
      `🚚 Código de frete ${codigo} liberado (pedido ${pedidoId} cancelado antes do pagamento).`
    );
    return true;
  } catch (e) {
    console.error('⚠️ Falha ao liberar código de frete do pedido:', e);
    return false;
  }
}
