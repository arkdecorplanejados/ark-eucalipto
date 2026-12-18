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
//
// 🧶 MULTIPÁGINA (varredura 18/12/2026, item C3): antes o PDF
// tinha UMA página e cortava os itens quando o orçamento era
// grande ("o link público mostra tudo") — totais e condições
// podiam cair fora da folha. Agora o conteúdo quebra em
// quantas páginas precisar: cabeçalho completo só na primeira,
// cabeçalho curto de continuação nas demais, rodapé
// "Página X de Y" em todas, item nunca partido no meio (se
// couber numa página) e bloco de totais sempre junto.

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

// A4: 595 x 842 pt. Margens: 50 laterais, conteúdo até y=60,
// rodapé em y=36.
const Y_TOPO = 800;
const Y_MINIMO = 60;

export async function gerarPdfOrcamento(orcamento: any): Promise<Buffer> {
  const logo = await carregarLogo();
  const verde = '0.05 0.35 0.2';
  const cinza = '0.35 0.35 0.35';

  // Paginação: cada página é uma lista de linhas posicionadas.
  const paginas: Linha[][] = [[]];
  let y = Y_TOPO;

  const novaPagina = () => {
    paginas.push([]);
    y = Y_TOPO;
    // Cabeçalho curto de continuação (sem logo, sem repetir
    // endereço — a primeira página já identifica a empresa).
    add('ARK EUCALIPTO', 50, 13, true, verde, 16);
    add(
      `Orçamento ${orcamento.numero || ''} (continuação)`.trim(),
      50, 10, false, cinza, 24
    );
  };

  // Garante `altura` pt livres; sem espaço, vira a página.
  const garantirEspaco = (altura: number) => {
    if (y - altura < Y_MINIMO) novaPagina();
  };

  const add = (texto: string, x: number, tamanho = 11, negrito = false, cor?: string, dy = 16) => {
    paginas[paginas.length - 1].push({ texto, x, y, tamanho, negrito, cor });
    y -= dy;
  };

  // Linha solta que vira a página se não couber.
  const addFluxo = (texto: string, x: number, tamanho = 11, negrito = false, cor?: string, dy = 16) => {
    garantirEspaco(dy);
    add(texto, x, tamanho, negrito, cor, dy);
  };

  // Cabeçalho (a logo, quando existe, entra à esquerda via imagem).
  const xTexto = logo ? 150 : 50;
  y = Y_TOPO;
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

  addFluxo('Itens', 50, 12, true, verde, 18);
  const itens: any[] = Array.isArray(orcamento.itens) ? orcamento.itens : [];
  for (const item of itens) {
    const desc = `${item.quantidade}x ${item.titulo}`;
    const partes = quebrar(desc, 62);
    // Item inteiro junto quando cabe numa página (descrição +
    // linha de preço); descrição gigante flui linha a linha.
    const alturaItem = partes.length * 14 + 18;
    if (alturaItem <= Y_TOPO - 40 - Y_MINIMO) garantirEspaco(alturaItem);
    for (const parte of partes) addFluxo(parte, 50, 11, false, undefined, 14);
    addFluxo(
      `${reais(item.precoCentavos)} un. · Subtotal ${reais(item.subtotalCentavos)}`,
      66, 10, false, cinza, 18
    );
  }
  y -= 6;

  // Bloco de totais sempre junto (nunca partido entre páginas).
  const temDesconto = Number(orcamento.descontoCentavos) > 0;
  garantirEspaco(16 * (temDesconto ? 3 : 2) + 20 + 10);
  const total = (rotulo: string, valor: number, negrito = false) =>
    add(`${rotulo}: ${reais(valor)}`, 330, negrito ? 13 : 11, negrito, negrito ? verde : undefined, negrito ? 20 : 16);
  total('Subtotal', orcamento.subtotalCentavos);
  if (temDesconto) total('Desconto', -Number(orcamento.descontoCentavos));
  if (orcamento.frete?.tipo === 'RETIRADA') {
    add('Frete: retirada no pátio (sem custo)', 330, 11, false, undefined, 16);
  } else {
    total('Frete', orcamento.frete?.valorCentavos || 0);
  }
  total('TOTAL', orcamento.totalCentavos, true);
  y -= 10;

  addFluxo('Condições', 50, 12, true, verde, 16);
  for (const parte of quebrar(String(orcamento.condicoesPagamento || ''), 92)) {
    addFluxo(parte, 50, 10, false, cinza, 14);
  }
  if (orcamento.observacoes) {
    for (const parte of quebrar(String(orcamento.observacoes), 92)) {
      addFluxo(parte, 50, 10, false, cinza, 14);
    }
  }
  for (const parte of quebrar(
    `Validade: este orçamento vale até ${dataBR(orcamento.validoAte)}. Depois disso, os preços podem mudar.`,
    92
  )) {
    addFluxo(parte, 50, 10, false, cinza, 14);
  }
  for (const parte of quebrar(
    'Para aprovar, responda no WhatsApp (77) 99806-0448 citando o número do orçamento.',
    92
  )) {
    addFluxo(parte, 50, 10, false, cinza, 14);
  }

  // Rodapé com paginação (só agora o total de páginas é conhecido).
  paginas.forEach((linhas, i) => {
    linhas.push({
      texto:
        `Página ${i + 1} de ${paginas.length}` +
        (orcamento.numero ? ` · Orçamento ${orcamento.numero}` : '') +
        ' · Ark Eucalipto · WhatsApp (77) 99806-0448',
      x: 50,
      y: 36,
      tamanho: 9,
      cor: cinza,
    });
  });

  // ---- Montagem do PDF (A4: 595 x 842) ----
  // Objetos: 1 catálogo, 2 páginas, 3/4 fontes, 5 logo (se
  // houver) e, por página, um objeto de página + um de
  // conteúdo. A logo só é desenhada na primeira página.
  const objetos: Buffer[] = [];
  const addObj = (corpoObj: Buffer | string) => {
    objetos.push(typeof corpoObj === 'string' ? Buffer.from(corpoObj, 'latin1') : corpoObj);
    return objetos.length; // número do objeto (1-based)
  };

  addObj(''); // 1 catálogo (preenchido no fim)
  addObj(''); // 2 páginas (preenchido no fim)
  const fonteNormal = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fonteNegrito = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  let logoObj = 0;
  if (logo) {
    logoObj = addObj(
      Buffer.concat([
        Buffer.from(
          `<< /Type /XObject /Subtype /Image /Width 1254 /Height 1254 /ColorSpace /DeviceRGB ` +
            `/BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.length} >>\nstream\n`
        ),
        logo,
        Buffer.from('\nendstream'),
      ])
    );
  }

  const paginasObj: number[] = [];
  paginas.forEach((linhas, indicePagina) => {
    const conteudo: string[] = [];
    if (logo && indicePagina === 0) conteudo.push('q 84 0 0 84 50 728 cm /Logo Do Q');
    for (const l of linhas) {
      conteudo.push(
        `BT /${l.negrito ? 'F2' : 'F1'} ${l.tamanho} Tf ${l.cor ? `${l.cor} rg` : '0 0 0 rg'} ` +
          `${l.x} ${l.y} Td (${textoPdf(l.texto)}) Tj ET`
      );
    }
    const stream = Buffer.from(conteudo.join('\n'), 'latin1');
    const conteudoObj = addObj(
      Buffer.concat([
        Buffer.from(`<< /Length ${stream.length} >>\nstream\n`),
        stream,
        Buffer.from('\nendstream'),
      ])
    );
    const paginaObj = addObj(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${conteudoObj} 0 R ` +
        `/Resources << /Font << /F1 ${fonteNormal} 0 R /F2 ${fonteNegrito} 0 R >>` +
        `${logo && indicePagina === 0 ? ` /XObject << /Logo ${logoObj} 0 R >>` : ''} >> >>`
    );
    paginasObj.push(paginaObj);
  });

  objetos[1] = Buffer.from(
    `<< /Type /Pages /Kids [${paginasObj.map((n) => `${n} 0 R`).join(' ')}] /Count ${paginasObj.length} >>`
  );
  objetos[0] = Buffer.from('<< /Type /Catalog /Pages 2 0 R >>');

  const partes: Buffer[] = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  const offsets: number[] = [];
  let posicao = partes[0].length;
  objetos.forEach((corpoObj, i) => {
    offsets.push(posicao);
    const bloco = Buffer.concat([
      Buffer.from(`${i + 1} 0 obj\n`),
      corpoObj,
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
