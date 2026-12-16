import { NextResponse } from 'next/server';

// 🔒 ETAPA 1 SEGURANÇA (2026-12-06): o token do bot do Telegram e o
// chat de destino NUNCA ficam escritos no código. O token antigo
// estava direto neste arquivo, num repositório público, e foi
// revogado no BotFather. Configure os valores novos nas variáveis
// de ambiente da Vercel: TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID.
// Sem elas, o lead continua sendo salvo e o envio ao Telegram é
// apenas pulado (com um aviso no log).
const TELEGRAM_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;

export async function POST(request: Request) {
  try {
    const corpoRequisicao = await request.json();
    const { nome, empresa, telefone, categoria, mensagem, origem, email, origemVenda } = corpoRequisicao;

    let setorResponsavel = 'PÁTIO CENTRAL';
    let canalAtendimento = 'Geral';

    switch (categoria) {
      case 'tratado':
        setorResponsavel = 'COMERCIAL - MADEIRA TRATADA PREMIUM';
        canalAtendimento = 'Venda Consultiva / Garantia Autoclave';
        break;
      case 'rural':
        setorResponsavel = 'COMERCIAL - LINHA RURAL BRUTA';
        canalAtendimento = 'Balcão / Produtor Rural';
        break;
      case 'innatura':
        setorResponsavel = 'LOGÍSTICA - CONSTRUÇÃO CIVIL';
        canalAtendimento = 'Cálculo de Cubagem / Engenharia';
        break;
      case 'lenha':
        setorResponsavel = 'DIRETORIA - CONTRATOS INDUSTRIAL';
        canalAtendimento = 'Contratos de Biomassa (Volume)';
        break;
      default:
        setorResponsavel = 'PÁTIO CENTRAL';
        canalAtendimento = 'Triagem Geral';
    }

    // 🟢 1. Gravação no Back-end (Firebase via Render)
    try {
      const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
      const dbResponse = await fetch(`${backendUrl}/api/leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName: empresa || nome,
          segment: (categoria || 'GERAL').toUpperCase(),
          contactName: nome,
          phone: telefone,
          email: email || null,
          location: origem || 'Vitória da Conquista - BA',
          aiScore: origem?.includes('Calculadora') ? 95 : 90,
          aiJustification: mensagem || 'Lead capturado via site da Ark Eucalipto.',
          // 📍 A3: canal de origem — o backend valida/normaliza.
          origemVenda: origemVenda || null
        })
      });
      
      console.log("✈️ Resposta do Banco de Dados Status:", dbResponse.status);
    } catch (dbErr) {
      console.error("❌ ERRO NO BACKEND/FIREBASE:", dbErr);
    }

    // ⚡ 2. Envio para o Telegram com destaque se for da Calculadora
    if (!TELEGRAM_TOKEN || !TELEGRAM_CHAT_ID) {
      console.warn("⚠️ Telegram não configurado (TELEGRAM_BOT_TOKEN ou TELEGRAM_CHAT_ID ausente). Lead salvo, mensagem não enviada.");
    } else {
      const isCalculadora = origem?.includes('Calculadora');
      const tituloMensagem = isCalculadora ? '🧮 NOVO ORÇAMENTO DA CALCULADORA!' : '🌲 NOVO LEAD CAPTURADO!';

      const mensagemTelegram = `${tituloMensagem}\n\n👤 Cliente: ${nome || 'Não informado'}\n🏢 Empresa/Registro: ${empresa || 'Não Informada'}\n📞 WhatsApp: ${telefone || 'Não informado'}\n📧 E-mail: ${email || 'Não informado'}\n📍 Origem: ${origem || 'Site'}${origemVenda ? `\n📣 Canal: ${origemVenda}` : ''}\n\n💬 Detalhes / Itens:\n${mensagem || 'Sem observações.'}`;

      try {
        const telResponse = await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: TELEGRAM_CHAT_ID,
            text: mensagemTelegram,
            parse_mode: 'Markdown'
          })
        });

        const telData = await telResponse.json();
        if (!telData.ok) {
          console.error("❌ O TELEGRAM REJEITOU A MENSAGEM:", telData);
        } else {
          console.log("✅ TELEGRAM RESPONDEU: Mensagem enviada com sucesso!");
        }
      } catch (telErr) {
        console.error("❌ FALHA DE REDE AO CONECTAR NO TELEGRAM:", telErr);
      }
    }

    return NextResponse.json({ success: true }, { status: 200 });

  } catch (error) {
    console.error("❌ ERRO CRÍTICO NA ROTA:", error);
    return NextResponse.json({ error: "Falha interna." }, { status: 500 });
  }
}
