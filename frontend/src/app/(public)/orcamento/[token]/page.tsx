'use client';

// ============================================================
// 🧾 ORÇAMENTO PÚBLICO (Módulo Comercial — Etapa 2)
// ------------------------------------------------------------
// Página que o cliente abre pelo link com token enviado no
// WhatsApp/e-mail. Somente leitura: mostra itens, totais,
// validade e condições, com botão de aprovar pelo WhatsApp e
// baixar o PDF. Sem login e fora do índice (layout noindex).
// ============================================================

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { FileDown, Loader2, MessageCircle } from 'lucide-react';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'https://ark-eucalipto-backend.onrender.com';
const WHATSAPP = '5577998060448';

interface OrcamentoPublico {
  numero: string;
  status: string;
  cliente: { nome: string; cidadeUf?: string | null };
  itens: Array<{
    titulo: string;
    quantidade: number;
    precoCentavos: number;
    subtotalCentavos: number;
  }>;
  subtotalCentavos: number;
  descontoCentavos: number;
  frete: { tipo: string; valorCentavos: number };
  totalCentavos: number;
  validoAte: string | null;
  condicoesPagamento: string;
  observacoes: string;
  criadoEm: string | null;
}

function formatarReais(centavos: number): string {
  return (Number(centavos || 0) / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function formatarData(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR');
}

export default function OrcamentoPublicoPage() {
  const params = useParams();
  const token = String(params?.token || '');
  const [orcamento, setOrcamento] = useState<OrcamentoPublico | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/api/orcamentos/publico/${encodeURIComponent(token)}`);
        if (!ativo) return;
        if (!res.ok) {
          setErro('Orçamento não encontrado. Confira se o link está completo ou peça um novo no WhatsApp.');
          return;
        }
        setOrcamento(await res.json());
      } catch {
        if (ativo) {
          setErro('Não foi possível carregar o orçamento agora. Tente de novo em instantes.');
        }
      } finally {
        if (ativo) setCarregando(false);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [token]);

  if (carregando) {
    return (
      <main className="min-h-[60vh] flex items-center justify-center px-4">
        <p className="text-zinc-500 font-medium flex items-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin" /> Carregando seu orçamento...
        </p>
      </main>
    );
  }

  if (erro || !orcamento) {
    return (
      <main className="min-h-[60vh] flex items-center justify-center px-4 py-12">
        <div className="bg-white border border-zinc-200 rounded-2xl p-8 max-w-md text-center shadow-sm">
          <h1 className="font-serif font-black text-xl text-emerald-950">Ops!</h1>
          <p className="text-sm text-zinc-600 font-medium mt-2">{erro}</p>
          <a
            href={`https://wa.me/${WHATSAPP}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 min-h-11 inline-flex items-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold px-5 rounded-xl"
          >
            <MessageCircle className="w-4 h-4" /> Falar com a Ark no WhatsApp
          </a>
        </div>
      </main>
    );
  }

  const expirado = orcamento.status === 'expirado';
  const mensagemAprovar = encodeURIComponent(
    `Olá! Sou ${orcamento.cliente.nome}. Quero aprovar o orçamento ${orcamento.numero} ` +
      `(${formatarReais(orcamento.totalCentavos)}). Pode me passar os próximos passos?`
  );

  return (
    <main className="px-4 py-10">
      <div className="max-w-2xl mx-auto bg-white border border-zinc-200 rounded-3xl shadow-sm overflow-hidden">
        <div className="bg-emerald-950 text-white px-6 py-6">
          <div className="flex items-center gap-4">
            {/* Logomarca oficial da Ark Eucalipto */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/logo-ark.jpg"
              alt="Ark Eucalipto"
              className="h-16 w-16 rounded-full object-cover ring-2 ring-emerald-400/40 shrink-0"
            />
            <div className="min-w-0">
              <p className="font-serif font-black text-xl leading-tight">ARK EUCALIPTO</p>
              <p className="text-xs text-emerald-100/80 font-medium">
                Mourões de eucalipto in natura e tratado
              </p>
              <p className="text-xs text-emerald-100/80 font-medium">
                CNPJ 41.959.345/0001-54
              </p>
            </div>
          </div>
          <p className="text-xs text-emerald-100/80 font-medium mt-4">
            Rua B, quadra A, lote 06 — Ibirapuera, Vitória da Conquista/BA, CEP 45075-375
          </p>
          <p className="text-xs text-emerald-100/80 font-medium">
            WhatsApp (77) 99806-0448 · www.arkeucalipto.com.br · arkeucalipto@gmail.com
          </p>
          <h1 className="font-serif font-black text-2xl mt-4">Orçamento {orcamento.numero}</h1>
          <p className="text-sm text-emerald-100/80 font-medium mt-1">
            Para {orcamento.cliente.nome}
            {orcamento.cliente.cidadeUf ? ` · ${orcamento.cliente.cidadeUf}` : ''} · válido até{' '}
            {formatarData(orcamento.validoAte)}
          </p>
        </div>

        <div className="px-6 py-5 space-y-5">
          {expirado && (
            <p className="bg-amber-50 border border-amber-200 text-amber-800 text-sm font-bold rounded-2xl px-4 py-3">
              Este orçamento venceu em {formatarData(orcamento.validoAte)}. Chame no WhatsApp para
              atualizar os preços.
            </p>
          )}

          <div className="border border-zinc-100 rounded-2xl divide-y divide-zinc-100">
            {orcamento.itens.map((item, i) => (
              <div key={i} className="px-4 py-3 flex items-center gap-3 text-sm">
                <span className="flex-1 font-medium text-zinc-800">
                  {item.quantidade}x {item.titulo}
                  <span className="block text-xs text-zinc-400">
                    {formatarReais(item.precoCentavos)} por unidade
                  </span>
                </span>
                <strong className="text-zinc-900">{formatarReais(item.subtotalCentavos)}</strong>
              </div>
            ))}
          </div>

          <div className="text-sm font-medium text-zinc-700 space-y-1 text-right">
            <p>
              Subtotal: <strong>{formatarReais(orcamento.subtotalCentavos)}</strong>
            </p>
            {orcamento.descontoCentavos > 0 && (
              <p>
                Desconto: <strong>-{formatarReais(orcamento.descontoCentavos)}</strong>
              </p>
            )}
            <p>
              Frete:{' '}
              <strong>
                {orcamento.frete?.tipo === 'RETIRADA'
                  ? 'retirada no pátio (sem custo)'
                  : formatarReais(orcamento.frete?.valorCentavos || 0)}
              </strong>
            </p>
            <p className="font-serif font-black text-2xl text-emerald-800">
              Total: {formatarReais(orcamento.totalCentavos)}
            </p>
          </div>

          {orcamento.condicoesPagamento && (
            <div className="bg-zinc-50 border border-zinc-100 rounded-2xl px-4 py-3">
              <p className="text-[11px] font-black uppercase tracking-wider text-zinc-500">
                Condições
              </p>
              <p className="text-sm text-zinc-700 font-medium mt-1">
                {orcamento.condicoesPagamento}
              </p>
              {orcamento.observacoes && (
                <p className="text-sm text-zinc-700 font-medium mt-1">{orcamento.observacoes}</p>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pb-1">
            <a
              href={`https://wa.me/${WHATSAPP}?text=${mensagemAprovar}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-h-11 inline-flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold px-5 rounded-xl"
            >
              <MessageCircle className="w-4 h-4" />
              {expirado ? 'Pedir orçamento atualizado' : 'Aprovar pelo WhatsApp'}
            </a>
            <a
              href={`${API_URL}/api/orcamentos/publico/${encodeURIComponent(token)}/pdf`}
              className="min-h-11 inline-flex items-center justify-center gap-2 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-sm font-bold px-5 rounded-xl"
            >
              <FileDown className="w-4 h-4" /> Baixar PDF
            </a>
          </div>

          <p className="text-xs text-zinc-400 font-medium text-center">
            Ark Eucalipto · Rua B, quadra A, lote 06 — Ibirapuera, Vitória da Conquista - BA ·
            WhatsApp (77) 99806-0448
          </p>
        </div>
      </div>
    </main>
  );
}
