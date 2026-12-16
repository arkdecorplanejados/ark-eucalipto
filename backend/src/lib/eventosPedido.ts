// ============================================================
// 🕐 Linha do tempo do pedido (Pacote Admin 8 — B4)
// ============================================================
// Eventos gravados a partir de agora no campo `eventos` do
// documento do pedido (array): criado, pagamento confirmado,
// mudança de status, e-mail de confirmação enviado e estoque
// abatido/estornado. Pedidos antigos não têm o campo — o
// painel monta o que der a partir de criadoEm/pagoEm/
// emailConfirmacaoEnviadoEm/estoqueAbatidoEm, sem inventar
// histórico.
//
// Registrar evento NUNCA quebra o fluxo principal (pagamento,
// status, e-mail, estoque): qualquer falha aqui só vai para o
// log. A data vai como string ISO porque o Firestore não aceita
// serverTimestamp dentro de array.

import admin from 'firebase-admin';
import { db } from './firebase.js';

export type TipoEventoPedido =
  | 'CRIADO'
  | 'PAGAMENTO_CONFIRMADO'
  | 'STATUS'
  | 'EMAIL_ENVIADO'
  | 'ESTOQUE_ABATIDO'
  | 'ESTOQUE_ESTORNADO';

export interface EventoPedido {
  tipo: TipoEventoPedido;
  descricao: string;
  detalhe: string | null;
  em: string; // ISO
}

export function montarEventoPedido(
  tipo: TipoEventoPedido,
  descricao: string,
  detalhe?: string | null
): EventoPedido {
  return {
    tipo,
    descricao: String(descricao).slice(0, 160),
    detalhe: detalhe ? String(detalhe).slice(0, 200) : null,
    em: new Date().toISOString(),
  };
}

// Acrescenta um evento ao pedido (arrayUnion). Não lança exceção.
export async function registrarEventoPedido(
  pedidoId: string,
  tipo: TipoEventoPedido,
  descricao: string,
  detalhe?: string | null
): Promise<void> {
  try {
    await db
      .collection('pedidos')
      .doc(pedidoId)
      .update({
        eventos: admin.firestore.FieldValue.arrayUnion(
          montarEventoPedido(tipo, descricao, detalhe)
        ),
      });
  } catch (e) {
    console.error(`⚠️ Falha ao registrar evento ${tipo} do pedido ${pedidoId}:`, e);
  }
}
