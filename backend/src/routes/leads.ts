// ============================================================
// Leads + Newsletter (aba do painel)
// ============================================================
// 🧶 Amarrações de rotina (varredura 18/12/2026, item C3):
// o GET /newsletter passa a devolver também o detalhe do
// aceite (texto, data/hora e origem gravados em
// email_contatos.aceite) para a tela de detalhe do inscrito
// na aba Newsletter. Registro legado da coleção `newsletter`
// não tem aceite gravado — devolve aceite: null e a tela
// avisa, sem inventar consentimento.
//
// ⚠️ RECONSTRUÇÃO: este arquivo foi remontado a partir da
// cópia mais recente nos pacotes (excluir-lead) + os pacotes
// de correção já publicados em 17/12 (excluir-inscrito-
// newsletter e newsletter-formulario, que eram patches sobre
// o main). Antes de publicar, conferir o diff contra o main
// atual — a única mudança NOVA deste pacote é o bloco do
// aceite no GET /newsletter (marcado com 🧶).

import { Router, Request, Response, NextFunction } from 'express';
import { db } from '../lib/firebase.js';
import admin from 'firebase-admin'; // ⚙️ Importado para gerar o serverTimestamp oficial
// 🔒 ETAPA 2 SEGURANÇA: rotas de gestão exigem idToken válido.
import { autenticarAdmin, exigirPermissao } from '../middleware/auth.js';
// 🔒 ETAPA 3 SEGURANÇA (M1): limite de escritas públicas por IP
// (ver backend/src/middleware/rateLimit.ts).
import { publicWriteLimiter } from '../middleware/rateLimit.js';
// 📍 A3 (Pacote Admin 8): origem da venda validada (link ?origem=).
import { normalizarOrigemVenda } from '../lib/origem.js';
// 🛡️ J2: exclusão de lead entra na auditoria do painel.
import { registrarAuditoria } from '../lib/auditoria.js';

const router = Router();

// 1. Rota para Listar todos os Leads de Prospecção (Usada no painel admin)
// 🔒 ETAPA 2 SEGURANÇA: gestão — exige login de admin. Antes os
// leads (nome, telefone e e-mail) eram públicos (risco LGPD).
router.get('/', autenticarAdmin, exigirPermissao('leads_campanhas'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const leadsSnapshot = await db.collection('leads').orderBy('createdAt', 'desc').get();
    
    const leads = leadsSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    res.status(200).json(leads);
  } catch (error) {
    next(error);
  }
});

