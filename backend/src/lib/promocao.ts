// ============================================================
// 🏷️ Promoção com prazo (Pacote Admin 10 — G3)
// ============================================================
// Mesma regra do site (frontend/src/lib/promocao.ts), aqui no
// servidor — e é ESTA que vale no dinheiro: ao criar o pedido,
// pedidosController cobra o preço efetivo calculado aqui a
// partir de produtosVitrine no Firestore. O navegador nunca
// manda preço; manda só produtoId + quantidade.
//
// Campos no produto: `preco` (normal), `precoPromocional`,
// `promocaoInicio` e `promocaoFim` (datas "AAAA-MM-DD", vazias =
// sem limite). A promoção só vale com preço promocional válido,
// menor que o normal, e hoje (America/Bahia) dentro do período,
// inclusive. Fora do prazo, volta ao preço normal sozinho.

export interface CamposPromocao {
  preco?: unknown;
  precoPromocional?: unknown;
  promocaoInicio?: unknown;
  promocaoFim?: unknown;
}

export interface InfoPreco {
  originalCentavos: number | null;
  efetivoCentavos: number | null;
  emPromocao: boolean;
  promocaoFim: string | null;
}

// Converte o preço salvo no servidor ("35,00", "R$ 35,00" ou
// "Sob Consulta") para centavos. Mesma conversão de sempre —
// pedidosController reexporta esta função.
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

// Hoje no fuso da loja (America/Bahia), como "AAAA-MM-DD".
export function hojeBahia(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bahia',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora);
}

// "AAAA-MM-DD" de verdade (rejeita 2026-02-31 e textos livres).
export function dataPromocaoValida(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const v = valor.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [ano, mes, dia] = v.split('-').map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) {
    return null;
  }
  return v;
}

// Preço que vale agora para um produto do catálogo.
export function infoPrecoProduto(produto: CamposPromocao, agora: Date = new Date()): InfoPreco {
  const originalCentavos = precoTextoParaCentavos(produto?.preco);
  const promocionalCentavos = precoTextoParaCentavos(produto?.precoPromocional);
  const inicio = dataPromocaoValida(produto?.promocaoInicio);
  const fim = dataPromocaoValida(produto?.promocaoFim);
  // Data preenchida mas inválida (só via edição manual no banco —
  // o painel e o servidor barram ao salvar) NÃO vira "sem limite":
  // promoção quebrada não vale, cai para o preço normal.
  const dataQuebrada =
    (String(produto?.promocaoInicio || '').trim() !== '' && inicio === null) ||
    (String(produto?.promocaoFim || '').trim() !== '' && fim === null);
  const hoje = hojeBahia(agora);

  const emPromocao =
    !dataQuebrada &&
    originalCentavos !== null &&
    promocionalCentavos !== null &&
    promocionalCentavos < originalCentavos &&
    (inicio === null || hoje >= inicio) &&
    (fim === null || hoje <= fim);

  return {
    originalCentavos,
    efetivoCentavos: emPromocao ? promocionalCentavos : originalCentavos,
    emPromocao,
    promocaoFim: emPromocao ? fim : null,
  };
}

// Valida os campos de promoção ao salvar a config pelo painel.
// Devolve a mensagem de erro (para o 400) ou null quando está
// tudo certo — inclusive quando não há promoção nenhuma.
// Produto sem promoção mas com data solta é erro: data sem preço
// promocional não faz sentido e esconderia um cadastro pela metade.
export function erroCamposPromocao(produto: any): string | null {
  const nome = String(produto?.nome || produto?.titulo || produto?.id || 'produto');
  const precoPromocional = String(produto?.precoPromocional || '').trim();
  const inicioTexto = String(produto?.promocaoInicio || '').trim();
  const fimTexto = String(produto?.promocaoFim || '').trim();

  if (!precoPromocional && !inicioTexto && !fimTexto) return null;

  if (!precoPromocional) {
    return `Produto "${nome}": informe o preço promocional ou apague as datas da promoção.`;
  }
  const promocionalCentavos = precoTextoParaCentavos(precoPromocional);
  if (promocionalCentavos === null) {
    return `Produto "${nome}": preço promocional inválido. Use o formato 29,90.`;
  }
  const originalCentavos = precoTextoParaCentavos(produto?.preco);
  if (originalCentavos === null) {
    return `Produto "${nome}": promoção exige preço normal definido (não pode ser "Sob Consulta").`;
  }
  if (promocionalCentavos >= originalCentavos) {
    return `Produto "${nome}": o preço promocional precisa ser menor que o preço normal.`;
  }
  const inicio = inicioTexto ? dataPromocaoValida(inicioTexto) : null;
  if (inicioTexto && inicio === null) {
    return `Produto "${nome}": data de início da promoção inválida.`;
  }
  const fim = fimTexto ? dataPromocaoValida(fimTexto) : null;
  if (fimTexto && fim === null) {
    return `Produto "${nome}": data de fim da promoção inválida.`;
  }
  if (inicio !== null && fim !== null && fim < inicio) {
    return `Produto "${nome}": a promoção termina antes de começar. Confira as datas.`;
  }
  return null;
}

// Normaliza os campos para gravar: texto aparado, vazio vira ''
// (o painel lê '' como "sem promoção").
export function normalizarCamposPromocao(produto: any): void {
  if (!produto || typeof produto !== 'object') return;
  produto.precoPromocional = String(produto.precoPromocional || '').trim();
  produto.promocaoInicio = String(produto.promocaoInicio || '').trim();
  produto.promocaoFim = String(produto.promocaoFim || '').trim();
}
