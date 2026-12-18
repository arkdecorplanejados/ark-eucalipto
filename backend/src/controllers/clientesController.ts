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
// 👥 Módulo Comercial — Etapa 1 (cadastro de clientes)
import { cnpjValido, somenteDigitos, tipoPorDocumento } from '../lib/documento.js';
import { normalizarOrigemVenda } from '../lib/origem.js';
import { registrarAuditoria } from '../lib/auditoria.js';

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

// ============================================================
// 👥 CADASTRO DE CLIENTES (Módulo Comercial — Etapa 1)
// ------------------------------------------------------------
// Coleção `clientes` (documento = cliente cadastrado). Todas
// as rotas são somente admin (ver routes/clientes.ts): é dado
// pessoal (LGPD), nunca rota pública.
//
// Regras da casa:
//  - CPF/CNPJ validado por dígito verificador e ÚNICO: tentar
//    cadastrar documento que já existe devolve 409 apontando
//    o cliente existente (nunca duplica em silêncio);
//  - telefone repetido também avisa (409), mas o dono pode
//    confirmar e cadastrar mesmo assim (ex.: dois contatos da
//    mesma fazenda) com { confirmarTelefoneDuplicado: true };
//  - cliente nunca é excluído: inativar/reativar, preservando
//    histórico de pedidos/cotações/leads e a futura NF-e;
//  - toda criação/edição/inativação/vínculo entra na auditoria.
//
// Vínculos: pedido, cotação de frete e lead ganham o campo
// opcional `clienteId` pelo endpoint de vínculo abaixo — sem
// mudar os fluxos de criação existentes. A ficha do cadastro
// junta registros pelo clienteId OU pelo telefone normalizado,
// então histórico antigo (sem vínculo) continua aparecendo.
// ============================================================

const COLECAO_CLIENTES = 'clientes';

interface EnderecoCliente {
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  codigoIbge: string | null;
}

function textoOuNull(valor: unknown, limite: number): string | null {
  const texto = String(valor ?? '').replace(/\s+/g, ' ').trim();
  return texto ? texto.slice(0, limite) : null;
}

function normalizarEndereco(bruto: any): EnderecoCliente {
  const e = bruto && typeof bruto === 'object' ? bruto : {};
  const cep = somenteDigitos(e.cep);
  const ibge = somenteDigitos(e.codigoIbge);
  const uf = textoOuNull(e.uf, 2);
  return {
    cep: cep.length === 8 ? cep : null,
    logradouro: textoOuNull(e.logradouro, 160),
    numero: textoOuNull(e.numero, 20),
    complemento: textoOuNull(e.complemento, 80),
    bairro: textoOuNull(e.bairro, 80),
    cidade: textoOuNull(e.cidade, 80),
    uf: uf ? uf.toUpperCase() : null,
    codigoIbge: ibge.length === 7 ? ibge : null,
  };
}

// Valida e normaliza o corpo do cadastro. Devolve { dados } ou
// { erro } com mensagem pronta para mostrar no painel.
function validarCliente(corpo: any): { dados: any } | { erro: string } {
  const b = corpo && typeof corpo === 'object' ? corpo : {};
  const nome = textoOuNull(b.nome, 160);
  if (!nome) return { erro: 'Informe o nome (PF) ou a razão social (PJ) do cliente.' };

  const documento = somenteDigitos(b.documento);
  const tipo = tipoPorDocumento(documento);
  if (!tipo) {
    return { erro: 'CPF/CNPJ inválido. Confira os números digitados.' };
  }
  // Se o painel mandou o tipo, ele precisa bater com o documento.
  if (b.tipo && b.tipo !== tipo) {
    return { erro: tipo === 'PF' ? 'O documento informado é um CPF (pessoa física).' : 'O documento informado é um CNPJ (pessoa jurídica).' };
  }

  const telefone = normalizarTelefoneChave(b.telefone);
  if (b.telefone && !telefone) {
    return { erro: 'Telefone inválido. Informe DDD + número.' };
  }

  const email = textoOuNull(b.email, 160);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { erro: 'E-mail inválido. Confira o endereço digitado.' };
  }

  // Inscrição estadual: número/texto ou a palavra ISENTO (PJ).
  // PF não tem IE — grava null para não confundir a futura NF-e.
  let inscricaoEstadual: string | null = null;
  if (tipo === 'PJ') {
    const ie = textoOuNull(b.inscricaoEstadual, 20);
    inscricaoEstadual = ie ? (ie.toUpperCase() === 'ISENTO' ? 'ISENTO' : ie.replace(/[^\dA-Za-z]/g, '')) : null;
  }

  return {
    dados: {
      tipo,
      nome,
      nomeFantasia: tipo === 'PJ' ? textoOuNull(b.nomeFantasia, 160) : null,
      documento,
      inscricaoEstadual,
      email: email ? email.toLowerCase() : null,
      telefone,
      endereco: normalizarEndereco(b.endereco),
      origemVenda: normalizarOrigemVenda(b.origemVenda),
      observacoes: textoOuNull(b.observacoes, 500),
    },
  };
}