// 🔵 1B. Rota para Listar os e-mails da Newsletter (Usada na aba do Admin)
// GET http://localhost:3001/api/leads/newsletter
// 🔒 ETAPA 2 SEGURANÇA: gestão — exige login de admin.
// 📬 UNIFICAÇÃO (2026-12-17): os formulários do site (rodapé,
// pop-up, Guias, calculadora) gravam em `email_contatos` via
// POST /api/email-marketing/captura (com aceite registrado) —
// a aba lia só a coleção legada `newsletter` e os cadastros
// novos "sumiam". Agora a lista junta as duas fontes, sem
// duplicar e-mail (o contato de e-mail marketing vence, pois
// tem o consentimento). Contato descadastrado não aparece.
// Id de contato vem com prefixo "contato:" para a exclusão
// saber onde apagar.
// 🧶 DETALHE DO ACEITE (varredura 18/12/2026): cada item
// devolve `fonte` ('email-marketing' | 'legado') e, quando
// existe, `aceite: { em, origem, texto }` exatamente como
// gravado na captura — é a prova de consentimento que a aba
// exibe no detalhe do inscrito. Legado devolve aceite: null.
router.get('/newsletter', autenticarAdmin, exigirPermissao('leads_campanhas'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const [legadoSnapshot, contatosSnapshot] = await Promise.all([
      db.collection('newsletter').get(),
      db.collection('email_contatos').where('publicos', 'array-contains', 'newsletter').get(),
    ]);

    // Timestamp do Firestore / Date / string -> ISO (ou null).
    const paraIso = (valor: any): string | null => {
      if (!valor) return null;
      if (typeof valor.toDate === 'function') return valor.toDate().toISOString();
      if (typeof valor === 'object' && valor._seconds) {
        return new Date(valor._seconds * 1000).toISOString();
      }
      const d = new Date(valor);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    };

    const porEmail = new Map<string, any>();

    for (const doc of legadoSnapshot.docs) {
      const dados = doc.data() as any;
      const email = String(dados?.email || '').trim().toLowerCase();
      if (!email) continue;
      porEmail.set(email, {
        id: doc.id,
        ...dados,
        email,
        fonte: 'legado',
        aceite: null,
      });
    }

    for (const doc of contatosSnapshot.docs) {
      const dados = doc.data() as any;
      if (dados?.status === 'descadastrado') continue;
      const email = String(dados?.email || '').trim().toLowerCase();
      if (!email) continue;
      porEmail.set(email, {
        id: `contato:${doc.id}`,
        email,
        nome: dados?.nome || null,
        origem: dados?.origem || 'site',
        dataInscricao: dados?.criadoEm || dados?.aceite?.em || null,
        fonte: 'email-marketing',
        status: dados?.status || 'ativo',
        publicos: Array.isArray(dados?.publicos) ? dados.publicos : [],
        aceite: dados?.aceite
          ? {
              em: paraIso(dados.aceite.em),
              origem: dados.aceite.origem || dados?.origem || null,
              texto: dados.aceite.texto || null,
            }
          : null,
      });
    }

    const emailsCapturados = Array.from(porEmail.values()).sort((a, b) => {
      const dataDe = (item: any) => {
        const bruto = item?.dataInscricao;
        if (!bruto) return 0;
        if (typeof bruto === 'object' && typeof bruto.toMillis === 'function') return bruto.toMillis();
        if (typeof bruto === 'object' && bruto._seconds) return bruto._seconds * 1000;
        const t = new Date(bruto).getTime();
        return Number.isFinite(t) ? t : 0;
      };
      return dataDe(b) - dataDe(a);
    });

    res.status(200).json(emailsCapturados);
  } catch (error) {
    next(error);
  }
});

// 📥 1C. Rota de Salvamento da Newsletter vinda do site
// POST http://localhost:3001/api/leads/newsletter
// 🔒 ETAPA 3 SEGURANÇA (M1): no máximo 10 inscrições por hora por
// IP, para um robô não encher a base de e-mails falsos.
// 🔒 ETAPA 3 SEGURANÇA (M3): o formato do e-mail é validado —
// antes qualquer texto era aceito e gravado (a auditoria gravou
// "nao-e-email" na base). A inscrição continua pública.
router.post('/newsletter', publicWriteLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, origem } = req.body;

    if (!email) {
       res.status(400).json({ error: 'O campo e-mail é obrigatório.' });
       return;
    }

    const emailTratado = email.trim().toLowerCase();

    // Mesmo formato já usado na validação do e-mail do comprador
    // em pedidosController.ts (criarPedido).
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTratado)) {
       res.status(400).json({ error: 'Informe um e-mail válido.' });
       return;
    }

    const newsletterRef = db.collection('newsletter');

    // 🛡️ Proteção anti-duplicidade de e-mail
    const querySnapshot = await newsletterRef.where('email', '==', emailTratado).get();
    if (!querySnapshot.empty) {
       res.status(200).json({ message: 'Este e-mail já está cadastrado no informativo da Ark.' });
       return;
    }

    // 💾 Salva com segurança na mesma coleção que o Admin lê
    // 📍 Origem da inscrição (Pacote Admin 6 — E3): só valores
    // conhecidos do site; qualquer outra coisa vira 'site'.
    const origemTratada = ['rodape', 'popup'].includes(origem) ? origem : 'site';
    await newsletterRef.add({
      email: emailTratado,
      origem: origemTratada,
      dataInscricao: admin.firestore.FieldValue.serverTimestamp()
    });

    res.status(201).json({ message: 'Inscrição realizada com sucesso!' });
  } catch (error) {
    next(error);
  }
});

