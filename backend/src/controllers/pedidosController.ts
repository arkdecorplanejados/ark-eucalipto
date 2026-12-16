// ============================================================
// 🛒 Pedidos — checkout com Pix (Mercado Pago)
// ============================================================
// Regras de segurança desta etapa:
// 1. O preço NUNCA vem do navegador: cada item do pedido é
//    revalidado no servidor contra produtosVitrine no Firestore
//    (site/config). O que o navegador envia é só produtoId +
//    quantidade; o valor é o que está no servidor.
// 2. O token do Mercado Pago nunca aparece aqui: fica em
//    MERCADO_PAGO_ACCESS_TOKEN (ver lib/mercadopago.ts).
// 3. O webhook NUNCA confia no corpo da notificação: ele busca
//    o pagamento de novo na API do Mercado Pago com o token do
//    servidor e só confirma o pedido se o status for "approved".
// 4. ETAPA 3 (M2): quando a variável MP_WEBHOOK_SECRET estiver
//    configurada no Render, a assinatura x-signature do Mercado
//    Pago é validada antes de qualquer processamento (ver
//    validarAssinaturaWebhookMercadoPago abaixo).
// 5. E-MAIL (2026-12-09): a confirmação de pagamento é enviada
//    ao cliente via Resend (ver lib/email.ts) quando o pedido é
//    confirmado — pelo webhook ou na mão no painel. O envio nunca
//    quebra a confirmação: falha só no log, com reenvio manual
//    (POST /api/pedidos/:id/reenviar-confirmacao).

import { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import admin from 'firebase-admin';
import { db } from '../lib/firebase.js';
import {
  getPagamentoMercadoPago,
  mercadoPagoConfigurado,
  getUrlWebhookMercadoPago,
  getExpiracaoPixMinutos,
  registrarErroMercadoPago,
} from '../lib/mercadopago.js';
import { abaterEstoqueDoPedido, estornarEstoqueDoPedido, STATUS_PAGO } from '../lib/estoque.js';
import { enviarConfirmacaoPagamento } from '../lib/email.js';
import { alertarPedidoPago } from '../lib/telegram.js';
import { normalizarCodigo, codigoExpirado, destinoConfere, liberarCodigoFreteDoPedido } from '../lib/frete.js';
// 📍 A3 + 🕐 B4 (Pacote Admin 8): origem da venda validada e
// linha do tempo do pedido (eventos a partir de agora).
import { normalizarOrigemVenda } from '../lib/origem.js';
import { montarEventoPedido, registrarEventoPedido } from '../lib/eventosPedido.js';
// 🛡️ J2: mudança de status pelo painel entra na auditoria.
import { registrarAuditoria } from '../lib/auditoria.js';
// 🧾 F1 (Pacote Admin 9): conciliação Pix (valor, taxa, líquido).
import { extrairConciliacaoMercadoPago, montarConciliacaoManual } from '../lib/conciliacao.js';
// 🏷️ G3 (Pacote Admin 10): preço efetivo com promoção por prazo —
// a mesma regra que a vitrine mostra como "de/por" é a que o Pix
// cobra aqui. Fora do prazo, vale o preço normal sozinho.
import { infoPrecoProduto, precoTextoParaCentavos } from '../lib/promocao.js';
// Reexportado para quem já importava daqui (conversão mora na lib).
export { precoTextoParaCentavos };

// Express 5 tipa req.params como string | string[]; normaliza para string.
const paramTexto = (valor: string | string[] | undefined): string =>
  Array.isArray(valor) ? valor[0] ?? '' : valor ?? '';

// ---------- Tipos ----------

export type StatusPedido =
  | 'AGUARDANDO_PAGAMENTO'
  | 'PAGAMENTO_CONFIRMADO'
  | 'EM_PREPARO'
  | 'PRONTO_RETIRADA'
  | 'EM_ENTREGA'
  | 'ENTREGUE'
  | 'CANCELADO';

const STATUS_VALIDOS: StatusPedido[] = [
  'AGUARDANDO_PAGAMENTO',
  'PAGAMENTO_CONFIRMADO',
  'EM_PREPARO',
  'PRONTO_RETIRADA',
  'EM_ENTREGA',
  'ENTREGUE',
  'CANCELADO',
];

interface ItemPedidoValidado {
  produtoId: string;
  titulo: string;
  // Preço que vale na compra (promocional vigente ou normal).
  precoCentavos: number;
  // 🏷️ G3: preço normal e se a promoção estava valendo, para o
  // pedido guardar o "de/por" da época mesmo depois do prazo.
  precoOriginalCentavos: number;
  promocaoAplicada: boolean;
  quantidade: number;
  subtotalCentavos: number;
}

// ---------- Utilidades ----------

// A conversão preço-texto -> centavos e a regra de promoção
// moram em lib/promocao.ts (precoTextoParaCentavos reexportada
// no topo deste arquivo).

export function somenteDigitos(valor: unknown): string {
  return String(valor || '').replace(/\D/g, '');
}

// Validação de CPF com dígitos verificadores (algoritmo oficial).
export function cpfValido(cpf: string): boolean {
  const d = somenteDigitos(cpf);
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

function mascararCpf(cpf: string): string {
  const d = somenteDigitos(cpf);
  if (d.length !== 11) return '***';
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

// O que o site e o painel podem ver do pedido: CPF mascarado e
// carimbos de data convertidos para string ISO.
// 🕐 B4: a linha do tempo (`eventos`) é do painel — a rota
// pública do cliente não a recebe. Só a listagem e a mudança
// de status (ambas admin) pedem incluirEventos.
function publicarPedido(id: string, dados: any, opcoes: { incluirEventos?: boolean } = {}) {
  const { comprador, eventos, ...resto } = dados || {};
  const paraISO = (v: any) => (v?.toDate ? v.toDate().toISOString() : v || null);
  return {
    id,
    ...resto,
    ...(opcoes.incluirEventos ? { eventos: Array.isArray(eventos) ? eventos : [] } : {}),
    comprador: comprador
      ? { ...comprador, cpf: mascararCpf(comprador.cpf || '') }
      : comprador,
    criadoEm: paraISO(dados?.criadoEm),
    atualizadoEm: paraISO(dados?.atualizadoEm),
    pagoEm: paraISO(dados?.pagoEm),
    emailConfirmacaoEnviadoEm: paraISO(dados?.emailConfirmacaoEnviadoEm),
    estoqueAbatidoEm: paraISO(dados?.estoqueAbatidoEm),
    estoqueEstornadoEm: paraISO(dados?.estoqueEstornadoEm),
  };
}

function gerarNumeroPedido(): string {
  const agora = new Date();
  const data = `${agora.getFullYear()}${String(agora.getMonth() + 1).padStart(2, '0')}${String(
    agora.getDate()
  ).padStart(2, '0')}`;
  const aleatorio = String(Math.floor(1000 + Math.random() * 9000));
  return `ARK-${data}-${aleatorio}`;
}

async function carregarProdutosVitrine(): Promise<any[]> {
  const docSnap = await db.collection('site').doc('config').get();
  const config = docSnap.exists ? docSnap.data() : null;
  return (config?.produtosVitrine || []) as any[];
}

// Erro de validação do código de frete lançado DENTRO da transação
// de criação do pedido. O Firestore só repete a transação em erro
// transitório; um erro de validação (sem `code` de retry) é
// propagado como está e vira 400 no catch de criarPedido.
class ErroCodigoFrete extends Error {}

// ---------- 1. Criar pedido ----------
// POST /api/pedidos
// Body: { itens: [{ produtoId, quantidade }], comprador: { nome, cpf, telefone, email },
//         entrega: "RETIRADA" | "ENTREGA", endereco?: {...}, observacoes?: string,
//         codigoFrete?: string }
// O pedido nasce como AGUARDANDO_PAGAMENTO. O pagamento Pix é
// criado em seguida pela rota /:id/pagamento-pix.
//
// 🚚 FRETE PRIMEIRO (C5): a entrega EXIGE codigoFrete (código da
// cotação combinada no WhatsApp antes da compra). Sem código, o
// pedido não é criado (400 — ver travamento abaixo). O código é
// validado e consumido NA MESMA transação que cria o pedido (ver
// abaixo). Retirada ignora o código.
export const criarPedido = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { itens, comprador, entrega, endereco, observacoes, codigoFrete, origemVenda } = req.body || {};
    // 📍 A3: origem da venda (link ?origem= guardado na sessão do
    // site). Valor desconhecido vira 'outro', ausente vira null —
    // nunca barra a compra.
    const origemPedido = normalizarOrigemVenda(origemVenda);

    // --- Validação do comprador ---
    if (!comprador || typeof comprador.nome !== 'string' || comprador.nome.trim().length < 2) {
      res.status(400).json({ error: 'Informe o nome completo do comprador.' });
      return;
    }
    if (!cpfValido(comprador.cpf || '')) {
      res.status(400).json({ error: 'CPF inválido. Confira os 11 dígitos.' });
      return;
    }
    if (somenteDigitos(comprador.telefone || '').length < 10) {
      res.status(400).json({ error: 'Informe um telefone/WhatsApp válido com DDD.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(comprador.email || '').trim())) {
      res.status(400).json({ error: 'Informe um e-mail válido.' });
      return;
    }

    // --- Validação da entrega ---
    if (entrega !== 'RETIRADA' && entrega !== 'ENTREGA') {
      res.status(400).json({ error: 'Escolha retirada no pátio ou entrega.' });
      return;
    }
    // 🚚 FRETE PRIMEIRO (C5) — travamento: a entrega exige o código
    // da cotação combinada no WhatsApp ANTES da compra. Sem código,
    // o pedido não é criado (o checkout mostra a mesma mensagem no
    // cliente; o servidor é a trava de verdade). A validação e o
    // consumo do código acontecem mais abaixo, dentro da transação
    // que cria o pedido. Retirada no pátio é grátis e ignora
    // qualquer código enviado.
    if (entrega === 'ENTREGA' && !String(codigoFrete || '').trim()) {
      res.status(400).json({ error: 'Combine o frete no WhatsApp e digite o código da cotação para finalizar a entrega.' });
      return;
    }
    let enderecoFinal: any = null;
    if (entrega === 'ENTREGA') {
      const campos = ['cep', 'logradouro', 'numero', 'bairro', 'cidade', 'uf'];
      const faltando = campos.filter((c) => !endereco || !String(endereco[c] || '').trim());
      if (faltando.length > 0) {
        res.status(400).json({ error: `Endereço incompleto para entrega. Falta: ${faltando.join(', ')}.` });
        return;
      }
      if (somenteDigitos(endereco.cep).length !== 8) {
        res.status(400).json({ error: 'CEP inválido. Use 8 dígitos.' });
        return;
      }
      enderecoFinal = {
        cep: somenteDigitos(endereco.cep),
        logradouro: String(endereco.logradouro).trim(),
        numero: String(endereco.numero).trim(),
        complemento: String(endereco.complemento || '').trim(),
        bairro: String(endereco.bairro).trim(),
        cidade: String(endereco.cidade).trim(),
        uf: String(endereco.uf).trim().toUpperCase(),
      };
    }

    // --- Validação dos itens e dos preços NO SERVIDOR ---
    if (!Array.isArray(itens) || itens.length === 0 || itens.length > 50) {
      res.status(400).json({ error: 'O pedido precisa de ao menos 1 item.' });
      return;
    }
    const produtos = await carregarProdutosVitrine();
    const itensValidados: ItemPedidoValidado[] = [];
    for (const item of itens) {
      const produtoId = String(item?.produtoId || '');
      const quantidade = Number(item?.quantidade);
      if (!produtoId || !Number.isInteger(quantidade) || quantidade < 1 || quantidade > 999) {
        res.status(400).json({ error: 'Item do pedido inválido (produto ou quantidade).' });
        return;
      }
      const produto = produtos.find((p: any) => String(p.id) === produtoId);
      if (!produto || produto.visivel === false) {
        res.status(400).json({ error: `Produto não encontrado ou indisponível: ${produtoId}.` });
        return;
      }
      // 🏷️ G3: cobra o preço efetivo — promocional se estiver
      // vigente hoje (America/Bahia), senão o normal.
      const infoPreco = infoPrecoProduto(produto);
      const precoCentavos = infoPreco.efetivoCentavos;
      if (precoCentavos === null) {
        res.status(400).json({
          error: `O produto "${produto.nome || produto.titulo}" está sem preço definido. Fale com a Ark no WhatsApp para cotar.`,
        });
        return;
      }
      itensValidados.push({
        produtoId,
        titulo: produto.nome || produto.titulo || 'Produto Ark Eucalipto',
        precoCentavos,
        precoOriginalCentavos: infoPreco.originalCentavos ?? precoCentavos,
        promocaoAplicada: infoPreco.emPromocao,
        quantidade,
        subtotalCentavos: precoCentavos * quantidade,
      });
    }

    const subtotalCentavos = itensValidados.reduce((s, i) => s + i.subtotalCentavos, 0);

    // Monta o documento do pedido. O frete depende do código:
    // - com código válido: freteCentavos = valor da cotação,
    //   freteACombinar = false, freteCodigo/freteCotacaoId = código;
    // - sem código: só acontece para retirada (entrega sem código é
    //   barrada pelo travamento acima); freteCentavos = 0,
    //   freteACombinar = false, sem código. Retirada é sempre grátis.
    // O número é gerado uma vez aqui (estável se a transação repetir).
    const numeroPedido = gerarNumeroPedido();
    const montarPedido = (
      frete: { freteCentavos: number; freteCodigo: string | null; freteCotacaoId: string | null; freteACombinar: boolean },
      origemFinal: string | null = origemPedido
    ) => ({
      numero: numeroPedido,
      status: 'AGUARDANDO_PAGAMENTO' as StatusPedido,
      itens: itensValidados,
      subtotalCentavos,
      freteCentavos: frete.freteCentavos,
      freteACombinar: frete.freteACombinar,
      freteCodigo: frete.freteCodigo,
      freteCotacaoId: frete.freteCotacaoId,
      totalCentavos: subtotalCentavos + frete.freteCentavos,
      entrega,
      comprador: {
        nome: String(comprador.nome).trim(),
        cpf: somenteDigitos(comprador.cpf),
        telefone: somenteDigitos(comprador.telefone),
        email: String(comprador.email).trim().toLowerCase(),
      },
      endereco: enderecoFinal,
      observacoes: String(observacoes || '').trim().slice(0, 500),
      // 📍 A3: de onde o cliente veio (null = direto/não registrada).
      origemVenda: origemFinal,
      // 🕐 B4: primeiro evento da linha do tempo.
      eventos: [montarEventoPedido('CRIADO', 'Pedido criado no site')],
      pagamento: null,
      criadoEm: admin.firestore.FieldValue.serverTimestamp(),
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      pagoEm: null,
      emailConfirmacaoEnviadoEm: null,
      emailConfirmacaoId: null,
    });

    // 🚚 FRETE: o código só vale para entrega; retirada ignora
    // qualquer código enviado (defensivo: o checkout limpa o código
    // ao trocar para retirada, mas o servidor não falha por um
    // código órfão).
    const codigo = entrega === 'ENTREGA' ? normalizarCodigo(codigoFrete) : '';

    let docRef: any;
    if (codigo) {
      // Validar e consumir o código NA MESMA transação que cria o
      // pedido (tudo-ou-nada). A cotação é lida DENTRO da transação,
      // nunca antes: duas criações simultâneas com o mesmo código
      // resultam em uma só com sucesso — a segunda relê o status já
      // USADA e falha com 400, sem gravar nada. Se a validação
      // falhar, nada é gravado e o código continua ATIVA.
      // ⚠️ CORREÇÃO (D2): todas as leituras antes das escritas.
      const pedidoRef = db.collection('pedidos').doc();
      const freteCentavos = await db.runTransaction(async (tx) => {
        // 1) Leitura: o documento da cotação.
        const cotacaoRef = db.collection('cotacoes_frete').doc(codigo);
        const snap = await tx.get(cotacaoRef);
        if (!snap.exists) throw new ErroCodigoFrete('Código de frete inválido ou expirado.');
        const cotacao: any = snap.data();
        if (cotacao.status !== 'ATIVA' || codigoExpirado(cotacao.expiraEm)) {
          throw new ErroCodigoFrete('Código de frete inválido ou expirado.');
        }
        if (!destinoConfere(cotacao, enderecoFinal)) {
          throw new ErroCodigoFrete('O código de frete não corresponde a este endereço de entrega. Confira o CEP ou peça uma nova cotação no WhatsApp.');
        }
        const valorCentavos = Number(cotacao.valorCentavos);
        if (!Number.isFinite(valorCentavos) || valorCentavos <= 0) {
          throw new ErroCodigoFrete('Código de frete inválido ou expirado.');
        }
        // 2) Escritas: pedido + código marcado como usado.
        tx.set(pedidoRef, montarPedido(
          {
            freteCentavos: valorCentavos,
            freteCodigo: codigo,
            freteCotacaoId: codigo,
            freteACombinar: false,
          },
          // 📍 A3: sem origem na sessão, herda a da cotação de frete
          // (campo manual do painel) — a venda veio daquela conversa.
          origemPedido || normalizarOrigemVenda(cotacao.origemVenda)
        ));
        tx.update(cotacaoRef, {
          status: 'USADA',
          pedidoId: pedidoRef.id,
          pedidoNumero: numeroPedido,
          usadoEm: admin.firestore.FieldValue.serverTimestamp(),
        });
        return valorCentavos;
      });
      docRef = pedidoRef;
      console.log(`🚚 Pedido ${numeroPedido} criado com frete de R$ ${(freteCentavos / 100).toFixed(2)} (código ${codigo}).`);
    } else {
      docRef = await db.collection('pedidos').add(montarPedido({
        freteCentavos: 0,
        freteCodigo: null,
        freteCotacaoId: null,
        freteACombinar: entrega === 'ENTREGA',
      }));
    }
    const salvo = await docRef.get();

    res.status(201).json(publicarPedido(docRef.id, salvo.data()));
  } catch (error: any) {
    if (error instanceof ErroCodigoFrete) {
      res.status(400).json({ error: error.message });
      return;
    }
    next(error);
  }
};

// ---------- 2. Criar pagamento Pix ----------
// POST /api/pedidos/:id/pagamento-pix
// Cria o pagamento no Mercado Pago e devolve QR code + código
// copia e cola. Idempotente: se o pedido já tem um Pix válido
// (não expirado), devolve o mesmo em vez de criar outro. Um Pix
// expirado gera um novo pagamento (nova geração, nova chave).
export const criarPagamentoPix = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = paramTexto(req.params.id);
    const docRef = db.collection('pedidos').doc(id);
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    const pedido: any = docSnap.data();

    if (pedido.status !== 'AGUARDANDO_PAGAMENTO') {
      res.status(409).json({ error: `Este pedido já está com status ${pedido.status} e não aceita novo Pix.` });
      return;
    }

    // Reaproveita um Pix ainda válido (ex.: o cliente atualizou a página)
    const pagamentoAtual = pedido.pagamento || {};
    if (
      pagamentoAtual.qrCode &&
      pagamentoAtual.dataExpiracao &&
      new Date(pagamentoAtual.dataExpiracao).getTime() > Date.now()
    ) {
      res.status(200).json({
        pedidoId: id,
        numero: pedido.numero,
        totalCentavos: pedido.totalCentavos,
        pagamentoId: pagamentoAtual.pagamentoId,
        qrCode: pagamentoAtual.qrCode,
        qrCodeBase64: pagamentoAtual.qrCodeBase64,
        dataExpiracao: pagamentoAtual.dataExpiracao,
        reutilizado: true,
      });
      return;
    }

    if (!mercadoPagoConfigurado()) {
      res.status(503).json({
        error:
          'Pagamento Pix indisponível no momento (token do Mercado Pago não configurado no servidor). Seu pedido foi criado; tente gerar o Pix novamente em instantes ou fale com a Ark no WhatsApp.',
      });
      return;
    }

    const minutos = getExpiracaoPixMinutos();
    const dataExpiracao = new Date(Date.now() + minutos * 60 * 1000).toISOString();

    // Geração do Pix: a chave de idempotência do Mercado Pago precisa
    // mudar quando um Pix expirado é substituído. Antes a chave era só
    // o id do pedido, então o Mercado Pago devolvia o pagamento expirado
    // em vez de criar um novo — e o QR code velho voltava com uma
    // validade nova que não valia no Mercado Pago. A geração só avança
    // quando já existia um Pix anterior (expirado); uma nova tentativa
    // da mesma geração repete a mesma chave, então a retentativa após
    // erro não cria pagamento duplicado.
    const geracao = pagamentoAtual.qrCode ? (Number(pagamentoAtual.geracao) || 0) + 1 : 0;

    const nomes = String(pedido.comprador?.nome || '').trim().split(/\s+/);
    const primeiroNome = nomes[0] || 'Cliente';
    const sobrenome = nomes.slice(1).join(' ') || primeiroNome;

    const payment = getPagamentoMercadoPago();
    const resultado = await payment.create({
      body: {
        transaction_amount: pedido.totalCentavos / 100,
        description: `Pedido ${pedido.numero} — Ark Eucalipto`,
        payment_method_id: 'pix',
        payer: {
          email: pedido.comprador?.email,
          first_name: primeiroNome,
          last_name: sobrenome,
          identification: { type: 'CPF', number: pedido.comprador?.cpf },
        },
        external_reference: id,
        notification_url: getUrlWebhookMercadoPago(),
        date_of_expiration: dataExpiracao,
      },
      // A chave de idempotência inclui a geração do Pix: repetir a
      // chamada da mesma geração não cria um segundo pagamento, mas
      // substituir um Pix expirado cria um pagamento novo de verdade.
      requestOptions: { idempotencyKey: `${id}-pix-${geracao}` },
    });

    const dadosPix = resultado.point_of_interaction?.transaction_data;
    if (!dadosPix?.qr_code) {
      console.error('Mercado Pago devolveu pagamento sem QR code:', resultado.id);
      res.status(502).json({ error: 'O Mercado Pago não devolveu o QR code do Pix. Tente novamente.' });
      return;
    }

    const pagamento = {
      provedor: 'mercado_pago',
      pagamentoId: String(resultado.id),
      status: String(resultado.status || 'pending'),
      qrCode: dadosPix.qr_code,
      qrCodeBase64: dadosPix.qr_code_base64 || null,
      dataExpiracao,
      geracao,
      criadoEm: new Date().toISOString(),
    };

    await docRef.update({
      pagamento,
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });

    res.status(201).json({
      pedidoId: id,
      numero: pedido.numero,
      totalCentavos: pedido.totalCentavos,
      pagamentoId: pagamento.pagamentoId,
      qrCode: pagamento.qrCode,
      qrCodeBase64: pagamento.qrCodeBase64,
      dataExpiracao: pagamento.dataExpiracao,
      reutilizado: false,
    });
  } catch (error: any) {
    registrarErroMercadoPago('criar pagamento Pix', error);
    next(error);
  }
};

// ---------- 3. Consultar pedido (página de confirmação) ----------
// GET /api/pedidos/:id
export const consultarPedido = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const docSnap = await db.collection('pedidos').doc(paramTexto(req.params.id)).get();
    if (!docSnap.exists) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    res.status(200).json(publicarPedido(docSnap.id, docSnap.data()));
  } catch (error) {
    next(error);
  }
};

