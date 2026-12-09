import type { EtiquetaPromocao } from '@/lib/produtos-padrao';

type Props = {
  etiqueta?: EtiquetaPromocao | null;
  className?: string;
};

/**
 * Etiqueta de promoção em formato de folha (tag), igual à referência
 * aprovada pelo dono: folha com cantos opostos arredondados, borda
 * pontilhada dourada por dentro, furinho com anel vermelho e cordão
 * marrom, texto em serif itálico dourado. Sem flor/mandala.
 * "promocao" = folha escura; "baixou-preco" = folha verde-escura.
 * O cordão sai do furo para cima; por isso o componente precisa de
 * ~28px livres acima dele dentro da foto (posição padrão top-8).
 */
export default function EtiquetaPromocao({ etiqueta, className = 'top-8 left-3' }: Props) {
  if (etiqueta !== 'promocao' && etiqueta !== 'baixou-preco') return null;

  const folha =
    etiqueta === 'promocao'
      ? 'from-[#232733] to-[#14161f]'
      : 'from-[#1d4d2b] to-[#0f2e1a]';
  const texto = etiqueta === 'promocao' ? 'Promoção' : 'Baixou preço';
  const tamanhoTexto = etiqueta === 'promocao' ? 'text-[17px]' : 'text-[15px]';

  return (
    <div
      aria-label={texto}
      className={`pointer-events-none absolute z-10 h-[108px] w-[132px] scale-[0.75] origin-top-left ${className}`}
    >
      <svg
        className="absolute -top-7 -left-2 overflow-visible"
        width="56"
        height="48"
        viewBox="0 0 56 48"
        aria-hidden="true"
      >
        <path
          d="M23,41 C21,20 11,6 4,12"
          stroke="#8b5e3c"
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
      <div
        className={`absolute inset-0 rounded-[4px_54px_4px_54px] bg-gradient-to-br shadow-lg ${folha}`}
      />
      <div className="pointer-events-none absolute inset-[7px] rounded-[2px_47px_2px_47px] border-[1.5px] border-dotted border-[#d4af37]" />
      <span className="absolute left-[9px] top-[7px] z-[2] h-[13px] w-[13px] rounded-full border-[3px] border-[#aa3333] bg-white" />
      <div className="relative flex h-full items-center justify-center">
        <span className={`font-serif font-bold italic text-[#e8c15a] ${tamanhoTexto}`}>
          {texto}
        </span>
      </div>
    </div>
  );
}
