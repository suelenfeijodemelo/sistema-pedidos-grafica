import { useEffect, useState } from 'react';
import { Botao, Campo, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { salvarSessao } from '../services/apiClient';
import { authService } from '../services/cardgrafService';
import type { Usuario } from '../types';
import { dataBR } from '../utils/format';

const ROTULO_PERFIL: Record<string, string> = {
  admin: 'Administradora',
  atendente: 'Atendente',
  cliente: 'Cliente',
};

/**
 * "Meu perfil" para todos os perfis (administradora, atendente e
 * cliente): mostra todos os dados da conta, edita os campos
 * permitidos e troca a senha. O e-mail só a administradora altera —
 * para atendente/cliente o campo fica desabilitado com a explicação.
 */
export function MeuPerfil({
  usuario,
  aoAtualizarUsuario,
}: {
  usuario: Usuario;
  aoAtualizarUsuario: (u: Usuario, token?: string) => void;
}) {
  const toasts = useToasts();
  const [perfil, setPerfil] = useState<Usuario>(usuario);
  const [nome, setNome] = useState(usuario.name ?? '');
  const [email, setEmail] = useState(usuario.email ?? '');
  const [whatsapp, setWhatsapp] = useState(usuario.whatsapp ?? '');
  const [endereco, setEndereco] = useState(usuario.address ?? '');
  const [documento, setDocumento] = useState(usuario.document ?? '');
  const [nascimento, setNascimento] = useState(usuario.birthDate ?? '');
  const [estadoCivil, setEstadoCivil] = useState(usuario.maritalStatus ?? '');
  const [tipoPessoa, setTipoPessoa] = useState(usuario.personType ?? '');
  const [salvando, setSalvando] = useState(false);
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [trocandoSenha, setTrocandoSenha] = useState(false);
  const ehAdmin = perfil.role === 'admin';

  function preencher(u: Usuario) {
    setPerfil(u);
    setNome(u.name ?? '');
    setEmail(u.email ?? '');
    setWhatsapp(u.whatsapp ?? '');
    setEndereco(u.address ?? '');
    setDocumento(u.document ?? '');
    setNascimento(u.birthDate ?? '');
    setEstadoCivil(u.maritalStatus ?? '');
    setTipoPessoa(u.personType ?? '');
  }

  useEffect(() => {
    authService
      .meuPerfil()
      .then((r) => preencher(r.user))
      .catch((erro) => toasts.erro(erro, 'Não foi possível carregar seu perfil'));
  }, []);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (ehAdmin && email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      toasts.erro(new Error('Informe um e-mail válido.'), 'E-mail inválido');
      return;
    }
    setSalvando(true);
    try {
      const dados: Record<string, unknown> = {
        name: nome,
        whatsapp: whatsapp || null,
        address: endereco || null,
        document: documento || null,
        birthDate: nascimento || null,
        maritalStatus: estadoCivil || null,
        personType: tipoPessoa || null,
      };
      // E-mail só vai no pedido quando é a administradora (o servidor
      // bloqueia atendente/cliente; aqui o campo já vem desabilitado).
      if (ehAdmin) dados.email = email.trim() || null;
      const resposta = await authService.atualizarMeuPerfil(dados);
      preencher(resposta.user);
      aoAtualizarUsuario(resposta.user);
      toasts.sucesso('Perfil atualizado!');
    } catch (err) {
      toasts.erro(err, 'Não foi possível salvar o perfil');
    } finally {
      setSalvando(false);
    }
  }

  async function trocarSenha(e: React.FormEvent) {
    e.preventDefault();
    if (novaSenha !== confirmarSenha) {
      toasts.erro(new Error('A nova senha e a confirmação não são iguais.'), 'Senhas diferentes');
      return;
    }
    setTrocandoSenha(true);
    try {
      const resposta = await authService.alterarSenha({
        currentPassword: senhaAtual,
        newPassword: novaSenha,
      });
      // Sessão nova: atualiza o token guardado sem deslogar a pessoa.
      salvarSessao(resposta.token, resposta.user);
      preencher(resposta.user);
      aoAtualizarUsuario(resposta.user, resposta.token);
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmarSenha('');
      toasts.sucesso('Senha alterada com sucesso!');
    } catch (err) {
      toasts.erro(err, 'Não foi possível alterar a senha');
    } finally {
      setTrocandoSenha(false);
    }
  }

  const permissaoExcluir =
    perfil.role === 'admin'
      ? 'Pode excluir pedidos em qualquer status'
      : perfil.role === 'atendente'
        ? perfil.canDelete
          ? 'Pode excluir pedidos cancelados'
          : 'Sem permissão para excluir pedidos'
        : 'Não pode excluir pedidos';

  const dadosConta: { rotulo: string; valor: string }[] = [
    { rotulo: 'Nome', valor: perfil.name || '—' },
    { rotulo: 'Usuário', valor: perfil.username ? `@${perfil.username}` : '—' },
    {
      rotulo: 'E-mail',
      valor: perfil.email
        ? `${perfil.email} (${perfil.emailVerified ? 'verificado' : 'não verificado'})`
        : 'não cadastrado',
    },
    { rotulo: 'Perfil', valor: ROTULO_PERFIL[perfil.role] ?? perfil.role },
    { rotulo: 'WhatsApp', valor: perfil.whatsapp || 'não informado' },
    { rotulo: 'Endereço', valor: perfil.address || 'não informado' },
    { rotulo: 'CPF/CNPJ', valor: perfil.document || 'não informado' },
    {
      rotulo: 'Data de nascimento',
      valor: perfil.birthDate ? dataBR(perfil.birthDate) : 'não informada',
    },
    { rotulo: 'Estado civil', valor: perfil.maritalStatus || 'não informado' },
    {
      rotulo: 'Tipo de pessoa',
      valor:
        perfil.personType === 'fisica'
          ? 'Pessoa física'
          : perfil.personType === 'juridica'
            ? 'Pessoa jurídica'
            : perfil.personType || 'não informado',
    },
    {
      rotulo: 'Termos/LGPD',
      valor: perfil.lgpdAcceptedAt
        ? `aceito em ${dataBR(perfil.lgpdAcceptedAt)}`
        : 'ainda não aceito',
    },
    {
      rotulo: 'Conta criada em',
      valor: perfil.createdAt ? dataBR(perfil.createdAt) : 'não informado',
    },
    { rotulo: 'Permissão de excluir', valor: permissaoExcluir },
  ];

  return (
    <div className="space-y-3">
      <section
        className="cg-card min-w-0 rounded-3xl p-4 shadow sm:p-5 lg:p-6"
        aria-label="Meu perfil"
      >
        <h2 className="cg-titulo">Meu perfil</h2>
        <p className="cg-descricao">
          {perfil.name} • {ROTULO_PERFIL[perfil.role] ?? perfil.role}
          {perfil.email
            ? perfil.emailVerified
              ? ' • e-mail verificado ✓'
              : ' • e-mail não verificado'
            : ' • e-mail não cadastrado'}
        </p>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
          {dadosConta.map((item) => (
            <div key={item.rotulo} className="min-w-0 border-b cg-borda pb-1.5">
              <dt className="cg-descricao">{item.rotulo}</dt>
              <dd className="font-semibold break-words">{item.valor}</dd>
            </div>
          ))}
        </dl>
        {perfil.email && !perfil.emailVerified && (
          <p
            className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium break-words text-amber-950"
            role="status"
          >
            Seu e-mail ainda não foi verificado. Saia da conta e entre novamente para receber o
            código de verificação, ou fale conosco pelo botão “Fale por WhatsApp” no rodapé.
          </p>
        )}
      </section>

      <form
        onSubmit={salvar}
        className="cg-card min-w-0 space-y-3 rounded-3xl p-4 shadow sm:p-5 lg:p-6"
        aria-label="Editar meus dados"
      >
        <h3 className="cg-titulo">Editar meus dados</h3>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Campo rotulo="Nome">
            <input
              className={classeInput}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              required
              autoComplete="name"
            />
          </Campo>
          <Campo rotulo="Usuário (não muda)">
            <input
              className={classeInput}
              value={perfil.username ?? ''}
              disabled
              aria-describedby="ajuda-usuario"
            />
          </Campo>
          <div className="min-w-0">
            <Campo rotulo={ehAdmin ? 'E-mail' : 'E-mail (somente leitura)'}>
              <input
                type="email"
                className={classeInput}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={!ehAdmin}
                placeholder="não cadastrado"
                autoComplete="email"
                inputMode="email"
                aria-describedby={ehAdmin ? undefined : 'ajuda-email'}
              />
            </Campo>
            {!ehAdmin && (
              <p id="ajuda-email" className="cg-descricao mt-1">
                Só a administradora pode alterar o e-mail. Se precisar trocar, fale conosco pelo
                botão “Fale por WhatsApp” no rodapé.
              </p>
            )}
            {ehAdmin && (
              <p className="cg-descricao mt-1">
                {perfil.email
                  ? perfil.emailVerified
                    ? 'E-mail verificado.'
                    : 'E-mail ainda não verificado.'
                  : 'Nenhum e-mail cadastrado ainda.'}
              </p>
            )}
          </div>
          <Campo rotulo="WhatsApp">
            <input
              className={classeInput}
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="(81) 90000-0000"
              autoComplete="tel"
            />
          </Campo>
          <Campo rotulo="Endereço">
            <input
              className={classeInput}
              value={endereco}
              onChange={(e) => setEndereco(e.target.value)}
              autoComplete="street-address"
            />
          </Campo>
          <Campo rotulo="CPF/CNPJ">
            <input
              className={classeInput}
              value={documento}
              onChange={(e) => setDocumento(e.target.value)}
            />
          </Campo>
          <Campo rotulo="Data de nascimento">
            <input
              type="date"
              className={classeInput}
              value={nascimento}
              onChange={(e) => setNascimento(e.target.value)}
            />
          </Campo>
          <Campo rotulo="Estado civil">
            <select
              className={classeInput}
              value={estadoCivil}
              onChange={(e) => setEstadoCivil(e.target.value)}
            >
              <option value="">Não informado</option>
              {['Solteiro(a)', 'Casado(a)', 'Divorciado(a)', 'Viúvo(a)', 'União estável'].map(
                (op) => (
                  <option key={op}>{op}</option>
                ),
              )}
            </select>
          </Campo>
          <Campo rotulo="Tipo de pessoa">
            <select
              className={classeInput}
              value={tipoPessoa}
              onChange={(e) => setTipoPessoa(e.target.value)}
            >
              <option value="">Não informado</option>
              <option value="fisica">Pessoa física</option>
              <option value="juridica">Pessoa jurídica</option>
            </select>
          </Campo>
        </div>
        <p id="ajuda-usuario" className="cg-descricao">
          O usuário de entrada não muda; você também pode entrar usando seu e-mail.
        </p>
        <Botao type="submit" className="min-h-11 w-full sm:w-auto" disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar meus dados'}
        </Botao>
      </form>

      <form
        onSubmit={trocarSenha}
        className="cg-card min-w-0 space-y-3 rounded-3xl p-4 shadow sm:p-5 lg:p-6"
        aria-label="Alterar senha"
      >
        <h3 className="cg-titulo">Alterar senha</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo rotulo="Senha atual">
            <input
              type="password"
              className={classeInput}
              value={senhaAtual}
              onChange={(e) => setSenhaAtual(e.target.value)}
              required
              autoComplete="current-password"
            />
          </Campo>
          <Campo rotulo="Nova senha">
            <input
              type="password"
              className={classeInput}
              value={novaSenha}
              onChange={(e) => setNovaSenha(e.target.value)}
              required
              autoComplete="new-password"
            />
          </Campo>
          <Campo rotulo="Confirmar nova senha">
            <input
              type="password"
              className={classeInput}
              value={confirmarSenha}
              onChange={(e) => setConfirmarSenha(e.target.value)}
              required
              autoComplete="new-password"
            />
          </Campo>
        </div>
        <Botao type="submit" className="min-h-11 w-full sm:w-auto" disabled={trocandoSenha}>
          {trocandoSenha ? 'Alterando...' : 'Alterar senha'}
        </Botao>
        <p className="cg-descricao">Ao trocar, você continua logado(a) neste aparelho.</p>
      </form>
    </div>
  );
}