// ---------- 3b. Acompanhar pedido pelo número ARK ----------
// POST /api/pedidos/acompanhar  { numeroPedido, telefone }
// Leitura pura: não altera pedido, pagamento nem estoque.
// O número ARK é previsível (data + sequência), então a busca
// exige o telefone usado na compra como conferência e responde
// com o MESMO 404 genérico para número inexistente, formato
// inválido e telefone errado — ninguém descobre se um número
// existe testando. O limite de tentativas fica na rota
// (acompanharLimiter). Conferindo, devolve só o ID do documento
// para o site abrir a página /pedido/[id] que já existe.
const ERRO_ACOMPANHAR = 'Não encontramos um pedido com esses dados. Confira o número e o telefone e tente de novo.';

// "ark202612096898" | "ARK-20261209-6898" -> "ARK-20261209-6898" | null
function normalizarNumeroPedido(valor: unknown): string | null {
  const limpo = String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = limpo.match(/^ARK(\d{8})(\d{4})$/);
  return m ? `ARK-${m[1]}-${m[2]}` : null;
}

// Telefone só em dígitos, sem o 55 do país quando presente.
// O pedido guarda comprador.telefone só em dígitos (criarPedido).
function normalizarTelefone(valor: unknown): string {
  const digitos = somenteDigitos(valor);
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')) {
    return digitos.slice(2);
  }
  return digitos;
}

