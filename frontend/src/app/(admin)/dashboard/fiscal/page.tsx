'use client';

// ============================================================
// 🧾 FISCAL (NF-e) — preparação (Módulo Comercial, Etapa 3)
// ------------------------------------------------------------
// Cadastro fiscal da empresa e dos produtos do catálogo,
// pré-preenchido com a configuração lida do SG Master Web
// (17/12/2026). A emissão mora na tela Notas Fiscais
// (Etapa 4, via Notaas); aqui fica a configuração, incluindo
// o ambiente homologação/produção.
//
// Contrato da API (base /api/fiscal, via apiFetch, só admin):
//  GET /                  → { empresa, empresaConfigurada, produtos }
//  PUT /empresa           → salva dados fiscais da empresa
//  PUT /produtos/:id      → salva fiscal de um produto
// ============================================================

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle, Loader2, RefreshCw, Save, X } from 'lucide-react';
import { apiFetch } from '@/services/api';

interface EnderecoFiscal {
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  cep: string;
  codigoIbge: string;
}

interface EmpresaFiscal {
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  inscricaoEstadual: string;
  regime: string;
  crt: number;
  endereco: EnderecoFiscal;
  serieNfe: number;
  ambienteNfe: 'homologacao' | 'producao';
  naturezaPadrao: 'VENDA_CONTRIBUINTE' | 'VENDA_USUARIO_FINAL';
  informacoesAdicionaisPadrao: string;
  atualizadoEm: string | null;
}

interface FiscalProduto {
  produtoId: string;
  ncm: string;
  cfopDentroUf: string;
  cfopForaUf: string;
  csosn: string;
  origem: string;
  unidade: string;
  cest: string;
  gtin: string;
  pisCst: string;
  cofinsCst: string;
  ipiEnquadramento: string;
  atualizadoEm: string | null;
}

interface ProdutoFiscal {
  produtoId: string;
  titulo: string;
  oculto: boolean;
  configurado: boolean;
  fiscal: FiscalProduto;
}

const inputClasse =
  'w-full min-h-11 px-3 py-2.5 rounded-xl border border-zinc-200 bg-white text-base sm:text-sm text-zinc-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100';
const rotuloClasse = 'block text-[11px] font-black uppercase tracking-wider text-zinc-500 mb-1';
const botaoSalvarClasse =
  'min-h-11 inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider px-4 rounded-xl transition-all shadow-sm';

const somenteDigitos = (v: string) => v.replace(/\D/g, '');