// 🗑️ 1E. Excluir um inscrito da newsletter (gestão — exige
// login de admin)
// DELETE /api/leads/newsletter/:id
// Legado: apaga SOMENTE o documento do inscrito na coleção
// `newsletter`. Contato de e-mail marketing (id
// "contato:<docId>"): tira 'newsletter' dos públicos e só
// apaga o documento se não sobrar público nenhum — o aceite
// dos outros públicos fica intacto. Leads e pedidos NÃO são
// tocados. Id inexistente responde 404 genérico.
router.delete('/newsletter/:id', autenticarAdmin, exigirPermissao('leads_campanhas'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(404).json({ error: 'Inscrito não encontrado.' });
      return;
    }
    // 📬 Contato de e-mail marketing (id "contato:<docId>"):
    // excluir da newsletter = tirar 'newsletter' dos públicos.
    // Se não sobrar público nenhum, apaga o documento; se a
    // pessoa também é lead/comprador, o contato e o aceite
    // dela ficam intactos nos outros públicos.
    if (id.startsWith('contato:')) {
      const contatoRef = db.collection('email_contatos').doc(id.slice('contato:'.length));
      const contatoSnap = await contatoRef.get();
      if (!contatoSnap.exists) {
        res.status(404).json({ error: 'Inscrito não encontrado.' });
        return;
      }
      const dadosContato = contatoSnap.data() as any;
      const emailContato = String(dadosContato?.email || id);
      const publicosRestantes = (Array.isArray(dadosContato?.publicos) ? dadosContato.publicos : [])
        .filter((p: string) => p !== 'newsletter');
      if (publicosRestantes.length === 0) {
        await contatoRef.delete();
      } else {
        await contatoRef.update({ publicos: publicosRestantes, atualizadoEm: new Date().toISOString() });
      }
      await registrarAuditoria(
        'EXCLUSAO_NEWSLETTER',
        `Inscrito da newsletter "${emailContato}" excluído`,
        dadosContato?.origem ? `Origem: ${dadosContato.origem}` : null,
        (req as any).usuario
      );
      res.status(200).json({ message: 'Inscrito excluído.', id });
      return;
    }
    const docRef = db.collection('newsletter').doc(id);
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      res.status(404).json({ error: 'Inscrito não encontrado.' });
      return;
    }
    const dados = docSnap.data() as any;
    const email = String(dados?.email || id);
    await docRef.delete();
    // 🛡️ Auditoria: quem excluiu qual inscrito. Registrar nunca
    // quebra a operação (registrarAuditoria só loga a falha).
    await registrarAuditoria(
      'EXCLUSAO_NEWSLETTER',
      `Inscrito da newsletter "${email}" excluído`,
      dados?.origem ? `Origem: ${dados.origem}` : null,
      (req as any).usuario
    );
    res.status(200).json({ message: 'Inscrito excluído.', id });
  } catch (error) {
    next(error);
  }
});

// 🗑️ 1D. Excluir um lead (gestão — exige login de admin)
// DELETE /api/leads/:id
// Apaga SOMENTE o documento do lead na coleção `leads`.
// Newsletter, pedidos e cotações ligados ao mesmo telefone
// NÃO são tocados. Id inexistente (ou "newsletter", que é
// outra coleção) responde 404 genérico, sem vazar existência.
router.delete('/:id', autenticarAdmin, exigirPermissao('leads_campanhas'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id || id === 'newsletter') {
      res.status(404).json({ error: 'Lead não encontrado.' });
      return;
    }
    const docRef = db.collection('leads').doc(id);
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      res.status(404).json({ error: 'Lead não encontrado.' });
      return;
    }
    const dados = docSnap.data() as any;
    const nome = String(dados?.companyName || dados?.contactName || id);
    await docRef.delete();
    // 🛡️ Auditoria: quem excluiu qual lead. Registrar nunca
    // quebra a operação (registrarAuditoria só loga a falha).
    await registrarAuditoria(
      'EXCLUSAO_LEAD',
      `Lead "${nome}" excluído`,
      dados?.phone ? `Telefone: ${dados.phone}` : null,
      (req as any).usuario
    );
    res.status(200).json({ message: 'Lead excluído.', id });
  } catch (error) {
    next(error);
  }
});

// 2. Rota para Criar um novo Lead (Com trava Anti-Duplicidade Blindada e Mapeamento Unificado)
const SEGMENTOS_B2B = new Set(['B2B-ESCORA', 'B2B-RODOVIAS', 'B2B-PECUARIA']);