function clientePublico(doc: any) {
  const d = doc.data ? doc.data() : doc;
  return {
    id: doc.id,
    tipo: d.tipo || null,
    nome: d.nome || null,
    nomeFantasia: d.nomeFantasia || null,
    documento: d.documento || null,
    inscricaoEstadual: d.inscricaoEstadual || null,
    email: d.email || null,
    telefone: d.telefone || null,
    endereco: d.endereco || normalizarEndereco(null),
    origemVenda: d.origemVenda || null,
    observacoes: d.observacoes || null,
    ativo: d.ativo !== false,
    criadoEm: paraISO(d.criadoEm),
    atualizadoEm: paraISO(d.atualizadoEm),
  };
}

// Procura cliente pelo documento (único) e, se houver telefone,
// pelo telefone normalizado. `ignorarId` exclui o próprio
// cliente na edição.
async function buscarDuplicados(documento: string, telefone: string | null, ignorarId?: string) {
  const porDocumento = await db
    .collection(COLECAO_CLIENTES)
    .where('documento', '==', documento)
    .limit(5)
    .get();
  const docExistente = porDocumento.docs.find((d: any) => d.id !== ignorarId) || null;

  let telExistente: any = null;
  if (telefone) {
    const porTelefone = await db
      .collection(COLECAO_CLIENTES)
      .where('telefone', '==', telefone)
      .limit(5)
      .get();
    telExistente =
      porTelefone.docs.find((d: any) => d.id !== ignorarId && d.id !== docExistente?.id) || null;
  }
  return { docExistente, telExistente };
}

function respostaDuplicado(res: Response, codigo: string, mensagem: string, existente: any) {
  res.status(409).json({
    error: mensagem,
    codigo,
    clienteExistente: existente
      ? { id: existente.id, nome: existente.data().nome || null, ativo: existente.data().ativo !== false }
      : null,
  });
}

// GET /api/clientes?busca=&ativos=1 — lista com busca por
// nome, documento ou telefone. Volume do pátio é pequeno:
// lê a coleção (limite 1000) e filtra em memória, sem exigir
// índice composto no Firestore.
export async function listarClientes(req: Request, res: Response, next: NextFunction) {
  try {
    const busca = String(req.query.busca || '').trim().toLowerCase();
    const buscaDigitos = somenteDigitos(busca);
    const somenteAtivos = String(req.query.ativos || '') === '1';

    const snap = await db.collection(COLECAO_CLIENTES).limit(1000).get();
    let clientes = snap.docs.map(clientePublico);
    if (somenteAtivos) clientes = clientes.filter((c: any) => c.ativo);
    if (busca) {
      clientes = clientes.filter((c: any) => {
        const nome = `${c.nome || ''} ${c.nomeFantasia || ''}`.toLowerCase();
        if (nome.includes(busca)) return true;
        if (buscaDigitos.length >= 3) {
          if ((c.documento || '').includes(buscaDigitos)) return true;
          if ((c.telefone || '').includes(buscaDigitos)) return true;
        }
        return (c.email || '').toLowerCase().includes(busca);
      });
    }
    clientes.sort((a: any, b: any) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));
    res.status(200).json(clientes);
  } catch (error) {
    next(error);
  }
}

