import { Request, Response } from 'express';
import admin from 'firebase-admin';
import { v2 as cloudinary } from 'cloudinary';

// 🟢 UNIFICADO: Puxa exatamente a mesma gaveta e credencial que as rotas de leads usam
import { db } from '../lib/firebase.js';
// 🏷️ G3 (Pacote Admin 10): validação da promoção com prazo ao
// salvar a vitrine pelo painel.
import { erroCamposPromocao, normalizarCamposPromocao } from '../lib/promocao.js';
// 🛡️ J2: mudança de preço de produto entra na auditoria.
import { registrarAuditoria, mudancasDePreco } from '../lib/auditoria.js';

// ✏️ Textos do site (varredura 18/12/2026): os textos exibidos
// moram na config do Firestore (descricaoSite e descrições dos
// produtos), então corrigir só o fallback do código não mudava o
// site. Esta normalização troca APENAS frases exatas já aprovadas
// pelo Fabiano, na leitura e na gravação — o próximo salvar pelo
// painel grava o texto corrigido e a troca vira definitiva.
// Idempotente: texto já corrigido não muda de novo.
const DESCRICAO_SITE_CORRIGIDA =
  "Soluções sustentáveis em madeira bruta, escoramentos e biomassa, com entrega para todo o Brasil, direto do produtor em Vitória da Conquista (BA).";

export function corrigirTextosSite(config: any): any {
  if (!config || typeof config !== 'object') return config;

  // Rodapé: "in madeira bruta" / "para toda a Bahia" (qualquer
  // variante salva) vira a descrição aprovada.
  if (
    typeof config.descricaoSite === 'string' &&
    (/in madeira bruta/i.test(config.descricaoSite) ||
      /para toda a Bahia/i.test(config.descricaoSite))
  ) {
    config.descricaoSite = DESCRICAO_SITE_CORRIGIDA;
  }

  if (Array.isArray(config.produtosVitrine)) {
    for (const produto of config.produtosVitrine) {
      if (typeof produto?.descricao === 'string') {
        produto.descricao = produto.descricao
          // Frete-primeiro: combinar ANTES de comprar, não após o pedido.
          .replace(
            /frete cotado no WhatsApp([^.]*?)após o pedido/gi,
            'frete combinado no WhatsApp$1antes de comprar'
          )
          // Alegação absoluta removida (decisão de durabilidade é do Fabiano).
          .replace(
            'Madeira tratada em autoclave com CCA, garantindo imunidade contra cupins, brocas e apodrecimento por umidade.',
            'Madeira tratada em autoclave com CCA, indicada para cercas e estruturas permanentes em contato com o solo.'
          );
      }
      // Selo "Promoção"/"Baixou preço" legado sem promoção cadastrada
      // (preço promocional + período) não pode aparecer: limpa a
      // etiqueta. Com promoção cadastrada, quem manda é a regra de
      // preço (lib/promocao) e o selo volta com de/por + prazo.
      const temPromocaoCadastrada =
        String(produto?.precoPromocional || '').trim() !== '';
      if (!temPromocaoCadastrada && produto?.etiqueta) {
        produto.etiqueta = '';
      }
    }
  }

  // CTA que prometia faturamento (o site vende no Pix).
  if (Array.isArray(config.setores)) {
    for (const setor of config.setores) {
      if (setor?.linkTexto === 'Faturamento para Obras') {
        setor.linkTexto = 'Cotar para minha obra';
      }
    }
  }

  // Pagamento (Fabiano, 18/12/2026): no site é Pix; no pátio,
  // Pix, cartão de crédito e cartão de débito. Se o FAQ salvo no
  // Firestore tiver a pergunta de pagamento sem o cartão do pátio,
  // a resposta vira o texto aprovado (sem parcelamento/bandeiras).
  if (Array.isArray(config.faq)) {
    for (const item of config.faq) {
      if (
        typeof item?.pergunta === 'string' &&
        /formas de pagamento/i.test(item.pergunta) &&
        typeof item?.resposta === 'string' &&
        !/cart[aã]o de cr[eé]dito/i.test(item.resposta)
      ) {
        item.resposta =
          'No site, o pagamento é por Pix, gerado no fechamento do pedido. No pátio, aceitamos Pix, cartão de crédito e cartão de débito. Se for entrega, combine o frete no WhatsApp (77) 99806-0448 antes de comprar: o código de frete entra no checkout e o Pix já sai com produtos + frete.';
      }
    }
  }

  return config;
}