function mascararCnpj(v: string): string {
  const d = somenteDigitos(v).slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

function mascararCep(v: string): string {
  const d = somenteDigitos(v).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export default function FiscalPage() {
  const [carregando, setCarregando] = useState(true);
  const [erroLista, setErroLista] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState<EmpresaFiscal | null>(null);
  const [empresaConfigurada, setEmpresaConfigurada] = useState(false);
  const [produtos, setProdutos] = useState<ProdutoFiscal[]>([]);
  const [salvandoEmpresa, setSalvandoEmpresa] = useState(false);
  const [salvandoProduto, setSalvandoProduto] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErroLista(false);
    try {
      const res = await apiFetch('/api/fiscal');
      if (!res.ok) throw new Error('falha');
      const dados = await res.json();
      setEmpresa(dados.empresa);
      setEmpresaConfigurada(dados.empresaConfigurada === true);
      setProdutos(Array.isArray(dados.produtos) ? dados.produtos : []);
    } catch {
      setErroLista(true);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const mudarEmpresa = (campo: keyof EmpresaFiscal, valor: string | number) =>
    setEmpresa((atual) => (atual ? { ...atual, [campo]: valor } : atual));

  const mudarEndereco = (campo: keyof EnderecoFiscal, valor: string) =>
    setEmpresa((atual) =>
      atual ? { ...atual, endereco: { ...atual.endereco, [campo]: valor } } : atual
    );

  const mudarFiscal = (produtoId: string, campo: keyof FiscalProduto, valor: string) =>
    setProdutos((atual) =>
      atual.map((p) =>
        p.produtoId === produtoId ? { ...p, fiscal: { ...p.fiscal, [campo]: valor } } : p
      )
    );

  async function salvarEmpresa() {
    if (!empresa) return;
    setSalvandoEmpresa(true);
    try {
      const res = await apiFetch('/api/fiscal/empresa', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(empresa),
      });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(dados.error || 'Não foi possível salvar os dados da empresa.');
      setEmpresa(dados.empresa);
      setEmpresaConfigurada(true);
      setAviso('Dados fiscais da empresa salvos.');
    } catch (e: any) {
      setAviso(e?.message || 'Não foi possível salvar os dados da empresa.');
    } finally {
      setSalvandoEmpresa(false);
    }
  }

  async function salvarProduto(produto: ProdutoFiscal) {
    setSalvandoProduto(produto.produtoId);
    try {
      const res = await apiFetch(`/api/fiscal/produtos/${encodeURIComponent(produto.produtoId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(produto.fiscal),
      });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(dados.error || 'Não foi possível salvar o fiscal do produto.');
      setProdutos((atual) =>
        atual.map((p) =>
          p.produtoId === produto.produtoId
            ? { ...p, configurado: true, fiscal: dados.fiscal }
            : p
        )
      );
      setAviso(`Fiscal salvo: ${produto.titulo}.`);
    } catch (e: any) {
      setAviso(e?.message || 'Não foi possível salvar o fiscal do produto.');
    } finally {
      setSalvandoProduto(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-2xl font-black text-emerald-950 tracking-tight">Fiscal (NF-e)</h1>
          <p className="text-xs text-zinc-500 font-medium mt-0.5">
            Preparação da NF-e do pátio · dados da empresa e dos produtos
          </p>
        </div>
        <button
          type="button"
          onClick={carregar}
          className="min-h-11 inline-flex items-center gap-1.5 bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-xs font-bold px-4 rounded-xl transition-all"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Atualizar
        </button>
      </div>

      <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold px-4 py-3 rounded-2xl">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          Esta tela só prepara o cadastro — nenhuma nota é emitida aqui. A emissão é a próxima
          etapa, depois de contratar a API fiscal. Os valores vieram da configuração do SG Master
          e devem ser confirmados pelo contador antes da primeira nota.
        </span>
      </div>

      {aviso && (
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold px-4 py-3 rounded-2xl">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{aviso}</span>
          <button type="button" aria-label="Fechar aviso" onClick={() => setAviso(null)} className="min-h-11 min-w-11 flex items-center justify-center">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {carregando ? (
        <div className="bg-white border border-zinc-200 rounded-2xl p-10 text-center text-zinc-500 text-sm font-medium flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando configuração fiscal...
        </div>
      ) : erroLista || !empresa ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-rose-800 text-sm font-bold">
          Não foi possível carregar a configuração fiscal. Confira se o servidor está no ar e
          toque em Atualizar.
        </div>
      ) : (
        <>
          {/* Dados da empresa */}
          <section className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif text-lg font-black text-emerald-950 flex-1">Dados da empresa</h2>
              {!empresaConfigurada && (
                <span className="text-[11px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 px-2.5 py-1 rounded-full">
                  Padrão do SG — ainda não salvo
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={rotuloClasse}>Razão social</label>
                <input className={inputClasse} value={empresa.razaoSocial} onChange={(e) => mudarEmpresa('razaoSocial', e.target.value)} />
              </div>
              <div>
                <label className={rotuloClasse}>Nome fantasia</label>
                <input className={inputClasse} value={empresa.nomeFantasia} onChange={(e) => mudarEmpresa('nomeFantasia', e.target.value)} />
              </div>
              <div>
                <label className={rotuloClasse}>CNPJ</label>
                <input className={inputClasse} inputMode="numeric" value={mascararCnpj(empresa.cnpj)} onChange={(e) => mudarEmpresa('cnpj', somenteDigitos(e.target.value))} />
              </div>
              <div>
                <label className={rotuloClasse}>Inscrição estadual</label>
                <input className={inputClasse} value={empresa.inscricaoEstadual} onChange={(e) => mudarEmpresa('inscricaoEstadual', e.target.value.toUpperCase())} placeholder="Número ou ISENTO" />
              </div>
              <div>
                <label className={rotuloClasse}>Regime</label>
                <input className={inputClasse} value={empresa.regime} onChange={(e) => mudarEmpresa('regime', e.target.value)} />
              </div>
              <div>
                <label className={rotuloClasse}>CRT</label>
                <select className={inputClasse} value={empresa.crt} onChange={(e) => mudarEmpresa('crt', Number(e.target.value))}>
                  <option value={1}>1 — Simples Nacional</option>
                  <option value={2}>2 — Simples Nacional (excesso de sublimite)</option>
                  <option value={3}>3 — Regime normal</option>
                  <option value={4}>4 — MEI</option>
                </select>
              </div>
              <div>
                <label className={rotuloClasse}>Série da NF-e (painel Ark)</label>
                <input className={inputClasse} inputMode="numeric" value={empresa.serieNfe} onChange={(e) => mudarEmpresa('serieNfe', Number(somenteDigitos(e.target.value) || 0))} />
                <p className="text-[11px] text-zinc-500 font-medium mt-1">
                  Série própria do pátio, diferente da série 3 que o SG usa na sociedade.
                </p>
              </div>
              <div>
                <label className={rotuloClasse}>Ambiente de emissão</label>
                <select className={inputClasse} value={empresa.ambienteNfe || 'homologacao'} onChange={(e) => mudarEmpresa('ambienteNfe', e.target.value)}>
                  <option value="homologacao">Homologação (teste, sem valor fiscal)</option>
                  <option value="producao">Produção (nota valendo)</option>
                </select>
                <p className="text-[11px] font-medium mt-1">
                  {(empresa.ambienteNfe || 'homologacao') === 'producao' ? (
                    <span className="text-red-700 font-black">PRODUÇÃO: as notas emitidas valem fiscalmente.</span>
                  ) : (
                    <span className="text-amber-700 font-black">HOMOLOGAÇÃO: notas de teste, sem valor fiscal. Só vire para produção depois da nota de teste e da conferência do contador — e promova o projeto na Notaas para o mesmo ambiente.</span>
                  )}
                </p>
              </div>
              <div>
                <label className={rotuloClasse}>Natureza padrão</label>
                <select className={inputClasse} value={empresa.naturezaPadrao} onChange={(e) => mudarEmpresa('naturezaPadrao', e.target.value)}>
                  <option value="VENDA_USUARIO_FINAL">Venda usuário final</option>
                  <option value="VENDA_CONTRIBUINTE">Venda contribuinte do ICMS</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className={rotuloClasse}>Endereço fiscal — logradouro</label>
                <input className={inputClasse} value={empresa.endereco.logradouro} onChange={(e) => mudarEndereco('logradouro', e.target.value)} />
              </div>
              <div>
                <label className={rotuloClasse}>Número</label>
                <input className={inputClasse} value={empresa.endereco.numero} onChange={(e) => mudarEndereco('numero', e.target.value)} />
              </div>
              <div>
                <label className={rotuloClasse}>Complemento</label>
                <input className={inputClasse} value={empresa.endereco.complemento} onChange={(e) => mudarEndereco('complemento', e.target.value)} />
              </div>
              <div>
                <label className={rotuloClasse}>Bairro</label>
                <input className={inputClasse} value={empresa.endereco.bairro} onChange={(e) => mudarEndereco('bairro', e.target.value)} />
              </div>
              <div>
                <label className={rotuloClasse}>CEP</label>
                <input className={inputClasse} inputMode="numeric" value={mascararCep(empresa.endereco.cep)} onChange={(e) => mudarEndereco('cep', somenteDigitos(e.target.value))} />
              </div>
              <div>
                <label className={rotuloClasse}>Cidade</label>
                <input className={inputClasse} value={empresa.endereco.cidade} onChange={(e) => mudarEndereco('cidade', e.target.value)} />
              </div>
              <div>
                <label className={rotuloClasse}>UF</label>
                <input className={inputClasse} maxLength={2} value={empresa.endereco.uf} onChange={(e) => mudarEndereco('uf', e.target.value.toUpperCase())} />
              </div>
              <div>
                <label className={rotuloClasse}>Código IBGE do município</label>
                <input className={inputClasse} inputMode="numeric" value={empresa.endereco.codigoIbge} onChange={(e) => mudarEndereco('codigoIbge', somenteDigitos(e.target.value))} />
              </div>
            </div>

            <div>
              <label className={rotuloClasse}>Informações adicionais padrão da nota</label>
              <textarea
                className={`${inputClasse} min-h-20`}
                value={empresa.informacoesAdicionaisPadrao}
                onChange={(e) => mudarEmpresa('informacoesAdicionaisPadrao', e.target.value)}
                placeholder="Texto que sai em toda NF-e (opcional)"
              />
            </div>

            <button type="button" onClick={salvarEmpresa} disabled={salvandoEmpresa} className={botaoSalvarClasse}>
              {salvandoEmpresa ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Salvar dados da empresa
            </button>
          </section>

          {/* Fiscal dos produtos */}
          <section className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div>
              <h2 className="font-serif text-lg font-black text-emerald-950">Fiscal dos produtos</h2>
              <p className="text-xs text-zinc-500 font-medium mt-0.5">
                Um cadastro por produto do catálogo. PIS/COFINS CST 99 e IPI enquadramento 99,
                como no SG, ficam gravados junto.
              </p>
            </div>

            {produtos.length === 0 ? (
              <p className="text-sm text-zinc-500 font-medium">
                Nenhum produto no catálogo ainda. Cadastre em Madeiras e Estoque e volte aqui.
              </p>
            ) : (
              produtos.map((produto) => (
                <div key={produto.produtoId} className="border border-zinc-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-black text-zinc-800 flex-1 min-w-0">{produto.titulo}</h3>
                    {produto.oculto && (
                      <span className="text-[11px] font-black uppercase tracking-wider bg-zinc-100 text-zinc-600 px-2.5 py-1 rounded-full">Oculto na loja</span>
                    )}
                    {!produto.configurado && (
                      <span className="text-[11px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 px-2.5 py-1 rounded-full">Padrão do SG — não salvo</span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className={rotuloClasse}>NCM</label>
                      <input className={inputClasse} inputMode="numeric" maxLength={8} value={produto.fiscal.ncm} onChange={(e) => mudarFiscal(produto.produtoId, 'ncm', somenteDigitos(e.target.value))} />
                    </div>
                    <div>
                      <label className={rotuloClasse}>CFOP dentro da BA</label>
                      <input className={inputClasse} inputMode="numeric" maxLength={4} value={produto.fiscal.cfopDentroUf} onChange={(e) => mudarFiscal(produto.produtoId, 'cfopDentroUf', somenteDigitos(e.target.value))} />
                    </div>
                    <div>
                      <label className={rotuloClasse}>CFOP fora da BA</label>
                      <input className={inputClasse} inputMode="numeric" maxLength={4} value={produto.fiscal.cfopForaUf} onChange={(e) => mudarFiscal(produto.produtoId, 'cfopForaUf', somenteDigitos(e.target.value))} />
                    </div>
                    <div>
                      <label className={rotuloClasse}>CSOSN</label>
                      <input className={inputClasse} inputMode="numeric" maxLength={3} value={produto.fiscal.csosn} onChange={(e) => mudarFiscal(produto.produtoId, 'csosn', somenteDigitos(e.target.value))} />
                    </div>
                    <div>
                      <label className={rotuloClasse}>Origem</label>
                      <input className={inputClasse} inputMode="numeric" maxLength={1} value={produto.fiscal.origem} onChange={(e) => mudarFiscal(produto.produtoId, 'origem', somenteDigitos(e.target.value))} />
                    </div>
                    <div>
                      <label className={rotuloClasse}>Unidade</label>
                      <input className={inputClasse} maxLength={6} value={produto.fiscal.unidade} onChange={(e) => mudarFiscal(produto.produtoId, 'unidade', e.target.value.toUpperCase())} />
                    </div>
                    <div>
                      <label className={rotuloClasse}>CEST (opcional)</label>
                      <input className={inputClasse} inputMode="numeric" maxLength={7} value={produto.fiscal.cest} onChange={(e) => mudarFiscal(produto.produtoId, 'cest', somenteDigitos(e.target.value))} />
                    </div>
                    <div>
                      <label className={rotuloClasse}>GTIN (opcional)</label>
                      <input className={inputClasse} inputMode="numeric" maxLength={14} value={produto.fiscal.gtin} onChange={(e) => mudarFiscal(produto.produtoId, 'gtin', somenteDigitos(e.target.value))} />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => salvarProduto(produto)}
                    disabled={salvandoProduto === produto.produtoId}
                    className={botaoSalvarClasse}
                  >
                    {salvandoProduto === produto.produtoId ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Salvar fiscal
                  </button>
                </div>
              ))
            )}
          </section>
        </>
      )}
    </div>
  );
}
