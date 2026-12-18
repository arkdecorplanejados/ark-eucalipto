// ============================================================
// 🧾 FISCAL (NF-e) — preparação (Módulo Comercial, Etapa 3)
// ------------------------------------------------------------
// Só cadastro e configuração: NENHUMA nota é emitida aqui
// (emissão é a Etapa 4, com API fiscal contratada).
//
//  GET /api/fiscal                  → empresa + produtos
//  PUT /api/fiscal/empresa          → salva dados da empresa
//  PUT /api/fiscal/produtos/:id     → salva fiscal do produto
//
// Tudo somente admin. Os padrões vêm do SG (lib/fiscal.ts) e
// só aparecem enquanto nada foi salvo; edição do dono nunca
// é sobrescrita pelo padrão.
// ============================================================

import { Request, Response } from 'express';
import { db } from '../lib/firebase.js';
import { registrarAuditoria } from '../lib/auditoria.js';
import {
  CONFIG_FISCAL_PADRAO,
  fiscalProdutoPadrao,
  validarConfigFiscalEmpresa,
  validarFiscalProduto,
} from '../lib/fiscal.js';

const DOC_EMPRESA = () => db.collection('fiscal').doc('empresa');

// Catálogo atual = vitrine gravada em site/config (mesma fonte
// da loja e dos orçamentos). Produto oculto também entra: ele
// pode voltar para a vitrine e já precisa do fiscal pronto.
async function produtosDoCatalogo(): Promise<{ id: string; titulo: string; oculto: boolean }[]> {
  const snap = await db.collection('site').doc('config').get();
  const vitrine = snap.exists ? (snap.data() as any)?.produtosVitrine : null;
  if (!Array.isArray(vitrine)) return [];
  return vitrine
    .filter((p: any) => p && p.id)
    .map((p: any) => ({
      id: String(p.id),
      // Nome real do catálogo mora em `nome` (produtos gravados
      // pela vitrine); `titulo` é o campo dos padrões/fallback.
      // Sem isso a tela fiscal mostrava o ID (prod_..., p1).
      titulo: String(p.nome || p.titulo || p.id),
      oculto: p.oculto === true || p.visivel === false,
    }));
}

export const obterFiscal = async (_req: Request, res: Response): Promise<void> => {
  try {
    const [empresaSnap, catalogo, fiscaisSnap] = await Promise.all([
      DOC_EMPRESA().get(),
      produtosDoCatalogo(),
      db.collection('produtos_fiscal').get(),
    ]);

    const empresaSalva = empresaSnap.exists ? (empresaSnap.data() as any) : null;
    const empresa = empresaSalva
      ? { ...CONFIG_FISCAL_PADRAO, ...empresaSalva, endereco: { ...CONFIG_FISCAL_PADRAO.endereco, ...(empresaSalva.endereco || {}) } }
      : CONFIG_FISCAL_PADRAO;

    const salvos = new Map<string, any>();
    fiscaisSnap.docs.forEach((d: any) => salvos.set(d.id, d.data()));

    const produtos = catalogo.map((p: { id: string; titulo: string; oculto: boolean }) => {
      const salvo = salvos.get(p.id);
      return {
        produtoId: p.id,
        titulo: p.titulo,
        oculto: p.oculto,
        configurado: !!salvo,
        fiscal: salvo ? { ...fiscalProdutoPadrao(p.id), ...salvo, produtoId: p.id } : fiscalProdutoPadrao(p.id),
      };
    });

    res.status(200).json({ empresa, empresaConfigurada: !!empresaSalva, produtos });
  } catch (error) {
    console.error('Erro ao carregar configuração fiscal:', error);
    res.status(500).json({ error: 'Erro interno ao carregar a configuração fiscal.' });
  }
};

export const salvarEmpresaFiscal = async (req: Request, res: Response): Promise<void> => {
  try {
    const resultado = validarConfigFiscalEmpresa(req.body);
    if ('erro' in resultado) {
      res.status(400).json({ error: resultado.erro });
      return;
    }
    await DOC_EMPRESA().set(resultado.config);
    await registrarAuditoria(
      'EDICAO_CONFIG_FISCAL',
      'Configuração fiscal da empresa atualizada',
      `Série NF-e ${resultado.config.serieNfe} · natureza padrão ${resultado.config.naturezaPadrao}`,
      req.usuario
    );
    res.status(200).json({ empresa: resultado.config, empresaConfigurada: true });
  } catch (error) {
    console.error('Erro ao salvar configuração fiscal da empresa:', error);
    res.status(500).json({ error: 'Erro interno ao salvar a configuração fiscal.' });
  }
};

export const salvarFiscalProduto = async (req: Request, res: Response): Promise<void> => {
  try {
    const produtoId = String(req.params.id || '').trim();
    if (!produtoId || produtoId.includes('/')) {
      res.status(400).json({ error: 'Produto inválido.' });
      return;
    }

    // Só produto que existe no catálogo: evita documento órfão
    // de id digitado errado (a Etapa 4 casa pelo produtoId).
    const catalogo = await produtosDoCatalogo();
    const produto = catalogo.find((p) => p.id === produtoId);
    if (!produto) {
      res.status(404).json({ error: 'Produto não encontrado no catálogo.' });
      return;
    }

    const resultado = validarFiscalProduto(produtoId, req.body);
    if ('erro' in resultado) {
      res.status(400).json({ error: resultado.erro });
      return;
    }

    await db.collection('produtos_fiscal').doc(produtoId).set(resultado.fiscal);
    await registrarAuditoria(
      'EDICAO_FISCAL_PRODUTO',
      `Fiscal do produto atualizado: ${produto.titulo}`,
      `NCM ${resultado.fiscal.ncm} · CFOP ${resultado.fiscal.cfopDentroUf}/${resultado.fiscal.cfopForaUf} · CSOSN ${resultado.fiscal.csosn}`,
      req.usuario
    );
    res.status(200).json({ produtoId, titulo: produto.titulo, configurado: true, fiscal: resultado.fiscal });
  } catch (error) {
    console.error('Erro ao salvar fiscal do produto:', error);
    res.status(500).json({ error: 'Erro interno ao salvar o fiscal do produto.' });
  }
};