// 🌐 1. Busca as configurações com o Firestore e entrega o Fallback de Segurança
export const getConfig = async (req: Request, res: Response): Promise<void> => {
  try {
    const docRef = db.collection('site').doc('config');
    const docSnap = await docRef.get();
    
    let configData = docSnap.exists ? docSnap.data() : null;

    if (!configData) {
      configData = {
        logoUrl: "", 
        whatsapp: "77999999999", 
        email: "contato@arkdecor.com.br",
        endereco: "Vitória da Conquista - BA\nAtendimento a Canteiros de Obra e Indústrias",
        descricaoSite: "Soluções sustentáveis em madeira bruta, escoramentos e biomassa, com entrega para todo o Brasil, direto do produtor em Vitória da Conquista (BA).",
        menu: [
          { id: "1", label: "Início", href: "/" },
          { id: "2", label: "Produtos", href: "/produtos" },
          { id: "3", label: "Diferenciais", href: "/diferenciais" },
          { id: "4", label: "Dúvidas", href: "/faq" }
        ],
        slides: [
          {
            titulo: "Ark Eucalipto In Natura",
            subtitulo: "Alta qualidade, rigidez estrutural e sustentabilidade, de Vitória da Conquista para todo o Brasil.",
            imagem: "https://images.unsplash.com/photo-1542601906990-b4d3fb778b09?q=80&w=2013&auto=format&fit=crop"
          }
        ],
        diferenciais: [
          { icone: "🚛", titulo: "Pronta Entrega", subtitulo: "Logística Ágil", texto: "Pátio estrategicamente abastecido em Vitória da Conquista. Atendemos demandas imediatas." },
          { icone: "🏗️", titulo: "Alta Densidade", subtitulo: "Escoramento Seguro", texto: "Madeira bruta selecionada na fonte, com excelente rigidez estrutural testada para lajes." },
          { icone: "💰", titulo: "Preço Direto", subtitulo: "Economia Real", texto: "Negociação direto com quem extrai e distribui, garantindo o menor custo por metro linear." },
          { icone: "🚛", titulo: "100% Legal", subtitulo: "Documentação Florestal", texto: "Segurança jurídica total. Todo o nosso volume acompanha o Documento de Origem Florestal (DOF)." }
        ],
        setores: [
          { icone: "🌾", titulo: "Agronegócio", subtitulo: "Uso Rural", texto: "Abastecimento para cercamentos, estacas de demarcação e balancins rurais direto do produtor.", linkTexto: "Falar com Especialista Rural" },
          { icone: "🏗️", titulo: "Construção Civil", subtitulo: "Infraestrutura e Obras", texto: "Suporte robusto para escoramento de lajes, pilares temporários e pontaletes com alta resistência.", linkTexto: "Cotar para minha obra" },
          { icone: "🔥", titulo: "Setor Industrial", subtitulo: "Biomassa", texto: "Fornecimento contínuo de lenha de eucalipto selecionada para caldeiras industriais e fornos.", linkTexto: "Contratos de Fornecimento" }
        ],
        parallax: {
          titulo: "Prontidão e Força Bruta para Grandes Demandas",
          subtitulo: "Garantimos volume, regularidade ambiental e agilidade logística para o seu canteiro ou fábrica.",
          imagemUrl: "https://images.unsplash.com/photo-1542601906990-b4d3fb778b09"
        },
        faq: [
          { pergunta: "Qual é a diferença prática do Eucalipto In Natura para o Tratado?", resposta: "O eucalipto in natura é a madeira bruta, recém-colhida e sem aditivos químicos. Ele mantém toda a resistência mecânica natural do tronco, sendo a solução com melhor custo-benefício para usos temporários ou estruturais rápidos, como escoramentos de laje, pontaletes rurais e queima industrial (biomassa)." },
          { pergunta: "Como funciona o transporte e a emissão do DOF (Documento de Origem Florestal)?", resposta: "Toda a nossa madeira é extraída de florestas plantadas e regulamentadas. Emitimos e enviamos a carga acompanhada da Nota Fiscal e do DOF impresso e eletrônico. Isso garante total segurança jurídica nas rodovias e conformidade ambiental para construtoras e indústrias parceiras." },
          { pergunta: "Vocês atendem pedidos fracionados ou apenas cargas fechadas?", resposta: "Com nosso pátio logístico centralizado em Vitória da Conquista - BA, conseguimos atender desde o pequeno produtor rural e mestre de obras com volumes fracionados retirados no local, até contratos industriais de fornecimento contínuo de carga fechada (truco ou carreta) entregues na planta." },
          { pergunta: "Qual é a durabilidade estimada da madeira in natura em contato com o solo?", resposta: "A durabilidade depende diretamente da umidade do local e do tipo de aplicação. Para uso aéreo ou escoramento de obras (onde a madeira permanece seca), ela mantém a integridade estrutural por muitos anos. Para contato direto enterrado no solo, sua vida útil é reduzida, sendo recomendada para fins temporários ou cercamentos econômicos." }
        ],
        produtosVitrine: [],
        bannerAviso: { ativo: false, texto: '' }
      };
    }

    res.status(200).json(corrigirTextosSite(configData));
  } catch (error) {
    console.error("Erro ao buscar configurações do site:", error);
    res.status(500).json({ error: "Erro interno no servidor ao carregar o layout." });
  }
};

