// ============================================================
// 📄 Páginas Guias + B2B editáveis — padrões (fallback)
// ------------------------------------------------------------
// Texto ATUAL das 7 páginas, extraído do código em
// 19/12/2026 (main 7b467a6), palavra por palavra. É o
// fallback total: campo vazio/inválido no painel, falha de
// rede ou página nunca editada = exatamente este conteúdo,
// com o JSX original (negritos, links e estrutura).
//
// Um arquivo só (e não uma constante em cada página) porque
// o editor do painel precisa dos mesmos padrões para mostrar
// o placeholder "vazio = texto atual do site" — fonte única,
// sem risco de página e painel divergirem.
//
// O que NÃO está aqui, de propósito (continua no código):
// - preços e contas do catálogo (tabelas, subtotais, conta
//   de 40 peças, cenários de 100 m): nenhum preço editável;
// - formulário B2B (segmento/origem/opções), links, botões
//   e WhatsApp;
// - endereço/horário do pátio nos cartões e nas seções de
//   pátio (fonte única; `paragrafos: []` = só o título da
//   seção é editável) e a lista de links "Continue lendo";
// - SEO title/description/canonical/OG (fixos nesta v1).
//
// Limites por preço interpolado na frase:
// - `introEditavel: false` (in natura ou tratado; escora
//   para laje): a introdução tem preço do catálogo dentro
//   da frase e fica no código, para o preço nunca ficar
//   velho num texto editado. `introRespostaDireta` guarda
//   só a referência do texto com o preço de reserva —
//   nunca é renderizada nem aceita do painel.
// - Parágrafos com preço calculado (diferença por peça,
//   subtotal parcial) não são slots editáveis; os textos
//   estáticos ao redor deles são (notas das seções).
// - `secoes[].paragrafos` são os textos estáticos da seção
//   na ordem visual (notas, cards, itens de lista). Título
//   de card/passo e células de tabela continuam no código.
// - Nas B2B, `ctaFinal.titulo` é o título do formulário e
//   `ctaFinal.texto` é vazio (o formulário não tem texto
//   de chamada editável; o H2 sr-only continua no código).
// - `banner.imagemAlt` padrão é vazio: hoje o <img> de
//   pré-carga do banner tem alt="" nas 7 páginas.
//
// ⚠️ Ao mudar seção/texto padrão aqui, conferir o espelho
// de ids em backend/src/lib/paginas.ts (SECOES_POR_PAGINA).
// ============================================================

export interface FaqPadrao {
  pergunta: string;
  resposta: string;
}

export interface FaixaPadrao {
  frase: string;
  imagemUrl: string;
}

export interface SecaoPadrao {
  id: string;
  titulo: string;
  paragrafos: string[];
}

export interface PaginaPadrao {
  slug: string;
  nome: string;
  grupo: 'Guias' | 'Para Empresas';
  banner: {
    selo: string;
    titulo: string;
    subtitulo: string;
    imagemUrl: string;
    imagemAlt: string;
  };
  introEditavel: boolean;
  introRespostaDireta: string;
  introParagrafos: string[];
  secoes: SecaoPadrao[];
  faixas: FaixaPadrao[];
  faq: FaqPadrao[];
  ctaFinal: { titulo: string; texto: string };
}

