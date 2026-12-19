'use client';

// ============================================================
// 👥 ADMINISTRADORES (19/12/2026) — só o dono vê e acessa
// (menu e rota barrados no layout; a API barra com 403).
//
// - Meus dados: nome, e-mail e senha do dono. Troca de e-mail
//   e de senha exige a senha atual digitada nesta tela —
//   senha nunca passa por chat nem fica gravada no painel.
// - Lista: quem tem acesso, papel, permissões, status,
//   último login e quem criou.
// - Novo administrador: convite por e-mail para a pessoa
//   definir a própria senha (o dono nunca sabe a senha de
//   ninguém). Atalhos Gerente/Vendedor/Pátio ou Personalizado
//   nas caixinhas; mexer nas caixinhas vira Personalizado.
// - Editar, desativar/reativar (sessão cai na hora), reenviar
//   convite, redefinir senha (só envia link) e remover com
//   confirmação digitando o e-mail.
// - O dono não se desativa, não se remove e não edita o
//   próprio papel por aqui (trava também no servidor).
//
// Contrato: /api/admin-usuarios (GET lista; POST convite;
// PUT /:uid; PATCH /:uid/status; DELETE /:uid com
// { confirmacaoEmail }; POST /:uid/reenviar-convite;
// POST /:uid/redefinir-senha; PUT /me; POST /me/email;
// POST /me/senha). Erros vêm em { error } ou { message }.
// ============================================================

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import {
  ATALHOS_PAPEL,
  PERMISSOES,
  guardarPerfil,
  normalizarPerfil,
  obterPerfilGuardado,
  rotuloPapel,
  rotuloPermissao,
  type Papel,
  type PerfilSessao,
  type Permissao,
} from '@/lib/permissoes';

type UsuarioAdmin = {
  uid: string;
  nome: string;
  email: string;
  papel: string;
  permissoes: string[];
  ativo: boolean;
  criadoEm?: string | null;
  criadoPor?: string | null;
  ultimoLoginEm?: string | null;
};

type Aviso = { texto: string; erro: boolean } | null;

type Confirmacao =
  | { tipo: 'desativar' | 'reativar' | 'reenviar-convite' | 'redefinir-senha'; usuario: UsuarioAdmin }
  | { tipo: 'remover'; usuario: UsuarioAdmin }
  | null;

const classeInput =
  'w-full min-h-11 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base sm:text-sm text-zinc-900 placeholder-zinc-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100';
const classeRotulo = 'block text-xs font-black uppercase tracking-wider text-zinc-500 mb-1.5';
const classeBotaoPrimario =
  'min-h-11 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white transition-colors hover:bg-emerald-900 disabled:opacity-50';
const classeBotaoSecundario =
  'min-h-11 rounded-xl border border-zinc-200 bg-white px-3.5 text-xs font-bold text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50';
const classeBotaoPerigo =
  'min-h-11 rounded-xl border border-rose-200 bg-white px-3.5 text-xs font-bold text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-50';

async function lerErro(res: Response, padrao: string): Promise<string> {
  const dados = await res.json().catch(() => null);
  return dados?.error || dados?.message || padrao;
}