// 💾 2. Salva ou Atualiza os dados enviados do painel administrativo no Firestore
export const updateConfig = async (req: Request, res: Response): Promise<void | Response> => {
  try {
    const novosDados = req.body;
    
    if (!novosDados.diferenciais || !novosDados.setores || !novosDados.faq) {
      return res.status(400).json({ error: "Dados incompletos para atualização do layout." });
    }

    // 📣 Banner de aviso (Pacote Admin 6 — G2): quando vier no
    // payload, valida e normaliza antes de gravar — texto curto,
    // sem HTML (o site mostra como texto puro).
    if (novosDados.bannerAviso !== undefined) {
      const banner = novosDados.bannerAviso;
      if (!banner || typeof banner !== 'object' || typeof banner.texto !== 'string') {
        return res.status(400).json({ error: "Banner de aviso inválido." });
      }
      const textoBanner = banner.texto.replace(/\s+/g, ' ').trim();
      if (textoBanner.length > 160) {
        return res.status(400).json({ error: "O texto do banner deve ter no máximo 160 caracteres." });
      }
      novosDados.bannerAviso = { ativo: banner.ativo === true && textoBanner.length > 0, texto: textoBanner };
    }

    // 🏷️ G3: promoção com prazo — valida cada produto da vitrine
    // antes de gravar (preço promocional menor que o normal,
    // datas reais e fim depois do início). Cadastro inválido não
    // entra no servidor: a vitrine e o checkout nunca veem uma
    // promoção quebrada.
    if (Array.isArray(novosDados.produtosVitrine)) {
      for (const produto of novosDados.produtosVitrine) {
        const erroPromocao = erroCamposPromocao(produto);
        if (erroPromocao) {
          return res.status(400).json({ error: erroPromocao });
        }
        normalizarCamposPromocao(produto);
      }
    }

    // 🛡️ J2: lê a vitrine atual ANTES de gravar para comparar
    // preços. Se a leitura falhar, a publicação segue normal e
    // só a auditoria fica sem o registro (nunca quebra o salvar).
    let mudancas: ReturnType<typeof mudancasDePreco> = [];
    if (Array.isArray(novosDados.produtosVitrine)) {
      try {
        const atual = await db.collection('site').doc('config').get();
        mudancas = mudancasDePreco(atual.data()?.produtosVitrine || [], novosDados.produtosVitrine);
      } catch (e) {
        console.error('⚠️ Falha ao ler vitrine atual para auditoria:', e);
      }
    }

    corrigirTextosSite(novosDados);
    await db.collection('site').doc('config').set(novosDados, { merge: true });

    for (const m of mudancas) {
      await registrarAuditoria(
        'PRECO_PRODUTO',
        `${m.campo} de "${m.titulo}" alterado`,
        `De R$ ${m.antes} para R$ ${m.depois}`,
        (req as any).usuario
      );
    }

    res.status(200).json({ message: "Layout da Ark Eucalipto updated com sucesso no Firebase!" });
  } catch (error) {
    console.error("Erro ao salvar dados do site:", error);
    res.status(500).json({ error: "Erro interno ao atualizar configurações no Firestore." });
  }
};

