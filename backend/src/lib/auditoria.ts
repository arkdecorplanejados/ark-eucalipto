// ============================================================
// 🛡️ Auditoria mínima do painel (Pacote Admin 11 — J2)
// ============================================================
// Registra quem mudou o quê e quando, começando por preço de
// produto e status de pedido. Coleção `auditoria_admin`,
// somente leitura pelo painel (Configurações). Registrar
// NUNCA quebra a operação principal: falha aqui só vai para
// o log, mesmo padrão da linha do tempo do pedido (B4).

import { db } from './firebase.js';

export type TipoAuditoria =
  | 'PRECO_PRODUTO'
  | 'STATUS_PEDIDO'
  | 'EXCLUSAO_LEAD'
    | 'EXCLUSAO_NEWSLETTER'
  | 'ENVIO_CAMPANHA_EMAIL'
  | 'EXCLUSAO_CONTATO_EMAIL'
  // 👥 Módulo Comercial — Etapa 1 (cadastro de clientes)
  | 'CRIACAO_CLIENTE'
  | 'EDICAO_CLIENTE'
  | 'INATIVACAO_CLIENTE'
  | 'REATIVACAO_CLIENTE'
  | 'VINCULO_CLIENTE'
  // 🧾 Módulo Comercial — Etapa 2 (orçamentos)
  | 'CRIACAO_ORCAMENTO'
  | 'EDICAO_ORCAMENTO'
  | 'STATUS_ORCAMENTO'
  | 'ENVIO_ORCAMENTO_EMAIL'
  | 'CONVERSAO_ORCAMENTO'
  // 🧾 Módulo Comercial — Etapa 3 (preparação fiscal NF-e)
  | 'EDICAO_CONFIG_FISCAL'
  | 'EDICAO_FISCAL_PRODUTO'
  // 🧾 Módulo Comercial — Etapa 4 (emissão NF-e via Notaas)
  | 'TESTE_NFE'
  | 'EMISSAO_NFE'
  | 'CANCELAMENTO_NFE'
  | 'CARTA_CORRECAO_NFE'
  | 'ENVIO_NFE_CLIENTE'
  // 🧾 Módulo Comercial — Etapa 5 (ações da nota no painel)
  | 'EDICAO_NFE'
  | 'EXCLUSAO_NFE'
  // 🧾 Módulo Comercial — Etapa 12 (cadastrar NF-e direto)
  | 'CRIACAO_NFE'
  // 📄 Páginas Guias + B2B editáveis no painel (19/12/2026)
  | 'PAGINA_EDITADA'
  | 'PAGINA_RESTAURADA'
  // 👥 Administradores (19/12/2026) — senha nunca entra aqui
  | 'BOOTSTRAP_DONO'
  | 'CRIACAO_ADMIN'
  | 'CONVITE_ADMIN_ENVIADO'
  | 'FALHA_CONVITE_ADMIN'
  | 'REENVIO_CONVITE_ADMIN'
  | 'REDEFINICAO_SENHA_ADMIN'
  | 'EDICAO_ADMIN'
  | 'DESATIVACAO_ADMIN'
  | 'REATIVACAO_ADMIN'
  | 'REMOCAO_ADMIN'
  | 'EDICAO_MEUS_DADOS_ADMIN'
  | 'TROCA_EMAIL_DONO'
  | 'TROCA_SENHA_DONO';

export interface EventoAuditoria {
  tipo: TipoAuditoria;
  descricao: string;
  detalhe: string | null;
  usuarioEmail: string | null;
  usuarioUid: string | null;
  em: string; // ISO
}

export async function registrarAuditoria(
  tipo: TipoAuditoria,
  descricao: string,
  detalhe: string | null,
  usuario?: { uid?: string; email?: string } | null
): Promise<void> {
  try {
    const evento: EventoAuditoria = {
      tipo,
      descricao: String(descricao).slice(0, 200),
      detalhe: detalhe ? String(detalhe).slice(0, 300) : null,
      usuarioEmail: usuario?.email || null,
      usuarioUid: usuario?.uid || null,
      em: new Date().toISOString(),
    };
    await db.collection('auditoria_admin').add(evento);
  } catch (e) {
    console.error(`⚠️ Falha ao registrar auditoria ${tipo}:`, e);
  }
}

// Compara a vitrine antiga com a nova e devolve as mudanças de
// preço (normal e promocional) por produto. Preço é texto no
// catálogo ("7,00"); compara o texto normalizado, sem inventar
// número. Produto novo/removido não entra aqui — só preço de
// quem já existia.
export function mudancasDePreco(
  antigos: any[],
  novos: any[]
): { titulo: string; campo: string; antes: string; depois: string }[] {
  const norm = (v: any) => String(v ?? '').trim().replace(/\s+/g, ' ');
  const porId = new Map<string, any>();
  for (const p of Array.isArray(antigos) ? antigos : []) {
    if (p?.id) porId.set(String(p.id), p);
  }
  const mudancas: { titulo: string; campo: string; antes: string; depois: string }[] = [];
  for (const p of Array.isArray(novos) ? novos : []) {
    const antigo = p?.id ? porId.get(String(p.id)) : null;
    if (!antigo) continue;
    const titulo = norm(p.titulo) || norm(antigo.titulo) || String(p.id);
    if (norm(antigo.preco) !== norm(p.preco)) {
      mudancas.push({ titulo, campo: 'preço', antes: norm(antigo.preco) || '(vazio)', depois: norm(p.preco) || '(vazio)' });
    }
    if (norm(antigo.precoPromocional) !== norm(p.precoPromocional)) {
      mudancas.push({
        titulo,
        campo: 'preço promocional',
        antes: norm(antigo.precoPromocional) || '(sem promoção)',
        depois: norm(p.precoPromocional) || '(sem promoção)',
      });
    }
  }
  return mudancas;
}
