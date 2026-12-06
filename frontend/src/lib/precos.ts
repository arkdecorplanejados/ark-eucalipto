// ============================================================
// 💲 Preços — conversão entre o texto salvo no servidor e centavos
// ============================================================
// O servidor guarda o preço como texto ("35,00", "R$ 35,00" ou
// "Sob Consulta"). O carrinho usa centavos (inteiro) para somar
// sem erro de ponto flutuante. O preço do carrinho é só exibição:
// o valor que vale é o validado no servidor ao criar o pedido.

// "35,00" | "R$ 35,00" | "1.234,56" -> 3500 | null ("Sob Consulta" ou inválido)
export function precoTextoParaCentavos(texto: unknown): number | null {
  if (typeof texto !== 'string') return null;
  let v = texto.trim();
  if (!v || v.toLowerCase() === 'sob consulta') return null;
  v = v.replace(/^R\$\s?/, '').trim();
  // Formato brasileiro: 1.234,56 -> 1234.56
  v = v.replace(/\./g, '').replace(',', '.');
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100);
}

// 3500 -> "R$ 35,00"
export function formatarCentavos(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// "35,00" -> "R$ 35,00" | null quando não há preço
export function formatarPreco(texto: unknown): string | null {
  const centavos = precoTextoParaCentavos(texto);
  return centavos === null ? null : formatarCentavos(centavos);
}
