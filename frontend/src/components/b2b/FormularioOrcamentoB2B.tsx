'use client';

import { useId, useState } from 'react';
import type { FormEvent } from 'react';

/**
 * Formulário de orçamento B2B (etapa 1 das páginas B2B).
 *
 * Reusa a captura de lead existente: POST /api/leads, que encaminha
 * para o backend (POST /api/leads) e avisa no Telegram.
 * - categoria = segmento (ex.: 'b2b-escora'), gravada no backend
 *   como segment em maiúsculas;
 * - origem = cidade/UF da obra ou fazenda (campo location do lead);
 * - origemVenda = origem oficial registrada (ex.: 'b2b-escora'),
 *   para o funil separar o lead B2B do varejo;
 * - aceite = texto do consentimento marcado, gravado no lead.
 *
 * Sem promessa de prazo, estoque ou desconto: quantidade e cidade
 * são pedidas justamente para a cotação ser feita caso a caso.
 */

export type SegmentoB2B = 'b2b-escora' | 'b2b-rodovias' | 'b2b-pecuaria';

export const TEXTO_ACEITE_B2B =
  'Autorizo a Ark Eucalipto a entrar em contato comigo por WhatsApp, ' +
  'telefone e e-mail para tratar deste orçamento e de propostas ' +
  'comerciais relacionadas a ele. Posso pedir o cancelamento desse ' +
  'contato a qualquer momento.';

const WHATSAPP_OFICIAL = '5577998060448';

const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
];

export interface FormularioOrcamentoB2BProps {
  /** Categoria do lead, ex.: 'b2b-escora'. */
  segmento: SegmentoB2B;
  /** Origem oficial registrada no lead, ex.: 'b2b-escora'. */
  origemVenda: SegmentoB2B;
  /** Opções do campo "O que você precisa" (produto/bitola). */
  produtoOpcoes: string[];
  /** Mensagem pré-preenchida do botão de WhatsApp. */
  whatsappMensagem: string;
  /** Título exibido acima do formulário. */
  titulo: string;
}

type EstadoEnvio = 'idle' | 'enviando' | 'sucesso' | 'erro';

interface Campos {
  empresa: string;
  contato: string;
  whatsapp: string;
  email: string;
  cidade: string;
  uf: string;
  produto: string;
  quantidade: string;
  mensagem: string;
  aceite: boolean;
}

const CAMPOS_INICIAIS: Campos = {
  empresa: '',
  contato: '',
  whatsapp: '',
  email: '',
  cidade: '',
  uf: '',
  produto: '',
  quantidade: '',
  mensagem: '',
  aceite: false,
};

/** Só os dígitos, sem o DDI 55 quando ele vem junto (12/13 dígitos). */
function digitosTelefone(valor: string): string {
  const digitos = valor.replace(/\D/g, '');
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')) {
    return digitos.slice(2);
  }
  return digitos;
}

/** Máscara (00) 00000-0000 / (00) 0000-0000 conforme digita. */
function mascararTelefone(valor: string): string {
  const digitos = digitosTelefone(valor).slice(0, 11);
  if (digitos.length <= 2) return digitos ? `(${digitos}` : '';
  if (digitos.length <= 6) return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
  if (digitos.length <= 10) {
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  }
  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
}

const classeInput =
  'min-h-[44px] w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 ' +
  'text-base text-zinc-900 placeholder:text-zinc-400 ' +
  'focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/30 ' +
  'disabled:opacity-60';
const classeRotulo = 'mb-1 block text-sm font-medium text-zinc-800';
const classeErro = 'mt-1 text-sm text-red-700';

