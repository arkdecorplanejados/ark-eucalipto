import { Router, Request, Response, NextFunction } from 'express';
import { db } from '../lib/firebase.js';
// 💾 Backup completo (Varredura 18/12/2026 — B8 + C5).
// Só admin autenticado, somente leitura: nenhuma escrita,
// nenhuma chamada à Notaas. Ver o desenho no cabeçalho da
// rota abaixo.
import { autenticarAdmin, exigirDono } from '../middleware/auth.js';

// ============================================================
// GET /api/backup/completo — backup SEM teto escondido
// ------------------------------------------------------------
// Antes, o backup de Configurações usava as listas do painel,
// que têm teto: pedidos 100, clientes 1.000, orçamentos 500,
// notas 200. Passou do teto, o backup saía incompleto sem
// avisar. Esta rota lê as coleções INTEIRAS, em lotes
// paginados por id do documento (sem teto total), e devolve
// um JSON único, legível e restaurável:
//
//   { formato, versao, geradoEm, contagens,
//     pedidos, clientes, orcamentos, notasFiscais, xmls }
//
// - Cada registro vai com o `id` do documento e as datas do
//   Firestore convertidas para texto ISO (restaurar = gravar
//   de volta na coleção com o mesmo id; datas voltam como
//   texto, que o painel já lê — paraISO aceita string).
// - `tokenHash` do orçamento NÃO vai (hash não serve para
//   restaurar; o `token` vai, para o link público continuar
//   o mesmo após uma restauração). Por isso o arquivo é
//   SENSÍVEL: tem CPF/CNPJ, endereços e links públicos.
// - XMLs: para cada nota autorizada/cancelada, uma entrada
//   em `xmls` com nome de arquivo padrão (NFe-<chave>.xml).
//   Se o XML já está gravado no documento da nota, o
//   conteúdo vai embutido (`xml`, origemXml: 'banco'). Se
//   não está, vai `xml: null` + `linkXml` (quando houver) e
//   o painel completa buscando pela rota que já existe
//   (GET /api/notas-fiscais/:id/documento/xml) antes de
//   baixar o arquivo — nenhuma lógica nova de Notaas aqui.
//   O campo `xml` é removido de `notasFiscais` para não
//   duplicar o conteúdo no arquivo (fica `temXml`).
// - As listas do painel NÃO mudam: continuam com os tetos
//   de tela (100/1.000/500/200). O teto removido é o do
//   BACKUP, que era o escondido e perigoso.
// ============================================================

const TAMANHO_LOTE = 500;

// Firestore Timestamp -> ISO; recursivo em objetos/arrays.
function normalizar(valor: any): any {
  if (valor === null || valor === undefined) return valor ?? null;
  if (typeof valor.toDate === 'function') {
    try {
      return valor.toDate().toISOString();
    } catch {
      return null;
    }
  }
  if (Array.isArray(valor)) return valor.map(normalizar);
  if (typeof valor === 'object') {
    const saida: Record<string, any> = {};
    for (const [chave, v] of Object.entries(valor)) saida[chave] = normalizar(v);
    return saida;
  }
  return valor;
}

// Lê a coleção inteira em lotes, sem teto total. Ordena por
// id do documento só para paginar com startAfter de forma
// estável (orderBy de campo excluiria documento sem o campo).
async function lerColecaoInteira(nome: string): Promise<any[]> {
  const registros: any[] = [];
  let ultimo: any = null;
  for (;;) {
    let consulta: any = db
      .collection(nome)
      .orderBy('__name__')
      .limit(TAMANHO_LOTE);
    if (ultimo) consulta = consulta.startAfter(ultimo);
    const snap = await consulta.get();
    if (snap.empty) break;
    for (const doc of snap.docs) {
      registros.push({ id: doc.id, ...normalizar(doc.data()) });
    }
    if (snap.docs.length < TAMANHO_LOTE) break;
    ultimo = snap.docs[snap.docs.length - 1];
  }
  return registros;
}

const router = Router();
router.use(autenticarAdmin, exigirDono);

router.get('/completo', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [pedidos, clientes, orcamentosBrutos, notasBrutas] = await Promise.all([
      lerColecaoInteira('pedidos'),
      lerColecaoInteira('clientes'),
      lerColecaoInteira('orcamentos'),
      lerColecaoInteira('notas_fiscais'),
    ]);

    const orcamentos = orcamentosBrutos.map((o: any) => {
      const { tokenHash, ...resto } = o || {};
      return resto;
    });

    const xmls: any[] = [];
    const notasFiscais = notasBrutas.map((nota: any) => {
      const { xml, ...resto } = nota || {};
      const temXml = typeof xml === 'string' && xml.trim().length > 0;
      if (['autorizada', 'cancelada'].includes(nota?.status)) {
        xmls.push({
          notaId: nota.id,
          numero: nota.numero ?? null,
          serie: nota.serie ?? null,
          chaveAcesso: nota.chaveAcesso ?? null,
          status: nota.status,
          ambiente: nota.ambiente ?? null,
          nomeArquivo: `NFe-${nota.chaveAcesso || nota.numero || nota.id}.xml`,
          xml: temXml ? xml : null,
          linkXml: nota.linkXml ?? null,
          origemXml: temXml ? 'banco' : 'pendente',
        });
      }
      return { ...resto, temXml };
    });

    res.status(200).json({
      formato: 'ark-backup-completo',
      versao: 1,
      geradoEm: new Date().toISOString(),
      aviso:
        'Arquivo sensível: contém CPF/CNPJ, endereços e links públicos de orçamento. Guarde fora do painel, em local seguro.',
      contagens: {
        pedidos: pedidos.length,
        clientes: clientes.length,
        orcamentos: orcamentos.length,
        notasFiscais: notasFiscais.length,
        xmls: xmls.length,
        xmlsEmbutidos: xmls.filter((x) => x.xml).length,
        xmlsPendentes: xmls.filter((x) => !x.xml).length,
      },
      pedidos,
      clientes,
      orcamentos,
      notasFiscais,
      xmls,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
