import admin from 'firebase-admin';
import { db } from './firebase.js';
import { alertarEstoqueBaixo, ItemEstoqueBaixo } from './telegram.js';

// 📦 C1 (Pacote Admin 5): alerta SÓ quando o saldo CRUZA o
// limite numa saída — estava no mínimo ou acima e caiu para
// baixo dele, ou zerou/negativou vindo de saldo positivo.
// Quem já estava abaixo não gera alerta repetido a cada venda.
function cruzouLimite(antes: number, depois: number, estoqueMinimo: number): boolean {
  if (depois >= antes) return false;
  if (antes > 0 && depois <= 0) return true;
  return estoqueMinimo > 0 && antes >= estoqueMinimo && depois < estoqueMinimo;
}

export type TipoMovimentacao = 'ENTRADA' | 'SAIDA' | 'AJUSTE';
export type OrigemMovimentacao = 'MANUAL' | 'VENDA_SITE' | 'ESTORNO';

export const MOTIVOS_ENTRADA = ['Chegada de carga', 'Estoque inicial', 'Devolução de cliente', 'Ajuste de contagem', 'Outro'];
export const MOTIVOS_SAIDA = ['Venda no balcão / WhatsApp', 'Perda / quebra', 'Uso próprio / obra', 'Ajuste de contagem', 'Outro'];
// ⚠️ CORREÇÃO (D3): o plano só tinha as duas listas acima; o controller valida AJUSTE contra esta.
// 📋 C4 (Pacote Admin 7): inventário guiado grava AJUSTE com motivo 'Inventário'.
export const MOTIVOS_AJUSTE = ['Ajuste de contagem', 'Inventário'];

// Conjunto "pago" — IGUAL ao STATUS_PAGO do dashboard
// (frontend/src/app/(admin)/dashboard/page.tsx, linha 54).
export const STATUS_PAGO = ['PAGAMENTO_CONFIRMADO', 'EM_PREPARO', 'PRONTO_RETIRADA', 'EM_ENTREGA', 'ENTREGUE'];

export interface NovaMovimentacao {
  produtoId: string;
  produtoTitulo: string;
  tipo: TipoMovimentacao;
  quantidade: number; // ENTRADA/SAIDA: 1..9999 (0 só ENTRADA 'Estoque inicial'). AJUSTE: -9999..9999, != 0.
  motivo: string;
  observacao?: string;
  origem: OrigemMovimentacao;
  pedidoId?: string;
  pedidoNumero?: string;
  data?: Date; // data de negócio; padrão: agora
  criadoPorUid?: string;
  criadoPorEmail?: string;
}

