// ============================================================
// 🪪 Validação de CPF/CNPJ (Módulo Comercial — Etapa 1)
// ------------------------------------------------------------
// Dígitos verificadores pelos algoritmos oficiais. Usado pelo
// cadastro de clientes para recusar documento inválido antes
// de gravar (a NF-e da Etapa 4 depende de documento certo).
// A mesma regra existe no frontend (lib/validacao.ts) só para
// avisar cedo; quem decide é sempre o servidor.
// ============================================================

export function somenteDigitos(valor: unknown): string {
  return String(valor || '').replace(/\D/g, '');
}

export function cpfValido(valor: unknown): boolean {
  const d = somenteDigitos(valor);
  if (d.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(d)) return false;
  const calc = (base: string, pesoInicial: number) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (pesoInicial - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return calc(d.slice(0, 9), 10) === Number(d[9]) && calc(d.slice(0, 10), 11) === Number(d[10]);
}

export function cnpjValido(valor: unknown): boolean {
  const d = somenteDigitos(valor);
  if (d.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(d)) return false;
  const calc = (base: string) => {
    let soma = 0;
    let peso = base.length - 7;
    for (let i = 0; i < base.length; i++) {
      soma += Number(base[i]) * peso;
      peso = peso === 2 ? 9 : peso - 1;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return calc(d.slice(0, 12)) === Number(d[12]) && calc(d.slice(0, 13)) === Number(d[13]);
}

// Tipo do cliente a partir do documento: 11 dígitos = PF,
// 14 = PJ, qualquer outra coisa = null (documento inválido).
export function tipoPorDocumento(valor: unknown): 'PF' | 'PJ' | null {
  const d = somenteDigitos(valor);
  if (d.length === 11 && cpfValido(d)) return 'PF';
  if (d.length === 14 && cnpjValido(d)) return 'PJ';
  return null;
}