export const acompanharPedido = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const numero = normalizarNumeroPedido(req.body?.numeroPedido);
    const telefone = normalizarTelefone(req.body?.telefone);
    if (!numero || telefone.length < 10) {
      res.status(404).json({ error: ERRO_ACOMPANHAR });
      return;
    }
    // Campo gravado na criação do pedido: `numero` (montarPedido).
    const snapshot = await db
      .collection('pedidos')
      .where('numero', '==', numero)
      .limit(5)
      .get();
    const encontrado = snapshot.docs.find(
      (doc) => normalizarTelefone(doc.data()?.comprador?.telefone) === telefone
    );
    if (!encontrado) {
      res.status(404).json({ error: ERRO_ACOMPANHAR });
      return;
    }
    res.status(200).json({ id: encontrado.id, numero });
  } catch (error) {
    next(error);
  }
};

// ---------- 4. Listar pedidos (painel) ----------
// GET /api/pedidos
export const listarPedidos = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const snapshot = await db.collection('pedidos').orderBy('criadoEm', 'desc').limit(100).get();
    const pedidos = snapshot.docs.map((doc) => publicarPedido(doc.id, doc.data(), { incluirEventos: true }));
    res.status(200).json(pedidos);
  } catch (error) {
    next(error);
  }
};

// ---------- 5. Atualizar status (painel) ----------
// PATCH /api/pedidos/:id/status  { status: "EM_PREPARO" }
export const atualizarStatusPedido = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { status } = req.body || {};
    if (!STATUS_VALIDOS.includes(status)) {
      res.status(400).json({ error: `Status inválido. Use um destes: ${STATUS_VALIDOS.join(', ')}.` });
      return;
    }
    const docRef = db.collection('pedidos').doc(paramTexto(req.params.id));
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    const statusAnterior = (docSnap.data() as any)?.status;
    await docRef.update({
      status,
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
    // 🕐 B4: mudança de status entra na linha do tempo (só quando
    // muda de verdade; registrar nunca quebra a operação).
    if (status !== statusAnterior) {
      await registrarEventoPedido(
        paramTexto(req.params.id),
        'STATUS',
        `Status alterado para ${status}`,
        statusAnterior ? `Antes: ${statusAnterior} (painel)` : 'Painel'
      );
      // 🛡️ J2: quem mudou o status, de qual para qual.
      await registrarAuditoria(
        'STATUS_PEDIDO',
        `Status do pedido ${(docSnap.data() as any)?.numero || paramTexto(req.params.id)} alterado`,
        `De ${statusAnterior || '(sem status)'} para ${status}`,
        (req as any).usuario
      );
    }
    const atualizado = await docRef.get();
    const pedidoAtual = atualizado.data() as any;
    // 🟢 ESTOQUE: entrou no conjunto "pago" -> abate (idempotente);
    // saiu de "pago" para CANCELADO -> estorna (idempotente).
    if (STATUS_PAGO.includes(status) && !STATUS_PAGO.includes(statusAnterior)) {
      await registrarEventoPedido(paramTexto(req.params.id), 'PAGAMENTO_CONFIRMADO', 'Pagamento confirmado manualmente no painel');
      // 🧾 F1: confirmação manual registra conciliação "manual"
      // (valor do pedido, taxa/líquido não registrados) — só se
      // ainda não houver registro de provedor, para não sobrescrever.
      // Try/catch próprio: nunca derruba a mudança de status.
      if (!pedidoAtual.pagamento?.conciliacao) {
        try {
          await docRef.update({
            'pagamento.conciliacao': montarConciliacaoManual(pedidoAtual.totalCentavos),
            atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
          });
        } catch (e) { console.error('⚠️ Falha ao gravar conciliação manual do pedido:', e); }
      }
      try {
        const abateu = await abaterEstoqueDoPedido(paramTexto(req.params.id), pedidoAtual);
        if (abateu) await registrarEventoPedido(paramTexto(req.params.id), 'ESTOQUE_ABATIDO', 'Estoque abatido');
      } catch (e) { console.error('⚠️ Falha ao abater estoque do pedido:', e); }
      // ✉️ E-MAIL: o pedido entrou no conjunto "pago" pela mão do
      // admin (ex.: confirmação manual) — envia a confirmação de
      // pagamento (idempotente; não reenvia se já foi enviado).
      try {
        const envio = await enviarConfirmacaoPagamento(paramTexto(req.params.id), pedidoAtual);
        if (envio.enviado) await registrarEventoPedido(paramTexto(req.params.id), 'EMAIL_ENVIADO', 'E-mail de confirmação enviado');
      } catch (e) { console.error('⚠️ Falha ao enviar e-mail de confirmação do pedido:', e); }
      // 🔔 H2: aviso de pedido pago no Telegram (nunca quebra a
      // mudança de status — telegram.ts não lança exceção).
      await alertarPedidoPago(pedidoAtual, 'painel');
    } else if (status === 'CANCELADO' && STATUS_PAGO.includes(statusAnterior)) {
      try {
        const estornou = await estornarEstoqueDoPedido(paramTexto(req.params.id), pedidoAtual);
        if (estornou) await registrarEventoPedido(paramTexto(req.params.id), 'ESTOQUE_ESTORNADO', 'Estoque devolvido (cancelamento)');
      } catch (e) { console.error('⚠️ Falha ao estornar estoque do pedido:', e); }
    }
    // 🚚 FRETE: pedido cancelado ANTES do pagamento -> libera o código
    // da cotação (se não expirado), para o cliente comprar de novo
    // com a mesma cotação. O cancelamento nunca pode falhar por causa
    // do código (mesmo padrão do try/catch do abate/estorno).
    if (status === 'CANCELADO' && statusAnterior === 'AGUARDANDO_PAGAMENTO') {
      try { await liberarCodigoFreteDoPedido(paramTexto(req.params.id), pedidoAtual); } catch (e) { console.error('⚠️ Falha ao liberar código de frete do pedido:', e); }
    }
    // Relê para a resposta já trazer os eventos recém-gravados.
    const final = await docRef.get();
    res.status(200).json(publicarPedido(docRef.id, final.data(), { incluirEventos: true }));
  } catch (error) {
    next(error);
  }
};