function formatarData(valor?: string | null): string {
  if (!valor) return '—';
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return '—';
  return data.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function emailValido(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

// Atalhos + caixinhas, usados no cadastro e na edição.
// Escolher um atalho preenche as caixinhas; mexer numa
// caixinha depois transforma o papel em Personalizado.
function SeletorAcesso({
  idBase,
  papel,
  permissoes,
  aoMudar,
}: {
  idBase: string;
  papel: Exclude<Papel, 'dono'>;
  permissoes: Permissao[];
  aoMudar: (papel: Exclude<Papel, 'dono'>, permissoes: Permissao[]) => void;
}) {
  const alternar = (permissao: Permissao) => {
    const novas = permissoes.includes(permissao)
      ? permissoes.filter((p) => p !== permissao)
      : [...permissoes, permissao];
    aoMudar('personalizado', novas);
  };

  return (
    <div>
      <span className={classeRotulo}>Nível de acesso</span>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Nível de acesso">
        {ATALHOS_PAPEL.map((atalho) => {
          const selecionado = papel === atalho.id;
          return (
            <button
              key={atalho.id}
              type="button"
              role="radio"
              aria-checked={selecionado}
              onClick={() =>
                aoMudar(
                  atalho.id,
                  atalho.id === 'personalizado' ? permissoes : [...atalho.permissoes]
                )
              }
              className={`min-h-11 rounded-xl border p-3 text-left transition-colors ${
                selecionado
                  ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-100'
                  : 'border-zinc-200 bg-white hover:bg-zinc-50'
              }`}
            >
              <span className="block text-sm font-bold text-zinc-900">{atalho.rotulo}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-zinc-500">
                {atalho.descricao}
              </span>
            </button>
          );
        })}
      </div>

      <span className={`${classeRotulo} mt-4`}>Áreas liberadas</span>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {PERMISSOES.map((permissao) => {
          const marcada = permissoes.includes(permissao.id);
          return (
            <label
              key={permissao.id}
              htmlFor={`${idBase}-${permissao.id}`}
              className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                marcada ? 'border-emerald-600 bg-emerald-50' : 'border-zinc-200 bg-white hover:bg-zinc-50'
              }`}
            >
              <input
                id={`${idBase}-${permissao.id}`}
                type="checkbox"
                checked={marcada}
                onChange={() => alternar(permissao.id)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-700"
              />
              <span className="min-w-0">
                <span className="block text-sm font-bold text-zinc-900">{permissao.rotulo}</span>
                <span className="block text-xs leading-relaxed text-zinc-500">{permissao.descricao}</span>
              </span>
            </label>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-zinc-500">
        Financeiro e Fiscal são as áreas sensíveis: só libere para quem realmente precisa.
        Configurações, backup e esta página de Administradores são sempre só do dono.
      </p>
    </div>
  );
}

export default function AdministradoresPage() {
  const [perfil, setPerfil] = useState<PerfilSessao | null>(null);
  const [usuarios, setUsuarios] = useState<UsuarioAdmin[] | null>(null);
  const [erroLista, setErroLista] = useState('');
  const [aviso, setAviso] = useState<Aviso>(null);
  const [ocupado, setOcupado] = useState(''); // ação em andamento (evita clique duplo)

  // Meus dados
  const [meuNome, setMeuNome] = useState('');
  const [novoEmail, setNovoEmail] = useState('');
  const [senhaAtualEmail, setSenhaAtualEmail] = useState('');
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');

  // Novo administrador
  const [novoNome, setNovoNome] = useState('');
  const [novoEmailAdmin, setNovoEmailAdmin] = useState('');
  const [novoPapel, setNovoPapel] = useState<Exclude<Papel, 'dono'>>('vendedor');
  const [novasPermissoes, setNovasPermissoes] = useState<Permissao[]>([
    'pedidos',
    'comercial',
    'leads_campanhas',
  ]);

  // Editar / confirmar
  const [editando, setEditando] = useState<UsuarioAdmin | null>(null);
  const [edicaoNome, setEdicaoNome] = useState('');
  const [edicaoPapel, setEdicaoPapel] = useState<Exclude<Papel, 'dono'>>('personalizado');
  const [edicaoPermissoes, setEdicaoPermissoes] = useState<Permissao[]>([]);
  const [confirmacao, setConfirmacao] = useState<Confirmacao>(null);
  const [emailConfirmacao, setEmailConfirmacao] = useState('');

  const mostrarAviso = (texto: string, erro = false) => {
    setAviso({ texto, erro });
    // O aviso fica no topo da página; sem rolar até ele, quem
    // está no formulário de baixo não vê o resultado. Com modal
    // aberto o erro aparece dentro do modal, sem rolar.
    if (!(erro && (editando || confirmacao))) {
      setTimeout(() => {
        document
          .getElementById('aviso-administradores')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 50);
    }
  };

  const carregarLista = useCallback(async () => {
    setErroLista('');
    try {
      const res = await apiFetch('/api/admin-usuarios');
      if (!res.ok) throw new Error(await lerErro(res, 'Não foi possível carregar a lista de administradores.'));
      const dados = await res.json();
      const lista: UsuarioAdmin[] = Array.isArray(dados?.usuarios) ? dados.usuarios : [];
      setUsuarios(lista);
    } catch (e: any) {
      setUsuarios(null);
      setErroLista(e?.message || 'Não foi possível carregar a lista de administradores agora.');
    }
  }, []);

  useEffect(() => {
    const guardado = obterPerfilGuardado();
    if (guardado) {
      setPerfil(guardado);
      setMeuNome(guardado.nome);
    }
    // Confirma os dados atuais no servidor (o layout já valida,
    // mas aqui o nome/e-mail exibidos precisam estar frescos).
    apiFetch('/api/auth/me')
      .then(async (res) => {
        if (!res.ok) return;
        const atual = normalizarPerfil(await res.json().catch(() => null));
        if (atual) {
          setPerfil(atual);
          setMeuNome(atual.nome);
          guardarPerfil(atual);
        }
      })
      .catch(() => undefined);
    void carregarLista();
  }, [carregarLista]);

  // ---------------- Meus dados ----------------

  const salvarMeuNome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meuNome.trim()) return mostrarAviso('Informe o seu nome.', true);
    setOcupado('meu-nome');
    setAviso(null);
    try {
      const res = await apiFetch('/api/admin-usuarios/me', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: meuNome.trim() }),
      });
      if (!res.ok) throw new Error(await lerErro(res, 'Não foi possível salvar o nome.'));
      if (perfil) {
        const atualizado = { ...perfil, nome: meuNome.trim() };
        setPerfil(atualizado);
        guardarPerfil(atualizado);
      }
      mostrarAviso('Nome atualizado.');
    } catch (err: any) {
      mostrarAviso(err?.message || 'Não foi possível salvar o nome agora.', true);
    } finally {
      setOcupado('');
    }
  };

  const trocarMeuEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailValido(novoEmail)) return mostrarAviso('Informe um e-mail novo válido.', true);
    if (perfil && novoEmail.trim().toLowerCase() === perfil.email.toLowerCase()) {
      return mostrarAviso('Esse já é o seu e-mail de login atual.', true);
    }
    if (!senhaAtualEmail) return mostrarAviso('Digite a sua senha atual para confirmar a troca de e-mail.', true);
    setOcupado('meu-email');
    setAviso(null);
    try {
      const res = await apiFetch('/api/admin-usuarios/me/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: novoEmail.trim(), senhaAtual: senhaAtualEmail }),
      });
      if (!res.ok) throw new Error(await lerErro(res, 'Não foi possível trocar o e-mail.'));
      setSenhaAtualEmail('');
      setNovoEmail('');
      mostrarAviso(
        'Troca de e-mail registrada. Confira a caixa de entrada do e-mail novo para confirmar, ' +
          'se o sistema pedir. Na próxima entrada, use o e-mail novo para fazer login — ' +
          'e se esta sessão cair, entre de novo com ele.'
      );
    } catch (err: any) {
      mostrarAviso(err?.message || 'Não foi possível trocar o e-mail agora.', true);
    } finally {
      setOcupado('');
    }
  };

  const trocarMinhaSenha = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!senhaAtual) return mostrarAviso('Digite a sua senha atual.', true);
    if (novaSenha.length < 10) return mostrarAviso('A nova senha precisa ter pelo menos 10 caracteres.', true);
    if (novaSenha !== confirmarSenha) return mostrarAviso('A confirmação não confere com a nova senha.', true);
    if (novaSenha === senhaAtual) return mostrarAviso('A nova senha é igual à atual. Escolha outra.', true);
    setOcupado('minha-senha');
    setAviso(null);
    try {
      const res = await apiFetch('/api/admin-usuarios/me/senha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ senhaAtual, novaSenha }),
      });
      if (!res.ok) throw new Error(await lerErro(res, 'Não foi possível trocar a senha.'));
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmarSenha('');
      mostrarAviso(
        'Senha trocada. As sessões antigas (outros aparelhos) foram encerradas por ' +
          'segurança. Se esta sessão cair, entre de novo com a nova senha.'
      );
    } catch (err: any) {
      mostrarAviso(err?.message || 'Não foi possível trocar a senha agora.', true);
    } finally {
      setOcupado('');
    }
  };

  // ---------------- Novo / editar ----------------

  const convidar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoNome.trim()) return mostrarAviso('Informe o nome do novo administrador.', true);
    if (!emailValido(novoEmailAdmin)) return mostrarAviso('Informe um e-mail válido para o convite.', true);
    if (novasPermissoes.length === 0) {
      return mostrarAviso('Libere pelo menos uma área para o novo administrador.', true);
    }
    setOcupado('convidar');
    setAviso(null);
    try {
      const res = await apiFetch('/api/admin-usuarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: novoNome.trim(),
          email: novoEmailAdmin.trim(),
          papel: novoPapel,
          permissoes: novasPermissoes,
        }),
      });
      if (!res.ok) throw new Error(await lerErro(res, 'Não foi possível enviar o convite.'));
      mostrarAviso(
        `Convite enviado para ${novoEmailAdmin.trim()}. A pessoa recebe um e-mail para ` +
          'definir a própria senha — você não precisa (nem deve) saber a senha dela.'
      );
      setNovoNome('');
      setNovoEmailAdmin('');
      await carregarLista();
    } catch (err: any) {
      mostrarAviso(err?.message || 'Não foi possível enviar o convite agora.', true);
    } finally {
      setOcupado('');
    }
  };

  const abrirEdicao = (usuario: UsuarioAdmin) => {
    setEditando(usuario);
    setEdicaoNome(usuario.nome);
    setEdicaoPapel(
      usuario.papel === 'gerente' || usuario.papel === 'vendedor' || usuario.papel === 'patio'
        ? usuario.papel
        : 'personalizado'
    );
    setEdicaoPermissoes(
      PERMISSOES.map((p) => p.id).filter((id) => usuario.permissoes?.includes(id))
    );
  };

  const salvarEdicao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editando) return;
    if (!edicaoNome.trim()) return mostrarAviso('Informe o nome.', true);
    if (edicaoPermissoes.length === 0) {
      return mostrarAviso('Libere pelo menos uma área, ou desative a pessoa na lista.', true);
    }
    setOcupado('editar');
    setAviso(null);
    try {
      const res = await apiFetch(`/api/admin-usuarios/${encodeURIComponent(editando.uid)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: edicaoNome.trim(),
          papel: edicaoPapel,
          permissoes: edicaoPermissoes,
        }),
      });
      if (!res.ok) throw new Error(await lerErro(res, 'Não foi possível salvar as alterações.'));
      setEditando(null);
      mostrarAviso(`Acesso de ${edicaoNome.trim()} atualizado. Vale em até 1 minuto para a pessoa.`);
      await carregarLista();
    } catch (err: any) {
      mostrarAviso(err?.message || 'Não foi possível salvar as alterações agora.', true);
    } finally {
      setOcupado('');
    }
  };

  // ---------------- Ações da lista ----------------

  const executarConfirmacao = async () => {
    if (!confirmacao) return;
    const { tipo, usuario } = confirmacao;
    const uid = encodeURIComponent(usuario.uid);
    setOcupado(tipo);
    setAviso(null);
    try {
      let res: Response;
      if (tipo === 'desativar' || tipo === 'reativar') {
        res = await apiFetch(`/api/admin-usuarios/${uid}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ativo: tipo === 'reativar' }),
        });
      } else if (tipo === 'remover') {
        res = await apiFetch(`/api/admin-usuarios/${uid}`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirmacaoEmail: emailConfirmacao.trim() }),
        });
      } else if (tipo === 'reenviar-convite') {
        res = await apiFetch(`/api/admin-usuarios/${uid}/reenviar-convite`, { method: 'POST' });
      } else {
        res = await apiFetch(`/api/admin-usuarios/${uid}/redefinir-senha`, { method: 'POST' });
      }
      if (!res.ok) throw new Error(await lerErro(res, 'Não foi possível concluir a ação.'));

      const mensagens: Record<string, string> = {
        desativar: `${usuario.nome} foi desativado(a). O login e a sessão caem na hora; o histórico fica guardado.`,
        reativar: `${usuario.nome} foi reativado(a) e já pode entrar de novo.`,
        remover: `${usuario.nome} foi removido(a) dos administradores.`,
        'reenviar-convite': `Convite reenviado para ${usuario.email}.`,
        'redefinir-senha': `Link para redefinir a senha enviado para ${usuario.email}. Só a pessoa define a nova senha.`,
      };
      setConfirmacao(null);
      setEmailConfirmacao('');
      mostrarAviso(mensagens[tipo]);
      await carregarLista();
    } catch (err: any) {
      mostrarAviso(err?.message || 'Não foi possível concluir a ação agora.', true);
    } finally {
      setOcupado('');
    }
  };

  const textosConfirmacao = (): { titulo: string; corpo: string; botao: string } => {
    if (!confirmacao) return { titulo: '', corpo: '', botao: '' };
    const { tipo, usuario } = confirmacao;
    switch (tipo) {
      case 'desativar':
        return {
          titulo: `Desativar ${usuario.nome}?`,
          corpo: 'A pessoa perde o acesso na hora: não entra mais e a sessão aberta cai. Nada é apagado — dá para reativar depois.',
          botao: 'Desativar acesso',
        };
      case 'reativar':
        return {
          titulo: `Reativar ${usuario.nome}?`,
          corpo: 'A pessoa volta a entrar com o mesmo e-mail e senha, nas áreas liberadas para ela.',
          botao: 'Reativar acesso',
        };
      case 'reenviar-convite':
        return {
          titulo: `Reenviar convite para ${usuario.nome}?`,
          corpo: `Um novo e-mail de convite vai para ${usuario.email}, para a pessoa definir a senha de acesso.`,
          botao: 'Reenviar convite',
        };
      case 'redefinir-senha':
        return {
          titulo: `Redefinir a senha de ${usuario.nome}?`,
          corpo: `Um link vai para ${usuario.email} e só a pessoa define a nova senha. Você não fica sabendo a senha dela.`,
          botao: 'Enviar link',
        };
      case 'remover':
        return {
          titulo: `Remover ${usuario.nome}?`,
          corpo: 'A conta e o cadastro de administrador são apagados e o acesso acaba na hora. Para confirmar, digite o e-mail da pessoa abaixo.',
          botao: 'Remover definitivamente',
        };
    }
  };

  const ehEu = (usuario: UsuarioAdmin) =>
    !!perfil && ((!!perfil.uid && usuario.uid === perfil.uid) || usuario.email === perfil.email);
  const ehDono = (usuario: UsuarioAdmin) => usuario.papel === 'dono';

  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl space-y-6 p-1 sm:p-2">
      <div className="min-w-0">
        <h1 className="break-words text-2xl font-serif font-black uppercase tracking-tight text-zinc-900">
          Administradores
        </h1>
        <p className="mt-0.5 text-xs text-zinc-500">
          Só você, dono, vê esta página. Aqui ficam os seus dados e quem mais pode
          entrar no painel — e em quais áreas.
        </p>
      </div>

      {perfil?.legado && (
        <p className="rounded-xl bg-amber-50 p-3 text-xs font-medium leading-relaxed text-amber-900" role="status">
          O servidor ainda não respondeu com papéis e permissões (janela de publicação).
          O menu está completo como antes, mas as ações desta página só funcionam quando
          o backend novo estiver no ar.
        </p>
      )}

      {aviso && (
        <p
          id="aviso-administradores"
          className={`rounded-xl p-3 text-sm font-medium leading-relaxed ${
            aviso.erro ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-900'
          }`}
          role="status"
        >
          {aviso.texto}
        </p>
      )}

      {/* Meus dados */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="text-xs font-black uppercase tracking-wider text-zinc-400">Meus dados</h2>
        <p className="mt-2 text-sm font-bold text-zinc-900">
          {perfil?.nome || 'Administrador'}{' '}
          <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-black uppercase tracking-wider text-emerald-900">
            Dono
          </span>
        </p>
        <p className="break-all text-xs text-zinc-500">{perfil?.email || 'E-mail não carregado'}</p>

        <form onSubmit={salvarMeuNome} className="mt-5">
          <label htmlFor="meu-nome" className={classeRotulo}>Meu nome</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="meu-nome"
              type="text"
              value={meuNome}
              onChange={(e) => setMeuNome(e.target.value)}
              autoComplete="name"
              className={classeInput}
            />
            <button type="submit" disabled={ocupado !== ''} className={`${classeBotaoPrimario} shrink-0`}>
              {ocupado === 'meu-nome' ? 'Salvando…' : 'Salvar nome'}
            </button>
          </div>
        </form>

        <div className="mt-6 grid grid-cols-1 gap-6 border-t border-zinc-100 pt-5 lg:grid-cols-2">
          <form onSubmit={trocarMeuEmail}>
            <h3 className="text-sm font-bold text-zinc-900">Trocar o e-mail de login</h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">
              Exige a senha atual. O e-mail novo pode receber uma confirmação, e a
              próxima entrada passa a ser com ele.
            </p>
            <label htmlFor="novo-email" className={`${classeRotulo} mt-3`}>E-mail novo</label>
            <input
              id="novo-email"
              type="email"
              value={novoEmail}
              onChange={(e) => setNovoEmail(e.target.value)}
              autoComplete="email"
              placeholder="novo@email.com"
              className={classeInput}
            />
            <label htmlFor="senha-atual-email" className={`${classeRotulo} mt-3`}>Senha atual</label>
            <input
              id="senha-atual-email"
              type="password"
              value={senhaAtualEmail}
              onChange={(e) => setSenhaAtualEmail(e.target.value)}
              autoComplete="current-password"
              className={classeInput}
            />
            <button type="submit" disabled={ocupado !== ''} className={`${classeBotaoPrimario} mt-3 w-full sm:w-auto`}>
              {ocupado === 'meu-email' ? 'Trocando…' : 'Trocar e-mail'}
            </button>
          </form>

          <form onSubmit={trocarMinhaSenha}>
            <h3 className="text-sm font-bold text-zinc-900">Trocar a senha</h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">
              Exige a senha atual. Ao trocar, as sessões em outros aparelhos caem
              por segurança.
            </p>
            <label htmlFor="senha-atual" className={`${classeRotulo} mt-3`}>Senha atual</label>
            <input
              id="senha-atual"
              type="password"
              value={senhaAtual}
              onChange={(e) => setSenhaAtual(e.target.value)}
              autoComplete="current-password"
              className={classeInput}
            />
            <label htmlFor="nova-senha" className={`${classeRotulo} mt-3`}>Nova senha</label>
            <input
              id="nova-senha"
              type="password"
              value={novaSenha}
              onChange={(e) => setNovaSenha(e.target.value)}
              autoComplete="new-password"
              className={classeInput}
            />
            <label htmlFor="confirmar-senha" className={`${classeRotulo} mt-3`}>Repita a nova senha</label>
            <input
              id="confirmar-senha"
              type="password"
              value={confirmarSenha}
              onChange={(e) => setConfirmarSenha(e.target.value)}
              autoComplete="new-password"
              className={classeInput}
            />
            <button type="submit" disabled={ocupado !== ''} className={`${classeBotaoPrimario} mt-3 w-full sm:w-auto`}>
              {ocupado === 'minha-senha' ? 'Trocando…' : 'Trocar senha'}
            </button>
          </form>
        </div>
      </section>

      {/* Novo administrador */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="text-xs font-black uppercase tracking-wider text-zinc-400">
          Novo administrador
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          A pessoa recebe um convite por e-mail e define a própria senha. Nunca
          compartilhe a sua senha de dono.
        </p>
        <form onSubmit={convidar} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="novo-nome" className={classeRotulo}>Nome</label>
              <input
                id="novo-nome"
                type="text"
                value={novoNome}
                onChange={(e) => setNovoNome(e.target.value)}
                autoComplete="off"
                placeholder="Nome da pessoa"
                className={classeInput}
              />
            </div>
            <div>
              <label htmlFor="novo-email-admin" className={classeRotulo}>E-mail (recebe o convite)</label>
              <input
                id="novo-email-admin"
                type="email"
                value={novoEmailAdmin}
                onChange={(e) => setNovoEmailAdmin(e.target.value)}
                autoComplete="off"
                placeholder="pessoa@email.com"
                className={classeInput}
              />
            </div>
          </div>
          <SeletorAcesso
            idBase="novo"
            papel={novoPapel}
            permissoes={novasPermissoes}
            aoMudar={(papel, permissoes) => {
              setNovoPapel(papel);
              setNovasPermissoes(permissoes);
            }}
          />
          <button type="submit" disabled={ocupado !== ''} className={`${classeBotaoPrimario} w-full sm:w-auto`}>
            {ocupado === 'convidar' ? 'Enviando convite…' : 'Enviar convite'}
          </button>
        </form>
      </section>

      {/* Lista */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-black uppercase tracking-wider text-zinc-400">
            Quem tem acesso
          </h2>
          <button type="button" onClick={() => void carregarLista()} className={classeBotaoSecundario}>
            Atualizar lista
          </button>
        </div>

        {erroLista && (
          <div className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-800" role="alert">
            <p>{erroLista}</p>
            <button type="button" onClick={() => void carregarLista()} className={`${classeBotaoSecundario} mt-2`}>
              Tentar de novo
            </button>
          </div>
        )}
        {!erroLista && usuarios === null && (
          <p className="mt-4 text-xs text-zinc-400">Carregando administradores…</p>
        )}
        {!erroLista && usuarios !== null && usuarios.length === 0 && (
          <p className="mt-4 rounded-xl border border-dashed border-zinc-200 bg-zinc-50 p-4 text-center text-xs text-zinc-400">
            Nenhum administrador cadastrado ainda.
          </p>
        )}

        {usuarios !== null && usuarios.length > 0 && (
          <ul className="mt-4 space-y-3">
            {usuarios.map((usuario) => (
              <li
                key={usuario.uid}
                className={`min-w-0 rounded-2xl border p-4 ${
                  usuario.ativo ? 'border-zinc-200 bg-white' : 'border-zinc-200 bg-zinc-50 opacity-80'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <p className="min-w-0 break-words text-sm font-bold text-zinc-900">{usuario.nome}</p>
                  {ehEu(usuario) && (
                    <span className="rounded-full bg-emerald-800 px-2 py-0.5 text-[11px] font-black uppercase tracking-wider text-white">
                      Você
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-black uppercase tracking-wider ${
                      ehDono(usuario) ? 'bg-emerald-100 text-emerald-900' : 'bg-zinc-100 text-zinc-700'
                    }`}
                  >
                    {rotuloPapel(usuario.papel)}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-black uppercase tracking-wider ${
                      usuario.ativo ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {usuario.ativo ? 'Ativo' : 'Desativado'}
                  </span>
                </div>
                <p className="mt-0.5 break-all text-xs text-zinc-500">{usuario.email}</p>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(ehDono(usuario) ? PERMISSOES.map((p) => p.id) : usuario.permissoes || []).map(
                    (permissao) => (
                      <span
                        key={permissao}
                        className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-900"
                      >
                        {rotuloPermissao(permissao)}
                      </span>
                    )
                  )}
                  {!ehDono(usuario) && (!usuario.permissoes || usuario.permissoes.length === 0) && (
                    <span className="text-[11px] font-bold text-amber-800">Nenhuma área liberada</span>
                  )}
                </div>

                <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                  Último login: {usuario.ultimoLoginEm ? formatarData(usuario.ultimoLoginEm) : 'nunca entrou'}
                  {' · '}Criado em {formatarData(usuario.criadoEm)}
                  {usuario.criadoPor ? ` por ${usuario.criadoPor}` : ''}
                </p>

                {ehDono(usuario) ? (
                  <p className="mt-3 text-xs text-zinc-500">
                    {ehEu(usuario)
                      ? 'Seus dados ficam em "Meus dados", acima. O dono não pode se desativar nem se remover por aqui.'
                      : 'Conta de dono: não pode ser editada, desativada ou removida por esta tela.'}
                  </p>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={ocupado !== ''}
                      onClick={() => abrirEdicao(usuario)}
                      className={classeBotaoSecundario}
                    >
                      Editar acesso
                    </button>
                    <button
                      type="button"
                      disabled={ocupado !== ''}
                      onClick={() => setConfirmacao({ tipo: 'reenviar-convite', usuario })}
                      className={classeBotaoSecundario}
                    >
                      Reenviar convite
                    </button>
                    <button
                      type="button"
                      disabled={ocupado !== ''}
                      onClick={() => setConfirmacao({ tipo: 'redefinir-senha', usuario })}
                      className={classeBotaoSecundario}
                    >
                      Redefinir senha
                    </button>
                    {usuario.ativo ? (
                      <button
                        type="button"
                        disabled={ocupado !== ''}
                        onClick={() => setConfirmacao({ tipo: 'desativar', usuario })}
                        className={classeBotaoPerigo}
                      >
                        Desativar
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={ocupado !== ''}
                        onClick={() => setConfirmacao({ tipo: 'reativar', usuario })}
                        className={classeBotaoSecundario}
                      >
                        Reativar
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={ocupado !== ''}
                      onClick={() => {
                        setEmailConfirmacao('');
                        setConfirmacao({ tipo: 'remover', usuario });
                      }}
                      className={classeBotaoPerigo}
                    >
                      Remover
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Modal: editar */}
      {editando && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-zinc-950/50 p-0 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl sm:p-6">
            <h2 className="font-serif text-lg font-black uppercase tracking-tight text-zinc-900">
              Editar acesso
            </h2>
            <p className="mt-0.5 break-all text-xs text-zinc-500">
              {editando.email} — o e-mail de login não muda por aqui.
            </p>
            {aviso?.erro && (
              <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-800" role="alert">
                {aviso.texto}
              </p>
            )}
            <form onSubmit={salvarEdicao} className="mt-4 space-y-4">
              <div>
                <label htmlFor="edicao-nome" className={classeRotulo}>Nome</label>
                <input
                  id="edicao-nome"
                  type="text"
                  value={edicaoNome}
                  onChange={(e) => setEdicaoNome(e.target.value)}
                  autoComplete="off"
                  className={classeInput}
                />
              </div>
              <SeletorAcesso
                idBase="edicao"
                papel={edicaoPapel}
                permissoes={edicaoPermissoes}
                aoMudar={(papel, permissoes) => {
                  setEdicaoPapel(papel);
                  setEdicaoPermissoes(permissoes);
                }}
              />
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={ocupado !== ''}
                  onClick={() => setEditando(null)}
                  className={classeBotaoSecundario}
                >
                  Cancelar
                </button>
                <button type="submit" disabled={ocupado !== ''} className={classeBotaoPrimario}>
                  {ocupado === 'editar' ? 'Salvando…' : 'Salvar acesso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: confirmação */}
      {confirmacao && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-zinc-950/50 p-0 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl sm:p-6">
            <h2 className="break-words font-serif text-lg font-black uppercase tracking-tight text-zinc-900">
              {textosConfirmacao().titulo}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600">{textosConfirmacao().corpo}</p>
            {aviso?.erro && (
              <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-800" role="alert">
                {aviso.texto}
              </p>
            )}
            {confirmacao.tipo === 'remover' && (
              <div className="mt-4">
                <label htmlFor="confirmacao-email" className={classeRotulo}>
                  Digite {confirmacao.usuario.email} para confirmar
                </label>
                <input
                  id="confirmacao-email"
                  type="email"
                  value={emailConfirmacao}
                  onChange={(e) => setEmailConfirmacao(e.target.value)}
                  autoComplete="off"
                  placeholder={confirmacao.usuario.email}
                  className={classeInput}
                />
              </div>
            )}
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={ocupado !== ''}
                onClick={() => {
                  setConfirmacao(null);
                  setEmailConfirmacao('');
                }}
                className={classeBotaoSecundario}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  ocupado !== '' ||
                  (confirmacao.tipo === 'remover' &&
                    emailConfirmacao.trim().toLowerCase() !==
                      confirmacao.usuario.email.toLowerCase())
                }
                onClick={() => void executarConfirmacao()}
                className={
                  confirmacao.tipo === 'remover' || confirmacao.tipo === 'desativar'
                    ? 'min-h-11 rounded-xl bg-rose-700 px-4 text-sm font-bold text-white transition-colors hover:bg-rose-800 disabled:opacity-50'
                    : classeBotaoPrimario
                }
              >
                {ocupado === confirmacao.tipo ? 'Aguarde…' : textosConfirmacao().botao}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
