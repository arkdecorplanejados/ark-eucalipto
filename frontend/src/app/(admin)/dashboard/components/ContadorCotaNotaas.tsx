'use client';

// ============================================================
// 🧾 Contador de cota Notaas (Varredura 18/12/2026 — C4)
// ------------------------------------------------------------
// Plano grátis da Notaas: 20 notas de PRODUÇÃO por mês.
// Este contador NÃO chama a API da Notaas: conta o que o
// painel já carregou (GET /api/notas-fiscais) — notas de
// produção autorizadas ou canceladas cuja emissão
// (autorizadaEm, ou criadoEm na falta dela) cai no mês
// atual. Cancelada conta: ela consumiu a cota ao ser
// emitida. Homologação, rascunho, testada e rejeitada NÃO
// contam. É uma contagem do painel, não o saldo oficial da
// Notaas — se algo foi emitido fora do painel, não aparece
// aqui. Alerta visual a partir de 15 (âmbar) e cota cheia
// a partir de 20 (vermelho), para migrar de plano antes de
// travar uma emissão no meio do mês.
// ============================================================

export interface NotaParaCota {
  ambiente?: string | null;
  status?: string | null;
  autorizadaEm?: string | null;
  criadoEm?: string | null;
}

export const LIMITE_COTA_NOTAAS = 20;
export const ALERTA_COTA_NOTAAS = 15;

// Conta as notas de produção que consumiram cota no mês de
// `referencia` (padrão: agora). Exportada para teste isolado.
export function contarCotaNotaas(
  notas: NotaParaCota[],
  referencia: Date = new Date()
): number {
  return (Array.isArray(notas) ? notas : []).filter((nota) => {
    if (nota?.ambiente !== 'producao') return false;
    if (nota?.status !== 'autorizada' && nota?.status !== 'cancelada') return false;
    const emissaoBruta = nota.autorizadaEm || nota.criadoEm;
    if (!emissaoBruta) return false;
    const emissao = new Date(emissaoBruta);
    return (
      !Number.isNaN(emissao.getTime()) &&
      emissao.getMonth() === referencia.getMonth() &&
      emissao.getFullYear() === referencia.getFullYear()
    );
  }).length;
}

export default function ContadorCotaNotaas({
  notas,
  limite = LIMITE_COTA_NOTAAS,
  alerta = ALERTA_COTA_NOTAAS,
}: {
  notas: NotaParaCota[];
  limite?: number;
  alerta?: number;
}) {
  const usadas = contarCotaNotaas(notas);
  const restantes = Math.max(limite - usadas, 0);
  const percentual = limite > 0 ? Math.min(100, Math.round((usadas / limite) * 100)) : 0;
  const cheia = usadas >= limite;
  const emAlerta = !cheia && usadas >= alerta;
  const mesAtual = new Date().toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });

  const caixa = cheia
    ? 'border-red-200 bg-red-50'
    : emAlerta
      ? 'border-amber-200 bg-amber-50'
      : 'border-zinc-200 bg-white';
  const barra = cheia ? 'bg-red-500' : emAlerta ? 'bg-amber-500' : 'bg-emerald-700';
  const numero = cheia
    ? 'text-red-700'
    : emAlerta
      ? 'text-amber-800'
      : 'text-emerald-950';

  return (
    <section
      aria-label="Cota de notas da Notaas no mês"
      className={`rounded-2xl border p-4 shadow-sm ${caixa}`}
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[11px] font-black uppercase tracking-wider text-zinc-500">
          Cota Notaas — plano grátis
        </h3>
        <span className={`font-serif text-2xl font-black ${numero}`}>
          {usadas} de {limite}
        </span>
        <span className="text-xs font-bold text-zinc-500">
          notas de produção em {mesAtual}
        </span>
        <span className="text-xs font-bold text-zinc-500">
          {cheia
            ? 'cota do mês cheia'
            : restantes === 1
              ? 'resta 1 nota neste mês'
              : `restam ${restantes} notas neste mês`}
        </span>
      </div>

      <div
        className="mt-3 h-2.5 overflow-hidden rounded-full bg-zinc-200/80"
        role="progressbar"
        aria-valuenow={usadas}
        aria-valuemin={0}
        aria-valuemax={limite}
        aria-label={`${usadas} de ${limite} notas de produção usadas neste mês`}
      >
        <div
          className={`h-full rounded-full transition-all ${barra}`}
          style={{ width: `${percentual}%` }}
        />
      </div>

      {cheia ? (
        <p className="mt-2.5 text-xs font-bold leading-relaxed text-red-700">
          A cota grátis do mês acabou: a próxima NF-e de produção pode ser recusada
          pela Notaas. Migre para o plano pago antes de emitir de novo.
        </p>
      ) : emAlerta ? (
        <p className="mt-2.5 text-xs font-bold leading-relaxed text-amber-800">
          Atenção: faltam {restantes} nota(s) para o limite grátis do mês. Se o
          ritmo continuar, vale migrar para o plano pago antes de travar uma emissão.
        </p>
      ) : null}

      <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
        Contagem do painel: notas de produção autorizadas ou canceladas emitidas
        neste mês (cancelada também consumiu cota). Homologação e rascunho não
        contam. O saldo oficial é o da Notaas — emissão feita fora do painel não
        aparece aqui.
      </p>
    </section>
  );
}