// ---------- 5b. Reenviar confirmação por e-mail (painel) ----------
// POST /api/pedidos/:id/reenviar-confirmacao (admin)
// Reenvia a confirmação de pagamento para o e-mail do comprador,
// mesmo que já tenha sido enviada (força o reenvio). Só vale para
// pedido pago: sem pagamento confirmado não há o que confirmar.
export const reenviarConfirmacao = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = paramTexto(req.params.id);
    const docRef = db.collection('pedidos').doc(id);
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    const pedido: any = docSnap.data();
    if (!STATUS_PAGO.includes(pedido.status)) {
      res.status(409).json({ error: `Só é possível reenviar a confirmação de um pedido pago. Status atual: ${pedido.status}.` });
      return;
    }
    const resultado = await enviarConfirmacaoPagamento(id, pedido, { forcar: true });
    if (!resultado.enviado) {
      res.status(502).json({ error: `Não foi possível enviar o e-mail: ${resultado.motivo || 'falha no envio'}.` });
      return;
    }
    // 🕐 B4: reenvio também entra na linha do tempo.
    await registrarEventoPedido(id, 'EMAIL_ENVIADO', 'E-mail de confirmação reenviado');
    res.status(200).json({ message: 'Confirmação reenviada.', emailId: resultado.emailId || null });
  } catch (error) {
    next(error);
  }
};