// POST /api/clientes — cria o cadastro.
export async function criarCliente(req: Request, res: Response, next: NextFunction) {
  try {
    const resultado = validarCliente(req.body);
    if ('erro' in resultado) {
      res.status(400).json({ error: resultado.erro });
      return;
    }
    const dados = resultado.dados;

    const { docExistente, telExistente } = await buscarDuplicados(dados.documento, dados.telefone);
    if (docExistente) {
      respostaDuplicado(
        res,
        'DOCUMENTO_DUPLICADO',
        'Já existe um cliente cadastrado com este CPF/CNPJ.',
        docExistente
      );
      return;
    }
    if (telExistente && req.body?.confirmarTelefoneDuplicado !== true) {
      respostaDuplicado(
        res,
        'TELEFONE_DUPLICADO',
        'Já existe um cliente cadastrado com este telefone.',
        telExistente
      );
      return;
    }

    const agora = new Date().toISOString();
    const ref = await db.collection(COLECAO_CLIENTES).add({
      ...dados,
      ativo: true,
      criadoEm: agora,
      atualizadoEm: agora,
    });

    await registrarAuditoria(
      'CRIACAO_CLIENTE',
      `Cliente cadastrado: ${dados.nome}`,
      `${dados.tipo} · documento ${dados.documento}`,
      req.usuario
    );

    const criado = await ref.get();
    res.status(201).json(clientePublico(criado));
  } catch (error) {
    next(error);
  }
}

// GET /api/clientes/cadastro/:id
export async function obterCliente(req: Request, res: Response, next: NextFunction) {
  try {
    const doc = await db.collection(COLECAO_CLIENTES).doc(String(req.params.id)).get();
    if (!doc.exists) {
      res.status(404).json({ error: 'Cliente não encontrado.' });
      return;
    }
    res.status(200).json(clientePublico(doc));
  } catch (error) {
    next(error);
  }
}

// PUT /api/clientes/cadastro/:id — edição completa do cadastro.
export async function atualizarCliente(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const ref = db.collection(COLECAO_CLIENTES).doc(id);
    const atual = await ref.get();
    if (!atual.exists) {
      res.status(404).json({ error: 'Cliente não encontrado.' });
      return;
    }

    const resultado = validarCliente(req.body);
    if ('erro' in resultado) {
      res.status(400).json({ error: resultado.erro });
      return;
    }
    const dados = resultado.dados;

    const { docExistente, telExistente } = await buscarDuplicados(dados.documento, dados.telefone, id);
    if (docExistente) {
      respostaDuplicado(
        res,
        'DOCUMENTO_DUPLICADO',
        'Já existe outro cliente cadastrado com este CPF/CNPJ.',
        docExistente
      );
      return;
    }
    if (telExistente && req.body?.confirmarTelefoneDuplicado !== true) {
      respostaDuplicado(
        res,
        'TELEFONE_DUPLICADO',
        'Já existe outro cliente cadastrado com este telefone.',
        telExistente
      );
      return;
    }

    await ref.update({ ...dados, atualizadoEm: new Date().toISOString() });
    await registrarAuditoria(
      'EDICAO_CLIENTE',
      `Cliente editado: ${dados.nome}`,
      `${dados.tipo} · documento ${dados.documento}`,
      req.usuario
    );

    const atualizado = await ref.get();
    res.status(200).json(clientePublico(atualizado));
  } catch (error) {
    next(error);
  }
}

// PATCH /api/clientes/cadastro/:id/status { ativo: boolean }
// Inativar é o "excluir" do cadastro: o histórico fica.
export async function alterarStatusCliente(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const ativo = req.body?.ativo;
    if (typeof ativo !== 'boolean') {
      res.status(400).json({ error: 'Informe se o cliente fica ativo ou inativo.' });
      return;
    }
    const ref = db.collection(COLECAO_CLIENTES).doc(id);
    const atual = await ref.get();
    if (!atual.exists) {
      res.status(404).json({ error: 'Cliente não encontrado.' });
      return;
    }
    await ref.update({ ativo, atualizadoEm: new Date().toISOString() });
    await registrarAuditoria(
      ativo ? 'REATIVACAO_CLIENTE' : 'INATIVACAO_CLIENTE',
      ativo
        ? `Cliente reativado: ${atual.data()?.nome || id}`
        : `Cliente inativado: ${atual.data()?.nome || id}`,
      null,
      req.usuario
    );
    const atualizado = await ref.get();
    res.status(200).json(clientePublico(atualizado));
  } catch (error) {
    next(error);
  }
}

