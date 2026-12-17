'use client';

import { useState, useMemo, useEffect } from 'react';
import {
  Calculator,
  CheckCircle2,
  Ruler,
  Layers,
  Sparkles,
  FileDown,
  MessageCircle,
  RotateCcw,
  FileText,
  ShieldCheck,
  ShoppingCart,
} from 'lucide-react';
import Link from 'next/link';
import { formatarCentavos } from '@/lib/precos';
// 🏷️ G1+G3 (Pacote Admin 10): preços dos itens da loja vêm do
// catálogo do servidor (mesma fonte da vitrine, promoção
// vigente incluída); as constantes abaixo são só a reserva
// quando a API não responde.
import { infoPrecoProduto } from '@/lib/promocao';
// 📍 A3 (Pacote Admin 8): origem da venda guardada na sessão.
import { lerOrigemSessao } from '@/lib/origem';
import { useCarrinho } from '@/contexts/CarrinhoContext';
import CapturaEmail from '@/components/CapturaEmail';
import type { ProdutoParaCarrinho } from '@/contexts/CarrinhoContext';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

type TipoProjeto = 'cerca' | 'pergolado' | 'telhado' | 'curral';

// 💲 Preços de RESERVA dos itens da loja (em centavos), usados só
// se o catálogo do servidor não responder. Confirmados pelo
// Fabiano em 15/12/2026. Com a API no ar, quem manda é o preço
// do painel — mudar lá muda aqui sem deploy (G1).
// Itens sob encomenda/cotação NÃO têm preço aqui de propósito:
// o valor é passado na cotação pelo WhatsApp.
const PRECO_MOURAO_BT_8_10_CENTAVOS = 900; // Mourão in natura BT 8–10 x 2,20m — R$ 9,00
const PRECO_ESCORA_3M_CENTAVOS = 1250; // Escora in natura BT 8–10 x 3m — R$ 12,50
const ID_MOURAO_BT_8_10 = 'prod_1796525553699';
const ID_ESCORA_3M = 'p1';

// Situação de cada item do resultado:
// - 'loja': pronta entrega, com preço e subtotal
// - 'sob-encomenda': vende, mas não é pronta entrega (sem preço)
// - 'cotacao': valor só na cotação pelo WhatsApp (sem preço)
type SituacaoItem = 'loja' | 'sob-encomenda' | 'cotacao';

interface ItemResultado {
  codigo: string;
  nome: string;
  bitola: string;
  qtd: string;
  qtdNum: number;
  situacao: SituacaoItem;
  precoCentavos?: number;
  // 🏷️ G3: preço normal quando o item está em promoção vigente
  // (para mostrar o "de/por"); ausente fora de promoção.
  precoOriginalCentavos?: number;
  explicacao?: string;
  // 🛒 Produto real da loja (só itens 'loja'): é ele que entra
  // no carrinho. Sob encomenda/cotação nunca têm este campo.
  produtoCarrinho?: ProdutoParaCarrinho;
}

const SELO_POR_SITUACAO: Record<SituacaoItem, string> = {
  loja: 'Item da loja',
  'sob-encomenda': 'Sob encomenda — cotação no WhatsApp',
  cotacao: 'Cotação no WhatsApp',
};

const EXPLICACAO_BITOLA =
  'Bitola é a grossura aproximada da peça. Quanto maior a bitola, mais grossa e forte ela é.';
const EXPLICACAO_ESPACAMENTO =
  'Espaçamento menor deixa a cerca mais reforçada, mas usa mais mourões. Espaçamento maior usa menos peças.';
const AVISO_RETIRADA_FRETE =
  'Retirada gratuita no pátio em Vitória da Conquista (BA), em qualquer quantidade. Para entrega, combine o frete no WhatsApp antes de comprar. A entrega é a partir de uma carga de caminhão truck, e a descarga é por conta do comprador.';

interface CalculadoraProps {
  whatsappLimpo?: string;
}

