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
    const { nome, empresa, telefone, categoria, mensagem, origem, email, origemVenda, aceite } = corpoRequisicao;

    const CATEGORIAS_B2B: Record<string, { setor: string; canal: string; titulo: string }> = {
      'b2b-escora': {
        setor: 'Construtora — escora para laje',
        canal: 'B2B — Escora',
        titulo: '🏗️ Novo lead B2B — Escora para laje',
      },
      'b2b-rodovias': {
        setor: 'Rodovias e obras — cercamento',
        canal: 'B2B — Rodovias',
        titulo: '🛣️ Novo lead B2B — Cercamento de rodovias e obras',
      },
      'b2b-pecuaria': {
        setor: 'Pecuária — cerca de gado',
        canal: 'B2B — Pecuária',
        titulo: '🐄 Novo lead B2B — Mourão para cerca de gado',
      },
    };
    const categoriaB2B = CATEGORIAS_B2B[String(categoria || '').toLowerCase()] || null;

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
          origemVenda: origemVenda || null,
          aceite:
            aceite && typeof aceite.texto === 'string' && aceite.texto.trim()
              ? { texto: aceite.texto.trim().slice(0, 1000) }
              : undefined
        })
      });
      
      console.log("✈️ Resposta do Banco de Dados Status:", dbResponse.status);
      // Sem sucesso falso: se o backend não gravou, o formulário
      // precisa saber (e o Telegram não avisa lead que não existe).
      if (!dbResponse.ok) {
        const dadosBackend = await dbResponse.json().catch(() => null);
        console.error('Backend recusou o lead:', dbResponse.status, dadosBackend);
        if (dbResponse.status === 400) {
          return NextResponse.json(
            {
              success: false,
              error:
                (dadosBackend && typeof dadosBackend.error === 'string' && dadosBackend.error) ||
                'Confira os dados informados e tente novamente.',
            },
            { status: 400 }
          );
        }
        return NextResponse.json(
          {
            success: false,
            error:
              'Não foi possível registrar seu pedido agora. Tente novamente ou fale com a Ark no WhatsApp (77) 99806-0448.',
          },
          { status: 502 }
        );
      }
    } catch (dbErr) {
      console.error("❌ ERRO NO BACKEND/FIREBASE:", dbErr);
      return NextResponse.json(
        {
          success: false,
          error:
            'Não foi possível registrar seu pedido agora. Tente novamente ou fale com a Ark no WhatsApp (77) 99806-0448.',
        },
        { status: 502 }
      );
    }

    // ⚡ 2. Envio para o Telegram com destaque se for da Calculadora
    if (!TELEGRAM_TOKEN || !TELEGRAM_CHAT_ID) {
      console.warn("⚠️ Telegram não configurado (TELEGRAM_BOT_TOKEN ou TELEGRAM_CHAT_ID ausente). Lead salvo, mensagem não enviada.");
    } else {
      const isCalculadora = origem?.includes('Calculadora');
      const tituloMensagem = isCalculadora ? '🧮 NOVO ORÇAMENTO DA CALCULADORA!' : '🌲 NOVO LEAD CAPTURADO!';

      const tituloFinal = categoriaB2B ? categoriaB2B.titulo : tituloMensagem;
      const canalFinal = categoriaB2B ? categoriaB2B.canal : origemVenda;
      const mensagemTelegram = `${tituloFinal}\n\n👤 Cliente: ${nome || 'Não informado'}\n🏢 Empresa/Registro: ${empresa || 'Não Informada'}${categoriaB2B ? `\n🏭 Setor: ${categoriaB2B.setor}` : ''}\n📞 WhatsApp: ${telefone || 'Não informado'}\n📧 E-mail: ${email || 'Não informado'}\n📍 Origem: ${origem || 'Site'}${canalFinal ? `\n📣 Canal: ${canalFinal}` : ''}\n\n💬 Detalhes / Itens:\n${mensagem || 'Sem observações.'}`;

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