router.post('/', publicWriteLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    // 🛡️ Mapeamento preventivo inteligente que suporta tanto o Robô (Payload em Inglês) quanto o Formulário (Payload em Português)
    const rawCompanyName = req.body.companyName || req.body.empresa || req.body.nome || req.body.title;
    const rawSegment = req.body.segment || req.body.categoria || req.body.segmento;

    if (!rawCompanyName || !rawSegment) {
       res.status(400).json({ error: 'Nome da empresa/cliente e segmento são obrigatórios.' });
       return;
    }

    const nomeTratado = rawCompanyName.trim();
    const segmentoTratado = rawSegment.trim().toUpperCase();
    const ehB2B = SEGMENTOS_B2B.has(segmentoTratado);
    const leadsRef = db.collection('leads');

    // 🔒 TRAVA ANTIDUPLICIDADE: busca exata pelo nome limpo.
    // EXCEÇÃO B2B: a mesma empresa pede cotação de novo para outra
    // obra/trecho/fazenda — cada pedido B2B é um lead novo.
    if (!ehB2B) {
      const querySnapshot = await leadsRef.where('companyName', '==', nomeTratado).get();
      if (!querySnapshot.empty) {
        res.status(200).json({
          message: `A empresa "${nomeTratado}" já consta no barramento estratégico da Ark. Ignorando duplicata.`,
          id: querySnapshot.docs[0].id,
          ...querySnapshot.docs[0].data()
        });
        return;
      }
    }

    // Extração flexível dos campos restantes do corpo da requisição
    const contactName = req.body.contactName || req.body.nome || null;
    const phone = req.body.phone || req.body.telefone || null;
    const email = req.body.email || null;
    const location = req.body.location || req.body.origem || 'Não informada';
    const aiScore = req.body.aiScore || 0;
    const aiJustification = req.body.aiJustification || req.body.mensagem || null;
    // 📍 A3: de onde o cliente veio (sessão do site). Campo
    // separado de `location` (localidade/cidade do lead).
    const origemVenda = normalizarOrigemVenda(req.body.origemVenda);

    // Telefone: dígitos sem DDI 55; B2B exige WhatsApp válido
    // (10/11 dígitos) e nenhum lead grava telefone curto demais.
    const telefoneBruto = String(req.body.phone || req.body.telefone || '').replace(/\D/g, '');
    const telefoneDigitos =
      (telefoneBruto.length === 12 || telefoneBruto.length === 13) &&
      telefoneBruto.startsWith('55')
        ? telefoneBruto.slice(2)
        : telefoneBruto;
    if (
      (ehB2B && telefoneDigitos.length !== 10 && telefoneDigitos.length !== 11) ||
      (telefoneDigitos.length > 0 &&
        telefoneDigitos.length !== 10 &&
        telefoneDigitos.length !== 11)
    ) {
      res.status(400).json({
        success: false,
        error: 'Informe um WhatsApp válido com DDD (10 ou 11 dígitos).',
      });
      return;
    }

    // Consentimento: B2B só entra com aceite; quando vier, grava o
    // texto integral exibido, o instante (ISO do servidor) e a origem.
    const aceiteTexto =
      req.body.aceite && typeof req.body.aceite.texto === 'string'
        ? req.body.aceite.texto.trim().slice(0, 1000)
        : '';
    if (ehB2B && !aceiteTexto) {
      res.status(400).json({
        success: false,
        error: 'É preciso autorizar o contato para enviar o pedido de orçamento.',
      });
      return;
    }
    const aceite = aceiteTexto
      ? {
          em: new Date().toISOString(),
          texto: aceiteTexto,
          origem: origemVenda || segmentoTratado.toLowerCase() || null,
        }
      : null;

    const newLead = {
      companyName: nomeTratado,
      segment: segmentoTratado, // EX: TRATADO, RURAL, FAZENDA, INDUSTRIA_CERCA
      contactName: contactName ? contactName.trim() : null,
      phone: phone || null,
      email: email ? email.trim().toLowerCase() : null,
      location: location,
      status: 'NEW', 
      aiScore: aiScore,
      aiJustification: aiJustification || null,
      origemVenda: origemVenda,
      ...(aceite ? { aceite } : {}),
      createdAt: admin.firestore.FieldValue.serverTimestamp(), // ⚙️ ServerTimestamp nativo e seguro
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    const docRef = await leadsRef.add(newLead);

    res.status(201).json({
      id: docRef.id,
      message: 'Lead de Eucalipto cadastrado com sucesso!',
      ...newLead
    });
  } catch (error) {
    next(error);
  }
});

export default router;