export default function CalculadoraMadeira({ whatsappLimpo = '5577998060448' }: CalculadoraProps) {
  const [tipo, setTipo] = useState<TipoProjeto>('cerca');

  // Parâmetros de Cerca / Curral
  const [metrosLineares, setMetrosLineares] = useState<number>(100);
  const [espacamento, setEspacamento] = useState<number>(2.5);
  const [fiosArame, setFiosArame] = useState<number>(5);

  // Parâmetros de Pergolado / Telhado
  const [largura, setLargura] = useState<number>(4);
  const [comprimento, setComprimento] = useState<number>(6);

  // Dados de captura do Lead
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [cidade, setCidade] = useState('');
  const [enviando, setEnviando] = useState(false);

  // Estado da Proposta Gerada
  const [protocoloGerado, setProtocoloGerado] = useState<string | null>(null);
  // 🛒 Confirmação de itens da simulação adicionados ao carrinho
  const [adicionadoAoCarrinho, setAdicionadoAoCarrinho] = useState(false);
  const { adicionar } = useCarrinho();

  // 🏷️ G1: catálogo do servidor (produtosVitrine) por id. Começa
  // vazio = preços de reserva; quando a API responde, os itens
  // da loja passam a usar o preço efetivo do painel (promoção
  // vigente incluída) e a foto real do produto.
  const [catalogo, setCatalogo] = useState<Record<string, any>>({});
  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/api/site/config`);
        if (!res.ok) return;
        const config = await res.json();
        const lista = Array.isArray(config?.produtosVitrine) ? config.produtosVitrine : [];
        if (!ativo || lista.length === 0) return;
        const mapa: Record<string, any> = {};
        lista.forEach((p: any) => { if (p?.id) mapa[String(p.id)] = p; });
        setCatalogo(mapa);
      } catch {
        // Sem API, ficam os preços de reserva — nunca preço inventado.
      }
    })();
    return () => { ativo = false; };
  }, []);

  // Preço efetivo de um item da loja: catálogo quando houver
  // preço válido lá, reserva quando não houver.
  const precoItemLoja = (id: string, reservaCentavos: number) => {
    const produto = catalogo[id];
    const info = produto ? infoPrecoProduto(produto) : null;
    if (info && info.efetivoCentavos !== null) {
      return {
        centavos: info.efetivoCentavos,
        originalCentavos: info.emPromocao ? info.originalCentavos ?? undefined : undefined,
        imagemUrl: String(produto.imagemUrl || ''),
      };
    }
    return { centavos: reservaCentavos, originalCentavos: undefined, imagemUrl: '' };
  };
  const [dataEmissao, setDataEmissao] = useState<string>('');

  // Garante que o número de WhatsApp sempre tenha o DDI 55 do Brasil
  const whatsappFormatado = useMemo(() => {
    const apenasDigitos = (whatsappLimpo || '').replace(/\D/g, '');
    if (!apenasDigitos) return '5577998060448';
    return apenasDigitos.startsWith('55') ? apenasDigitos : `55${apenasDigitos}`;
  }, [whatsappLimpo]);

  // 🧮 Motor de cálculo técnico por finalidade
  const resultado = useMemo(() => {
    if (tipo === 'cerca') {
      const precoMourao = precoItemLoja(ID_MOURAO_BT_8_10, PRECO_MOURAO_BT_8_10_CENTAVOS);
      const precoEscora = precoItemLoja(ID_ESCORA_3M, PRECO_ESCORA_3M_CENTAVOS);
      const esticadores = Math.max(2, Math.ceil(metrosLineares / 25) + 1);
      const totalPostes = Math.ceil(metrosLineares / espacamento) + 1;
      const mouroesIntermediarios = Math.max(0, totalPostes - esticadores);
      const escoras = esticadores * 2;
      const arameMetros = metrosLineares * fiosArame;
      const rolosArame500m = Math.ceil(arameMetros / 500);

      return {
        titulo: `Cerca Rural (${metrosLineares}m lineares)`,
        especificacao: `Espaçamento a cada ${espacamento}m • ${fiosArame} fios de arame`,
        itens: [
          {
            codigo: 'EUC-M01',
            nome: 'Mourões Intermediários',
            bitola: '8 a 10cm x 2,20m',
            qtd: `${mouroesIntermediarios} un`,
            qtdNum: mouroesIntermediarios,
            situacao: 'loja' as SituacaoItem,
            precoCentavos: precoMourao.centavos,
            precoOriginalCentavos: precoMourao.originalCentavos,
            produtoCarrinho: {
              id: ID_MOURAO_BT_8_10,
              titulo: 'Mourão In Natura BT 8-10 2,20m',
              imagemUrl: precoMourao.imagemUrl,
              preco: formatarCentavos(precoMourao.centavos),
            },
            explicacao: 'Fica ao longo do trecho da cerca e sustenta os fios de arame.',
          },
          {
            codigo: 'EUC-E02',
            nome: 'Mourões Esticadores / Canto',
            bitola: '14 a 16cm x 2,50m',
            qtd: `${esticadores} un`,
            qtdNum: esticadores,
            situacao: 'sob-encomenda' as SituacaoItem,
            explicacao:
              'É o mourão mais grosso dos cantos e dos pontos onde o arame é esticado. Ele segura a força da cerca.',
          },
          {
            codigo: 'EUC-T03',
            nome: 'Escoras / Travesseiros',
            bitola: '8 a 10cm x 3,00m',
            qtd: `${escoras} un`,
            qtdNum: escoras,
            situacao: 'loja' as SituacaoItem,
            precoCentavos: precoEscora.centavos,
            precoOriginalCentavos: precoEscora.originalCentavos,
            produtoCarrinho: {
              id: ID_ESCORA_3M,
              titulo: 'Escora de Eucalipto In Natura 3m',
              imagemUrl: precoEscora.imagemUrl || '/images/produtos/escora-in-natura.jpg',
              preco: formatarCentavos(precoEscora.centavos),
            },
            explicacao:
              'É a peça de apoio que reforça o esticador/canto para a cerca não ceder com a força do arame.',
          },
          {
            codigo: 'ARM-500',
            nome: 'Rolo de arame de 500 m',
            bitola: `${arameMetros}m de arame no total`,
            qtd: `${rolosArame500m} rolo${rolosArame500m > 1 ? 's' : ''}`,
            qtdNum: rolosArame500m,
            situacao: 'cotacao' as SituacaoItem,
          },
        ] as ItemResultado[],
      };
    }

    if (tipo === 'curral') {
      const mouroesCurral = Math.ceil(metrosLineares / 2) + 1;
      const mouraoPorteira = 4;
      const lanceTraves = Math.ceil(metrosLineares / 4) * 5;

      return {
        titulo: `Curral de Manejo (${metrosLineares}m de perímetro)`,
        especificacao: 'Estrutura reforçada para contenção bovina • Palanques a cada 2,0m',
        itens: [
          { codigo: 'EUC-P01', nome: 'Palanques Principais de Curral', bitola: '16 a 20cm x 3,00m', qtd: `${mouroesCurral} un`, qtdNum: mouroesCurral, situacao: 'cotacao' as SituacaoItem },
          { codigo: 'EUC-P02', nome: 'Mourões de Porteira / Embarcador', bitola: '20 a 24cm x 3,50m', qtd: `${mouraoPorteira} un`, qtdNum: mouraoPorteira, situacao: 'cotacao' as SituacaoItem },
          { codigo: 'EUC-R03', nome: 'Traves / Réguas de Fechamento', bitola: '8 a 10cm x 4,00m', qtd: `${lanceTraves} un`, qtdNum: lanceTraves, situacao: 'cotacao' as SituacaoItem },
        ] as ItemResultado[],
      };
    }

    if (tipo === 'pergolado') {
      const area = largura * comprimento;
      const colunas = largura > 4 || comprimento > 5 ? 6 : 4;
      const vigasPrincipais = colunas === 6 ? 3 : 2;
      const caibros = Math.ceil(comprimento / 0.5) + 1;

      return {
        titulo: `Pergolado Estrutural (${largura}m x ${comprimento}m = ${area}m²)`,
        especificacao: `Área coberta de ${area}m² • Espaçamento entre caibros de 50cm`,
        itens: [
          { codigo: 'EUC-C01', nome: 'Colunas de Sustentação', bitola: '14 a 16cm x 3,00m', qtd: `${colunas} un`, qtdNum: colunas, situacao: 'cotacao' as SituacaoItem },
          { codigo: 'EUC-V02', nome: 'Vigas Mestras Principais', bitola: `14 a 16cm x ${comprimento}m`, qtd: `${vigasPrincipais} un`, qtdNum: vigasPrincipais, situacao: 'cotacao' as SituacaoItem },
          { codigo: 'EUC-B03', nome: 'Caibros / Pérgolas Superiores', bitola: `8 a 10cm x ${largura}m`, qtd: `${caibros} un`, qtdNum: caibros, situacao: 'cotacao' as SituacaoItem },
        ] as ItemResultado[],
      };
    }

    const areaTelhado = largura * comprimento;
    const tesouras = Math.ceil(comprimento / 3) + 1;
    const caibrosTelhado = Math.ceil(comprimento / 0.6) * 2;
    const ripasMetros = Math.ceil(areaTelhado * 3.2);

    return {
      titulo: `Telhado / Galpão (${largura}m x ${comprimento}m = ${areaTelhado}m²)`,
      especificacao: `Área estrutural de ${areaTelhado}m² • Vão livre de ${largura}m`,
      itens: [
        { codigo: 'EUC-L01', nome: 'Vigas / Linhas Principais', bitola: `14 a 16cm x ${largura}m`, qtd: `${tesouras} un`, qtdNum: tesouras, situacao: 'cotacao' as SituacaoItem },
        { codigo: 'EUC-S02', nome: 'Pontaletes / Escoras de Tesoura', bitola: '10 a 12cm x 3,00m', qtd: `${tesouras * 2} un`, qtdNum: tesouras * 2, situacao: 'cotacao' as SituacaoItem },
        { codigo: 'EUC-C03', nome: 'Caibros de Eucalipto', bitola: `6 a 8cm x ${Math.ceil(largura / 2) + 1}m`, qtd: `${caibrosTelhado} un`, qtdNum: caibrosTelhado, situacao: 'cotacao' as SituacaoItem },
        { codigo: 'EUC-R04', nome: 'Ripamento Estimado', bitola: 'Metros Lineares', qtd: `${ripasMetros}m`, qtdNum: ripasMetros, situacao: 'cotacao' as SituacaoItem },
      ] as ItemResultado[],
    };
  }, [tipo, metrosLineares, espacamento, fiosArame, largura, comprimento, catalogo]);

  // 💲 Subtotal PARCIAL: soma só os itens da loja (pronta entrega).
  // Itens sob encomenda, arame e frete ficam fora e são cotados no WhatsApp.
  const subtotalLojaCentavos = useMemo(
    () =>
      resultado.itens.reduce(
        (soma, item) =>
          item.situacao === 'loja' && item.precoCentavos
            ? soma + item.precoCentavos * item.qtdNum
            : soma,
        0
      ),
    [resultado]
  );
  const temItemLoja = resultado.itens.some((item) => item.situacao === 'loja');

  // 🛒 Adiciona SÓ os itens da loja, nas quantidades calculadas,
  // somando ao que já estiver no carrinho (o contexto soma e
  // limita a 999 por item). Sob encomenda/arame nunca entram.
  const handleAdicionarItensDaLoja = () => {
    let adicionou = false;
    for (const item of resultado.itens) {
      if (item.situacao === 'loja' && item.produtoCarrinho && item.qtdNum > 0) {
        if (adicionar(item.produtoCarrinho, item.qtdNum)) adicionou = true;
      }
    }
    if (adicionou) setAdicionadoAoCarrinho(true);
  };

  // 💬 WhatsApp com a simulação completa escrita (etapa C)
  const urlWhatsAppSimulacao = useMemo(() => {
    const espacamentoTexto = String(espacamento).replace('.', ',');
    const linhasItens = resultado.itens.map((item) => {
      const base =
        item.codigo === 'ARM-500'
          ? `• ${item.qtdNum}x ${item.nome} (${item.bitola})`
          : `• ${item.qtdNum}x ${item.nome} ${item.bitola}`;
      if (item.situacao === 'loja' && item.precoCentavos) {
        const promo = item.precoOriginalCentavos
          ? ` (promoção: de ${formatarCentavos(item.precoOriginalCentavos)})`
          : '';
        return `${base} — ${formatarCentavos(item.precoCentavos)} por peça (item da loja)${promo}`;
      }
      if (item.situacao === 'sob-encomenda') return `${base} — sob encomenda`;
      return `${base} — cotação`;
    });

    const cabecalho =
      tipo === 'cerca'
        ? [
            'Olá, Ark Eucalipto! Fiz uma simulação de cerca rural no site e quero cotar.',
            '',
            `Extensão: ${metrosLineares} m`,
            `Espaçamento entre mourões: a cada ${espacamentoTexto} m`,
            `Fios de arame: ${fiosArame}`,
          ]
        : [
            'Olá, Ark Eucalipto! Fiz uma simulação no site e quero cotar.',
            '',
            `Projeto: ${resultado.titulo}`,
            resultado.especificacao,
          ];

    const linhas = [...cabecalho, '', 'Lista estimada:', ...linhasItens, ''];

    if (temItemLoja) {
      linhas.push(
        `Subtotal dos itens da loja: ${formatarCentavos(subtotalLojaCentavos)}`,
        'Esse subtotal não inclui itens sob encomenda, arame nem frete.',
        ''
      );
    }

    if (cidade.trim()) {
      linhas.push(`Cidade de entrega: ${cidade.trim()}`, '');
    }

    linhas.push('Podem me passar o valor dos itens sob encomenda e do frete?');

    return `https://wa.me/${whatsappFormatado}?text=${encodeURIComponent(linhas.join('\n'))}`;
  }, [
    tipo,
    metrosLineares,
    espacamento,
    fiosArame,
    resultado,
    temItemLoja,
    subtotalLojaCentavos,
    cidade,
    whatsappFormatado,
  ]);

  // 📡 Salva o Lead com Protocolo no Painel Administrativo e exibe a Tela de Proposta
  const handleGerarProposta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome || !telefone) return;

    setEnviando(true);
    const numRandom = Math.floor(1000 + Math.random() * 9000);
    const novoProtocolo = `ARK-${numRandom}`;
    const agora = new Date();
    const dataFormatada = agora.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    // Formata a lista para você receber no Telegram e no banco
    const resumoItens = resultado.itens.map((i) => `• ${i.qtd} - ${i.nome} (${i.bitola})`).join('\n');
    const mensagemCompleta = `[PROTOCOLO #${novoProtocolo}] Projeto: ${resultado.titulo}\n\nItens Calculados:\n${resumoItens}`;

    try {
      await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: nome,
          empresa: `Protocolo #${novoProtocolo}`,
          telefone: telefone,
          email: null,
          categoria: tipo === 'cerca' ? 'rural' : tipo === 'curral' ? 'tratado' : 'innatura',
          origem: cidade ? `Calculadora (${cidade})` : 'Calculadora do Site',
          // 📍 A3: canal de onde o cliente veio (Instagram, TikTok…),
          // separado da localidade acima.
          origemVenda: lerOrigemSessao(),
          mensagem: mensagemCompleta
        }),
      });
    } catch (err) {
      console.error('Aviso ao sincronizar lead:', err);
    } finally {
      setDataEmissao(dataFormatada);
      setProtocoloGerado(novoProtocolo);
      setEnviando(false);
    }
  };

  // 📄 Gera o Documento Técnico Timbrado da Ark Eucalipto para salvar em PDF / Imprimir
  const handleBaixarPDF = () => {
    const janelaPrint = window.open('', '_blank', 'width=900,height=800');
    if (!janelaPrint) return;

    const linhasTabela = resultado.itens
      .map(
        (item, idx) => `
        <tr style="border-bottom: 1px solid #e5e7eb; background: ${idx % 2 === 0 ? '#ffffff' : '#f9fafb'};">
          <td style="padding: 12px; font-family: monospace; font-size: 12px; color: #065f46; font-weight: bold;">${item.codigo}</td>
          <td style="padding: 12px; font-size: 13px; color: #18181b; font-weight: 600;">${item.nome}</td>
          <td style="padding: 12px; font-size: 13px; color: #52525b;">${item.bitola}</td>
          <td style="padding: 12px; font-size: 14px; color: #064e3b; font-weight: 800; text-align: right;">${item.qtd}</td>
        </tr>
      `
      )
      .join('');

    const htmlDocumento = `
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8" />
        <title>Proposta Técnica #${protocoloGerado} - Ark Eucalipto</title>
        <style>
          @page { size: A4; margin: 18mm; }
          body { font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #18181b; margin: 0; padding: 0; line-height: 1.5; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #064e3b; padding-bottom: 16px; margin-bottom: 24px; }
          .brand-title { font-size: 26px; font-weight: 900; color: #064e3b; margin: 0; letter-spacing: -0.5px; }
          .brand-sub { font-size: 11px; text-transform: uppercase; letter-spacing: 2px; color: #047857; font-weight: 800; margin-top: 2px; }
          .protocol-box { text-align: right; background: #ecfdf5; border: 1px solid #a7f3d0; padding: 10px 16px; border-radius: 8px; }
          .protocol-label { font-size: 10px; text-transform: uppercase; color: #047857; font-weight: 800; letter-spacing: 1px; }
          .protocol-num { font-size: 18px; font-weight: 900; color: #064e3b; margin-top: 2px; }
          .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px; margin-bottom: 24px; font-size: 13px; }
          .info-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; display: block; }
          .info-val { font-weight: 700; color: #0f172a; font-size: 14px; }
          table { width: 100%; border-collapse: collapse; margin-top: 12px; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; }
          th { background: #064e3b; color: #ffffff; text-transform: uppercase; font-size: 11px; letter-spacing: 1px; padding: 12px; text-align: left; }
          .footer { margin-top: 36px; padding-top: 16px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #64748b; display: flex; justify-content: space-between; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="brand-title">ARK EUCALIPTO</h1>
            <div class="brand-sub">Madeiras In Natura • Faturamento Direto</div>
            <div style="font-size: 12px; color: #52525b; margin-top: 6px;">
              Vitória da Conquista - Bahia | www.arkeucalipto.com.br
            </div>
          </div>
          <div class="protocol-box">
            <div class="protocol-label">Protocolo de Cotação</div>
            <div class="protocol-num">#${protocoloGerado}</div>
            <div style="font-size: 11px; color: #52525b; margin-top: 2px;">Emitido em ${dataEmissao}</div>
          </div>
        </div>

        <div class="info-grid">
          <div>
            <span class="info-label">Cliente / Propriedade</span>
            <span class="info-val">${nome}</span>
          </div>
          <div>
            <span class="info-label">WhatsApp de Contato</span>
            <span class="info-val">${telefone}</span>
          </div>
          <div>
            <span class="info-label">Cidade / Destino de Entrega</span>
            <span class="info-val">${cidade || 'A confirmar com consultor'}</span>
          </div>
          <div>
            <span class="info-label">Finalidade do Projeto</span>
            <span class="info-val">${resultado.titulo}</span>
          </div>
        </div>

        <h3 style="margin: 0 0 4px 0; font-size: 16px; color: #064e3b;">MEMORIAL QUANTITATIVO DE MADEIRAMENTO</h3>
        <p style="margin: 0 0 12px 0; font-size: 12px; color: #64748b;">${resultado.especificacao}</p>

        <table>
          <thead>
            <tr>
              <th>Código</th>
              <th>Descrição do Material</th>
              <th>Bitola / Comprimento</th>
              <th style="text-align: right;">Quantitativo</th>
            </tr>
          </thead>
          <tbody>
            ${linhasTabela}
          </tbody>
        </table>

        <div style="margin-top: 24px; background: #f0fdf4; border: 1px solid #bbf7d0; padding: 14px; border-radius: 8px; font-size: 12px; color: #166534;">
          <strong>Próximo Passo:</strong> Esta lista técnica já foi registrada na central comercial da <strong>Ark Eucalipto</strong> sob o protocolo <strong>#${protocoloGerado}</strong>. Nossa equipe calculará a cubagem e o valor do frete para a sua localização.
        </div>

        <div class="footer">
          <span>Ark Eucalipto — Vitória da Conquista, BA</span>
          <span>Protocolo Oficial #${protocoloGerado}</span>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 250);
          };
        </script>
      </body>
      </html>
    `;

    janelaPrint.document.open();
    janelaPrint.document.write(htmlDocumento);
    janelaPrint.document.close();
  };

  // 💬 Mensagem curta e profissional com apenas 1 linha + Protocolo
  const urlWhatsAppProtocolo = useMemo(() => {
    if (!protocoloGerado) return '#';
    const msgCurta = `Olá! Gerei a lista técnica *Protocolo #${protocoloGerado}* (${resultado.titulo}) no site da Ark Eucalipto em nome de *${nome}* e gostaria de confirmar os valores e o frete.`;
    return `https://wa.me/${whatsappFormatado}?text=${encodeURIComponent(msgCurta)}`;
  }, [protocoloGerado, resultado.titulo, nome, whatsappFormatado]);

  return (
    <section id="calculadora" className="py-14 md:py-20 bg-stone-100 border-y border-stone-200 scroll-mt-32">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Cabeçalho da Seção */}
        <div className="max-w-2xl mb-10">
          <span className="inline-flex items-center gap-1.5 bg-emerald-900/10 text-emerald-900 text-xs font-black uppercase tracking-widest px-3 py-1 rounded-full">
            <Calculator className="w-3.5 h-3.5" /> Dimensionamento Técnico Online
          </span>
          <h2 className="text-3xl md:text-4xl font-serif font-black text-zinc-900 mt-3 tracking-tight">
            Calculadora de Eucalipto & Cerca
          </h2>
          <p className="text-sm text-zinc-600 mt-2">
            Simule na hora o quantitativo ideal de mourões, esticadores, vigas e caibros e emita a sua folha técnica em PDF.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* COLUNA ESQUERDA: Parâmetros da Obra (7 Colunas) */}
          <div className="lg:col-span-7 bg-white p-4 sm:p-6 md:p-8 rounded-2xl border border-stone-200 shadow-sm space-y-6">
            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-zinc-500 mb-3">
                1. Selecione a finalidade da estrutura
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { id: 'cerca', label: '🌾 Cerca Rural' },
                  { id: 'curral', label: '🐂 Curral' },
                  { id: 'pergolado', label: '🏡 Pergolado' },
                  { id: 'telhado', label: '🏗️ Telhado / Galpão' },
                ].map((aba) => (
                  <button
                    key={aba.id}
                    type="button"
                    onClick={() => {
                      setTipo(aba.id as TipoProjeto);
                      setProtocoloGerado(null);
                      setAdicionadoAoCarrinho(false);
                    }}
                    className={`py-3 px-3 rounded-xl text-xs font-black uppercase tracking-wider border transition-all ${
                      tipo === aba.id
                        ? 'bg-emerald-800 text-white border-emerald-800 shadow-sm'
                        : 'bg-stone-50 text-zinc-600 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {aba.label}
                  </button>
                ))}
              </div>
            </div>

            {tipo === 'cerca' || tipo === 'curral' ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                <div className={tipo === 'curral' ? 'sm:col-span-3' : ''}>
                  <label className="block text-xs font-bold text-zinc-700 mb-1.5 flex items-center gap-1">
                    <Ruler className="w-3.5 h-3.5 text-emerald-700" />
                    Extensão Total (Metros Lineares)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={50000}
                    value={metrosLineares}
                    onChange={(e) => {
                      setMetrosLineares(Math.max(1, Number(e.target.value)));
                      setProtocoloGerado(null);
                      setAdicionadoAoCarrinho(false);
                    }}
                    className="w-full px-4 py-3 border border-stone-300 rounded-xl text-base font-bold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>

                {tipo === 'cerca' && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                        Espaçamento entre Mourões
                      </label>
                      <select
                        value={espacamento}
                        onChange={(e) => {
                          setEspacamento(Number(e.target.value));
                          setProtocoloGerado(null);
                      setAdicionadoAoCarrinho(false);
                        }}
                        className="w-full min-h-[52px] px-3 py-3 border border-stone-300 rounded-xl text-base sm:text-sm font-bold text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      >
                        <option value={2}>2,0 m — reforçada</option>
                        <option value={2.5}>2,5 m — padrão</option>
                        <option value={3}>3,0 m — econômica</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                        Quantidade de Fios de Arame
                      </label>
                      <select
                        value={fiosArame}
                        onChange={(e) => {
                          setFiosArame(Number(e.target.value));
                          setProtocoloGerado(null);
                      setAdicionadoAoCarrinho(false);
                        }}
                        className="w-full min-h-[52px] px-3 py-3 border border-stone-300 rounded-xl text-base sm:text-sm font-bold text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      >
                        <option value={4}>4 fios</option>
                        <option value={5}>5 fios — padrão para gado</option>
                        <option value={6}>6 fios — divisa/criação</option>
                        <option value={8}>8 fios — alta contenção</option>
                      </select>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1.5 flex items-center gap-1">
                    <Ruler className="w-3.5 h-3.5 text-emerald-700" />
                    Largura / Vão (Metros)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={100}
                    value={largura}
                    onChange={(e) => {
                      setLargura(Math.max(1, Number(e.target.value)));
                      setProtocoloGerado(null);
                      setAdicionadoAoCarrinho(false);
                    }}
                    className="w-full px-4 py-3 border border-stone-300 rounded-xl text-base font-bold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1.5 flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-emerald-700" />
                    Comprimento / Profundidade (Metros)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={200}
                    value={comprimento}
                    onChange={(e) => {
                      setComprimento(Math.max(1, Number(e.target.value)));
                      setProtocoloGerado(null);
                      setAdicionadoAoCarrinho(false);
                    }}
                    className="w-full px-4 py-3 border border-stone-300 rounded-xl text-base font-bold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>
            )}

            {/* Prévia da Lista Técnica */}
            <div className="bg-emerald-950 text-white p-4 sm:p-6 rounded-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-emerald-800/60 pb-3">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                    Lista estimada de materiais
                  </span>
                  <h3 className="text-lg font-serif font-bold text-white">{resultado.titulo}</h3>
                  <p className="text-xs text-emerald-300/80">{resultado.especificacao}</p>
                </div>
                <Sparkles className="w-5 h-5 text-emerald-400 flex-shrink-0" />
              </div>

              <div className="space-y-2.5">
                {resultado.itens.map((item, index) => (
                  <div
                    key={index}
                    className="flex items-start justify-between gap-3 bg-emerald-900/50 px-3 sm:px-4 py-3 rounded-xl border border-emerald-800/50 text-sm"
                  >
                    <div>
                      <span className="text-white font-bold block">
                        {item.qtdNum} × {item.nome}
                      </span>
                      <span className="text-xs text-emerald-300/90 block">
                        {item.codigo === 'ARM-500' ? item.bitola : `Bitola: ${item.bitola}`}
                      </span>
                      {item.situacao === 'loja' && item.precoCentavos ? (
                        <span className="text-xs text-emerald-100 block mt-1">
                          {item.precoOriginalCentavos ? (
                            <span className="line-through text-emerald-300/70 mr-1">
                              {formatarCentavos(item.precoOriginalCentavos)}
                            </span>
                          ) : null}
                          {formatarCentavos(item.precoCentavos)} por peça ·{' '}
                          <strong>{formatarCentavos(item.precoCentavos * item.qtdNum)}</strong>
                          {item.precoOriginalCentavos ? ' · promoção' : ''}
                        </span>
                      ) : null}
                      <span className="inline-block mt-1.5 text-[10px] font-black uppercase tracking-wider bg-emerald-950/80 text-emerald-300 border border-emerald-800 px-2 py-0.5 rounded-full">
                        {SELO_POR_SITUACAO[item.situacao]}
                      </span>
                      {item.explicacao ? (
                        <span className="text-xs text-emerald-200/70 block mt-1.5">{item.explicacao}</span>
                      ) : null}
                    </div>
                    <span className="font-black text-emerald-300 text-base whitespace-nowrap ml-3 bg-emerald-950/80 px-3 py-1 rounded-lg border border-emerald-800">
                      {item.qtd}
                    </span>
                  </div>
                ))}
              </div>

              {temItemLoja && (
                <div className="border-t border-emerald-800/60 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-white">Subtotal dos itens da loja</span>
                    <span className="text-lg font-black text-emerald-300">
                      {formatarCentavos(subtotalLojaCentavos)}
                    </span>
                  </div>
                  <p className="text-xs text-emerald-200/80 mt-1">
                    Não inclui itens sob encomenda, arame nem frete.
                  </p>
                </div>
              )}

              <div className="space-y-1.5 text-xs text-emerald-200/80">
                <p>
                  <strong className="text-emerald-100">Bitola:</strong> {EXPLICACAO_BITOLA}
                </p>
                {tipo === 'cerca' && <p>{EXPLICACAO_ESPACAMENTO}</p>}
                <p>{AVISO_RETIRADA_FRETE}</p>
              </div>

              {temItemLoja && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={handleAdicionarItensDaLoja}
                    className="w-full bg-white hover:bg-emerald-50 text-emerald-950 font-black text-xs uppercase tracking-wider py-4 px-4 rounded-xl shadow-md transition-all flex items-center justify-center gap-2 text-center"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    Adicionar itens da loja ao carrinho
                  </button>
                  <p className="text-xs text-emerald-200/80 text-center">
                    Entram no carrinho apenas os itens da loja. Os itens sob
                    encomenda são cotados no WhatsApp.
                  </p>
                  {adicionadoAoCarrinho && (
                    <div className="bg-emerald-900/70 border border-emerald-700 rounded-xl px-4 py-3 text-center space-y-2">
                      <p className="text-sm font-bold text-white flex items-center justify-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                        Itens adicionados ao carrinho.
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2 justify-center">
                        <Link
                          href="/carrinho"
                          className="bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider px-5 py-3 rounded-xl transition-colors"
                        >
                          Ver carrinho
                        </Link>
                        <button
                          type="button"
                          onClick={() => setAdicionadoAoCarrinho(false)}
                          className="border border-emerald-700 text-emerald-100 hover:bg-emerald-900 font-black text-xs uppercase tracking-wider px-5 py-3 rounded-xl transition-colors"
                        >
                          Continuar na calculadora
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <a
                href={urlWhatsAppSimulacao}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider py-4 rounded-xl shadow-md transition-all flex items-center justify-center gap-2 text-center"
              >
                <MessageCircle className="w-4 h-4" />
                Cotar simulação completa no WhatsApp
              </a>
            </div>
          </div>

          {/* COLUNA DIREITA: Alterna entre Formulário e Cartão de Proposta Oficial (5 Colunas) */}
          <div className="lg:col-span-5">
            {!protocoloGerado ? (
              <div className="bg-white p-4 sm:p-6 md:p-8 rounded-2xl border border-stone-200 shadow-sm">
                <div className="inline-flex items-center gap-1.5 text-emerald-800 bg-emerald-50 px-3 py-1 rounded-lg text-[11px] font-black uppercase tracking-wider mb-3">
                  <FileText className="w-3.5 h-3.5" /> Emissão de Proposta & PDF
                </div>
                <h3 className="text-xl font-serif font-black text-zinc-900">
                  Quer guardar esta simulação?
                </h3>
                <p className="text-xs text-zinc-500 mt-1 mb-6">
                  Gere o PDF com a lista de materiais e registre sua cotação.
                </p>

                <form onSubmit={handleGerarProposta} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Seu Nome ou Fazenda/Empresa *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: João Silva / Fazenda Boa Vista"
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      className="w-full px-4 py-3 border border-stone-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Seu WhatsApp com DDD *
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="Ex: (77) 99999-9999"
                      value={telefone}
                      onChange={(e) => setTelefone(e.target.value)}
                      className="w-full px-4 py-3 border border-stone-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Cidade / Região de Entrega
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Vitória da Conquista - BA"
                      value={cidade}
                      onChange={(e) => setCidade(e.target.value)}
                      className="w-full px-4 py-3 border border-stone-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={enviando}
                    className="w-full bg-emerald-800 hover:bg-emerald-900 text-white font-black text-xs uppercase tracking-wider py-4 rounded-xl shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    <FileDown className="w-4 h-4" />
                    {enviando ? 'Emitindo Protocolo...' : 'Gerar PDF da simulação'}
                  </button>
                </form>
              </div>
            ) : (
              /* 🏆 CARTÃO DE PROPOSTA OFICIAL GERADA NO PRÓPRIO SITE */
              <div className="bg-white rounded-2xl border-2 border-emerald-700 shadow-xl overflow-hidden animate-fadeIn">
                <div className="bg-emerald-900 text-white p-6">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Solicitação Registrada
                    </span>
                    <span className="bg-emerald-950 text-emerald-300 border border-emerald-700 px-3 py-1 rounded-lg font-mono text-xs font-black">
                      #{protocoloGerado}
                    </span>
                  </div>
                  <h3 className="text-xl font-serif font-black mt-2">
                    Proposta Técnica Emitida!
                  </h3>
                  <p className="text-xs text-emerald-100/90 mt-1">
                    Nossa equipe já recebeu os quantitativos da sua obra em nosso painel central.
                  </p>
                </div>

                <div className="p-6 space-y-5">
                  {/* Resumo dos Dados do Protocolo */}
                  <div className="bg-stone-50 p-4 rounded-xl border border-stone-200 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-zinc-500 font-semibold">Cliente:</span>
                      <span className="text-zinc-900 font-bold">{nome}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500 font-semibold">WhatsApp:</span>
                      <span className="text-zinc-900 font-bold">{telefone}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500 font-semibold">Projeto:</span>
                      <span className="text-emerald-900 font-bold text-right">{resultado.titulo}</span>
                    </div>
                  </div>

                  {/* Ação 1: Baixar PDF Timbrado */}
                  <button
                    type="button"
                    onClick={handleBaixarPDF}
                    className="w-full bg-zinc-900 hover:bg-zinc-800 text-white font-black text-xs uppercase tracking-wider py-4 px-4 rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <FileDown className="w-4 h-4 text-emerald-400" />
                    Baixar Lista Técnica em PDF Timbrado
                  </button>

                  {/* Ação 2: Enviar apenas o código de Protocolo no WhatsApp (Opcional, 1 linha limpa) */}
                  <a
                    href={urlWhatsAppProtocolo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs uppercase tracking-wider py-3.5 px-4 rounded-xl transition-all flex items-center justify-center gap-2 text-center"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Priorizar Atendimento (#{protocoloGerado})
                  </a>

                  <div className="flex items-start gap-2 text-[11px] text-zinc-500 bg-emerald-50/60 p-3 rounded-xl border border-emerald-100">
                    <ShieldCheck className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" />
                    <span>
                      <strong>Fique tranquilo:</strong> Mesmo que você não abra o WhatsApp agora, nosso consultor entrará em contato pelo número <strong>{telefone}</strong> com os valores e frete.
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setProtocoloGerado(null)}
                    className="w-full text-zinc-500 hover:text-zinc-800 text-xs font-bold py-2 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Fazer nova simulação
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 📬 Isca opcional depois da simulação: não interfere no
            fluxo do WhatsApp nem do carrinho (fica abaixo dos dois). */}
        <CapturaEmail
          origem="calculadora"
          variante="calculadora"
          nome={nome || undefined}
          className="mt-8 max-w-3xl mx-auto"
        />
      </div>
    </section>
  );
}