export const PADROES_PAGINAS: Record<string, PaginaPadrao> = {
  "guia-de-bitolas": {
    slug: "guia-de-bitolas",
    nome: "Guia de bitolas",
    grupo: "Guias",
    banner: {
      selo: "Guia Ark Eucalipto",
      titulo: "Qual bitola de mourão para cada cerca?",
      subtitulo: "Bitola indicada para cada uso",
      imagemUrl: "https://images.unsplash.com/photo-1601597111158-2fceff292cdc?w=1600&auto=format&fit=crop&q=80",
      imagemAlt: ""
    },
    introEditavel: true,
    introRespostaDireta: "Resposta rápida: BT 6-8 para cerca leve e divisa, BT 8-10 para cerca de gado no dia a dia e BT 10-12 nos cantos, curral e porteira, onde a força do arame se concentra. Bitola é a grossura aproximada da peça: quanto maior, mais grossa e forte ela é.",
    introParagrafos: [],
    secoes: [
      {
        id: "tabela-bitolas",
        titulo: "Bitola indicada para cada uso",
        paragrafos: [
          "Esticadores mais grossos e outros itens sob encomenda são cotados no WhatsApp. Retirada gratuita no pátio em Vitória da Conquista (BA), em qualquer quantidade."
        ]
      },
      {
        id: "in-natura-ou-tratado",
        titulo: "Mourão in natura ou tratado?",
        paragrafos: [
          "Madeira sem tratamento químico, com o menor preço por peça. É a escolha da maioria das cercas de divisa e de gado, principalmente quando a quantidade de mourões é grande.",
          "Madeira tratada em autoclave, com preço maior por peça. Vale considerar nos pontos principais da cerca — cantos, porteira e curral — ou quando o projeto pede a opção tratada.",
          "Não existe resposta única: depende do uso, do terreno e do orçamento. Se ficar na dúvida, chama no WhatsApp que a gente ajuda a escolher sem empurrar a peça mais cara."
        ]
      },
      {
        id: "espacamento-100m",
        titulo: "Espaçamento e quantos mourões por 100 m",
        paragrafos: [
          "O espaçamento usual entre mourões fica entre 2,5 m e 3 m. Para 100 m de cerca, a conta pronta é: a cada 2,5 m, são 41 postes (40 vãos + 1 poste da ponta); a cada 3 m, 35 postes — mais os cantos reforçados e as escoras. É a mesma conta da calculadora: metragem ÷ espaçamento, arredondando para cima, + 1. Espaçamento menor deixa a cerca mais reforçada, mas usa mais mourões."
        ]
      },
      {
        id: "erros-comuns",
        titulo: "Erros comuns na hora de comprar",
        paragrafos: [
          "Bitola fina no canto: é no canto e na porteira que o arame puxa; ali a peça precisa ser mais grossa e escorada.",
          "Espaçamento largo demais: economiza mourão, mas a cerca fica frouxa e o gado força entre as peças.",
          "Esquecer o reforço da porteira: porteira sem mourão reforçado e escora entorta com o uso.",
          "Comprar sem combinar o frete antes: o frete depende da quantidade, da distância e da rota — combine no WhatsApp antes de fechar o pedido."
        ]
      }
    ],
    faixas: [
      {
        frase: "Mourões in natura e tratado",
        imagemUrl: "https://images.unsplash.com/photo-1513836279014-a89f7a76ae86?auto=format&fit=crop&q=80&w=1600"
      },
      {
        frase: "Entrega para todo o Brasil",
        imagemUrl: "https://images.unsplash.com/photo-1448375240586-882707db888b?w=1600&auto=format&fit=crop&q=80"
      }
    ],
    faq: [
      {
        pergunta: "Qual bitola de mourão para cerca de gado?",
        resposta: "Para a cerca de gado do dia a dia, a indicação é o mourão BT 8-10 de 2,20 m ao longo do trecho, com peças mais grossas (BT 10-12) nos cantos, na porteira e nos pontos onde o arame é esticado."
      },
      {
        pergunta: "Quantos mourões para 100 metros de cerca?",
        resposta: "Com espaçamento de 2,5 m entre mourões, são 41 postes para 100 m (40 vãos + 1 poste da ponta); a cada 3 m, são 35 postes. Some os cantos reforçados e as escoras. Na calculadora do site você faz a conta exata da sua cerca."
      },
      {
        pergunta: "Mourão in natura ou tratado: qual escolher?",
        resposta: "O in natura é a madeira sem tratamento químico e resolve bem a maioria das cercas, com preço menor por peça. O autoclavado é tratado em autoclave e é a escolha de quem quer a opção tratada, principalmente nos pontos principais. A decisão depende do uso e do orçamento da obra."
      },
      {
        pergunta: "Qual o espaçamento entre mourões?",
        resposta: "O espaçamento usual fica entre 2,5 m e 3 m. Espaçamento menor deixa a cerca mais reforçada, mas usa mais mourões; espaçamento maior usa menos peças."
      },
      {
        pergunta: "Vocês entregam para todo o Brasil? Como funciona o frete?",
        resposta: "Sim, a entrega é para todo o Brasil, a partir de uma carga de caminhão truck. O frete é combinado no WhatsApp antes da compra, porque depende da quantidade, da distância e da rota. A descarga é por conta do comprador."
      },
      {
        pergunta: "Posso retirar no pátio?",
        resposta: "Pode. A retirada é gratuita no pátio em Vitória da Conquista (BA) — Rua B, quadra A, lote 06, Ibirapuera — em qualquer quantidade."
      }
    ],
    ctaFinal: {
      titulo: "Pronto para cotar sua cerca?",
      texto: "Chama no WhatsApp (77) 99806-0448 para cotar os mourões e o frete antes de comprar. Entrega para todo o Brasil a partir de uma carga de caminhão truck, ou retirada gratuita no pátio: Rua B, quadra A, lote 06 — Ibirapuera, Vitória da Conquista (BA)."
    }
  },
  "mourao-in-natura-ou-tratado": {
    slug: "mourao-in-natura-ou-tratado",
    nome: "Mourão in natura ou tratado",
    grupo: "Guias",
    banner: {
      selo: "Guia Ark Eucalipto",
      titulo: "Mourão in natura ou tratado: qual compensa?",
      subtitulo: "Comparação na mesma bitola",
      imagemUrl: "https://images.unsplash.com/photo-1448375240586-882707db888b?w=1600&auto=format&fit=crop&q=80",
      imagemAlt: ""
    },
    introEditavel: false,
    introRespostaDireta: "Para a maioria das cercas de divisa e de gado, o mourão in natura compensa pelo menor preço por peça — na bitola BT 10-12 de 2,20 m, são R$ 12,00 a peça. O autoclavado, na mesma bitola, custa R$ 35,00 a peça e vale avaliar quando o projeto pede a madeira tratada ou nos pontos principais da cerca. Uma terceira opção é a estratégia mista: cantos e porteira tratados, trecho in natura.",
    introParagrafos: [
      "Não existe resposta única: a escolha depende do uso, da quantidade de peças e do orçamento. Abaixo, a comparação na mesma bitola, a conta em 40 peças e os erros que encarecem a decisão."
    ],
    secoes: [
      {
        id: "comparacao-mesma-bitola",
        titulo: "In natura x autoclavado na mesma bitola",
        paragrafos: [
          "Preços do catálogo da loja, com promoção vigente incluída quando houver. Comparar na mesma bitola e no mesmo comprimento é o que torna a conta justa: a diferença aí é do tratamento, não da grossura da peça."
        ]
      },
      {
        id: "conta-40-pecas",
        titulo: "A conta em 40 peças (exemplo)",
        paragrafos: [
          "Essa é a diferença só dos mourões nesse exemplo — não é uma promessa de economia total da obra. Arame, escoras, esticador, frete e mão de obra entram à parte e podem mudar o peso da decisão. Para a conta da sua cerca, com a bitola e a quantidade reais, use a calculadora de mourões e confirme o frete no WhatsApp antes de comprar."
        ]
      },
      {
        id: "estrategia-mista",
        titulo: "Estratégia mista: cantos tratados, trecho in natura",
        paragrafos: [
          "Quem quer a opção tratada sem pagar o preço do autoclavado em todas as peças pode avaliar a estratégia mista: mourões autoclavados nos cantos, na porteira e nos pontos onde o arame é esticado, e mourões in natura ao longo do trecho. A peça tratada fica concentrada onde a cerca mais exige, e o trecho — onde está a maioria das peças — fica no menor preço por peça.",
          "A bitola continua mandando em cada ponto: canto e porteira pedem peça mais grossa (BT 10-12) e escora de apoio, seja in natura ou tratada. Se a dúvida é a bitola de cada trecho, veja o guia de bitolas e a conta de quantos mourões para 100 metros de cerca."
        ]
      },
      {
        id: "precos-referencia",
        titulo: "Preços de referência na Ark Eucalipto",
        paragrafos: [
          "Esticador é sob encomenda e arame é só cotação no WhatsApp — nenhum dos dois entra nos preços acima. Retirada gratuita no pátio em Vitória da Conquista (BA), em qualquer quantidade; entrega para todo o Brasil a partir de uma carga de caminhão truck, com o frete combinado antes da compra e a descarga por conta do comprador. Quem compra na região pode ver também mourão de eucalipto em Vitória da Conquista."
        ]
      },
      {
        id: "erros-comuns",
        titulo: "Erros comuns nessa decisão",
        paragrafos: [
          "Comparar bitolas diferentes: um in natura fino contra um tratado grosso mistura duas diferenças — grossura e tratamento. Compare BT 10-12 com BT 10-12, no mesmo comprimento.",
          "Decidir só pelo preço da peça: quantidade, frete, escoras, esticador e arame pesam na conta final; a diferença por peça não é a economia total da obra.",
          "Economizar justamente no canto: é no canto e na porteira que o arame puxa; ali a peça precisa ser mais grossa e escorada, in natura ou tratada.",
          "Esquecer escora, esticador e arame: a cerca não é só mourão. Escora reforça o canto, esticador é sob encomenda e arame é cotado no WhatsApp.",
          "Comprar sem combinar o frete antes: para entrega, o frete depende da quantidade, da distância e da rota — combine no WhatsApp antes de fechar o pedido.",
          "Se ficar na dúvida entre in natura, tratado ou a estratégia mista, chama no WhatsApp que a gente ajuda a escolher pelo uso da sua cerca, sem empurrar a peça mais cara."
        ]
      }
    ],
    faixas: [
      {
        frase: "Alta qualidade e rigidez estrutural",
        imagemUrl: "/images/produtos/escora-in-natura.jpg"
      },
      {
        frase: "Direto do produtor",
        imagemUrl: "https://images.unsplash.com/photo-1542601906990-b4d3fb778b09?w=1600&auto=format&fit=crop&q=80"
      }
    ],
    faq: [
      {
        pergunta: "Mourão in natura ou tratado: qual compensa mais?",
        resposta: "Depende da prioridade. O in natura tem o menor preço por peça e resolve bem a maioria das cercas de divisa e de gado, principalmente quando a quantidade é grande. O autoclavado é a madeira tratada em autoclave, com preço maior por peça, e compensa avaliar quando o projeto pede a opção tratada ou nos pontos principais da cerca, como cantos, porteira e curral."
      },
      {
        pergunta: "Qual é a diferença de preço entre o in natura e o autoclavado?",
        resposta: "A comparação justa é na mesma bitola e no mesmo comprimento: mourão BT 10-12 de 2,20 m dos dois lados. Nesta página os dois preços vêm do catálogo da loja, com a conta da diferença por peça e em um exemplo de 40 peças. Essa conta é só dos mourões — não inclui arame, escora, esticador, frete nem mão de obra."
      },
      {
        pergunta: "Posso misturar mourão tratado nos cantos e in natura no trecho?",
        resposta: "Pode avaliar essa estratégia mista: peças autoclavadas nos cantos, na porteira e nos pontos onde o arame é esticado, e mourões in natura ao longo do trecho. Assim a opção tratada fica concentrada onde a cerca mais exige, sem pagar o preço do tratado em todas as peças. A bitola de cada ponto continua importando: canto pede peça mais grossa e escora."
      },
      {
        pergunta: "Qual bitola devo comparar antes de decidir entre in natura e tratado?",
        resposta: "Primeiro defina a bitola pelo uso: BT 6-8 para cerca leve e divisa, BT 8-10 para cerca de gado no dia a dia e BT 10-12 para curral, canto e porteira. Só depois compare in natura e tratado dentro da mesma bitola, para não comparar uma peça fina com uma grossa achando que a diferença é só do tratamento."
      },
      {
        pergunta: "Vocês entregam para todo o Brasil? Como funciona o frete?",
        resposta: "Sim, a entrega é para todo o Brasil, a partir de uma carga de caminhão truck. O frete é combinado no WhatsApp (77) 99806-0448 antes da compra, porque depende da quantidade, da distância e da rota. A descarga é por conta do comprador."
      },
      {
        pergunta: "Posso retirar os mourões no pátio?",
        resposta: "Pode. A retirada é gratuita no pátio em Vitória da Conquista (BA) — Rua B, quadra A, lote 06, Ibirapuera — em qualquer quantidade. Esticador é sob encomenda e arame é cotado no WhatsApp."
      }
    ],
    ctaFinal: {
      titulo: "Ainda em dúvida: in natura ou tratado?",
      texto: "Chama no WhatsApp (77) 99806-0448 contando o uso da cerca e a quantidade aproximada: a gente ajuda a escolher e cota as peças e o frete antes da compra. Entrega para todo o Brasil a partir de uma carga de caminhão truck, ou retirada gratuita no pátio: Rua B, quadra A, lote 06 — Ibirapuera, Vitória da Conquista (BA)."
    }
  },
  "quantos-mouroes-para-100-metros-de-cerca": {
    slug: "quantos-mouroes-para-100-metros-de-cerca",
    nome: "Quantos mourões para 100 metros",
    grupo: "Guias",
    banner: {
      selo: "Conta da cerca · Ark Eucalipto",
      titulo: "Quantos mourões para 100 metros de cerca?",
      subtitulo: "A mesma conta da calculadora do site",
      imagemUrl: "https://images.unsplash.com/photo-1542601906990-b4d3fb778b09?w=1600&auto=format&fit=crop&q=80",
      imagemAlt: ""
    },
    introEditavel: true,
    introRespostaDireta: "Resposta direta: com mourões a cada 2,5 m, uma cerca de 100 metros leva 41 postes no total — 36 mourões intermediários BT 8-10 e 5 esticadores — mais 10 escoras de 3 m. Com 5 fios de arame, são 500 m de arame: 1 rolo de 500 m. É a mesma conta da calculadora do site, detalhada abaixo.",
    introParagrafos: [],
    secoes: [
      {
        id: "exemplo-100m",
        titulo: "O exemplo de 100 m, item a item",
        paragrafos: [
          "5 esticadores — peça mais grossa dos pontos onde o arame é esticado, sob encomenda, cotados no WhatsApp. 1 rolo de arame de 500 m (100 m × 5 fios) — também cotação no WhatsApp."
        ]
      },
      {
        id: "outros-espacamentos",
        titulo: "E com outro espaçamento? Tabela para 100 m",
        paragrafos: [
          "Espaçamento menor deixa a cerca mais reforçada, mas usa mais mourões; espaçamento maior usa menos peças. Os esticadores e as escoras não mudam com o espaçamento, porque dependem da metragem total.",
          "Intermediários no exemplo são o mourão BT 8-10 de 2,20 m, a bitola do dia a dia para cerca de gado. Para cerca leve/divisa existe o BT 6-8 e, para os pontos principais, o BT 10-12 in natura e o autoclavado BT 10-12. Veja qual bitola usar em cada ponto no guia de bitolas."
        ]
      },
      {
        id: "o-que-mais-entra",
        titulo: "O que mais entra na conta além dos mourões",
        paragrafos: [
          "São os postes dos cantos e dos trechos onde o arame é esticado — na conta da calculadora, um a cada 25 m, mais o do início, com mínimo de 2. Nos 100 m do exemplo são 5. Vão sob encomenda e são cotados no WhatsApp.",
          "Peças de apoio que reforçam cada esticador, na conta de 2 por esticador — 10 no exemplo de 100 m. A escora da loja é a BT 8-10 de 3 m.",
          "Metragem da cerca × número de fios. Com 5 fios em 100 m, são 500 m — 1 rolo de 500 m. Mais fios pedem mais rolos, sempre arredondando para cima. O arame é cotado no WhatsApp.",
          "Porteira e cantos são os pontos onde a força da cerca se concentra: ali a peça precisa ser mais grossa e escorada. A quantidade depende do desenho da sua cerca — quantas porteiras e quantos cantos ela tem — por isso não entra um número fechado nesta conta; conte os pontos do seu terreno e some os reforços."
        ]
      },
      {
        id: "formula-metragem",
        titulo: "A fórmula para qualquer metragem",
        paragrafos: [
          "Esticadores = metros ÷ 25, arredondado para cima, mais 1 — com mínimo de 2. Ex.: 100 ÷ 25 = 4, + 1 = 5 esticadores.",
          "Postes no total = metros ÷ espaçamento, arredondado para cima, mais 1 (o poste do início do trecho). Ex.: 100 ÷ 2,5 = 40, + 1 = 41 postes.",
          "Mourões intermediários = total − esticadores. Ex.: 41 − 5 = 36 mourões.",
          "Escoras = esticadores × 2. Ex.: 5 × 2 = 10 escoras.",
          "Arame = metros × fios; rolos de 500 m = arame ÷ 500, arredondado para cima. Ex.: 100 × 5 = 500 m = 1 rolo.",
          "O arredondamento para cima e o “mais 1” existem porque a cerca começa e termina com poste: dividir 100 m por 2,5 m dá 40 vãos, e 40 vãos pedem 41 postes."
        ]
      },
      {
        id: "erros-comuns",
        titulo: "Erros comuns nessa conta",
        paragrafos: [
          "Esquecer o poste do início: 100 m a cada 2,5 m são 40 vãos, mas 41 postes — quem compra 40 fica faltando um.",
          "Contar só os intermediários: sem esticadores e escoras, a cerca não tem onde esticar nem reforçar o arame.",
          "Arame por um fio só: o rolo rende pela metragem total dos fios — 100 m com 5 fios consome 500 m de arame, não 100 m.",
          "Espaçamento largo demais para economizar: usa menos mourões, mas a cerca fica frouxa e o gado força entre as peças.",
          "Comprar sem combinar o frete antes: o frete depende da quantidade, da distância e da rota — combine no WhatsApp antes de fechar o pedido."
        ]
      },
      {
        id: "continue-lendo",
        titulo: "Continue lendo",
        paragrafos: []
      }
    ],
    faixas: [
      {
        frase: "Mourões in natura e tratado",
        imagemUrl: "/images/produtos/mourao-autoclavado.jpg"
      },
      {
        frase: "Entrega para todo o Brasil",
        imagemUrl: "https://images.unsplash.com/photo-1601597111158-2fceff292cdc?w=1600&auto=format&fit=crop&q=80"
      }
    ],
    faq: [
      {
        pergunta: "Quantos mourões preciso para 100 metros de cerca?",
        resposta: "Com espaçamento de 2,5 m entre mourões, são 41 postes no total: 36 mourões intermediários BT 8-10 e 5 esticadores, mais 10 escoras de 3 m. Com 5 fios de arame, entra ainda 1 rolo de 500 m. Na calculadora do site você faz a conta com a metragem e o espaçamento da sua cerca."
      },
      {
        pergunta: "E se o espaçamento for maior ou menor?",
        resposta: "Para os mesmos 100 m: a cada 2,0 m são 51 postes no total (46 intermediários); a cada 3,0 m, 35 postes (30 intermediários); a cada 3,5 m, 30 postes (25 intermediários). Os esticadores continuam 5 e as escoras, 10, porque eles dependem da metragem, não do espaçamento."
      },
      {
        pergunta: "Quantos rolos de arame para 100 metros de cerca?",
        resposta: "Depende do número de fios: multiplique a metragem pelos fios. Com 5 fios, são 100 × 5 = 500 m de arame, ou seja, 1 rolo de 500 m. O arame é cotado no WhatsApp."
      },
      {
        pergunta: "O que são esticadores e escoras na conta?",
        resposta: "Esticadores são os postes dos pontos onde o arame é esticado — cantos e trechos retos longos — e vão sob encomenda. As escoras são as peças de apoio que reforçam cada esticador, na conta de 2 escoras por esticador."
      },
      {
        pergunta: "Vocês entregam para todo o Brasil? Como funciona o frete?",
        resposta: "Sim, a entrega é para todo o Brasil, a partir de uma carga de caminhão truck. O frete é combinado no WhatsApp antes da compra, porque depende da quantidade, da distância e da rota. A descarga é por conta do comprador."
      },
      {
        pergunta: "Posso retirar no pátio?",
        resposta: "Pode. A retirada é gratuita no pátio em Vitória da Conquista (BA) — Rua B, quadra A, lote 06, Ibirapuera — em qualquer quantidade."
      }
    ],
    ctaFinal: {
      titulo: "Quer cotar essa cerca de 100 m?",
      texto: "Chama no WhatsApp (77) 99806-0448: a mensagem já vai com a simulação de 100 m preenchida, para cotar os esticadores, o arame e o frete antes de comprar. Entrega para todo o Brasil a partir de uma carga de caminhão truck, com a descarga por conta do comprador, ou retirada gratuita no pátio: Rua B, quadra A, lote 06 — Ibirapuera, Vitória da Conquista (BA)."
    }
  },
  "mourao-de-eucalipto-em-vitoria-da-conquista": {
    slug: "mourao-de-eucalipto-em-vitoria-da-conquista",
    nome: "Mourão em Vitória da Conquista",
    grupo: "Guias",
    banner: {
      selo: "Vitória da Conquista · BA",
      titulo: "Mourão de eucalipto em Vitória da Conquista",
      subtitulo: "Retirada gratuita no pátio · Entrega para todo o Brasil",
      imagemUrl: "https://images.unsplash.com/photo-1513836279014-a89f7a76ae86?auto=format&fit=crop&q=80&w=1600",
      imagemAlt: ""
    },
    introEditavel: true,
    introRespostaDireta: "Resposta direta: você compra mourão de eucalipto in natura e tratado na Ark Eucalipto, no pátio da Rua B, quadra A, lote 06, Ibirapuera, em Vitória da Conquista (BA). A retirada no pátio é gratuita, em qualquer quantidade, e a entrega é para todo o Brasil a partir de uma carga de caminhão truck. Para cotar, chama no WhatsApp (77) 99806-0448.",
    introParagrafos: [],
    secoes: [
      {
        id: "mouroes-e-precos",
        titulo: "Mourões e preços no pátio",
        paragrafos: [
          "Esticador é vendido sob encomenda e arame é só por cotação no WhatsApp. A Ark também vende lenha — o padrão de venda ainda está em definição, então a cotação é pelo WhatsApp (77) 99806-0448. Veja a vitrine completa em produtos."
        ]
      },
      {
        id: "retirar-ou-receber",
        titulo: "Como funciona: retirar ou receber",
        paragrafos: [
          "Escolha as bitolas e quantidades — no site ou cotando no WhatsApp.",
          "Combine a retirada pelo WhatsApp (77) 99806-0448.",
          "Passe no pátio (Rua B, quadra A, lote 06, Ibirapuera) no horário de atendimento e carregue. Vale para qualquer quantidade, sem custo de retirada.",
          "A entrega é para todo o Brasil, a partir de uma carga de caminhão truck.",
          "Combine o frete no WhatsApp antes de comprar — ele depende da quantidade, da distância e da rota.",
          "Com o frete combinado, feche o pedido no site e pague via Pix, já com produtos + frete. A descarga no destino é por conta do comprador."
        ]
      },
      {
        id: "antes-de-comprar",
        titulo: "Antes de comprar, vale ler",
        paragrafos: [
          "BT 6-8, 8-10 ou 10-12? Qual mourão usar para divisa, gado, curral e porteira.",
          "As diferenças entre o mourão in natura e o autoclavado, e quando cada um compensa.",
          "A conta pronta por espaçamento, com cantos reforçados e escoras.",
          "Calcule quantos mourões a sua cerca pede e mande a simulação para o WhatsApp."
        ]
      }
    ],
    faixas: [
      {
        frase: "Direto do produtor",
        imagemUrl: "/images/produtos/poste-duplo-b-rural.jpg"
      },
      {
        frase: "Entrega para todo o Brasil",
        imagemUrl: "https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&q=80&w=1600"
      }
    ],
    faq: [
      {
        pergunta: "Onde comprar mourão de eucalipto em Vitória da Conquista?",
        resposta: "Na Ark Eucalipto. O pátio fica na Rua B, quadra A, lote 06, Ibirapuera, Vitória da Conquista - BA, CEP 45075-375. Para cotar antes de ir, chama no WhatsApp (77) 99806-0448."
      },
      {
        pergunta: "Qual o horário de atendimento do pátio?",
        resposta: "De segunda a sexta, das 08h às 18h, e aos sábados, das 08h às 12h. Domingo o pátio fica fechado."
      },
      {
        pergunta: "Posso retirar os mourões no pátio? Tem quantidade mínima?",
        resposta: "Pode, e a retirada é gratuita em qualquer quantidade — de poucas peças para um reparo até a carga completa da sua cerca. É só combinar pelo WhatsApp (77) 99806-0448 e passar no pátio no Ibirapuera."
      },
      {
        pergunta: "Vocês entregam em Vitória da Conquista, na região e em outros estados?",
        resposta: "A entrega é para todo o Brasil, a partir de uma carga de caminhão truck — vale para a região de Vitória da Conquista e para os outros estados. Para quantidades menores, o caminho é a retirada gratuita no pátio."
      },
      {
        pergunta: "Como funciona o frete da entrega?",
        resposta: "O frete é combinado no WhatsApp antes da compra, porque depende da quantidade, da distância e da rota. Com o frete combinado, você fecha o pedido no site já com produtos + frete. A descarga no destino é por conta do comprador."
      },
      {
        pergunta: "Como faço o pagamento? Aceita Pix?",
        resposta: "Sim. A compra pelo site é paga via Pix: ao fechar o pedido, o site gera o código Pix do seu pedido para você pagar. Se for entrega, combine o frete no WhatsApp antes, para o Pix já incluir produtos e frete."
      }
    ],
    ctaFinal: {
      titulo: "Precisa de mourão em Vitória da Conquista?",
      texto: "Chama no WhatsApp (77) 99806-0448 para cotar os mourões e, se for entrega, o frete antes de comprar. Ou passe no pátio: Rua B, quadra A, lote 06 — Ibirapuera, Vitória da Conquista (BA), de segunda a sexta das 08h às 18h e sábado das 08h às 12h."
    }
  },
  "escora-de-eucalipto-para-laje": {
    slug: "escora-de-eucalipto-para-laje",
    nome: "Escora para laje",
    grupo: "Para Empresas",
    banner: {
      selo: "Para construtoras e obras",
      titulo: "Escora de eucalipto para laje",
      subtitulo: "Orçamento formal e NF-e · Vitória da Conquista (BA)",
      imagemUrl: "/images/produtos/escora-in-natura.jpg",
      imagemAlt: ""
    },
    introEditavel: false,
    introRespostaDireta: "A Ark Eucalipto fornece escora in natura BT 8-10 de 3 m por R$ 12,50 /peça e mourões para tapume e cercamento de canteiro, com orçamento formal e NF-e para o setor de compras da sua construtora. Retirada gratuita no pátio em Vitória da Conquista (BA), em qualquer quantidade, ou entrega com frete combinado antes da compra.",
    introParagrafos: [],
    secoes: [
      {
        id: "tabela-escora",
        titulo: "Escora e mourões para a obra",
        paragrafos: [
          "Preços por peça do catálogo da Ark. O orçamento formal confirma os valores, a quantidade e as condições da sua obra antes da aprovação.",
          "Não sabe qual bitola de mourão usar no tapume? Veja o guia de bitolas ou a página de mourão de eucalipto em Vitória da Conquista. Todos os itens estão também em produtos."
        ]
      },
      {
        id: "como-comprar",
        titulo: "Como comprar por obra",
        paragrafos: [
          "Preencha o formulário desta página ou chame no WhatsApp (77) 99806-0448 com a cidade da obra, a quantidade estimada de escoras e mourões e o que mais a obra precisa.",
          "A Ark responde com o orçamento formal para aprovação do seu setor de compras, com itens, quantidades e valores confirmados para aquela obra.",
          "Retirada gratuita no pátio, em qualquer quantidade. Entrega para todo o Brasil a partir de um caminhão truck, com o frete combinado antes da compra e calculado por tonelada; a descarga é responsabilidade do comprador.",
          "Com o orçamento aprovado, a compra é registrada e a NF-e é emitida para a sua empresa."
        ]
      },
      {
        id: "patio",
        titulo: "Pátio em Vitória da Conquista",
        paragrafos: []
      }
    ],
    faixas: [
      {
        frase: "Logística pesada e entrega programada",
        imagemUrl: "https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&q=80&w=1600"
      },
      {
        frase: "Orçamento formal e NF-e",
        imagemUrl: "https://images.unsplash.com/photo-1448375240586-882707db888b?w=1600&auto=format&fit=crop&q=80"
      }
    ],
    faq: [
      {
        pergunta: "A Ark emite NF-e para a construtora?",
        resposta: "Sim. A venda para empresa é feita com orçamento formal e NF-e, para o seu setor de compras aprovar e registrar a compra."
      },
      {
        pergunta: "Vocês entregam a escora na obra?",
        resposta: "A entrega é feita para todo o Brasil a partir de um caminhão truck, com o frete combinado antes da compra e calculado por tonelada. A descarga no local é responsabilidade do comprador. Para quantidades menores, a retirada no pátio em Vitória da Conquista é gratuita, em qualquer quantidade."
      },
      {
        pergunta: "Qual é a quantidade mínima de compra?",
        resposta: "Para retirada no pátio, qualquer quantidade. Para entrega, o mínimo é um caminhão truck, com o frete combinado antes da compra."
      },
      {
        pergunta: "A escora é de qual bitola e comprimento?",
        resposta: "Nesta página, a escora oferecida é a BT 8-10 de 3 m. Se a sua obra precisa de outra medida, descreva no formulário de orçamento para a Ark avaliar o pedido."
      },
      {
        pergunta: "Como peço o orçamento para a minha obra?",
        resposta: "Preencha o formulário desta página ou chame no WhatsApp (77) 99806-0448 informando a cidade da obra, a quantidade estimada e o que precisa. A Ark responde com o orçamento formal para aprovação."
      }
    ],
    ctaFinal: {
      titulo: "Peça o orçamento de escora para a sua obra",
      texto: ""
    }
  },
  "mourao-para-cercamento-de-rodovias-e-obras": {
    slug: "mourao-para-cercamento-de-rodovias-e-obras",
    nome: "Rodovias e obras",
    grupo: "Para Empresas",
    banner: {
      selo: "Para rodovias, obras e consórcios",
      titulo: "Mourão de eucalipto para cercamento de rodovias e obras",
      subtitulo: "Orçamento formal e NF-e · Entrega para todo o Brasil",
      imagemUrl: "/images/produtos/poste-duplo-b-rural.jpg",
      imagemAlt: ""
    },
    introEditavel: true,
    introRespostaDireta: "Mourões e estacas de eucalipto in natura e autoclavado para cerca de faixa de domínio e de canteiro, vendidos por carga com orçamento formal e NF-e. Entrega para todo o Brasil a partir de um caminhão truck, com o frete combinado antes da compra, ou retirada gratuita no pátio em Vitória da Conquista (BA).",
    introParagrafos: [],
    secoes: [
      {
        id: "tabela-bitolas",
        titulo: "Bitolas e preços do catálogo",
        paragrafos: [
          "Preços por peça do catálogo da Ark. O orçamento formal confirma os valores, a quantidade e as condições da carga antes da aprovação. O mourão tratado oferecido é o autoclavado BT 10-12 de 2,20 m.",
          "Para comparar as opções, veja mourão in natura ou tratado, o guia de bitolas e a conta de quantos mourões para 100 metros de cerca. Todos os itens estão também em produtos."
        ]
      },
      {
        id: "fornecedor",
        titulo: "Fornecedor cadastrável",
        paragrafos: [
          "Cotação por trecho ou quantidade, com itens, valores e condições confirmados para aprovação do seu setor de compras.",
          "A venda é registrada com NF-e emitida para a empresa compradora, a partir do orçamento aprovado.",
          "Os dados cadastrais da Ark são enviados para o cadastro de fornecedor. Se o seu processo pede documentos específicos, liste no formulário e a Ark responde com o que pode apresentar."
        ]
      },
      {
        id: "cotacao-trecho",
        titulo: "Como pedir a cotação por trecho",
        paragrafos: [
          "No formulário ou no WhatsApp (77) 99806-0448: cidade/UF da obra, extensão do trecho a cercar, bitola e se o mourão é in natura ou autoclavado.",
          "Informe a quantidade estimada de peças. Se ainda não tiver a conta, a página de quantos mourões para 100 metros ajuda a estimar por trecho.",
          "Entrega para todo o Brasil a partir de um caminhão truck, com o frete combinado antes da compra e calculado por tonelada; a descarga é responsabilidade do comprador. Retirada no pátio é gratuita, em qualquer quantidade.",
          "As condições da carga são confirmadas no orçamento formal. Com a aprovação, a compra é registrada e a NF-e é emitida para a sua empresa."
        ]
      },
      {
        id: "patio-entrega",
        titulo: "Pátio e entrega",
        paragrafos: []
      }
    ],
    faixas: [
      {
        frase: "Logística pesada e entrega programada",
        imagemUrl: "https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&q=80&w=1600"
      },
      {
        frase: "Orçamento formal e NF-e",
        imagemUrl: "/images/produtos/mourao-autoclavado.jpg"
      }
    ],
    faq: [
      {
        pergunta: "Vocês entregam fora de Vitória da Conquista?",
        resposta: "Sim, a entrega é para todo o Brasil a partir de um caminhão truck, com o frete combinado antes da compra e calculado por tonelada. A descarga no local é responsabilidade do comprador. Também é possível retirar no pátio em Vitória da Conquista (BA), sem custo de retirada, em qualquer quantidade."
      },
      {
        pergunta: "Qual é a quantidade mínima para entrega?",
        resposta: "Para entrega, o mínimo é um caminhão truck. Para retirada no pátio, qualquer quantidade. A cotação por trecho informa a quantidade estimada para a Ark montar o orçamento da carga."
      },
      {
        pergunta: "Mourão in natura ou tratado para o cercamento?",
        resposta: "Depende da especificação do projeto. Nesta página, o tratado oferecido é o mourão autoclavado BT 10-12 de 2,20 m; as demais bitolas são in natura. O guia in natura ou tratado, no site da Ark, ajuda a comparar as duas opções."
      },
      {
        pergunta: "A Ark emite NF-e e orçamento formal?",
        resposta: "Sim. A venda para empresa é feita com orçamento formal para aprovação e NF-e emitida para a sua empresa, com os dados cadastrais da Ark enviados para o cadastro de fornecedor."
      },
      {
        pergunta: "Como peço a cotação de um trecho?",
        resposta: "Preencha o formulário desta página ou chame no WhatsApp (77) 99806-0448 informando a cidade/UF da obra, a extensão do trecho, a bitola, se é in natura ou autoclavado e a quantidade estimada. As condições daquela carga são confirmadas no orçamento formal, antes da aprovação."
      }
    ],
    ctaFinal: {
      titulo: "Peça a cotação do seu trecho",
      texto: ""
    }
  },
  "mourao-para-cerca-de-gado": {
    slug: "mourao-para-cerca-de-gado",
    nome: "Cerca de gado",
    grupo: "Para Empresas",
    banner: {
      selo: "Para produtor de gado e fazenda",
      titulo: "Mourão de eucalipto para cerca de gado",
      subtitulo: "Orçamento formal com NF-e · Vitória da Conquista (BA)",
      imagemUrl: "/images/produtos/mourao-autoclavado.jpg",
      imagemAlt: ""
    },
    introEditavel: true,
    introRespostaDireta: "Mourões de eucalipto in natura e autoclavado para cerca de pasto, com os preços do catálogo, a conta de material para 100 m de cerca e orçamento formal com NF-e. Retirada gratuita no pátio em Vitória da Conquista (BA), em qualquer quantidade, ou entrega com frete combinado antes da compra.",
    introParagrafos: [],
    secoes: [
      {
        id: "conta-100m",
        titulo: "Quanto material vai em 100 m de cerca",
        paragrafos: [
          "Na conta já publicada no guia da Ark, com espaçamento de 2,5 m entre mourões, 100 m de cerca de 5 fios levam:"
        ]
      },
      {
        id: "tabela-gado",
        titulo: "Bitola certa para a cerca de gado",
        paragrafos: [
          "Preços por peça do catálogo da Ark. O mourão tratado oferecido é o autoclavado BT 10-12 de 2,20 m; o esticador é sob encomenda e o arame é cotado no WhatsApp.",
          "Para escolher a bitola, veja o guia de bitolas e mourão in natura ou tratado. Todos os itens estão também em produtos."
        ]
      },
      {
        id: "compra-volume",
        titulo: "Compra para a fazenda, com orçamento e NF-e",
        paragrafos: [
          "Informe a metragem ou a quantidade estimada e a cidade/UF da fazenda. A Ark monta o orçamento formal para você aprovar antes da compra.",
          "Com o orçamento aprovado, a compra é registrada e a NF-e é emitida para o comprador.",
          "Entrega para todo o Brasil a partir de um caminhão truck, com o frete combinado antes da compra e calculado por tonelada. A descarga é responsabilidade do comprador."
        ]
      },
      {
        id: "patio-entrega",
        titulo: "Pátio e entrega",
        paragrafos: []
      }
    ],
    faixas: [
      {
        frase: "Direto do produtor",
        imagemUrl: "https://images.unsplash.com/photo-1542601906990-b4d3fb778b09?w=1600&auto=format&fit=crop&q=80"
      },
      {
        frase: "Entrega para todo o Brasil",
        imagemUrl: "https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&q=80&w=1600"
      }
    ],
    faq: [
      {
        pergunta: "Mourão tratado vale a pena para cerca de gado?",
        resposta: "Depende do uso e do orçamento da fazenda. Nesta página, o tratado oferecido é o mourão autoclavado BT 10-12 de 2,20 m; as demais bitolas são in natura. O guia in natura ou tratado, no site da Ark, ajuda a comparar as duas opções antes de decidir."
      },
      {
        pergunta: "Vocês entregam na fazenda?",
        resposta: "A entrega é feita para todo o Brasil a partir de um caminhão truck, com o frete combinado antes da compra e calculado por tonelada. A descarga no local é responsabilidade do comprador. Também é possível retirar no pátio em Vitória da Conquista (BA), sem custo de retirada, em qualquer quantidade."
      },
      {
        pergunta: "Qual é a quantidade mínima para entrega?",
        resposta: "Para entrega, o mínimo é um caminhão truck. Para retirada no pátio, qualquer quantidade."
      },
      {
        pergunta: "E o esticador e o arame da cerca?",
        resposta: "O esticador é vendido sob encomenda e o arame é cotado no WhatsApp (77) 99806-0448. Por isso eles não entram no subtotal parcial dos 100 m: o valor completo sai no orçamento, junto com o frete combinado."
      },
      {
        pergunta: "A Ark emite orçamento formal e NF-e?",
        resposta: "Sim. A compra pode ser feita com orçamento formal para aprovação e NF-e emitida para o comprador."
      }
    ],
    ctaFinal: {
      titulo: "Peça o orçamento da cerca da sua fazenda",
      texto: ""
    }
  }
};

export const SLUGS_PAGINAS_EDITAVEIS = Object.keys(PADROES_PAGINAS);
