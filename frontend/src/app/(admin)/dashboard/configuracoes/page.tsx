'use client';

// ============================================================
// ⚙️ Configurações de verdade (Pacote Admin 11 — J1 + J2 + J3)
// ============================================================
// Antes esta página era só "módulo em desenvolvimento" e nem
// tinha item no menu. Agora mostra a conta logada, o caminho
// para trocar a senha, as exportações de backup (J3) e o
// registro de alterações (J2). Papéis/permissões e a troca de
// nome/e-mail/senha vivem na página Administradores
// (19/12/2026), só do dono — aqui fica o atalho.
//
// Pacote 05 (varredura 18/12/2026 — B8 + C5): backup
// COMPLETO sem teto escondido. Pedidos/clientes/orçamentos/
// notas saem de GET /api/backup/completo (coleções inteiras,
// sem os tetos 100/1.000/500/200 das listas do painel) e o
// botão "Backup completo" baixa um JSON único com tudo,
// incluindo o conteúdo dos XMLs das notas autorizadas/
// canceladas (completados pela rota de documento que já
// existe quando o XML não está gravado no banco).

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { normalizarPerfil, rotuloPapel } from '@/lib/permissoes';

type EventoAuditoria = {
  id: string;
  tipo: string;
  descricao: string;
  detalhe?: string | null;
  usuarioEmail?: string | null;
  em: string;
};

