'use client';

// ============================================================
// 💳 Checkout — /checkout
// ============================================================
// 1. O cliente preenche os dados e escolhe retirada ou entrega.
// 2. O site cria o pedido no servidor (POST /api/pedidos) — os
//    preços são validados no servidor, nunca no navegador.
// 3. O site cria o Pix no Mercado Pago (POST /api/pedidos/:id/
//    pagamento-pix) e mostra o QR code + código copia e cola.
// 4. Quando o pagamento é confirmado (webhook), o pedido muda
//    para PAGAMENTO_CONFIRMADO e o cliente vê a confirmação.
// Frete (v1): retirada no pátio é grátis; entrega tem frete
// "a combinar" após o pedido — ver README-ETAPA4.md.

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Copy, Check, Clock, QrCode, Truck, Store, RefreshCw } from 'lucide-react';
import { useCarrinho } from '@/contexts/CarrinhoContext';
import { formatarCentavos } from '@/lib/precos';
import {
  somenteDigitos,
  cpfValido,
  emailValido,
  mascararCpf,
  mascararTelefone,
  mascararCep,
} from '@/lib/validacao';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface DadosPix {
  pedidoId: string;
  numero: string;
  totalCentavos: number;
  pagamentoId: string;
  qrCode: string;
  qrCodeBase64: string | null;
  dataExpiracao: string;
}

function formatarTempoRestante(expiracao: string, agora: number): string {
  const resto = Math.max(0, Math.floor((new Date(expiracao).getTime() - agora) / 1000));
  const min = Math.floor(resto / 60);
  const seg = resto % 60;
  return `${String(min).padStart(2, '0')}:${String(seg).padStart(2, '0')}`;
}