// POST /api/clientes/cadastro/:id/vincular { tipo, registroId }
// Grava clienteId no pedido/cotação/lead indicado. Não altera
// nenhum outro campo do registro.
export async function vincularCliente(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const tipo = String(req.body?.tipo || '');
    const registroId = String(req.body?.registroId || '').trim();
    const colecoes: Record<string, string> = {
      pedido: 'pedidos',
      cotacao: 'cotacoes_frete',
      lead: 'leads',
    };
    if (!colecoes[tipo] || !registroId) {
      res.status(400).json({ error: 'Informe o tipo (pedido, cotacao ou lead) e o registro.' });
      return;
    }

    const cliente = await db.collection(COLECAO_CLIENTES).doc(id).get();
    if (!cliente.exists) {
      res.status(404).json({ error: 'Cliente não encontrado.' });
      return;
    }
    const registroRef = db.collection(colecoes[tipo]).doc(registroId);
    const registro = await registroRef.get();
    if (!registro.exists) {
      res.status(404).json({ error: 'Registro não encontrado.' });
      return;
    }

    await registroRef.update({ clienteId: id });
    await registrarAuditoria(
      'VINCULO_CLIENTE',
      `Vínculo de cliente: ${cliente.data()?.nome || id}`,
      `${tipo} ${registroId}`,
      req.usuario
    );
    res.status(200).json({ ok: true, clienteId: id, tipo, registroId });
  } catch (error) {
    next(error);
  }
}

// GET /api/clientes/cadastro/:id/ficha — cadastro + histórico
// (pedidos, cotações e leads pelo clienteId ou pelo telefone).
export async function getFichaClienteCadastro(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const doc = await db.collection(COLECAO_CLIENTES).doc(id).get();
    if (!doc.exists) {
      res.status(404).json({ error: 'Cliente não encontrado.' });
      return;
    }
    const cliente = clientePublico(doc);
    const telefone = cliente.telefone;

    const [pedidosSnap, cotacoesSnap, leadsSnap, orcamentosSnap] = await Promise.all([
      db.collection('pedidos').orderBy('criadoEm', 'desc').limit(1000).get(),
      db.collection('cotacoes_frete').orderBy('criadoEm', 'desc').limit(1000).get(),
      db.collection('leads').orderBy('createdAt', 'desc').limit(1000).get(),
      // 🧾 Etapa 2: orçamentos do cliente (coleção nova; vazia
      // até o primeiro orçamento — a consulta não quebra).
      db.collection('orcamentos').orderBy('criadoEm', 'desc').limit(1000).get(),
    ]);

    const doCliente = (registro: any, telefoneRegistro: unknown) =>
      registro.clienteId === id ||
      (telefone !== null && normalizarTelefoneChave(telefoneRegistro) === telefone);

    const pedidos = pedidosSnap.docs
      .map((d: any) => ({ id: d.id, ...(d.data() as any) }))
      .filter((p: any) => doCliente(p, p.comprador?.telefone))
      .map((p: any) => ({
        id: p.id,
        numero: p.numero || null,
        status: p.status || null,
        totalCentavos: Number(p.totalCentavos) || 0,
        vinculado: p.clienteId === id,
        criadoEm: paraISO(p.criadoEm),
        pagoEm: paraISO(p.pagoEm),
      }));

    const cotacoes = cotacoesSnap.docs
      .map((d: any) => ({ id: d.id, ...(d.data() as any) }))
      .filter((c: any) => doCliente(c, c.clienteTelefone))
      .map((c: any) => ({
        codigo: c.codigo || c.id,
        status: statusCalculadoCotacao(c),
        valorCentavos: Number(c.valorCentavos) || 0,
        destino: [c.destino?.cidade, c.destino?.uf].filter(Boolean).join('/') || null,
        vinculado: c.clienteId === id,
        criadoEm: paraISO(c.criadoEm),
        expiraEm: paraISO(c.expiraEm),
      }));

    const leads = leadsSnap.docs
      .map((d: any) => ({ id: d.id, ...(d.data() as any) }))
      .filter((l: any) => doCliente(l, l.phone || l.telefone))
      .map((l: any) => ({
        id: l.id,
        nome: textoCurto(l.contactName || l.companyName, 120),
        status: l.status || null,
        localidade: textoCurto(l.location, 120),
        vinculado: l.clienteId === id,
        criadoEm: paraISO(l.createdAt),
      }));

    const orcamentos = orcamentosSnap.docs
      .map((d: any) => ({ id: d.id, ...(d.data() as any) }))
      .filter((o: any) => doCliente(o, o.cliente?.telefone))
      .map((o: any) => ({
        id: o.id,
        numero: o.numero || null,
        status: o.status || null,
        totalCentavos: Number(o.totalCentavos) || 0,
        vinculado: o.clienteId === id,
        criadoEm: paraISO(o.criadoEm),
        validoAte: paraISO(o.validoAte),
      }));

    const pedidosPagos = pedidos.filter((p: any) => STATUS_PAGO.includes(p.status));
    const ultimaCompraMs = pedidosPagos.reduce(
      (maior: number, p: any) => Math.max(maior, paraMillis(p.pagoEm) || paraMillis(p.criadoEm)),
      0
    );

    res.status(200).json({
      cliente,
      resumo: {
        totalCompradoCentavos: pedidosPagos.reduce((s: number, p: any) => s + p.totalCentavos, 0),
        pedidosPagos: pedidosPagos.length,
        pedidos: pedidos.length,
        cotacoes: cotacoes.length,
        leads: leads.length,
        ultimaCompraEm: ultimaCompraMs ? new Date(ultimaCompraMs).toISOString() : null,
      },
      pedidos,
      cotacoes,
      leads,
      orcamentos,
      // Notas fiscais chegam na Etapa 4 do módulo.
      notasFiscais: [],
    });
  } catch (error) {
    next(error);
  }
}