// Registra UMA movimentação e atualiza o saldo do produto NA MESMA
// transação (tudo-ou-nada: nunca grava o lançamento sem mexer no
// saldo, nem mexe no saldo sem o lançamento).
export async function registrarMovimentacao(input: NovaMovimentacao): Promise<{ movimentoId: string; saldoApos: number }> {
  const delta = input.tipo === 'SAIDA' ? -Math.abs(input.quantidade) : input.quantidade;
  const saldoRef = db.collection('estoque').doc(input.produtoId);
  const movRef = db.collection('movimentacoes_estoque').doc();
  let saldoAntes = 0;
  let minimoProduto = 0;
  const saldoApos = await db.runTransaction(async (tx) => {
    const snap = await tx.get(saldoRef);
    const atual = snap.exists ? Number((snap.data() as any).estoqueAtual || 0) : 0;
    saldoAntes = atual;
    minimoProduto =
      snap.exists && typeof (snap.data() as any).estoqueMinimo === 'number'
        ? Number((snap.data() as any).estoqueMinimo)
        : 0;
    const novo = atual + delta;
    tx.set(saldoRef, { estoqueAtual: novo, atualizadoEm: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
    // ⚠️ CORREÇÃO (D1): o Firestore rejeita campo com valor undefined.
    // Montar o documento explicitamente, incluindo os opcionais só
    // quando definidos (observacao, pedidoId, pedidoNumero, criadoPor*).
    const docMov: { [campo: string]: any } = {
      produtoId: input.produtoId,
      produtoTitulo: input.produtoTitulo,
      tipo: input.tipo,
      quantidade: input.quantidade,
      delta,
      saldoApos: novo,
      motivo: input.motivo,
      origem: input.origem,
      data: input.data ? admin.firestore.Timestamp.fromDate(input.data) : admin.firestore.FieldValue.serverTimestamp(),
      criadoEm: admin.firestore.FieldValue.serverTimestamp(),
    };
    if (input.observacao !== undefined) docMov.observacao = input.observacao;
    if (input.pedidoId !== undefined) docMov.pedidoId = input.pedidoId;
    if (input.pedidoNumero !== undefined) docMov.pedidoNumero = input.pedidoNumero;
    if (input.criadoPorUid !== undefined) docMov.criadoPorUid = input.criadoPorUid;
    if (input.criadoPorEmail !== undefined) docMov.criadoPorEmail = input.criadoPorEmail;
    tx.set(movRef, docMov);
    return novo;
  });
  // 📦 C1: saída manual/ajuste que cruza o mínimo ou zera avisa
  // no Telegram. Nunca quebra a movimentação (telegram.ts não
  // lança exceção).
  if (cruzouLimite(saldoAntes, saldoApos, minimoProduto)) {
    await alertarEstoqueBaixo(
      [{ titulo: input.produtoTitulo, saldoApos, estoqueMinimo: minimoProduto }],
      `Após ${input.tipo === 'AJUSTE' ? 'ajuste' : 'saída'} manual (${input.motivo}).`
    );
  }
  return { movimentoId: movRef.id, saldoApos };
}

// Abate o estoque de UM pedido pago. Idempotente: a trava é o campo
// estoqueAbatido no pedido, checado E marcado dentro da MESMA
// transação que cria as movimentações — duas chamadas simultâneas
// não abatem duas vezes. Só chama quem já confirmou o pagamento.
export async function abaterEstoqueDoPedido(pedidoId: string, pedido: any): Promise<boolean> {
  const pedidoRef = db.collection('pedidos').doc(pedidoId);
  const itens = Array.isArray(pedido?.itens) ? pedido.itens : [];
  if (itens.length === 0) return false;
  const cruzamentos: ItemEstoqueBaixo[] = [];
  const executou = await db.runTransaction(async (tx) => {
    const snap = await tx.get(pedidoRef);
    const dados = snap.data() as any;
    cruzamentos.length = 0; // a transação pode repetir o callback
    if (!dados || dados.estoqueAbatido === true) return false;
    // ⚠️ CORREÇÃO (D2): transações do Firestore exigem TODAS as
    // leituras antes das escritas. 1) Leituras: saldo atual de
    // cada item do pedido.
    const leituras: { produtoId: string; titulo: string; quantidade: number; atual: number; estoqueMinimo: number }[] = [];
    for (const item of itens) {
      const produtoId = String(item.produtoId);
      const quantidade = Number(item.quantidade) || 0;
      if (!produtoId || quantidade <= 0) continue;
      const saldoSnap = await tx.get(db.collection('estoque').doc(produtoId));
      leituras.push({
        produtoId,
        titulo: String(item.titulo || 'Produto Ark Eucalipto'),
        quantidade,
        atual: saldoSnap.exists ? Number((saldoSnap.data() as any).estoqueAtual || 0) : 0,
        estoqueMinimo:
          saldoSnap.exists && typeof (saldoSnap.data() as any).estoqueMinimo === 'number'
            ? Number((saldoSnap.data() as any).estoqueMinimo)
            : 0,
      });
    }
    // 📦 C1: quem cruzou o mínimo/zerou neste abate (alerta fora
    // da transação, logo abaixo).
    for (const l of leituras) {
      const novo = l.atual - l.quantidade;
      if (cruzouLimite(l.atual, novo, l.estoqueMinimo)) {
        cruzamentos.push({ titulo: l.titulo, saldoApos: novo, estoqueMinimo: l.estoqueMinimo });
      }
    }
    // 2) Escritas: trava do pedido, saldos e movimentações.
    tx.update(pedidoRef, { estoqueAbatido: true, estoqueAbatidoEm: admin.firestore.FieldValue.serverTimestamp() });
    for (const l of leituras) {
      const novo = l.atual - l.quantidade;
      tx.set(
        db.collection('estoque').doc(l.produtoId),
        { estoqueAtual: novo, atualizadoEm: admin.firestore.FieldValue.serverTimestamp() },
        { merge: true }
      );
      tx.set(db.collection('movimentacoes_estoque').doc(), {
        produtoId: l.produtoId,
        produtoTitulo: l.titulo,
        tipo: 'SAIDA',
        quantidade: l.quantidade,
        delta: -l.quantidade,
        saldoApos: novo,
        motivo: 'Venda no site',
        origem: 'VENDA_SITE',
        pedidoId,
        pedidoNumero: String(pedido.numero || ''),
        data: admin.firestore.FieldValue.serverTimestamp(),
        criadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    return true;
  });
  // 📦 C1: alerta fora da transação e só se o abate executou de
  // verdade (chamada repetida/idempotente não realerta).
  if (executou && cruzamentos.length > 0) {
    await alertarEstoqueBaixo(cruzamentos, `Após a venda do pedido ${String(pedido.numero || '')}.`);
  }
  return executou;
}

// Devolve o estoque de um pedido pago que foi cancelado. Mesma
// trava transacional: só estorna uma vez. Zera a trava de abate
// (estoqueAbatido=false) para que, se o pedido voltar a ser pago,
// o abate aconteça de novo.
export async function estornarEstoqueDoPedido(pedidoId: string, pedido: any): Promise<boolean> {
  const pedidoRef = db.collection('pedidos').doc(pedidoId);
  const itens = Array.isArray(pedido?.itens) ? pedido.itens : [];
  if (itens.length === 0) return false;
  const executou = await db.runTransaction(async (tx) => {
    const snap = await tx.get(pedidoRef);
    const dados = snap.data() as any;
    if (!dados || dados.estoqueAbatido !== true || dados.estoqueEstornado === true) return false;
    // ⚠️ CORREÇÃO (D2): leituras antes das escritas (ver abater).
    const leituras: { produtoId: string; titulo: string; quantidade: number; atual: number }[] = [];
    for (const item of itens) {
      const produtoId = String(item.produtoId);
      const quantidade = Number(item.quantidade) || 0;
      if (!produtoId || quantidade <= 0) continue;
      const saldoSnap = await tx.get(db.collection('estoque').doc(produtoId));
      leituras.push({
        produtoId,
        titulo: String(item.titulo || 'Produto Ark Eucalipto'),
        quantidade,
        atual: saldoSnap.exists ? Number((saldoSnap.data() as any).estoqueAtual || 0) : 0,
      });
    }
    tx.update(pedidoRef, { estoqueAbatido: false, estoqueEstornado: true, estoqueEstornadoEm: admin.firestore.FieldValue.serverTimestamp() });
    for (const l of leituras) {
      const novo = l.atual + l.quantidade;
      tx.set(
        db.collection('estoque').doc(l.produtoId),
        { estoqueAtual: novo, atualizadoEm: admin.firestore.FieldValue.serverTimestamp() },
        { merge: true }
      );
      tx.set(db.collection('movimentacoes_estoque').doc(), {
        produtoId: l.produtoId,
        produtoTitulo: l.titulo,
        tipo: 'ENTRADA',
        quantidade: l.quantidade,
        delta: l.quantidade,
        saldoApos: novo,
        motivo: 'Estorno — pedido cancelado',
        origem: 'ESTORNO',
        pedidoId,
        pedidoNumero: String(pedido.numero || ''),
        data: admin.firestore.FieldValue.serverTimestamp(),
        criadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    return true;
  });
  return executou;
}