export default function CheckoutPage() {
  const router = useRouter();
  const { itens, totalCentavos, limpar } = useCarrinho();

  // --- Formulário ---
  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  // Sem opção pré-selecionada: o cliente TEM que escolher retirada
  // ou entrega para continuar (antes a retirada já vinha marcada e
  // o formulário de endereço passava batido).
  const [entrega, setEntrega] = useState<'RETIRADA' | 'ENTREGA' | null>(null);
  // Busca de endereço pelo CEP (ViaCEP, pública e sem chave).
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [cepErro, setCepErro] = useState('');
  const cepBuscadoRef = useRef('');
  const [cep, setCep] = useState('');
  const [logradouro, setLogradouro] = useState('');
  const [numeroEndereco, setNumeroEndereco] = useState('');
  const [complemento, setComplemento] = useState('');
  const [bairro, setBairro] = useState('');
  const [cidade, setCidade] = useState('');
  const [uf, setUf] = useState('');
  const [observacoes, setObservacoes] = useState('');

  // --- Fluxo ---
  const [etapa, setEtapa] = useState<'formulario' | 'pix'>('formulario');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [pedidoId, setPedidoId] = useState('');
  const [pix, setPix] = useState<DadosPix | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [verificando, setVerificando] = useState(false);
  const [agora, setAgora] = useState(Date.now());
  const [pixExpirado, setPixExpirado] = useState(false);
  const codigoRef = useRef<HTMLTextAreaElement>(null);
  // Último pedido aguardando pagamento (para voltar ao Pix se a página for atualizada)
  const [ultimoPedidoId, setUltimoPedidoId] = useState('');

  useEffect(() => {
    try {
      setUltimoPedidoId(localStorage.getItem('ark_eucalipto_ultimo_pedido') || '');
    } catch {
      setUltimoPedidoId('');
    }
  }, []);

  // Relógio do prazo do Pix
  useEffect(() => {
    if (etapa !== 'pix' || !pix) return;
    const t = setInterval(() => {
      const agoraMs = Date.now();
      setAgora(agoraMs);
      if (new Date(pix.dataExpiracao).getTime() <= agoraMs) setPixExpirado(true);
    }, 1000);
    return () => clearInterval(t);
  }, [etapa, pix]);

  // Preenche rua, bairro, cidade e UF pelo CEP. Não sobrescreve o
  // número nem o complemento (o ViaCEP não os devolve).
  const buscarEnderecoPorCep = async (cepDigitos: string) => {
    if (cepDigitos.length !== 8) return;
    setBuscandoCep(true);
    setCepErro('');
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cepDigitos}/json/`);
      const dados = await res.json().catch(() => ({}));
      if (!res.ok || (dados as any)?.erro) {
        setCepErro('CEP não encontrado — preencha o endereço manualmente.');
        return;
      }
      const d = dados as any;
      if (d?.logradouro) setLogradouro(d.logradouro);
      if (d?.bairro) setBairro(d.bairro);
      if (d?.localidade) setCidade(d.localidade);
      if (d?.uf) setUf(String(d.uf).toUpperCase());
    } catch {
      setCepErro('Não foi possível buscar o endereço — preencha manualmente.');
    } finally {
      setBuscandoCep(false);
    }
  };

  // Dispara a busca quando o CEP completa 8 dígitos (uma só vez
  // por CEP, para não refazer a chamada a cada tecla).
  const aoDigitarCep = (valorMascarado: string) => {
    setCep(valorMascarado);
    const digitos = somenteDigitos(valorMascarado);
    if (digitos.length === 8 && cepBuscadoRef.current !== digitos) {
      cepBuscadoRef.current = digitos;
      buscarEnderecoPorCep(digitos);
    }
  };

  const validarFormulario = (): string | null => {
    if (nome.trim().length < 2) return 'Informe seu nome completo.';
    if (!cpfValido(cpf)) return 'CPF inválido. Confira os 11 dígitos.';
    if (somenteDigitos(telefone).length < 10) return 'Informe um telefone/WhatsApp válido com DDD.';
    if (!emailValido(email)) return 'Informe um e-mail válido.';
    if (itens.length === 0) return 'Seu carrinho está vazio.';
    if (!entrega) return 'Escolha retirada no pátio ou entrega.';
    if (entrega === 'ENTREGA') {
      if (somenteDigitos(cep).length !== 8) return 'Informe um CEP válido (8 dígitos).';
      if (!logradouro.trim() || !numeroEndereco.trim() || !bairro.trim() || !cidade.trim() || !uf.trim()) {
        return 'Preencha o endereço completo para entrega (rua, número, bairro, cidade e UF).';
      }
    }
    return null;
  };

  const gerarPix = async (idPedido: string): Promise<DadosPix> => {
    const res = await fetch(`${API_URL}/api/pedidos/${idPedido}/pagamento-pix`, { method: 'POST' });
    const dados = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(dados?.error || 'Não foi possível gerar o Pix. Tente novamente.');
    }
    return dados as DadosPix;
  };

  const handleFinalizar = async (e: React.FormEvent) => {
    e.preventDefault();
    const erroValidacao = validarFormulario();
    if (erroValidacao) {
      setErro(erroValidacao);
      return;
    }
    setErro('');
    setEnviando(true);
    try {
      // 1) Cria o pedido (preços validados no servidor)
      const resPedido = await fetch(`${API_URL}/api/pedidos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itens: itens.map((i) => ({ produtoId: i.id, quantidade: i.quantidade })),
          comprador: {
            nome: nome.trim(),
            cpf: somenteDigitos(cpf),
            telefone: somenteDigitos(telefone),
            email: email.trim().toLowerCase(),
          },
          entrega,
          endereco:
            entrega === 'ENTREGA'
              ? {
                  cep: somenteDigitos(cep),
                  logradouro: logradouro.trim(),
                  numero: numeroEndereco.trim(),
                  complemento: complemento.trim(),
                  bairro: bairro.trim(),
                  cidade: cidade.trim(),
                  uf: uf.trim().toUpperCase(),
                }
              : null,
          observacoes: observacoes.trim(),
        }),
      });
      const pedido = await resPedido.json().catch(() => ({}));
      if (!resPedido.ok) {
        throw new Error(pedido?.error || 'Não foi possível criar o pedido. Tente novamente.');
      }

      // 2) Cria o Pix do pedido
      const dadosPix = await gerarPix(pedido.id);
      setPedidoId(pedido.id);
      setPix(dadosPix);
      setPixExpirado(false);
      setEtapa('pix');
      // Guarda o pedido para voltar ao Pix se a página for atualizada
      try {
        localStorage.setItem('ark_eucalipto_ultimo_pedido', pedido.id);
        setUltimoPedidoId(pedido.id);
      } catch {
        // Sem localStorage, o Pix continua na tela até atualizar a página.
      }
      limpar();
    } catch (err: any) {
      setErro(err?.message || 'Erro ao finalizar a compra. Tente novamente.');
    } finally {
      setEnviando(false);
    }
  };

  const handleCopiarCodigo = async () => {
    if (!pix?.qrCode) return;
    try {
      await navigator.clipboard.writeText(pix.qrCode);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 3000);
    } catch {
      // Fallback para navegadores sem acesso à área de transferência
      codigoRef.current?.select();
      document.execCommand('copy');
      setCopiado(true);
      setTimeout(() => setCopiado(false), 3000);
    }
  };

  const handleVerificarPagamento = async () => {
    if (!pedidoId) return;
    setVerificando(true);
    try {
      const res = await fetch(`${API_URL}/api/pedidos/${pedidoId}`);
      const pedido = await res.json().catch(() => ({}));
      if (res.ok && pedido?.status === 'PAGAMENTO_CONFIRMADO') {
        router.push(`/pedido/${pedidoId}`);
      } else {
        setErro('Pagamento ainda não confirmado. Se você já pagou, aguarde alguns segundos e toque de novo.');
      }
    } catch {
      setErro('Não foi possível verificar o pagamento agora. Tente de novo.');
    } finally {
      setVerificando(false);
    }
  };

  const handleGerarNovoPix = async () => {
    if (!pedidoId) return;
    setEnviando(true);
    setErro('');
    try {
      const dadosPix = await gerarPix(pedidoId);
      setPix(dadosPix);
      setPixExpirado(false);
    } catch (err: any) {
      setErro(err?.message || 'Não foi possível gerar um novo Pix.');
    } finally {
      setEnviando(false);
    }
  };

  // --- Carrinho vazio ---
  if (itens.length === 0 && etapa === 'formulario') {
    return (
      <div className="bg-white min-h-screen text-zinc-800 antialiased">
        <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-6">
          <h1 className="text-2xl font-serif font-black text-zinc-900">Seu carrinho está vazio</h1>
          <p className="text-sm text-zinc-500">Adicione produtos ao carrinho antes de finalizar a compra.</p>
          {ultimoPedidoId && (
            <p className="text-sm bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800">
              Você tem um pedido aguardando pagamento.{' '}
              <Link href={`/pedido/${ultimoPedidoId}`} className="font-black underline underline-offset-2">
                Ver pedido e pagar o Pix
              </Link>
            </p>
          )}
          <Link
            href="/produtos"
            className="inline-flex items-center gap-1.5 text-xs font-black text-white uppercase tracking-wider bg-zinc-900 px-5 py-3.5 rounded-xl hover:bg-emerald-700 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Ver produtos
          </Link>
        </div>
      </div>
    );
  }

  // --- Tela do Pix ---
  if (etapa === 'pix' && pix) {
    return (
      <div className="bg-white min-h-screen text-zinc-800 antialiased selection:bg-emerald-50 selection:text-emerald-800">
        <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
          <h1 className="text-2xl md:text-3xl font-serif font-black text-zinc-900 leading-tight">
            Pague com Pix — pedido {pix.numero}
          </h1>
          <p className="text-sm text-zinc-500 leading-relaxed">
            Escaneie o QR code com o app do seu banco ou copie o código abaixo. O pedido é
            confirmado automaticamente assim que o pagamento cair.
          </p>

          <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-6 space-y-5 text-center">
            <p className="text-3xl font-black text-emerald-800">{formatarCentavos(pix.totalCentavos)}</p>

            {pixExpirado ? (
              <div className="space-y-3">
                <p className="text-sm font-bold text-rose-600">O prazo deste Pix expirou.</p>
                <button
                  type="button"
                  onClick={handleGerarNovoPix}
                  disabled={enviando}
                  className="inline-flex items-center gap-2 bg-emerald-700 text-white hover:bg-emerald-800 px-6 py-3.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors disabled:opacity-50"
                >
                  <RefreshCw className="w-4 h-4" /> Gerar novo Pix
                </button>
              </div>
            ) : (
              <>
                {pix.qrCodeBase64 ? (
                  <img
                    src={`data:image/png;base64,${pix.qrCodeBase64}`}
                    alt="QR code do Pix"
                    className="w-56 h-56 mx-auto bg-white border border-zinc-200 rounded-2xl p-2"
                  />
                ) : (
                  <div className="w-56 h-56 mx-auto bg-white border border-zinc-200 rounded-2xl flex items-center justify-center">
                    <QrCode className="w-16 h-16 text-zinc-300" />
                  </div>
                )}

                <p className="text-sm font-bold text-zinc-700 flex items-center justify-center gap-1.5">
                  <Clock className="w-4 h-4 text-emerald-700" />
                  Expira em {formatarTempoRestante(pix.dataExpiracao, agora)}
                </p>

                <div className="space-y-2 text-left">
                  <label className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                    Código copia e cola
                  </label>
                  <textarea
                    ref={codigoRef}
                    readOnly
                    rows={3}
                    value={pix.qrCode}
                    className="w-full p-3 bg-white border border-zinc-200 rounded-xl text-xs font-mono text-zinc-600 resize-none focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopiarCodigo}
                    className="w-full bg-zinc-900 text-white hover:bg-emerald-700 py-3.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-2"
                  >
                    {copiado ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copiado ? 'Código copiado!' : 'Copiar código Pix'}
                  </button>
                </div>
              </>
            )}
          </div>

          {erro && (
            <p className="text-sm font-bold text-rose-600 bg-rose-50 border border-rose-100 rounded-xl p-4">{erro}</p>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={handleVerificarPagamento}
              disabled={verificando}
              className="flex-1 bg-emerald-700 text-white hover:bg-emerald-800 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors disabled:opacity-50"
            >
              {verificando ? 'Verificando...' : 'Já paguei — verificar pagamento'}
            </button>
            <Link
              href={`/pedido/${pedidoId}`}
              className="flex-1 bg-zinc-100 text-zinc-800 hover:bg-zinc-200 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors flex items-center justify-center"
            >
              Ver pedido
            </Link>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed text-center">
            Prefere pagar de outro jeito ou ficou com dúvida?{' '}
            <a
              href={`https://wa.me/5577998060448?text=${encodeURIComponent(`Olá! Fiz o pedido ${pix.numero} e preciso de ajuda com o pagamento.`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 text-emerald-700"
            >
              Chama no WhatsApp (77) 99806-0448
            </a>
            .
          </p>
        </div>
      </div>
    );
  }

  // --- Formulário do checkout ---
  return (
    <div className="bg-white min-h-screen text-zinc-800 antialiased selection:bg-emerald-50 selection:text-emerald-800">
      <div className="max-w-7xl mx-auto px-4 py-8">
        <Link
          href="/carrinho"
          className="inline-flex items-center gap-1.5 text-xs font-black text-zinc-500 uppercase tracking-wider hover:text-emerald-700 transition-colors mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar ao carrinho
        </Link>

        <h1 className="text-2xl md:text-3xl font-serif font-black text-zinc-900 leading-tight mb-8">
          Finalizar compra
        </h1>

        <form onSubmit={handleFinalizar} className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            {/* Seus dados */}
            <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-6 space-y-4">
              <h2 className="text-sm font-black uppercase tracking-wider text-zinc-700">Seus dados</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor="nome" className="text-[10px] font-black uppercase text-zinc-400">Nome completo *</label>
                  <input id="nome" type="text" required value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: João da Silva" className="w-full p-3 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600" />
                </div>
                <div className="space-y-1">
                  <label htmlFor="cpf" className="text-[10px] font-black uppercase text-zinc-400">CPF *</label>
                  <input id="cpf" type="text" inputMode="numeric" required value={cpf} onChange={(e) => setCpf(mascararCpf(e.target.value))} placeholder="000.000.000-00" className="w-full p-3 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600" />
                </div>
                <div className="space-y-1">
                  <label htmlFor="telefone" className="text-[10px] font-black uppercase text-zinc-400">Telefone / WhatsApp *</label>
                  <input id="telefone" type="tel" inputMode="numeric" required value={telefone} onChange={(e) => setTelefone(mascararTelefone(e.target.value))} placeholder="(77) 99999-9999" className="w-full p-3 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600" />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor="email" className="text-[10px] font-black uppercase text-zinc-400">E-mail *</label>
                  <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" className="w-full p-3 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600" />
                  <p className="text-[11px] text-zinc-400">O comprovante do Pix vai para este e-mail.</p>
                </div>
              </div>
            </div>

            {/* Retirada ou entrega */}
            <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-6 space-y-4">
              <h2 className="text-sm font-black uppercase tracking-wider text-zinc-700">Retirada ou entrega *</h2>
              {!entrega && (
                <p className="text-[11px] font-bold text-amber-700">Escolha uma das opções para continuar.</p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => { setEntrega('RETIRADA'); setErro(''); }}
                  aria-pressed={entrega === 'RETIRADA'}
                  className={`p-4 rounded-xl border text-left space-y-1 transition-all ${entrega === 'RETIRADA' ? 'bg-emerald-50 border-emerald-600 ring-1 ring-emerald-600' : 'bg-white border-zinc-200 hover:border-zinc-300'}`}
                >
                  <span className="flex items-center gap-2 text-sm font-black text-zinc-900">
                    <Store className="w-4 h-4 text-emerald-700" /> Retirada no pátio
                  </span>
                  <span className="block text-xs text-zinc-500">Vitória da Conquista - BA · Grátis</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setEntrega('ENTREGA'); setErro(''); }}
                  aria-pressed={entrega === 'ENTREGA'}
                  className={`p-4 rounded-xl border text-left space-y-1 transition-all ${entrega === 'ENTREGA' ? 'bg-emerald-50 border-emerald-600 ring-1 ring-emerald-600' : 'bg-white border-zinc-200 hover:border-zinc-300'}`}
                >
                  <span className="flex items-center gap-2 text-sm font-black text-zinc-900">
                    <Truck className="w-4 h-4 text-emerald-700" /> Entrega
                  </span>
                  <span className="block text-xs text-zinc-500">Frete a combinar após o pedido</span>
                </button>
              </div>

              {entrega === 'ENTREGA' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="space-y-1">
                    <label htmlFor="cep" className="text-[10px] font-black uppercase text-zinc-400">CEP *</label>
                    <input id="cep" type="text" inputMode="numeric" required={entrega === 'ENTREGA'} value={cep} onChange={(e) => aoDigitarCep(mascararCep(e.target.value))} onBlur={() => { const digitos = somenteDigitos(cep); if (digitos.length === 8 && cepBuscadoRef.current !== digitos) { cepBuscadoRef.current = digitos; buscarEnderecoPorCep(digitos); } }} placeholder="00000-000" className="w-full p-3 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600" />
                    {buscandoCep && <p className="text-[11px] text-zinc-400">Buscando endereço pelo CEP...</p>}
                    {cepErro && <p className="text-[11px] font-bold text-rose-600">{cepErro}</p>}
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="cidade" className="text-[10px] font-black uppercase text-zinc-400">Cidade *</label>
                    <input id="cidade" type="text" required={entrega === 'ENTREGA'} value={cidade} onChange={(e) => setCidade(e.target.value)} placeholder="Ex: Vitória da Conquista" className="w-full p-3 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600" />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label htmlFor="logradouro" className="text-[10px] font-black uppercase text-zinc-400">Rua / Avenida *</label>
                    <input id="logradouro" type="text" required={entrega === 'ENTREGA'} value={logradouro} onChange={(e) => setLogradouro(e.target.value)} placeholder="Ex: Av. Guanambi" className="w-full p-3 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600" />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="numero-endereco" className="text-[10px] font-black uppercase text-zinc-400">Número *</label>
                    <input id="numero-endereco" type="text" required={entrega === 'ENTREGA'} value={numeroEndereco} onChange={(e) => setNumeroEndereco(e.target.value)} placeholder="Ex: 3583" className="w-full p-3 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600" />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="bairro" className="text-[10px] font-black uppercase text-zinc-400">Bairro *</label>
                    <input id="bairro" type="text" required={entrega === 'ENTREGA'} value={bairro} onChange={(e) => setBairro(e.target.value)} placeholder="Ex: Centro" className="w-full p-3 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600" />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="complemento" className="text-[10px] font-black uppercase text-zinc-400">Complemento</label>
                    <input id="complemento" type="text" value={complemento} onChange={(e) => setComplemento(e.target.value)} placeholder="Ex: Fazenda Santa Rita" className="w-full p-3 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600" />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="uf" className="text-[10px] font-black uppercase text-zinc-400">UF *</label>
                    <input id="uf" type="text" required={entrega === 'ENTREGA'} value={uf} onChange={(e) => setUf(e.target.value.toUpperCase().slice(0, 2))} placeholder="BA" className="w-full p-3 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600" />
                  </div>
                  <p className="sm:col-span-2 text-[11px] text-zinc-400 leading-relaxed">
                    O frete da entrega é combinado com a Ark após o pedido — o valor do pedido aqui
                    não inclui frete. A equipe entra em contato no seu WhatsApp para combinar
                    valor e prazo antes de despachar.
                  </p>
                </div>
              )}
            </div>

            {/* Observações */}
            <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-6 space-y-4">
              <h2 className="text-sm font-black uppercase tracking-wider text-zinc-700">Observações (opcional)</h2>
              <textarea
                rows={2}
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Ex: preciso da carga até sexta-feira; deixar na portaria da fazenda..."
                className="w-full p-3 bg-white border border-zinc-200 rounded-xl text-sm resize-none focus:outline-none focus:border-emerald-600"
              />
            </div>

            {erro && (
              <p className="text-sm font-bold text-rose-600 bg-rose-50 border border-rose-100 rounded-xl p-4">{erro}</p>
            )}
          </div>

          {/* Resumo do pedido */}
          <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-6 space-y-4 h-fit lg:sticky lg:top-32">
            <h2 className="text-sm font-black uppercase tracking-wider text-zinc-700">Resumo do pedido</h2>
            <div className="space-y-2">
              {itens.map((item) => (
                <div key={item.id} className="flex justify-between text-sm gap-3">
                  <span className="text-zinc-600 truncate">
                    {item.quantidade}x {item.titulo}
                  </span>
                  <span className="font-bold text-zinc-900 whitespace-nowrap">
                    {formatarCentavos(item.precoCentavos * item.quantidade)}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex justify-between text-sm border-t border-zinc-200 pt-3">
              <span className="text-zinc-500">Subtotal</span>
              <span className="font-black text-zinc-900">{formatarCentavos(totalCentavos)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500">Frete</span>
              <span className="font-bold text-zinc-700 text-right">
                {entrega === 'RETIRADA' ? 'Grátis (retirada)' : entrega === 'ENTREGA' ? 'A combinar' : 'A escolher'}
              </span>
            </div>
            <div className="flex justify-between text-base border-t border-zinc-200 pt-4">
              <span className="font-black text-zinc-900">Total</span>
              <span className="font-black text-emerald-800 text-lg">{formatarCentavos(totalCentavos)}</span>
            </div>
            <button
              type="submit"
              disabled={enviando}
              className="w-full bg-emerald-700 text-white hover:bg-emerald-800 py-4 rounded-xl text-sm font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
            >
              <QrCode className="w-4 h-4" /> {enviando ? 'Gerando Pix...' : 'Gerar Pix e pagar'}
            </button>
            <p className="text-[11px] text-zinc-400 leading-relaxed text-center">
              Pagamento via Pix (Mercado Pago). Seus dados são usados só para este pedido,
              conforme a{' '}
              <Link href="/politica-de-privacidade" className="underline underline-offset-2 text-emerald-700">
                Política de Privacidade
              </Link>
              .
            </p>
          </div>
        </form>

        {/* Popup de erro: a mensagem de validação ficava escondida no
            fim do formulário — o popup garante que o cliente a veja
            na hora, com um botão para fechar. */}
        {etapa === 'formulario' && erro && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
            onClick={() => setErro('')}
          >
            <div
              className="w-full max-w-sm bg-white rounded-2xl p-6 space-y-4 text-center shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-sm font-bold text-rose-600 leading-relaxed">{erro}</p>
              <button
                type="button"
                onClick={() => setErro('')}
                className="w-full bg-emerald-700 text-white hover:bg-emerald-800 py-3.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
