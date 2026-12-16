// ============================================================
// 👤 Ficha do cliente (Pacote Admin 6 — E1)
// ============================================================
// GET /api/clientes/:telefone  (somente admin, ver routes/clientes.ts)
//
// Junta, pelo telefone normalizado (com ou sem o 55, como no
// acompanhar pedido), tudo que a Ark já tem daquele cliente:
// leads/simulações, cotações de frete e pedidos — com total
// comprado (só pedidos pagos) e última compra.
//
// Somente leitura e resposta enxuta: nada de CPF, endereço
// completo ou dados de pagamento. Nunca expor em rota pública:
// é dado pessoal de cliente (LGPD), só o painel logado vê.

import { Request, Response, NextFunction } from 'express';
import { db } from '../lib/firebase.js';
import { STATUS_PAGO } from '../lib/estoque.js';
import { statusCalculadoCotacao } from '../lib/frete.js';

// Telefone como chave: só dígitos, sem o DDI 55 quando presente.
// "(77) 99806-0448", "77998060448" e "5577998060448" viram a
// mesma chave. Devolve null para número curto demais.
export function normalizarTelefoneChave(valor: unknown): string | null {
  const digitos = String(valor || '').replace(/\D/g, '');
  const nacional =
    (digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')
      ? digitos.slice(2)
      : digitos;
  return nacional.length === 10 || nacional.length === 11 ? nacional : null;
}

function paraISO(valor: any): string | null {
  if (!valor) return null;
  if (typeof valor.toDate === 'function') return valor.toDate().toISOString();
  const d = new Date(valor);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

function paraMillis(valor: any): number {
  const iso = paraISO(valor);
  return iso ? new Date(iso).getTime() : 0;
}

function textoCurto(valor: unknown, limite: number): string | null {
  const texto = String(valor || '').replace(/\s+/g, ' ').trim();
  return texto ? texto.slice(0, limite) : null;
}

export async function getFichaCliente(req: Request, res: Response, next: NextFunction) {
  try {
    const telefone = normalizarTelefoneChave(req.params.telefone);
    if (!telefone) {
      res.status(400).json({ error: 'Informe um telefone válido com DDD.' });
      return;
    }

    // Volume atual é pequeno; varrer as coleções recentes e
    // filtrar pela chave normalizada cobre os formatos antigos
    // gravados com/sem 55 e com máscara, sem exigir migração.
    const [pedidosSnap, cotacoesSnap, leadsSnap] = await Promise.all([
      db.collection('pedidos').orderBy('criadoEm', 'desc').limit(1000).get(),
      db.collection('cotacoes_frete').orderBy('criadoEm', 'desc').limit(1000).get(),
      db.collection('leads').orderBy('createdAt', 'desc').limit(1000).get(),
    ]);

    const pedidosBrutos = pedidosSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as any) }))
      .filter((p) => normalizarTelefoneChave(p.comprador?.telefone) === telefone);
    const pedidos = pedidosBrutos
      .map((p) => ({
        id: p.id,
        numero: p.numero || null,
        status: p.status || null,
        totalCentavos: Number(p.totalCentavos) || 0,
        entrega: p.entrega || null,
        itens: Array.isArray(p.itens)
          ? p.itens.map((i: any) => ({
              nome: textoCurto(i?.nome, 120),
              quantidade: Number(i?.quantidade) || 0,
            }))
          : [],
        criadoEm: paraISO(p.criadoEm),
        pagoEm: paraISO(p.pagoEm),
      }));

    const cotacoes = cotacoesSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as any) }))
      .filter((c) => normalizarTelefoneChave(c.clienteTelefone) === telefone)
      .map((c) => ({
        codigo: c.codigo || c.id,
        status: statusCalculadoCotacao(c),
        valorCentavos: Number(c.valorCentavos) || 0,
        destino: [c.destino?.cidade, c.destino?.uf].filter(Boolean).join('/') || null,
        itensResumo: textoCurto(c.itensResumo, 300),
        criadoEm: paraISO(c.criadoEm),
        expiraEm: paraISO(c.expiraEm),
      }));

    const leads = leadsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as any) }))
      .filter((l) => normalizarTelefoneChave(l.phone || l.telefone) === telefone)
      .map((l) => ({
        id: l.id,
        nome: textoCurto(l.contactName || l.companyName, 120),
        segmento: textoCurto(l.segment, 60),
        status: l.status || null,
        localidade: textoCurto(l.location, 120),
        email: textoCurto(l.email, 160),
        simulacao: textoCurto(l.aiJustification, 500),
        criadoEm: paraISO(l.createdAt),
      }));

    const pedidosPagos = pedidos.filter((p) => STATUS_PAGO.includes(p.status));
    const totalCompradoCentavos = pedidosPagos.reduce((s, p) => s + p.totalCentavos, 0);
    const ultimaCompraMs = pedidosPagos.reduce(
      (maior, p) => Math.max(maior, paraMillis(p.pagoEm) || paraMillis(p.criadoEm)),
      0
    );

    // Nome/e-mail mais recentes que existirem, para o cabeçalho.
    const nome =
      textoCurto(pedidosBrutos[0]?.comprador?.nome, 120) ||
      leads.find((l) => l.nome)?.nome ||
      null;
    const email =
      textoCurto(pedidosBrutos[0]?.comprador?.email, 160) ||
      leads.find((l) => l.email)?.email ||
      null;

    res.status(200).json({
      telefone,
      nome,
      email,
      resumo: {
        totalCompradoCentavos,
        pedidosPagos: pedidosPagos.length,
        pedidos: pedidos.length,
        cotacoes: cotacoes.length,
        leads: leads.length,
        ultimaCompraEm: ultimaCompraMs ? new Date(ultimaCompraMs).toISOString() : null,
      },
      pedidos,
      cotacoes,
      leads,
    });
  } catch (error) {
    next(error);
  }
}