// ============================================================
// 🏢 Consulta de empresa pelo CNPJ (18/12/2026)
// ============================================================
// GET /api/clientes/consulta-cnpj/:cnpj  (somente admin)
//
// Busca os dados cadastrais públicos da empresa na BrasilAPI
// (fonte gratuita, dados da Receita Federal) para pré-preencher
// o cadastro de cliente PJ. A consulta passa pelo servidor para
// tratar erro/limite num lugar só e não depender do navegador
// do painel. Nada é gravado: quem salva é o cadastro, depois
// que o dono confere os campos preenchidos.
//
// A inscrição estadual NÃO vem dessa fonte: continua manual.
// Resposta enxuta, só os campos do formulário + situação
// cadastral (ATIVA/BAIXADA...) para o painel avisar o dono.

// Cabeçalhos identificados: do servidor (Render) a BrasilAPI
// recusava a chamada sem User-Agent (erro HTTP), embora do
// navegador respondesse normal. Identificar o serviço e pedir
// JSON resolve a recusa e é boa prática com API pública.
const CABECALHOS_CONSULTA_CNPJ = {
  'User-Agent': 'ArkEucalipto-Painel/1.0 (+https://www.arkeucalipto.com.br)',
  Accept: 'application/json',
};

type EmpresaConsultada = {
  razaoSocial: string | null;
  nomeFantasia: string | null;
  email: string | null;
  telefone: string | null;
  situacaoCadastral: string | null;
  endereco: {
    cep: string | null;
    logradouro: string | null;
    numero: string | null;
    complemento: string | null;
    bairro: string | null;
    cidade: string | null;
    uf: string | null;
    codigoIbge: string | null;
  };
};

function telefoneValido(bruto: unknown): string | null {
  const digitos = somenteDigitos(bruto);
  return digitos.length === 10 || digitos.length === 11 ? digitos : null;
}

function cepValido(bruto: unknown): string | null {
  const digitos = somenteDigitos(bruto);
  return digitos.length === 8 ? digitos : null;
}

// BrasilAPI: campos no padrão da Receita (razao_social etc.).
function mapearBrasilApi(dados: any): EmpresaConsultada {
  const logradouro = [textoCurto(dados.descricao_tipo_de_logradouro, 40), textoCurto(dados.logradouro, 160)]
    .filter(Boolean)
    .join(' ');
  return {
    razaoSocial: textoCurto(dados.razao_social, 160),
    nomeFantasia: textoCurto(dados.nome_fantasia, 160),
    email: textoCurto(dados.email, 160),
    telefone: telefoneValido(dados.ddd_telefone_1 || dados.ddd_telefone_2 || ''),
    situacaoCadastral: textoCurto(dados.descricao_situacao_cadastral, 40),
    endereco: {
      cep: cepValido(dados.cep),
      logradouro: logradouro || null,
      numero: textoCurto(dados.numero, 20),
      complemento: textoCurto(dados.complemento, 120),
      bairro: textoCurto(dados.bairro, 120),
      cidade: textoCurto(dados.municipio, 120),
      uf: textoCurto(dados.uf, 2),
      codigoIbge:
        somenteDigitos(dados.codigo_municipio_ibge).length === 7
          ? somenteDigitos(dados.codigo_municipio_ibge)
          : null,
    },
  };
}

