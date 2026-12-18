// ============================================================
// 🧾 PDF do orçamento (Módulo Comercial — Etapa 2)
// ============================================================
// PDF gerado no servidor SEM dependência nova: o documento é
// montado à mão (objetos PDF + fonte Helvetica padrão), com a
// logo oficial embutida como JPEG (DCTDecode) buscada do site
// público e guardada em memória. Se a logo não carregar, o
// cabeçalho sai só em texto — o PDF nunca falha por causa dela.
//
// Acentos: o texto é convertido para WinAnsi (latin1), que a
// Helvetica padrão do PDF entende; caracteres fora disso viram
// '?' em vez de quebrar o documento.

const LOGO_URL = 'https://www.arkeucalipto.com.br/images/logo-ark.jpg';

let logoCache: Buffer | null = null;
let logoTentadaEm = 0;

async function carregarLogo(): Promise<Buffer | null> {
  if (logoCache) return logoCache;
  // Não tenta de novo a cada PDF se o site estiver fora do ar.
  if (Date.now() - logoTentadaEm < 10 * 60 * 1000) return null;
  logoTentadaEm = Date.now();
  try {
    const resposta = await fetch(LOGO_URL, { signal: AbortSignal.timeout(5000) });
    if (!resposta.ok) return null;
    const bytes = Buffer.from(await resposta.arrayBuffer());
    // Só embute se for JPEG de verdade (assinatura FF D8).
    if (bytes.length < 1000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    logoCache = bytes;
    return bytes;
  } catch {
    return null;
  }
}

function reais(centavos: number): string {
  return (Number(centavos || 0) / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function dataBR(valor: any): string {
  const d = valor?.toDate ? valor.toDate() : valor ? new Date(valor) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR', { timeZone: 'America/Bahia' });
}

// Texto seguro para a string literal do PDF em WinAnsi.
function textoPdf(valor: unknown): string {
  return String(valor ?? '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .split('')
    .map((c) => (c.charCodeAt(0) <= 255 ? c : '?'))
    .join('');
}

interface Linha {
  texto: string;
  x: number;
  y: number;
  tamanho: number;
  negrito?: boolean;
  cor?: string; // "r g b" 0..1
}

// Quebra texto longo em linhas de no máximo `max` caracteres.
function quebrar(texto: string, max: number): string[] {
  const palavras = String(texto || '').split(/\s+/).filter(Boolean);
  const linhas: string[] = [];
  let atual = '';
  for (const p of palavras) {
    if ((atual + ' ' + p).trim().length > max && atual) {
      linhas.push(atual);
      atual = p;
    } else {
      atual = (atual + ' ' + p).trim();
    }
  }
  if (atual) linhas.push(atual);
  return linhas.length ? linhas : [''];
}

export async function gerarPdfOrcamento(orcamento: any): Promise<Buffer> {
  const logo = await carregarLogo();
  const linhas: Linha[] = [];
  const verde = '0.05 0.35 0.2';
  const cinza = '0.35 0.35 0.35';
  let y = 800;

  const add = (texto: string, x: number, tamanho = 11, negrito = false, cor?: string, dy = 16) => {
    linhas.push({ texto, x, y, tamanho, negrito, cor });
    y -= dy;
  };

  // Cabeçalho (a logo, quando existe, entra à esquerda via imagem).
  const xTexto = logo ? 150 : 50;
  y = 800;
  add('ARK EUCALIPTO', xTexto, 20, true, verde, 22);
  add('Mourões de eucalipto in natura e tratado', xTexto, 11, false, cinza, 15);
  add('Rua B, quadra A, lote 06 — Ibirapuera, Vitória da Conquista - BA, CEP 45075-375', xTexto, 10, false, cinza, 14);
  add('WhatsApp: (77) 99806-0448 · www.arkeucalipto.com.br', xTexto, 10, false, cinza, 14);
  add('CNPJ: 41.959.345/0001-54 · arkeucalipto@gmail.com', xTexto, 10, false, cinza, 26);

  add(`ORÇAMENTO ${orcamento.numero || ''}`, 50, 16, true, verde, 20);
  add(`Emitido em ${dataBR(orcamento.criadoEm)} · Válido até ${dataBR(orcamento.validoAte)}`, 50, 11, false, cinza, 22);

  const cliente = orcamento.cliente || {};
  add('Cliente', 50, 12, true, verde, 16);
  add(String(cliente.nome || 'Cliente'), 50, 11, true, undefined, 15);
  const contato = [cliente.telefone, cliente.email, cliente.cidadeUf].filter(Boolean).join(' · ');
  if (contato) add(contato, 50, 10, false, cinza, 15);
  y -= 8;

  add('Itens', 50, 12, true, verde, 18);
  const itens: any[] = Array.isArray(orcamento.itens) ? orcamento.itens : [];
  for (const item of itens) {
    const desc = `${item.quantidade}x ${item.titulo}`;
    for (const parte of quebrar(desc, 62)) add(parte, 50, 11, false, undefined, 14);
    add(
      `${reais(item.precoCentavos)} un. · Subtotal ${reais(item.subtotalCentavos)}`,
      66, 10, false, cinza, 18
    );
    if (y < 150) break; // orçamento gigante: o link público mostra tudo
  }
  y -= 6;

  const total = (rotulo: string, valor: number, negrito = false) =>
    add(`${rotulo}: ${reais(valor)}`, 330, negrito ? 13 : 11, negrito, negrito ? verde : undefined, negrito ? 20 : 16);
  total('Subtotal', orcamento.subtotalCentavos);
  if (Number(orcamento.descontoCentavos) > 0) total('Desconto', -Number(orcamento.descontoCentavos));
  if (orcamento.frete?.tipo === 'RETIRADA') {
    add('Frete: retirada no pátio (sem custo)', 330, 11, false, undefined, 16);
  } else {
    total('Frete', orcamento.frete?.valorCentavos || 0);
  }
  total('TOTAL', orcamento.totalCentavos, true);
  y -= 10;

  add('Condições', 50, 12, true, verde, 16);
  for (const parte of quebrar(String(orcamento.condicoesPagamento || ''), 92)) {
    add(parte, 50, 10, false, cinza, 14);
  }
  if (orcamento.observacoes) {
    for (const parte of quebrar(String(orcamento.observacoes), 92)) {
      add(parte, 50, 10, false, cinza, 14);
    }
  }
  add(`Validade: este orçamento vale até ${dataBR(orcamento.validoAte)}. Depois disso, os preços podem mudar.`, 50, 10, false, cinza, 14);
  add('Para aprovar, responda no WhatsApp (77) 99806-0448 citando o número do orçamento.', 50, 10, false, cinza, 14);

  // ---- Montagem do PDF (A4: 595 x 842) ----
  const conteudo: string[] = [];
  if (logo) conteudo.push('q 84 0 0 84 50 728 cm /Logo Do Q');
  for (const l of linhas) {
    conteudo.push(
      `BT /${l.negrito ? 'F2' : 'F1'} ${l.tamanho} Tf ${l.cor ? `${l.cor} rg` : '0 0 0 rg'} ` +
        `${l.x} ${l.y} Td (${textoPdf(l.texto)}) Tj ET`
    );
  }
  const stream = Buffer.from(conteudo.join('\n'), 'latin1');

  const objetos: Buffer[] = [];
  const addObj = (corpo: Buffer | string) => {
    objetos.push(typeof corpo === 'string' ? Buffer.from(corpo, 'latin1') : corpo);
    return objetos.length; // número do objeto (1-based)
  };

  // Reserva: 1 catálogo, 2 páginas, 3 página, 4 conteúdo, 5/6 fontes, 7 logo.
  addObj(''); addObj(''); addObj(''); addObj(''); addObj(''); addObj(''); addObj('');
  objetos[4] = Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objetos[5] = Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  if (logo) {
    objetos[6] = Buffer.concat([
      Buffer.from(
        `<< /Type /XObject /Subtype /Image /Width 1254 /Height 1254 /ColorSpace /DeviceRGB ` +
          `/BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.length} >>\nstream\n`
      ),
      logo,
      Buffer.from('\nendstream'),
    ]);
  }
  objetos[3] = Buffer.concat([
    Buffer.from(`<< /Length ${stream.length} >>\nstream\n`),
    stream,
    Buffer.from('\nendstream'),
  ]);
  objetos[2] = Buffer.from(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R ` +
      `/Resources << /Font << /F1 5 0 R /F2 6 0 R >>${logo ? ' /XObject << /Logo 7 0 R >>' : ''} >> >>`
  );
  objetos[1] = Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  objetos[0] = Buffer.from('<< /Type /Catalog /Pages 2 0 R >>');

  const partes: Buffer[] = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  const offsets: number[] = [];
  let posicao = partes[0].length;
  objetos.forEach((corpo, i) => {
    offsets.push(posicao);
    const bloco = Buffer.concat([
      Buffer.from(`${i + 1} 0 obj\n`),
      corpo,
      Buffer.from('\nendobj\n'),
    ]);
    partes.push(bloco);
    posicao += bloco.length;
  });
  const xrefPos = posicao;
  let xref = `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) xref += `${String(off).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  partes.push(Buffer.from(xref, 'latin1'));

  return Buffer.concat(partes);
}