export default function FormularioOrcamentoB2B({
  segmento,
  origemVenda,
  produtoOpcoes,
  whatsappMensagem,
  titulo,
}: FormularioOrcamentoB2BProps) {
  const idBase = useId();
  const [campos, setCampos] = useState<Campos>(CAMPOS_INICIAIS);
  const [erros, setErros] = useState<Partial<Record<keyof Campos, string>>>({});
  const [estado, setEstado] = useState<EstadoEnvio>('idle');
  const [erroEnvio, setErroEnvio] = useState('');

  const enviando = estado === 'enviando';
  const linkWhatsApp = `https://wa.me/${WHATSAPP_OFICIAL}?text=${encodeURIComponent(whatsappMensagem)}`;

  function atualizar<K extends keyof Campos>(campo: K, valor: Campos[K]) {
    setCampos((atual) => ({ ...atual, [campo]: valor }));
    setErros((atual) => ({ ...atual, [campo]: undefined }));
  }

  function validar(): boolean {
    const novosErros: Partial<Record<keyof Campos, string>> = {};
    if (!campos.empresa.trim()) novosErros.empresa = 'Informe o nome da empresa.';
    if (!campos.contato.trim()) novosErros.contato = 'Informe o nome de quem fala com a Ark.';
    const digitos = digitosTelefone(campos.whatsapp);
    if (digitos.length !== 10 && digitos.length !== 11) {
      novosErros.whatsapp = 'Informe um WhatsApp válido com DDD (10 ou 11 dígitos).';
    }
    if (campos.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(campos.email.trim())) {
      novosErros.email = 'Confira o e-mail informado ou deixe o campo em branco.';
    }
    if (!campos.cidade.trim()) novosErros.cidade = 'Informe a cidade da obra ou da fazenda.';
    if (!campos.uf) novosErros.uf = 'Selecione a UF.';
    if (produtoOpcoes.length > 0 && !campos.produto) {
      novosErros.produto = 'Selecione o que você precisa.';
    }
    if (!campos.aceite) {
      novosErros.aceite = 'É preciso autorizar o contato para enviar o pedido de orçamento.';
    }
    setErros(novosErros);
    return Object.keys(novosErros).length === 0;
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando || !validar()) return;

    const linhasMensagem = [
      campos.produto ? `Produto de interesse: ${campos.produto}` : '',
      campos.quantidade.trim()
        ? `Quantidade estimada: ${campos.quantidade.trim()}`
        : '',
      campos.mensagem.trim() ? `Mensagem: ${campos.mensagem.trim()}` : '',
    ].filter(Boolean);

    setEstado('enviando');
    setErroEnvio('');
    try {
      const resposta = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: campos.contato.trim(),
          empresa: campos.empresa.trim(),
          telefone: digitosTelefone(campos.whatsapp),
          email: campos.email.trim() || undefined,
          categoria: segmento,
          origem: `${campos.cidade.trim()}/${campos.uf}`,
          mensagem: linhasMensagem.join('\n'),
          origemVenda,
          aceite: { texto: TEXTO_ACEITE_B2B },
        }),
      });
      const dados = await resposta.json().catch(() => null);
      if (!resposta.ok || dados?.success === false) {
        throw new Error(
          typeof dados?.error === 'string'
            ? dados.error
            : 'Não foi possível enviar agora. Tente novamente ou fale com a Ark no WhatsApp.'
        );
      }
      setEstado('sucesso');
    } catch (erro) {
      setEstado('erro');
      setErroEnvio(
        erro instanceof Error && erro.message
          ? erro.message
          : 'Não foi possível enviar agora. Tente novamente ou fale com a Ark no WhatsApp.'
      );
    }
  }

  if (estado === 'sucesso') {
    return (
      <section
        aria-live="polite"
        className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-zinc-900 sm:p-6"
      >
        <h2 className="text-xl font-semibold text-emerald-900">{titulo}</h2>
        <p className="mt-2 text-base">
          Pedido de orçamento recebido. A equipe da Ark Eucalipto entra em
          contato pelo WhatsApp informado para montar a cotação da sua
          empresa.
        </p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <a
            href={linkWhatsApp}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-700 px-5 py-2 text-base font-semibold text-white hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-700/40"
          >
            Falar no WhatsApp
          </a>
          <button
            type="button"
            onClick={() => {
              setCampos(CAMPOS_INICIAIS);
              setErros({});
              setEstado('idle');
            }}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-emerald-700 px-5 py-2 text-base font-semibold text-emerald-800 hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-700/40"
          >
            Enviar outra solicitação
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 text-zinc-900 shadow-sm sm:p-6">
      <h2 className="text-xl font-semibold">{titulo}</h2>
      <p className="mt-1 text-base text-zinc-600">
        Preencha os dados da empresa e do que você precisa. A Ark monta a
        cotação para a sua obra ou fazenda e responde pelo WhatsApp.
      </p>

      <form onSubmit={enviar} noValidate className="mt-5 space-y-4">
        <div>
          <label htmlFor={`${idBase}-empresa`} className={classeRotulo}>
            Empresa *
          </label>
          <input
            id={`${idBase}-empresa`}
            name="empresa"
            type="text"
            autoComplete="organization"
            value={campos.empresa}
            onChange={(e) => atualizar('empresa', e.target.value)}
            disabled={enviando}
            aria-invalid={Boolean(erros.empresa)}
            className={classeInput}
            placeholder="Nome da empresa"
          />
          {erros.empresa ? <p className={classeErro}>{erros.empresa}</p> : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${idBase}-contato`} className={classeRotulo}>
              Seu nome *
            </label>
            <input
              id={`${idBase}-contato`}
              name="contato"
              type="text"
              autoComplete="name"
              value={campos.contato}
              onChange={(e) => atualizar('contato', e.target.value)}
              disabled={enviando}
              aria-invalid={Boolean(erros.contato)}
              className={classeInput}
              placeholder="Quem fala com a Ark"
            />
            {erros.contato ? <p className={classeErro}>{erros.contato}</p> : null}
          </div>
          <div>
            <label htmlFor={`${idBase}-whatsapp`} className={classeRotulo}>
              WhatsApp com DDD *
            </label>
            <input
              id={`${idBase}-whatsapp`}
              name="whatsapp"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={campos.whatsapp}
              onChange={(e) => atualizar('whatsapp', mascararTelefone(e.target.value))}
              disabled={enviando}
              aria-invalid={Boolean(erros.whatsapp)}
              className={classeInput}
              placeholder="(77) 90000-0000"
            />
            {erros.whatsapp ? <p className={classeErro}>{erros.whatsapp}</p> : null}
          </div>
        </div>

        <div>
          <label htmlFor={`${idBase}-email`} className={classeRotulo}>
            E-mail (opcional)
          </label>
          <input
            id={`${idBase}-email`}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={campos.email}
            onChange={(e) => atualizar('email', e.target.value)}
            disabled={enviando}
            aria-invalid={Boolean(erros.email)}
            className={classeInput}
            placeholder="compras@suaempresa.com.br"
          />
          {erros.email ? <p className={classeErro}>{erros.email}</p> : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
          <div>
            <label htmlFor={`${idBase}-cidade`} className={classeRotulo}>
              Cidade da obra ou da fazenda *
            </label>
            <input
              id={`${idBase}-cidade`}
              name="cidade"
              type="text"
              autoComplete="address-level2"
              value={campos.cidade}
              onChange={(e) => atualizar('cidade', e.target.value)}
              disabled={enviando}
              aria-invalid={Boolean(erros.cidade)}
              className={classeInput}
              placeholder="Ex.: Vitória da Conquista"
            />
            {erros.cidade ? <p className={classeErro}>{erros.cidade}</p> : null}
          </div>
          <div>
            <label htmlFor={`${idBase}-uf`} className={classeRotulo}>
              UF *
            </label>
            <select
              id={`${idBase}-uf`}
              name="uf"
              value={campos.uf}
              onChange={(e) => atualizar('uf', e.target.value)}
              disabled={enviando}
              aria-invalid={Boolean(erros.uf)}
              className={classeInput}
            >
              <option value="">Selecione</option>
              {UFS.map((uf) => (
                <option key={uf} value={uf}>
                  {uf}
                </option>
              ))}
            </select>
            {erros.uf ? <p className={classeErro}>{erros.uf}</p> : null}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${idBase}-produto`} className={classeRotulo}>
              O que você precisa *
            </label>
            <select
              id={`${idBase}-produto`}
              name="produto"
              value={campos.produto}
              onChange={(e) => atualizar('produto', e.target.value)}
              disabled={enviando}
              aria-invalid={Boolean(erros.produto)}
              className={classeInput}
            >
              <option value="">Selecione</option>
              {produtoOpcoes.map((opcao) => (
                <option key={opcao} value={opcao}>
                  {opcao}
                </option>
              ))}
            </select>
            {erros.produto ? <p className={classeErro}>{erros.produto}</p> : null}
          </div>
          <div>
            <label htmlFor={`${idBase}-quantidade`} className={classeRotulo}>
              Quantidade estimada
            </label>
            <input
              id={`${idBase}-quantidade`}
              name="quantidade"
              type="text"
              inputMode="numeric"
              value={campos.quantidade}
              onChange={(e) => atualizar('quantidade', e.target.value)}
              disabled={enviando}
              className={classeInput}
              placeholder="Ex.: 500 peças"
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${idBase}-mensagem`} className={classeRotulo}>
            Mensagem (opcional)
          </label>
          <textarea
            id={`${idBase}-mensagem`}
            name="mensagem"
            rows={3}
            value={campos.mensagem}
            onChange={(e) => atualizar('mensagem', e.target.value)}
            disabled={enviando}
            className={`${classeInput} min-h-[88px]`}
            placeholder="Conte o que a obra ou a fazenda precisa"
          />
        </div>

        <div>
          <label
            htmlFor={`${idBase}-aceite`}
            className="flex min-h-[44px] cursor-pointer items-start gap-3 text-sm text-zinc-700"
          >
            <input
              id={`${idBase}-aceite`}
              name="aceite"
              type="checkbox"
              checked={campos.aceite}
              onChange={(e) => atualizar('aceite', e.target.checked)}
              disabled={enviando}
              aria-invalid={Boolean(erros.aceite)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-700"
            />
            <span>{TEXTO_ACEITE_B2B} *</span>
          </label>
          {erros.aceite ? <p className={classeErro}>{erros.aceite}</p> : null}
        </div>

        {estado === 'erro' && erroEnvio ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-base text-red-800"
          >
            {erroEnvio}
          </p>
        ) : null}

        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="submit"
            disabled={enviando}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-emerald-700 px-5 py-2 text-base font-semibold text-white hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-700/40 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {enviando ? 'Enviando…' : 'Pedir orçamento'}
          </button>
          <a
            href={linkWhatsApp}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-emerald-700 px-5 py-2 text-base font-semibold text-emerald-800 hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-700/40"
          >
            Pedir pelo WhatsApp
          </a>
        </div>
      </form>
    </section>
  );
}