// 📷 3. NOVO MOTOR CLOUDINARY: Envia a imagem de forma binária via Stream
export const uploadImagem = async (req: Request, res: Response): Promise<void | Response> => {
  try {
    const file = req.file;

    if (!file) {
      return res.status(400).json({ error: "Nenhum arquivo de imagem foi enviado." });
    }

    if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
      return res.status(500).json({ error: "Credenciais do Cloudinary ausentes no arquivo .env." });
    }

    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });

    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: 'ark-eucalipto',
        resource_type: 'image'
      },
      (error, result) => {
        if (error || !result) {
          console.error("Erro no upload do Cloudinary:", error);
          return res.status(500).json({ error: "Falha ao enviar arquivo para o servidor do Cloudinary." });
        }

        return res.status(200).json({ url: result.secure_url });
      }
    );

    uploadStream.end(file.buffer);

  } catch (error) {
    console.error("Erro no método uploadImagem:", error);
    return res.status(500).json({ error: "Erro interno ao processar upload de imagem." });
  }
};

// 🟢 4. NEWSLETTER CONTROLLER: Captura leads, valida duplicidade e salva no Firestore
export const inscreverNewsletter = async (req: Request, res: Response): Promise<void | Response> => {
  try {
    const { email, origem } = req.body;

    if (!email) {
      return res.status(400).json({ error: "O campo e-mail é obrigatório." });
    }

    const emailTratado = email.trim().toLowerCase();

    // 🔒 ETAPA 3 SEGURANÇA (M3): valida o formato do e-mail. Antes
    // qualquer texto era aceito e gravado (a auditoria gravou
    // "nao-e-email" na base). Mesmo formato já usado na validação
    // do e-mail do comprador em pedidosController.ts (criarPedido).
    // A inscrição continua pública; só o formato passa a ser exigido.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTratado)) {
      return res.status(400).json({ error: "Informe um e-mail válido." });
    }

    const newsletterRef = db.collection('newsletter');

    // 🔍 Anti-duplicidade: Verifica usando o padrão do firebase-admin se o e-mail já existe
    const querySnapshot = await newsletterRef.where('email', '==', emailTratado).get();

    if (!querySnapshot.empty) {
      return res.status(200).json({ message: "Este e-mail já está cadastrado no informativo da Ark." });
    }

    // 💾 Gravação oficial utilizando o FieldValue do admin para o carimbo de data do servidor
    const origemTratada = ['rodape', 'popup'].includes(origem) ? origem : 'site';
    await newsletterRef.add({
      email: emailTratado,
      origem: origemTratada,
      dataInscricao: admin.firestore.FieldValue.serverTimestamp()
    });

    return res.status(201).json({ message: "Inscrição realizada com sucesso!" });

  } catch (error) {
    console.error("Erro interno no método inscreverNewsletter:", error);
    return res.status(500).json({ error: "Erro interno no servidor ao salvar cadastro da newsletter." });
  }
};
