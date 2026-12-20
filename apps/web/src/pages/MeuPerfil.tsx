import { useEffect, useState } from 'react';
import { Botao, Campo, classeInput } from '../components/ui';
import { EditorEnderecos, normalizarEnderecos } from '../components/EditorEnderecos';
import { useToasts } from '../components/Toasts';
import { salvarSessao } from '../services/apiClient';
import { authService, type DadosMeuPerfil } from '../services/cardgrafService';
import type { EnderecoUsuario, Usuario } from '../types';
import { dataBR, maiorDeIdade } from '../utils/format';

const ROTULO_PERFIL: Record<string, string> = {
  admin: 'Administradora',
  atendente: 'Atendente',
  designer: 'Designer gráfico',
  cliente: 'Cliente',
};

const emailValido = (valor: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valor.trim());

/** Endereços do perfil; conta antiga só com texto legado vira o 1º endereço. */
function enderecosDoUsuario(u: Usuario): EnderecoUsuario[] {
  if (u.addresses && u.addresses.length > 0) return normalizarEnderecos(u.addresses);
  if (u.address?.trim())
    return [
      {
        rotulo: '',
        endereco: u.address,
        cep: '',
        numero: '',
        referencia: '',
        principal: true,
      },
    ];
  return [];
}

/**
 * "Meu perfil" para todos os perfis: mostra todos os dados da conta,
 * edita os campos permitidos e troca a senha.
 *
 * Regras desta rodada:
 * - E-mail NUNCA vai no PATCH /me (nem para a administradora): a troca
 *   por conta própria é uma única vez, com código de verificação no
 *   novo e-mail; depois disso, só a administradora altera em Perfis.
 * - Nascimento (18+), estado civil e tipo de pessoa travam depois do
 *   primeiro preenchimento (só a administradora corrige em Perfis).
 * - Endereços: até 2, editáveis sempre, um principal.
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
  const [usuarioEntrada, setUsuarioEntrada] = useState(usuario.username ?? '');
  const [whatsapp, setWhatsapp] = useState(usuario.whatsapp ?? '');
  const [documento, setDocumento] = useState(usuario.document ?? '');
  const [nascimento, setNascimento] = useState(usuario.birthDate ?? '');
  const [estadoCivil, setEstadoCivil] = useState(usuario.maritalStatus ?? '');
  const [tipoPessoa, setTipoPessoa] = useState(usuario.personType ?? '');
  const [enderecos, setEnderecos] = useState<EnderecoUsuario[]>(() => enderecosDoUsuario(usuario));
  const [salvando, setSalvando] = useState(false);
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [trocandoSenha, setTrocandoSenha] = useState(false);
  // Troca única de e-mail com código.
  const [novoEmail, setNovoEmail] = useState('');
  const [codigoEmail, setCodigoEmail] = useState('');
  const [codigoPedido, setCodigoPedido] = useState(false);
  const [envioEmailConfigurado, setEnvioEmailConfigurado] = useState<boolean | null>(null);
  const [cooldownEmail, setCooldownEmail] = useState(0);
  const [trocandoEmail, setTrocandoEmail] = useState(false);
  const ehAdmin = perfil.role === 'admin';

  // Trava após a 1ª vez: usa a flag do servidor; sem flag (conta antiga),
  // valor já preenchido conta como travado.
  const nascimentoTravado = perfil.birthDateLocked ?? !!perfil.birthDate;
  const estadoCivilTravado = perfil.maritalStatusLocked ?? !!perfil.maritalStatus;
  const tipoPessoaTravado = perfil.personTypeLocked ?? !!perfil.personType;
  // Adicionar o 1º e-mail (uma vez, com código) ou confirmar a troca
  // pedida pela administradora (pendingEmail): nos dois casos o código
  // vai para o e-mail novo. Alterar e-mail já cadastrado é só com a adm.
  const podeTrocarEmail = perfil.emailChangeAvailable === true || Boolean(perfil.pendingEmail);

  function preencher(u: Usuario) {
    setPerfil(u);
    setNome(u.name ?? '');
    setUsuarioEntrada(u.username ?? '');
    setWhatsapp(u.whatsapp ?? '');
    setDocumento(u.document ?? '');
    setNascimento(u.birthDate ?? '');
    setEstadoCivil(u.maritalStatus ?? '');
    setTipoPessoa(u.personType ?? '');
    setEnderecos(enderecosDoUsuario(u));
  }

  useEffect(() => {
    authService
      .meuPerfil()
      .then((r) => preencher(r.user))
      .catch((erro) => toasts.erro(erro, 'Não foi possível carregar seu perfil'));
  }, []);

  useEffect(() => {
    if (cooldownEmail <= 0) return;
    const timer = setTimeout(() => setCooldownEmail((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldownEmail]);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (nascimento && maiorDeIdade(nascimento) === false) {
      toasts.erro(
        new Error(
          'É preciso ter 18 anos ou mais para ter conta na CardGraf SG. Confira a data de nascimento informada.',
        ),
        'Menor de 18 anos',
      );
      return;
    }
    if (nascimento && maiorDeIdade(nascimento) === null) {
      toasts.erro(new Error('Informe uma data de nascimento válida.'), 'Data inválida');
      return;
    }
    const enderecosSalvar = normalizarEnderecos(
      enderecos.filter(
        (end) => end.endereco.trim() || end.rotulo.trim() || end.cep.trim() || end.numero.trim(),
      ),
    );
    const principal = enderecosSalvar.find((end) => end.principal) ?? enderecosSalvar[0];
    if (usuarioEntrada.trim() && usuarioEntrada.trim().toLowerCase() !== perfil.username && /\s/.test(usuarioEntrada.trim())) {
      toasts.erro(
        new Error('O usuário não pode ter espaços. Use letras, números, ponto ou underline, sem espaços (ex.: maria.silva).'),
        'Usuário com espaço',
      );
      return;
    }
    const dados: DadosMeuPerfil = {
      name: nome,
      username: usuarioEntrada.trim() || undefined,
      whatsapp: whatsapp || null,
      document: documento || null,
      addresses: enderecosSalvar,
      // Legado em sincronia com o endereço principal.
      address: principal?.endereco || null,
    };
    // Campo travado não vai no pedido (não muda por aqui).
    if (!nascimentoTravado) dados.birthDate = nascimento || null;
    if (!estadoCivilTravado) dados.maritalStatus = estadoCivil || null;
    if (!tipoPessoaTravado) dados.personType = tipoPessoa || null;
    setSalvando(true);
    try {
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

  async function pedirCodigoEmail() {
    if (!emailValido(novoEmail)) {
      toasts.erro(new Error('Informe o novo e-mail válido.'), 'E-mail inválido');
      return;
    }
    if (novoEmail.trim().toLowerCase() === (perfil.email ?? '').toLowerCase()) {
      toasts.erro(new Error('Esse já é o e-mail da sua conta.'), 'Mesmo e-mail');
      return;
    }
    setTrocandoEmail(true);
    try {
      const resposta = await authService.trocarEmail(novoEmail.trim());
      setEnvioEmailConfigurado(resposta.emailDeliveryConfigured);
      setCodigoPedido(true);
      setCodigoEmail('');
      if (resposta.emailDeliveryConfigured && resposta.emailSent) {
        setCooldownEmail(60);
        toasts.sucesso(
          `Enviamos um código de 6 dígitos para ${novoEmail.trim()}. Ele vale por 30 minutos.`,
        );
      }
      if (resposta.pendingEmail)
        setPerfil((atual) => ({ ...atual, pendingEmail: resposta.pendingEmail }));
    } catch (err) {
      toasts.erro(err, 'Não foi possível pedir o código de troca de e-mail');
    } finally {
      setTrocandoEmail(false);
    }
  }

  async function confirmarCodigoEmail() {
    if (!/^\d{6}$/.test(codigoEmail.trim())) {
      toasts.erro(
        new Error('Digite o código de 6 dígitos enviado ao novo e-mail.'),
        'Código incompleto',
      );
      return;
    }
    setTrocandoEmail(true);
    try {
      const resposta = await authService.confirmarTrocaEmail(codigoEmail.trim());
      preencher(resposta.user);
      aoAtualizarUsuario(resposta.user);
      setNovoEmail('');
      setCodigoEmail('');
      setCodigoPedido(false);
      toasts.sucesso('E-mail trocado e verificado!');
    } catch (err) {
      toasts.erro(err, 'Não foi possível confirmar a troca de e-mail');
    } finally {
      setTrocandoEmail(false);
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
      : perfil.role === 'atendente' || perfil.role === 'designer'
        ? perfil.canDelete
          ? 'Pode excluir pedidos cancelados'
          : 'Sem permissão para excluir pedidos'
        : 'Não pode excluir pedidos';

  const resumoEnderecos =
    enderecosDoUsuario(perfil)
      .map((e) =>
        [e.rotulo, e.endereco, e.numero && `nº ${e.numero}`, e.cep && `CEP ${e.cep}`]
          .filter(Boolean)
          .join(' • '),
      )
      .filter(Boolean)
      .join(' | ') || 'não informado';

  const dadosConta: { rotulo: string; valor: string }[] = [
    { rotulo: 'Nome', valor: perfil.name || '—' },
    { rotulo: 'Usuário', valor: perfil.username ? `@${perfil.username}` : '—' },
    {
      rotulo: 'E-mail',
      valor: perfil.email
        ? `${perfil.email} (${perfil.emailVerified ? 'verificado' : 'não verificado'})`
        : 'não cadastrado',
    },
    ...(perfil.pendingEmail
      ? [{ rotulo: 'E-mail aguardando confirmação', valor: perfil.pendingEmail }]
      : []),
    { rotulo: 'Perfil', valor: ROTULO_PERFIL[perfil.role] ?? perfil.role },
    { rotulo: 'WhatsApp', valor: perfil.whatsapp || 'não informado' },
    { rotulo: 'Endereços', valor: resumoEnderecos },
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
    ...(perfil.lastEditedAt
      ? [
          {
            rotulo: 'Última edição',
            valor: `${perfil.lastEditedBy ? `por ${perfil.lastEditedBy} • ` : ''}${dataBR(perfil.lastEditedAt)}`,
          },
        ]
      : []),
    { rotulo: 'Permissão de excluir', valor: permissaoExcluir },
  ];

  const ajudaTravado = (travado: boolean, textoLivre: string) =>
    travado ? 'Já informado e travado: só a administradora pode corrigir (em Perfis).' : textoLivre;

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
            código de verificação, ou fale conosco pelo botão de WhatsApp no rodapé.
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
          <Campo rotulo="Usuário">
            <input
              className={classeInput}
              value={usuarioEntrada}
              onChange={(e) => setUsuarioEntrada(e.target.value)}
              autoComplete="username"
              aria-describedby="ajuda-usuario"
            />
          </Campo>
          <Campo rotulo="WhatsApp">
            <input
              className={classeInput}
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="(81) 90000-0000"
              autoComplete="tel"
            />
          </Campo>
          <Campo rotulo="CPF/CNPJ">
            <input
              className={classeInput}
              value={documento}
              onChange={(e) => setDocumento(e.target.value)}
            />
          </Campo>
          <div className="min-w-0">
            <Campo
              rotulo={nascimentoTravado ? 'Data de nascimento (travada)' : 'Data de nascimento'}
            >
              <input
                type="date"
                className={classeInput}
                value={nascimento}
                disabled={nascimentoTravado}
                max={new Date().toISOString().slice(0, 10)}
                aria-describedby="ajuda-nascimento"
                onChange={(e) => setNascimento(e.target.value)}
              />
            </Campo>
            <p id="ajuda-nascimento" className="cg-descricao mt-1">
              {ajudaTravado(
                nascimentoTravado,
                'Só para maiores de 18 anos. Depois de salvar a primeira vez, a data trava e só a administradora corrige.',
              )}
            </p>
          </div>
          <div className="min-w-0">
            <Campo rotulo={estadoCivilTravado ? 'Estado civil (travado)' : 'Estado civil'}>
              <select
                className={classeInput}
                value={estadoCivil}
                disabled={estadoCivilTravado}
                aria-describedby="ajuda-estado-civil"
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
            <p id="ajuda-estado-civil" className="cg-descricao mt-1">
              {ajudaTravado(
                estadoCivilTravado,
                'Depois de salvar a primeira vez, trava e só a administradora corrige.',
              )}
            </p>
          </div>
          <div className="min-w-0">
            <Campo rotulo={tipoPessoaTravado ? 'Tipo de pessoa (travado)' : 'Tipo de pessoa'}>
              <select
                className={classeInput}
                value={tipoPessoa}
                disabled={tipoPessoaTravado}
                aria-describedby="ajuda-tipo-pessoa"
                onChange={(e) => setTipoPessoa(e.target.value)}
              >
                <option value="">Não informado</option>
                <option value="fisica">Pessoa física</option>
                <option value="juridica">Pessoa jurídica</option>
              </select>
            </Campo>
            <p id="ajuda-tipo-pessoa" className="cg-descricao mt-1">
              {ajudaTravado(
                tipoPessoaTravado,
                'Depois de salvar a primeira vez, trava e só a administradora corrige.',
              )}
            </p>
          </div>
        </div>
        <EditorEnderecos enderecos={enderecos} aoMudar={setEnderecos} />
        <p id="ajuda-usuario" className="cg-descricao">
          O usuário foi gerado do seu e-mail no cadastro e pode ser trocado aqui, sem espaços.
          Você também pode entrar usando seu e-mail.
        </p>
        <Botao type="submit" className="min-h-11 w-full sm:w-auto" disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar meus dados'}
        </Botao>
      </form>

      <section
        className="cg-card min-w-0 space-y-3 rounded-3xl p-4 shadow sm:p-5 lg:p-6"
        aria-label="E-mail da conta"
      >
        <h3 className="cg-titulo">E-mail da conta</h3>
        <p className="cg-descricao break-words">
          E-mail atual:{' '}
          <strong>
            {perfil.email
              ? `${perfil.email} (${perfil.emailVerified ? 'verificado ✓' : 'não verificado'})`
              : 'não cadastrado'}
          </strong>
          {perfil.pendingEmail
            ? ` • aguardando confirmação do novo e-mail: ${perfil.pendingEmail}`
            : ''}
        </p>
        {podeTrocarEmail ? (
          <>
            <p className="cg-descricao">
              {perfil.email
                ? 'A administradora pediu a troca do seu e-mail: confirme com o código enviado ao e-mail novo.'
                : 'Você ainda não tem e-mail cadastrado: pode adicionar uma única vez.'}
              Enviamos um código de 6 dígitos para o e-mail (vale por 30 minutos) e ele só vale
              depois de confirmar o código. Depois disso, você não altera sozinho(a): só a
              administradora altera.
            </p>
            {codigoPedido && envioEmailConfigurado === false && (
              <p
                className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium break-words text-amber-950"
                role="alert"
              >
                Atenção: o envio de e-mail ainda não foi ativado pela CardGraf, então o código{' '}
                <strong>não vai chegar agora</strong> — não adianta esperar nem reenviar. Fale
                conosco pelo botão de WhatsApp no rodapé para a administradora
                resolver seu e-mail em Perfis.
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="Seu e-mail">
                <input
                  type="email"
                  className={classeInput}
                  value={novoEmail}
                  onChange={(e) => setNovoEmail(e.target.value)}
                  placeholder="voce@exemplo.com"
                  autoComplete="email"
                  inputMode="email"
                />
              </Campo>
              <Campo rotulo="Código de 6 dígitos (do e-mail)">
                <input
                  className={`${classeInput} text-center text-xl font-black tracking-[0.3em]`}
                  value={codigoEmail}
                  onChange={(e) => setCodigoEmail(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  disabled={!codigoPedido || envioEmailConfigurado === false}
                  aria-label="Código de confirmação da troca de e-mail"
                />
              </Campo>
            </div>
            <div className="flex flex-wrap gap-2">
              <Botao
                type="button"
                variante="claro"
                className="min-h-11"
                disabled={
                  trocandoEmail ||
                  cooldownEmail > 0 ||
                  (codigoPedido && envioEmailConfigurado === false)
                }
                onClick={() => void pedirCodigoEmail()}
                aria-live="polite"
              >
                {cooldownEmail > 0
                  ? `Reenviar código em ${cooldownEmail}s`
                  : codigoPedido
                    ? 'Reenviar código'
                    : 'Enviar código para o e-mail'}
              </Botao>
              <Botao
                type="button"
                className="min-h-11"
                disabled={trocandoEmail || !codigoPedido || envioEmailConfigurado === false}
                onClick={() => void confirmarCodigoEmail()}
              >
                {trocandoEmail ? 'Confirmando...' : 'Confirmar e-mail'}
              </Botao>
            </div>
          </>
        ) : (
          <p className="cg-descricao">
            {ehAdmin
              ? 'Como administradora, você altera e-mails (o seu e o das outras contas) no painel de Perfis: a troca só vale depois do código confirmado no e-mail novo, e o e-mail antigo recebe aviso.'
              : 'O e-mail já foi cadastrado e não pode ser alterado por você. Se precisar trocar, só a administradora altera — fale conosco pelo botão de WhatsApp no rodapé.'}
          </p>
        )}
      </section>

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