// ReceitaWS (fonte reserva): nomes diferentes (nome, fantasia,
// situacao, telefone formatado, CEP com máscara) e sem código
// IBGE — normaliza para o mesmo formato que a tela já espera.
function mapearReceitaWs(dados: any): EmpresaConsultada {
  return {
    razaoSocial: textoCurto(dados.nome, 160),
    nomeFantasia: textoCurto(dados.fantasia, 160),
    email: textoCurto(dados.email, 160),
    telefone: telefoneValido(dados.telefone),
    situacaoCadastral: textoCurto(dados.situacao, 40),
    endereco: {
      cep: cepValido(dados.cep),
      logradouro: textoCurto(dados.logradouro, 200),
      numero: textoCurto(dados.numero, 20),
      complemento: textoCurto(dados.complemento, 120),
      bairro: textoCurto(dados.bairro, 120),
      cidade: textoCurto(dados.municipio, 120),
      uf: textoCurto(dados.uf, 2),
      codigoIbge: null,
    },
  };
}

// Uma tentativa numa fonte. Devolve o status HTTP (0 = nem
// respondeu: rede/timeout) e o JSON, se houver. Loga só a fonte
// e o status — nunca o CNPJ nem dados da empresa.
async function tentarFonteCnpj(
  fonte: string,
  url: string,
): Promise<{ status: number; dados: any | null }> {
  try {
    const resposta = await fetch(url, {
      headers: CABECALHOS_CONSULTA_CNPJ,
      signal: AbortSignal.timeout(10000),
    });
    console.warn(`[consulta-cnpj] ${fonte} respondeu HTTP ${resposta.status}`);
    const dados: any = await resposta.json().catch(() => null);
    return { status: resposta.status, dados: dados && typeof dados === 'object' ? dados : null };
  } catch {
    console.warn(`[consulta-cnpj] ${fonte} não respondeu (rede/timeout)`);
    return { status: 0, dados: null };
  }
}

export async function consultarCnpjEmpresa(req: Request, res: Response) {
  const cnpj = somenteDigitos(req.params.cnpj);
  if (!cnpjValido(cnpj)) {
    res.status(400).json({ error: 'CNPJ inválido. Confira os números digitados.' });
    return;
  }

  // Fonte principal: BrasilAPI. Se ela falhar (erro HTTP, limite
  // ou timeout), tenta a reserva gratuita ReceitaWS antes de
  // desistir — o cadastro manual continua sendo o último caminho.
  const principal = await tentarFonteCnpj(
    'BrasilAPI',
    `https://brasilapi.com.br/api/cnpj/v1/${cnpj}`,
  );
  if (principal.status >= 200 && principal.status < 300 && principal.dados) {
    res.status(200).json({ cnpj, ...mapearBrasilApi(principal.dados) });
    return;
  }

  const reserva = await tentarFonteCnpj(
    'ReceitaWS',
    `https://receitaws.com.br/v1/cnpj/${cnpj}`,
  );
  // ReceitaWS sinaliza erro no corpo (status: "ERROR"), mesmo com
  // HTTP 200 — só aceita resposta marcada como OK.
  if (
    reserva.status >= 200 &&
    reserva.status < 300 &&
    reserva.dados &&
    reserva.dados.status === 'OK'
  ) {
    res.status(200).json({ cnpj, ...mapearReceitaWs(reserva.dados) });
    return;
  }

  // Nenhuma fonte respondeu com a empresa: traduz o motivo mais
  // provável a partir dos status recebidos.
  const naoEncontrado =
    principal.status === 404 ||
    reserva.status === 404 ||
    (reserva.dados && reserva.dados.status === 'ERROR');
  if (naoEncontrado && principal.status !== 429 && reserva.status !== 429) {
    res.status(404).json({
      error: 'CNPJ não encontrado na Receita Federal. Confira o número ou preencha os dados na mão.',
    });
    return;
  }
  if (principal.status === 429 || reserva.status === 429) {
    res.status(429).json({
      error: 'Muitas consultas seguidas ao serviço de CNPJ. Aguarde um pouco ou preencha os dados na mão.',
    });
    return;
  }
  res.status(502).json({
    error: 'Não foi possível consultar o CNPJ agora. Preencha os dados na mão ou tente de novo em instantes.',
  });
}