function baixarArquivo(nome: string, conteudo: string, tipo: string): number {
  const blob = new Blob([conteudo], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return blob.size;
}

function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

// Base64 (rota de documento da nota) -> texto UTF-8.
function base64ParaTexto(base64: string): string {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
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
  const [usuario, setUsuario] = useState<{ nome?: string; email?: string; papel?: string } | null>(null);
  const [emailServidor, setEmailServidor] = useState<string | null>(null);
  const [auditoria, setAuditoria] = useState<EventoAuditoria[] | null>(null);
  const [erroAuditoria, setErroAuditoria] = useState('');
  const [mesFinanceiro, setMesFinanceiro] = useState(() => new Date().toISOString().slice(0, 7));
  const [exportando, setExportando] = useState('');
  const [aviso, setAviso] = useState('');
  const [avisoErro, setAvisoErro] = useState(false);
  const [progressoBackup, setProgressoBackup] = useState('');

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
        const perfil = normalizarPerfil(dados);
        setEmailServidor(perfil?.email || dados?.email || null);
        if (perfil) setUsuario(perfil);
      })
      .catch(() => undefined);
    apiFetch('/api/auditoria')
      .then(async (res) => {
        if (!res.ok) throw new Error('falha');
        setAuditoria(await res.json());
      })
      .catch(() => setErroAuditoria('Não foi possível carregar o registro de alterações agora.'));
  }, []);

  // Backup completo do servidor (sem teto das listas).
  const carregarBackup = useCallback(async () => {
    const res = await apiFetch('/api/backup/completo');
    if (!res.ok) throw new Error('backup');
    return res.json();
  }, []);

  const exportar = useCallback(
    async (
      qual:
        | 'pedidos'
        | 'clientes'
        | 'orcamentos'
        | 'notas'
        | 'produtos'
        | 'leads'
        | 'financeiro',
      formato: 'csv' | 'json'
    ) => {
      setExportando(`${qual}-${formato}`);
      setAviso('');
      setAvisoErro(false);
      try {
        let linhas: Record<string, unknown>[] = [];
        let bruto: unknown = null;

        if (qual === 'pedidos' || qual === 'clientes' || qual === 'orcamentos' || qual === 'notas') {
          // Sem teto: vem do backup completo do servidor, não
          // das listas do painel (100/1.000/500/200).
          const backup = await carregarBackup();
          const secao =
            qual === 'notas' ? backup?.notasFiscais : backup?.[qual];
          const registros = Array.isArray(secao) ? secao : [];
          bruto = registros;
          if (qual === 'clientes') {
            linhas = registros.map((c: any) => ({
              id: c.id || '',
              tipo: c.tipo || '',
              nome: c.nome || '',
              nomeFantasia: c.nomeFantasia || '',
              documento: c.documento || '',
              inscricaoEstadual: c.inscricaoEstadual || '',
              email: c.email || '',
              telefone: c.telefone || '',
              logradouro: c.endereco?.logradouro || '',
              numeroEndereco: c.endereco?.numero || '',
              bairro: c.endereco?.bairro || '',
              cidade: c.endereco?.cidade || '',
              uf: c.endereco?.uf || '',
              cep: c.endereco?.cep || '',
              origemVenda: c.origemVenda || '',
              ativo: c.ativo === false ? 'inativo' : 'ativo',
              criadoEm: c.criadoEm || '',
            }));
          } else if (qual === 'orcamentos') {
            linhas = registros.map((o: any) => ({
              numero: o.numero || '',
              status: o.status || '',
              cliente: o.cliente?.nome || '',
              documento: o.cliente?.documento || '',
              telefone: o.cliente?.telefone || '',
              email: o.cliente?.email || '',
              itens: Array.isArray(o.itens) ? o.itens.length : 0,
              subtotal: reais(o.subtotalCentavos),
              desconto: reais(o.descontoCentavos),
              frete: reais(o.frete?.valorCentavos),
              total: reais(o.totalCentavos),
              validoAte: o.validoAte || '',
              pedidoNumero: o.pedidoNumero || '',
              criadoEm: o.criadoEm || '',
            }));
          } else if (qual === 'notas') {
            linhas = registros.map((n: any) => ({
              numero: n.numero ?? '',
              serie: n.serie ?? '',
              status: n.status || '',
              ambiente: n.ambiente || '',
              chaveAcesso: n.chaveAcesso || '',
              protocolo: n.protocolo || '',
              destinatario: n.destinatario?.nome || '',
              documento: n.destinatario?.documento || '',
              total: reais(n.totalCentavos),
              autorizadaEm: n.autorizadaEm || '',
              canceladaEm: n.canceladaEm || '',
              criadoEm: n.criadoEm || '',
              temXml: n.temXml ? 'sim' : 'nao',
            }));
          } else {
            const pedidos = registros;
            linhas = pedidos.map((p: any) => ({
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
          }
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

        const tamanho =
          formato === 'json'
            ? baixarArquivo(`ark-${qual}-${hoje()}.json`, JSON.stringify(bruto, null, 2), 'application/json')
            : baixarArquivo(`ark-${qual}-${hoje()}.csv`, paraCsv(linhas), 'text/csv;charset=utf-8');
        setAviso(
          `Arquivo de ${qual} baixado (${linhas.length} registro(s), ${formatarTamanho(tamanho)}). Guarde fora do painel, como backup.`
        );
      } catch {
        setAvisoErro(true);
        setAviso(`Não foi possível exportar ${qual} agora. Confira a conexão e tente de novo.`);
      } finally {
        setExportando('');
      }
    },
    [mesFinanceiro, carregarBackup]
  );

  // Backup completo: um JSON único com pedidos, clientes,
  // orçamentos, notas e o conteúdo dos XMLs. XML que não
  // está gravado no banco é buscado um a um pela rota de
  // documento que a tela de Notas Fiscais já usa; o que não
  // der para baixar fica registrado com o link (origemXml
  // 'link') ou 'indisponivel' — nunca some em silêncio.
  const baixarBackupCompleto = useCallback(async () => {
    setExportando('backup-completo');
    setAviso('');
    setAvisoErro(false);
    setProgressoBackup('Buscando pedidos, clientes, orçamentos e notas no servidor…');
    try {
      const backup = await carregarBackup();
      const xmls = Array.isArray(backup?.xmls) ? backup.xmls : [];
      const pendentes = xmls.filter((x: any) => !x.xml);
      let completados = 0;
      let falhas = 0;
      for (let i = 0; i < pendentes.length; i++) {
        const item = pendentes[i];
        setProgressoBackup(
          `Buscando XML das notas: ${i + 1} de ${pendentes.length} (nota ${item.numero ?? item.notaId})…`
        );
        try {
          const res = await apiFetch(
            `/api/notas-fiscais/${encodeURIComponent(item.notaId)}/documento/xml`
          );
          const dados = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(dados?.error || 'documento indisponível');
          if (dados.conteudoBase64) {
            item.xml = base64ParaTexto(dados.conteudoBase64);
            item.origemXml = 'documento';
            completados++;
          } else if (dados.url) {
            item.linkXml = dados.url;
            const respostaXml = await fetch(dados.url);
            const textoXml = respostaXml.ok ? await respostaXml.text() : '';
            if (textoXml.trim().startsWith('<')) {
              item.xml = textoXml;
              item.origemXml = 'documento';
              completados++;
            } else {
              item.origemXml = 'link';
              falhas++;
            }
          } else {
            item.origemXml = item.linkXml ? 'link' : 'indisponivel';
            falhas++;
          }
        } catch (e: any) {
          item.origemXml = item.linkXml ? 'link' : 'indisponivel';
          item.erroXml = String(e?.message || 'falha ao buscar o XML').slice(0, 200);
          falhas++;
        }
      }
      backup.contagens = {
        ...(backup.contagens || {}),
        xmls: xmls.length,
        xmlsEmbutidos: xmls.filter((x: any) => x.xml).length,
        xmlsPendentes: xmls.filter((x: any) => !x.xml).length,
      };
      const tamanho = baixarArquivo(
        `ark-backup-completo-${hoje()}.json`,
        JSON.stringify(backup, null, 2),
        'application/json'
      );
      const c = backup.contagens;
      setAviso(
        `Backup completo baixado (${formatarTamanho(tamanho)}): ${c.pedidos ?? 0} pedido(s), ` +
          `${c.clientes ?? 0} cliente(s), ${c.orcamentos ?? 0} orçamento(s), ` +
          `${c.notasFiscais ?? 0} nota(s) e ${c.xmlsEmbutidos ?? 0} de ${c.xmls ?? 0} XML(s) embutido(s)` +
          (completados ? ` (${completados} buscado(s) agora)` : '') +
          (falhas
            ? `. Atenção: ${falhas} XML(s) não baixaram e ficaram só com link/registro no arquivo — confira a seção xmls.`
            : '.') +
          ' Guarde fora do painel, em local seguro: o arquivo tem CPF/CNPJ e endereços.'
      );
      if (falhas) setAvisoErro(true);
    } catch {
      setAvisoErro(true);
      setAviso(
        'Não foi possível gerar o backup completo agora. Confira a conexão e tente de novo — nada foi baixado.'
      );
    } finally {
      setProgressoBackup('');
      setExportando('');
    }
  }, [carregarBackup]);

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
        {usuario?.papel && (
          <p className="mt-1 text-xs font-bold text-emerald-800">{rotuloPapel(usuario.papel)}</p>
        )}
        <div className="mt-4 rounded-xl bg-zinc-50 p-4 text-xs leading-relaxed text-zinc-600">
          <p className="font-bold text-zinc-800">Nome, e-mail, senha e outros administradores</p>
          <p className="mt-1">
            Tudo isso fica em <strong>Administradores</strong> (menu ao lado, só o dono vê):
            em &quot;Meus dados&quot; você troca nome, e-mail e senha confirmando a senha atual;
            na lista, cadastra novos administradores com acesso limitado por área, sem
            compartilhar a sua senha com ninguém.
          </p>
          <a
            href="/dashboard/administradores"
            className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-emerald-800 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-900"
          >
            Abrir Administradores
          </a>
        </div>
      </section>

      {/* Backup / exportação */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="text-xs font-black uppercase tracking-wider text-zinc-400">Backup e exportação</h2>
        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          Baixe os dados do negócio em planilha (CSV, abre no Excel) ou JSON. Pedidos, clientes,
          orçamentos e notas fiscais saem <strong>sem teto</strong> — a coleção inteira do
          servidor, não só a lista que a tela mostra.
        </p>

        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-bold text-emerald-950">Backup completo (recomendado)</p>
          <p className="mt-1 text-xs leading-relaxed text-emerald-900">
            Um arquivo JSON único com <strong>todos</strong> os pedidos, clientes, orçamentos e
            notas fiscais, mais o conteúdo dos <strong>XMLs</strong> das notas autorizadas e
            canceladas. Conforme o volume cresce, o arquivo fica maior e a busca dos XMLs pode
            levar alguns minutos — o tamanho final aparece aqui ao concluir. O arquivo contém
            CPF/CNPJ, endereços e links de orçamento: guarde em local seguro, fora do painel.
          </p>
          <button
            type="button"
            disabled={exportando !== ''}
            onClick={() => void baixarBackupCompleto()}
            className={`${botaoExportar} mt-3 bg-emerald-800 text-white hover:bg-emerald-900`}
          >
            {exportando === 'backup-completo' ? 'Gerando backup…' : 'Baixar backup completo (JSON)'}
          </button>
          {progressoBackup && (
            <p className="mt-2 text-xs font-bold text-emerald-900" role="status">
              {progressoBackup}
            </p>
          )}
        </div>

        <div className="mt-4 space-y-3">
          {(
            [
              ['pedidos', 'Pedidos (todos)'],
              ['clientes', 'Clientes (todos)'],
              ['orcamentos', 'Orçamentos (todos)'],
              ['notas', 'Notas fiscais (todas)'],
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

        {aviso && (
          <p
            className={`mt-4 rounded-xl p-3 text-xs font-medium ${
              avisoErro ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-800'
            }`}
            role="status"
          >
            {aviso}
          </p>
        )}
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