// ---------- 6. Webhook do Mercado Pago ----------
// POST /api/pedidos/webhook/mercado-pago
// O Mercado Pago avisa aqui quando o pagamento muda de status.
// SEGURANÇA: o corpo da notificação NÃO é confiável. A única
// coisa que vale é buscar o pagamento de novo na API do Mercado
// Pago (com o token do servidor) e conferir o status. Um aviso
// falsificado nunca consegue confirmar um pedido.

// ---------- Validação da assinatura do webhook (M2) ----------
// O Mercado Pago envia dois headers em cada notificação:
// x-signature (formato "ts=<tempo>,v1=<hmac>") e x-request-id.
// A assinatura é um HMAC-SHA256 do manifesto
//   `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`
// calculado com a chave secreta do webhook (a "Secret key" do
// webhook no painel do Mercado Pago), que o servidor lê da
// variável de ambiente MP_WEBHOOK_SECRET (Render).
//
// FAIL-SAFE (não quebra pagamentos): se MP_WEBHOOK_SECRET NÃO
// estiver configurado, a validação fica DESATIVADA e o webhook
// segue exatamente o comportamento atual (re-busca o pagamento
// e só confirma se approved), registrando um aviso no log. A
// validação só passa a valer depois que o dono criar o segredo
// no painel do Mercado Pago e configurar a variável no Render.
// Ver README-ETAPA3-SEGURANCA.md ("Ativar a validação").
//
// Quando o segredo ESTÁ configurado, uma notificação sem
// assinatura ou com assinatura inválida é rejeitada com 401 e
// o Mercado Pago tenta de novo depois. Se as notificações
// legítimas começarem a ser rejeitadas, basta remover a
// variável MP_WEBHOOK_SECRET no Render (e redeploy) para voltar
// ao comportamento atual. Atenção: o botão "Já paguei —
// verificar pagamento" do checkout só relê o status do pedido;
// ele não reconfere o pagamento no Mercado Pago — ou seja,
// com o webhook rejeitando tudo, um pedido pago ficaria
// aguardando até alguém confirmar no painel.
function validarAssinaturaWebhookMercadoPago(
  req: Request,
  dataId: string
): { valido: boolean; motivo?: string } {
  const segredo = process.env.MP_WEBHOOK_SECRET;
  if (!segredo) {
    console.warn(
      '⚠️ MP_WEBHOOK_SECRET não configurado — validação da assinatura do webhook DESATIVADA (fail-open). O webhook segue re-buscando o pagamento e só confirma se approved.'
    );
    return { valido: true };
  }

  const assinatura = req.headers['x-signature'];
  const requestId = req.headers['x-request-id'];
  if (typeof assinatura !== 'string' || !assinatura || typeof requestId !== 'string' || !requestId) {
    return { valido: false, motivo: 'x-signature ou x-request-id ausente' };
  }

  const partes: Record<string, string> = {};
  for (const parte of assinatura.split(',')) {
    const [chave, ...resto] = parte.split('=');
    if (chave) partes[chave.trim()] = resto.join('=').trim();
  }
  const ts = partes['ts'];
  const v1 = partes['v1'];
  if (!ts || !v1) {
    return { valido: false, motivo: 'x-signature sem ts ou v1' };
  }

  const manifesto = `id:${dataId};request-id:${requestId};ts:${ts};`;
  const esperado = crypto.createHmac('sha256', segredo).update(manifesto).digest('hex');

  // Comparação em tempo constante. timingSafeEqual exige buffers
  // do mesmo tamanho; tamanhos diferentes já são inválidos.
  const recebido = Buffer.from(v1, 'utf8');
  const calculado = Buffer.from(esperado, 'utf8');
  if (recebido.length !== calculado.length || !crypto.timingSafeEqual(recebido, calculado)) {
    return { valido: false, motivo: 'assinatura inválida' };
  }
  return { valido: true };
}

