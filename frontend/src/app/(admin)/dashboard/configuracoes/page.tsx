'use client';

// ============================================================
// ⚙️ Configurações de verdade (Pacote Admin 11 — J1 + J2 + J3)
// ============================================================
// Antes esta página era só "módulo em desenvolvimento" e nem
// tinha item no menu. Agora mostra a conta logada, o caminho
// para trocar a senha, as exportações de backup (J3) e o
// registro de alterações (J2). Segundo acesso/papéis NÃO
// entra neste pacote — fica como próximo passo registrado.

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';

type EventoAuditoria = {
  id: string;
  tipo: string;
  descricao: string;
  detalhe?: string | null;
  usuarioEmail?: string | null;
  em: string;
};

function baixarArquivo(nome: string, conteudo: string, tipo: string) {
  const blob = new Blob([conteudo], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}

// CSV pt-BR: separador ";" e BOM para o Excel abrir com acentos.
function paraCsv(linhas: Record<string, unknown>[]): string {
  if (linhas.length === 0) return '';
  const colunas = Object.keys(linhas[0]);
  const celula = (v: unknown) => {
    const texto = v === null || v === undefined ? '' : String(v);
    return /[";\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
  };
  return '\uFEFF' + [colunas.join(';'), ...linhas.map((l) => colunas.map((c) => celula(l[c])).join(';'))].join('\n');
}

function reais(centavos: unknown): string {
  const n = Number(centavos);
  return Number.isFinite(n) ? (n / 100).toFixed(2).replace('.', ',') : '';
}

const hoje = () => new Date().toISOString().slice(0, 10);

export default function ConfiguracoesPage() {
  const [usuario, setUsuario] = useState<{ nome?: string; email?: string } | null>(null);
  const [emailServidor, setEmailServidor] = useState<string | null>(null);
  const [auditoria, setAuditoria] = useState<EventoAuditoria[] | null>(null);
  const [erroAuditoria, setErroAuditoria] = useState('');
  const [mesFinanceiro, setMesFinanceiro] = useState(() => new Date().toISOString().slice(0, 7));
  const [exportando, setExportando] = useState('');
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    try {
      const bruto = localStorage.getItem('ark_user');
      if (bruto) setUsuario(JSON.parse(bruto));
    } catch {
      /* sessão sem dados locais: mostra só o e-mail do servidor */
    }
    apiFetch('/api/auth/me')
      .then(async (res) => {
        if (!res.ok) return;
        const dados = await res.json();
        setEmailServidor(dados?.email || null);
      })
      .catch(() => undefined);
    apiFetch('/api/auditoria')
      .then(async (res) => {
        if (!res.ok) throw new Error('falha');
        setAuditoria(await res.json());
      })
      .catch(() => setErroAuditoria('Não foi possível carregar o registro de alterações agora.'));
  }, []);

  const exportar = useCallback(
    async (qual: 'pedidos' | 'produtos' | 'leads' | 'financeiro', formato: 'csv' | 'json') => {
      setExportando(`${qual}-${formato}`);
      setAviso('');
      try {
        let linhas: Record<string, unknown>[] = [];
        let bruto: unknown = null;

        if (qual === 'pedidos') {
          const res = await apiFetch('/api/pedidos');
          if (!res.ok) throw new Error('pedidos');
          const pedidos = await res.json();
          bruto = pedidos;
          linhas = (Array.isArray(pedidos) ? pedidos : []).map((p: any) => ({
            numero: p.numero || '',
            criadoEm: p.criadoEm || '',
            status: p.status || '',
            cliente: p.comprador?.nome || '',
            telefone: p.comprador?.telefone || '',
            email: p.comprador?.email || '',
            entrega: p.entrega || '',
            subtotal: reais(p.subtotalCentavos),
            frete: reais(p.freteCentavos),
            total: reais(p.totalCentavos),
            origem: p.origem || '',
            pagoEm: p.pagoEm || '',
          }));
        } else if (qual === 'produtos') {
          const res = await apiFetch('/api/site/config');
          if (!res.ok) throw new Error('produtos');
          const config = await res.json();
          const produtos = Array.isArray(config?.produtosVitrine) ? config.produtosVitrine : [];
          bruto = produtos;
          linhas = produtos.map((p: any) => ({
            id: p.id || '',
            titulo: p.titulo || '',
            categoria: p.categoria || '',
            preco: p.preco || '',
            precoPromocional: p.precoPromocional || '',
            visivel: p.visivel === false ? 'oculto' : 'visivel',
          }));
        } else if (qual === 'leads') {
          const res = await apiFetch('/api/leads');
          if (!res.ok) throw new Error('leads');
          const leads = await res.json();
          bruto = leads;
          linhas = (Array.isArray(leads) ? leads : []).map((l: any) => ({
            nome: l.nome || l.name || '',
            telefone: l.telefone || l.phone || '',
            email: l.email || '',
            status: l.status || '',
            origem: l.origem || l.localidade || '',
            criadoEm: l.createdAt || l.criadoEm || '',
          }));
        } else {
          const res = await apiFetch(`/api/finance?month=${mesFinanceiro}`);
          if (!res.ok) throw new Error('financeiro');
          const despesas = await res.json();
          bruto = despesas;
          linhas = (Array.isArray(despesas) ? despesas : []).map((d: any) => ({
            descricao: d.description || '',
            valor: Number.isFinite(Number(d.value)) ? Number(d.value).toFixed(2).replace('.', ',') : '',
            vencimento: d.dueDate || '',
            status: d.status || '',
            mesRef: d.monthRef || mesFinanceiro,
          }));
        }

        if (formato === 'json') {
          baixarArquivo(`ark-${qual}-${hoje()}.json`, JSON.stringify(bruto, null, 2), 'application/json');
        } else {
          baixarArquivo(`ark-${qual}-${hoje()}.csv`, paraCsv(linhas), 'text/csv;charset=utf-8');
        }
        setAviso(`Arquivo de ${qual} baixado (${linhas.length} registro(s)). Guarde fora do painel, como backup.`);
      } catch {
        setAviso(`Não foi possível exportar ${qual} agora. Confira a conexão e tente de novo.`);
      } finally {
        setExportando('');
      }
    },
    [mesFinanceiro]
  );

  const botaoExportar =
    'min-h-11 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider border transition-colors disabled:opacity-50';

  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl space-y-6 p-1 sm:p-2">
      <div className="min-w-0">
        <h1 className="break-words text-2xl font-serif font-black uppercase tracking-tight text-zinc-900">
          Configurações
        </h1>
        <p className="mt-0.5 text-xs text-zinc-500">
          Conta, backup dos dados e registro de alterações do painel.
        </p>
      </div>

      {/* Conta logada */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="text-xs font-black uppercase tracking-wider text-zinc-400">Conta logada</h2>
        <p className="mt-3 text-sm font-bold text-zinc-900">{usuario?.nome || 'Administrador'}</p>
        <p className="break-all text-xs text-zinc-500">{emailServidor || usuario?.email || 'E-mail não carregado'}</p>
        <div className="mt-4 rounded-xl bg-zinc-50 p-4 text-xs leading-relaxed text-zinc-600">
          <p className="font-bold text-zinc-800">Trocar a senha</p>
          <p className="mt-1">
            O painel ainda não tem troca de senha própria nem &quot;esqueci minha senha&quot;. A senha é do
            Firebase: para trocar, acesse o console do Firebase do projeto Ark Eucalipto, em
            Authentication → Users, e redefina a senha deste e-mail. Depois saia e entre de novo no painel.
          </p>
          <p className="mt-2">
            Um segundo acesso só de leitura (contador/funcionário) é o próximo passo planejado — ainda
            não existe, então não compartilhe esta senha.
          </p>
        </div>
      </section>

      {/* Backup / exportação */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="text-xs font-black uppercase tracking-wider text-zinc-400">Backup e exportação</h2>
        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          Baixe os dados do negócio em planilha (CSV, abre no Excel) ou JSON. Pedidos exporta os 100
          mais recentes, que é o limite atual da lista do painel.
        </p>

        <div className="mt-4 space-y-3">
          {(
            [
              ['pedidos', 'Pedidos'],
              ['produtos', 'Produtos da vitrine'],
              ['leads', 'Leads'],
            ] as const
          ).map(([qual, rotulo]) => (
            <div key={qual} className="flex flex-wrap items-center gap-2">
              <span className="w-full text-sm font-bold text-zinc-800 sm:w-44">{rotulo}</span>
              <button
                type="button"
                disabled={exportando !== ''}
                onClick={() => exportar(qual, 'csv')}
                className={`${botaoExportar} bg-zinc-900 text-white hover:bg-emerald-800`}
              >
                {exportando === `${qual}-csv` ? 'Baixando…' : 'CSV'}
              </button>
              <button
                type="button"
                disabled={exportando !== ''}
                onClick={() => exportar(qual, 'json')}
                className={`${botaoExportar} bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100`}
              >
                {exportando === `${qual}-json` ? 'Baixando…' : 'JSON'}
              </button>
            </div>
          ))}

          <div className="flex flex-wrap items-center gap-2">
            <span className="w-full text-sm font-bold text-zinc-800 sm:w-44">Financeiro (despesas)</span>
            <input
              type="month"
              value={mesFinanceiro}
              onChange={(e) => setMesFinanceiro(e.target.value)}
              className="min-h-11 rounded-xl border border-zinc-200 bg-white p-2.5 text-base text-zinc-800 sm:text-sm"
              aria-label="Mês do financeiro para exportar"
            />
            <button
              type="button"
              disabled={exportando !== '' || !mesFinanceiro}
              onClick={() => exportar('financeiro', 'csv')}
              className={`${botaoExportar} bg-zinc-900 text-white hover:bg-emerald-800`}
            >
              {exportando === 'financeiro-csv' ? 'Baixando…' : 'CSV'}
            </button>
            <button
              type="button"
              disabled={exportando !== '' || !mesFinanceiro}
              onClick={() => exportar('financeiro', 'json')}
              className={`${botaoExportar} bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100`}
            >
              {exportando === 'financeiro-json' ? 'Baixando…' : 'JSON'}
            </button>
          </div>
        </div>

        {aviso && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-800">{aviso}</p>}
      </section>

      {/* Auditoria */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="text-xs font-black uppercase tracking-wider text-zinc-400">Registro de alterações</h2>
        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          Quem mudou preço de produto, status de pedido e excluiu lead, e quando. O registro começa a valer a partir
          deste pacote — alterações antigas não aparecem aqui.
        </p>

        {erroAuditoria && <p className="mt-4 text-xs font-bold text-rose-600">{erroAuditoria}</p>}
        {!erroAuditoria && auditoria === null && (
          <p className="mt-4 text-xs text-zinc-400">Carregando registro…</p>
        )}
        {auditoria !== null && auditoria.length === 0 && (
          <p className="mt-4 rounded-xl border border-dashed border-zinc-200 bg-zinc-50 p-4 text-center text-xs text-zinc-400">
            Nenhuma alteração registrada ainda. A próxima mudança de preço, de status ou exclusão de lead aparece aqui.
          </p>
        )}
        {auditoria !== null && auditoria.length > 0 && (
          <ul className="mt-4 divide-y divide-zinc-100">
            {auditoria.map((evento) => (
              <li key={evento.id} className="min-w-0 py-3">
                <p className="break-words text-sm font-bold text-zinc-900">{evento.descricao}</p>
                {evento.detalhe && <p className="break-words text-xs text-zinc-500">{evento.detalhe}</p>}
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  {new Date(evento.em).toLocaleString('pt-BR')}
                  {evento.usuarioEmail ? ` · ${evento.usuarioEmail}` : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