export const webhookMercadoPago = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tipo = req.body?.type || req.query?.topic || req.query?.type;
    const pagamentoId =
      req.body?.data?.id || req.body?.id || req.query?.id || req.query?.['data.id'];

    // Ignora notificações que não são de pagamento (ex.: merchant_order, testes)
    if (tipo && tipo !== 'payment') {
      res.status(200).json({ message: 'Notificação ignorada (não é pagamento).' });
      return;
    }
    if (!pagamentoId) {
      res.status(200).json({ message: 'Notificação sem id de pagamento.' });
      return;
    }

    // 🔒 ETAPA 3 SEGURANÇA (M2): valida a assinatura do Mercado
    // Pago antes de processar. Sem o segredo configurado, esta
    // função só registra o aviso e devolve válido (fail-open).
    const validacao = validarAssinaturaWebhookMercadoPago(req, String(pagamentoId));
    if (!validacao.valido) {
      console.warn(`🔒 Webhook MP rejeitado: ${validacao.motivo}.`);
      res.status(401).json({ error: 'Assinatura do webhook inválida.' });
      return;
    }

    if (!mercadoPagoConfigurado()) {
      // Devolve 500 para o Mercado Pago tentar de novo depois que
      // o token estiver configurado.
      res.status(500).json({ error: 'Token do Mercado Pago não configurado.' });
      return;
    }

    const payment = getPagamentoMercadoPago();
    const resultado = await payment.get({ id: Number(pagamentoId) });
    const pedidoId = String(resultado.external_reference || '');
    if (!pedidoId) {
      console.warn(`Webhook MP: pagamento ${pagamentoId} sem external_reference (não é um pedido Ark).`);
      res.status(200).json({ message: 'Pagamento sem pedido Ark associado.' });
      return;
    }

    const docRef = db.collection('pedidos').doc(pedidoId);
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      console.warn(`Webhook MP: pedido ${pedidoId} não encontrado para o pagamento ${pagamentoId}.`);
      res.status(200).json({ message: 'Pedido não encontrado.' });
      return;
    }
    const pedido: any = docSnap.data();

    if (String(resultado.status) === 'approved') {
      // Só confirma se ainda estiver aguardando (evita confirmar 2x)
      if (pedido.status === 'AGUARDANDO_PAGAMENTO') {
        await docRef.update({
          status: 'PAGAMENTO_CONFIRMADO',
          pagoEm: admin.firestore.FieldValue.serverTimestamp(),
          atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
          'pagamento.status': 'approved',
          'pagamento.aprovadoEm': new Date().toISOString(),
        });
        // 🟢 ESTOQUE: abate as quantidades do pedido (idempotente pela
        // trava estoqueAbatido). O try/catch é proposital: a confirmação
        // do pagamento NÃO pode falhar por causa do estoque — se o abate
        // falhar aqui, o reparo é POST /api/estoque/abater-pedido/:id.
        // 🕐 B4: pagamento confirmado entra na linha do tempo.
        await registrarEventoPedido(pedidoId, 'PAGAMENTO_CONFIRMADO', 'Pagamento confirmado via Pix (Mercado Pago)');
        // 🧾 F1: conciliação (bruto, taxa, líquido) a partir da
        // resposta já buscada do MP — nenhuma chamada nova. Try/catch
        // próprio: gravar conciliação nunca derruba a confirmação.
        try {
          await docRef.update({
            'pagamento.conciliacao': extrairConciliacaoMercadoPago(resultado),
            atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
          });
        } catch (e) { console.error(`⚠️ Pedido ${pedido.numero}: pagamento confirmado, mas a conciliação falhou:`, e); }
        try {
          const abateu = await abaterEstoqueDoPedido(pedidoId, pedido);
          if (abateu) await registrarEventoPedido(pedidoId, 'ESTOQUE_ABATIDO', 'Estoque abatido');
        }
        catch (e) { console.error(`⚠️ Pedido ${pedido.numero}: pagamento confirmado, mas o abate de estoque falhou:`, e); }
        // ✉️ E-MAIL: confirmação de pagamento para o cliente
        // (idempotente pela trava emailConfirmacaoEnviadoEm). O
        // try/catch é proposital: a confirmação do pagamento NÃO
        // pode falhar por causa do e-mail.
        try {
          const envio = await enviarConfirmacaoPagamento(pedidoId, pedido);
          if (envio.enviado) await registrarEventoPedido(pedidoId, 'EMAIL_ENVIADO', 'E-mail de confirmação enviado');
        }
        catch (e) { console.error(`⚠️ Pedido ${pedido.numero}: pagamento confirmado, mas o e-mail de confirmação falhou:`, e); }
        // 🔔 H2: aviso imediato de Pix confirmado no Telegram.
        // Só aqui dentro da transição AGUARDANDO -> CONFIRMADO,
        // então webhook repetido não avisa duas vezes. Falha do
        // Telegram não derruba a confirmação (timeout de 5s).
        await alertarPedidoPago(pedido, 'webhook');
        console.log(`✅ Pedido ${pedido.numero} confirmado via webhook (pagamento ${pagamentoId}).`);
      }
    } else {
      // Pagamento ainda pendente, recusado ou expirado: só registra
      // o status no pedido, sem mudar o status do pedido. O cliente
      // pode gerar um novo Pix enquanto o pedido aguarda pagamento.
      await docRef.update({
        'pagamento.status': String(resultado.status || ''),
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    res.status(200).json({ message: 'Webhook processado.' });
  } catch (error: any) {
    registrarErroMercadoPago('webhook Mercado Pago', error);
    // 500 faz o Mercado Pago reenviar a notificação depois.
    res.status(500).json({ error: 'Falha ao processar webhook.' });
  }
};
