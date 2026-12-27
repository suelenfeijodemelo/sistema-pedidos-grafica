import { useCallback, useEffect, useState } from 'react';
import { Botao, Campo, SeloTrocaSenhaPendente, classeInput } from '../components/ui';
import { InputSenha } from '../components/CampoSenha';
import { RedefinirSenhaModal } from '../components/RedefinirSenhaModal';
import { temPermissao } from '../utils/permissoes';
import { EditorEnderecos, normalizarEnderecos } from '../components/EditorEnderecos';
import { useToasts } from '../components/Toasts';
import { configService, ordersService, usersService } from '../services/cardgrafService';
import type {
  ClienteCadastrado,
  EnderecoUsuario,
  Pedido,
  Perfil,
  Resumo,
  StatusPersonalizado,
  Usuario,
} from '../types';
import { PerfisAcesso } from './PerfisAcesso';
import { useIdentidade } from '../contexts/IdentidadeContext';
import { STATUS_ROTULOS, dataBR, linkWhatsApp, maiorDeIdade, reais } from '../utils/format';

/** Abas de clientes, resumo de valores e perfis de login. */
const ROTULO_TIPO: Record<string, string> = {
  fisica: 'Pessoa física',
  juridica: 'Pessoa jurídica',
};

export function AbaClientes({
  aoAbrirPedido,
  ehAdmin = false,
}: {
  /** Abre o detalhe completo do pedido na aba Pedidos (App guarda o contexto). */
  aoAbrirPedido?: (pedidoId: number) => void;
  /** Só a adm reativa ficha arquivada de conta excluída (manual §32). */
  ehAdmin?: boolean;
} = {}) {
  const toasts = useToasts();
  const { identidade } = useIdentidade();
  const [clientes, setClientes] = useState<ClienteCadastrado[]>([]);
  const [abertoId, setAbertoId] = useState<number | null>(null);
  const [detalhe, setDetalhe] = useState<ClienteCadastrado | null>(null);
  const [pedidosCliente, setPedidosCliente] = useState<Pedido[]>([]);
  const [carregandoPedidos, setCarregandoPedidos] = useState(false);
  const [nascimento, setNascimento] = useState('');

  const recarregar = useCallback(async () => {
    const r = await configService.clientesCadastrados();
    setClientes(r.customers);
  }, []);
  useEffect(() => {
    recarregar().catch((erro) => toasts.erro(erro, 'Não foi possível carregar os clientes'));
  }, [recarregar]);

  async function abrir(cliente: ClienteCadastrado) {
    if (abertoId === cliente.id) {
      setAbertoId(null);
      setDetalhe(null);
      setPedidosCliente([]);
      return;
    }
    setAbertoId(cliente.id);
    setPedidosCliente([]);
    try {
      const r = await configService.cliente(cliente.id);
      setDetalhe(r.customer);
      setNascimento(r.customer.birthDate ?? '');
      // Pedidos deste cliente: busca pelo cadastro (customerId) e pelo
      // usuário cliente (clientUserId), juntando sem duplicar — assim
      // aparecem tanto os pedidos feitos pela equipe quanto os que o
      // próprio cliente registrou logado.
      const customerId = r.customer.customerId ?? r.customer.id;
      const clientUserId = r.customer.clientUserId ?? r.customer.userId;
      setCarregandoPedidos(true);
      try {
        const buscas = [ordersService.listar('', '', { customerId, limit: 100 })];
        if (clientUserId != null)
          buscas.push(ordersService.listar('', '', { clientUserId, limit: 100 }));
        const respostas = await Promise.all(buscas);
        const porId = new Map<number, Pedido>();
        respostas.forEach((resposta) =>
          resposta.orders.forEach((pedido) => porId.set(pedido.id, pedido)),
        );
        setPedidosCliente(
          [...porId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      } catch {
        // Sem a lista completa, os resumos do detalhe continuam clicáveis.
        setPedidosCliente([]);
      } finally {
        setCarregandoPedidos(false);
      }
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível abrir o cliente');
    }
  }

  async function reativar(cliente: ClienteCadastrado) {
    try {
      await configService.reativarCliente(cliente.id);
      toasts.sucesso(`${cliente.name} reativado: volta a aparecer ao registrar pedido.`);
      await recarregar();
      if (detalhe?.id === cliente.id) setDetalhe({ ...detalhe, arquivado: false });
    } catch (erro) {
      toasts.erro(erro, 'Erro ao reativar cliente');
    }
  }

  async function salvarExtras() {
    if (!detalhe) return;
    try {
      await configService.atualizarCliente(detalhe.id, {
        birthDate: nascimento || null,
      });
      toasts.sucesso('Dados do cliente atualizados!');
      await recarregar();
      const r = await configService.cliente(detalhe.id);
      setDetalhe(r.customer);
    } catch (erro) {
      toasts.erro(erro, 'Erro ao salvar dados do cliente');
    }
  }

  return (
    <div className="space-y-3">
      {clientes.length === 0 && (
        <p className="cg-card rounded-2xl p-5 cg-descricao shadow">Nenhum cliente ainda.</p>
      )}
      {clientes.map((cliente) => (
        <article key={cliente.id} className="cg-card min-w-0 rounded-3xl p-4 shadow sm:p-5">
          <button
            className="min-h-11 w-full text-left"
            aria-expanded={abertoId === cliente.id}
            aria-label={`Ver dados e pedidos de ${cliente.name}`}
            onClick={() => void abrir(cliente)}
          >
            <p className="font-bold">
              {cliente.name}{' '}
              <span className="text-sm font-semibold cg-descricao">
                • {cliente.orders} pedido{cliente.orders === 1 ? '' : 's'}
              </span>
              {cliente.arquivado && (
                <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
                  conta excluída — só histórico
                </span>
              )}
              <span className="float-right cg-descricao">
                {abertoId === cliente.id ? '▲' : '▼'}
              </span>
            </p>
            <p className="cg-descricao">
              {cliente.whatsapp || 'sem WhatsApp'}
              {cliente.lastOrderAt ? ` • último pedido em ${dataBR(cliente.lastOrderAt)}` : ''}
            </p>
            <p className="text-sm">
              Total comprado: <strong>{reais(cliente.totalCents)}</strong> • a receber:{' '}
              <strong className="cg-texto-primaria">{reais(cliente.receivableCents)}</strong>
            </p>
          </button>

          {abertoId === cliente.id && detalhe && (
            <div className="mt-3 space-y-3 border-t cg-borda pt-3 text-sm">
              <p>
                <strong>Nome:</strong> {detalhe.name}
              </p>
              <p>
                <strong>WhatsApp:</strong> {detalhe.whatsapp || '—'}
              </p>
              <p>
                <strong>Endereço:</strong> {detalhe.address || '—'}
              </p>
              <p>
                <strong>CPF/CNPJ:</strong> {detalhe.document || '—'}
                {detalhe.personType
                  ? ` (${ROTULO_TIPO[detalhe.personType] ?? detalhe.personType})`
                  : ''}
              </p>
              <p>
                <strong>Data de nascimento:</strong>{' '}
                {detalhe.birthDate ? dataBR(detalhe.birthDate) : 'não informada'}
              </p>
              {detalhe.email && (
                <p>
                  <strong>E-mail:</strong> {detalhe.email}
                </p>
              )}
              <p>
                <strong>Número de pedidos:</strong> {detalhe.orders}
              </p>
              <div>
                <p className="font-bold">Pedidos deste cliente</p>
                <p className="cg-descricao">
                  Toque num pedido para abrir todas as informações dele.
                </p>
                {carregandoPedidos && <p className="cg-descricao">Carregando pedidos...</p>}
                {!carregandoPedidos && pedidosCliente.length === 0 && !detalhe.pedidos?.length && (
                  <p className="cg-descricao">Nenhum pedido deste cliente ainda.</p>
                )}
                <ul className="mt-1 space-y-1.5">
                  {(pedidosCliente.length > 0
                    ? pedidosCliente.map((p) => ({
                        id: p.id,
                        code: p.code,
                        status: p.effectiveStatus || p.status,
                        totalCents: p.totalCents,
                        createdAt: p.createdAt,
                      }))
                    : (detalhe.pedidos ?? [])
                  ).map((pedido) => (
                    <li key={pedido.id}>
                      <button
                        type="button"
                        onClick={() => aoAbrirPedido?.(pedido.id)}
                        aria-label={`Abrir pedido ${pedido.code} de ${detalhe.name} com todas as informações`}
                        className="cg-painel flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-xl px-3 py-2 text-left font-semibold break-words transition hover:shadow focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        <span className="min-w-0">
                          {pedido.code} • {dataBR(pedido.createdAt)}
                          <span className="block text-xs font-medium cg-descricao">
                            {STATUS_ROTULOS[pedido.status]?.rotulo ?? pedido.status} • toque para
                            ver o pedido completo →
                          </span>
                        </span>
                        <strong>{reais(pedido.totalCents)}</strong>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <Campo rotulo="Data de nascimento">
                  <input
                    type="date"
                    className={classeInput}
                    value={nascimento}
                    onChange={(e) => setNascimento(e.target.value)}
                  />
                </Campo>
              </div>
              {detalhe.arquivado && (
                <p className="rounded-2xl bg-amber-50 px-4 py-3 font-semibold text-amber-900">
                  Conta excluída do sistema: esta ficha é só histórico e não aparece ao registrar
                  pedido.
                  {ehAdmin
                    ? ' Se foi engano, reative para ela voltar à lista de seleção.'
                    : ' Só a administradora pode reativar.'}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Botao onClick={salvarExtras}>Salvar dados extras</Botao>
                {detalhe.arquivado && ehAdmin && (
                  <Botao onClick={() => void reativar(detalhe)}>Reativar cliente</Botao>
                )}
                {detalhe.whatsapp && (
                  <a
                    href={linkWhatsApp(
                      detalhe.whatsapp,
                      `Olá, ${detalhe.name}! Aqui é da ${identidade.shortName}.`,
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl bg-[#1faa55] px-4 py-2.5 font-bold text-white"
                  >
                    WhatsApp
                  </a>
                )}
              </div>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}

export function AbaResumo({ personalizados }: { personalizados: StatusPersonalizado[] }) {
  const toasts = useToasts();
  const [resumo, setResumo] = useState<Resumo | null>(null);
  useEffect(() => {
    ordersService
      .resumo()
      .then(setResumo)
      .catch((erro) => toasts.erro(erro, 'Não foi possível carregar o resumo'));
  }, []);
  if (!resumo) return <p className="cg-descricao">Carregando resumo...</p>;
  const rotuloDe = (chave: string) =>
    chave.startsWith('custom:')
      ? (personalizados.find((s) => `custom:${s.id}` === chave)?.name ?? chave)
      : (STATUS_ROTULOS[chave]?.rotulo ?? chave);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
        {[
          { rotulo: 'Pedidos', valor: String(resumo.totalOrders) },
          { rotulo: 'Total vendido', valor: reais(resumo.totalSoldCents) },
          { rotulo: 'A receber', valor: reais(resumo.receivableCents) },
          { rotulo: 'Atrasados', valor: String(resumo.overdue) },
        ].map((cartao) => (
          <div key={cartao.rotulo} className="cg-card min-w-0 rounded-3xl p-4 shadow sm:p-5">
            <p className="cg-descricao">{cartao.rotulo}</p>
            <p className="text-xl font-black">{cartao.valor}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {[
          { titulo: 'Pedidos por status de produção', dados: resumo.byProductionStatus ?? {} },
          { titulo: 'Pedidos por status de pagamento', dados: resumo.byPaymentStatus ?? {} },
        ].map((bloco) => (
          <div key={bloco.titulo} className="cg-card min-w-0 rounded-3xl p-4 shadow sm:p-5 lg:p-6">
            <h3 className="cg-titulo mb-2">{bloco.titulo}</h3>
            {Object.entries(bloco.dados).map(([chave, quantidade]) => (
              <div
                key={chave}
                className="flex justify-between border-b border-neutral-100 py-1.5 text-sm last:border-0"
              >
                <span>{rotuloDe(chave)}</span>
                <strong>{quantidade}</strong>
              </div>
            ))}
            {Object.keys(bloco.dados).length === 0 && (
              <p className="cg-descricao">Nenhum pedido ainda.</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function AbaPerfis({ usuario }: { usuario?: Usuario | null } = {}) {
  const { identidade } = useIdentidade();
  const toasts = useToasts();
  const [perfis, setPerfis] = useState<Perfil[]>([]);
  const [nome, setNome] = useState('');
  const [usuarioNovo, setUsuarioNovo] = useState('');
  const [emailNovo, setEmailNovo] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [criando, setCriando] = useState(false);
  // Pessoa com o modal "Redefinir senha" aberto (só administradora).
  const [redefinindo, setRedefinindo] = useState<Perfil | null>(null);
  const [perfil, setPerfil] = useState('atendente');
  const [podeExcluir, setPodeExcluir] = useState(false);
  // Edição de um usuário (nome, e-mail, perfil, permissão e senha).
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [edNome, setEdNome] = useState('');
  const [edUsuario, setEdUsuario] = useState('');
  const [edEmail, setEdEmail] = useState('');
  const [edPerfil, setEdPerfil] = useState('atendente');
  const [edPodeExcluir, setEdPodeExcluir] = useState(false);
  const [edWhatsapp, setEdWhatsapp] = useState('');
  const [edDocumento, setEdDocumento] = useState('');
  const [edNascimento, setEdNascimento] = useState('');
  const [edTipoPessoa, setEdTipoPessoa] = useState('');
  const [edEnderecos, setEdEnderecos] = useState<EnderecoUsuario[]>([]);
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);

  const recarregar = useCallback(async () => {
    const resposta = await usersService.listar();
    setPerfis(resposta.users);
  }, []);

  useEffect(() => {
    recarregar().catch((erro) => toasts.erro(erro, 'Não foi possível carregar os perfis'));
  }, [recarregar]);

  const emailValido = (valor: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valor.trim());

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (/\s/.test(usuarioNovo.trim())) {
      toasts.erro(
        new Error(
          'O usuário não pode ter espaços. Use letras, números, ponto ou underline, sem espaços (ex.: maria.silva).',
        ),
        'Usuário com espaço',
      );
      return;
    }
    if (!emailValido(emailNovo)) {
      toasts.erro(
        new Error(
          'Informe um e-mail válido: ele é obrigatório para verificar a conta e recuperar a senha.',
        ),
        'E-mail inválido',
      );
      return;
    }
    if (!senha || senha !== confirmarSenha) {
      toasts.erro(
        new Error('A senha temporária e a confirmação não são iguais. Confira e tente de novo.'),
        'Senhas diferentes',
      );
      return;
    }
    setCriando(true);
    try {
      await usersService.criar({
        name: nome,
        username: usuarioNovo,
        email: emailNovo.trim(),
        password: senha,
        role: perfil,
        canDelete: podeExcluir,
      });
      setNome('');
      setUsuarioNovo('');
      setEmailNovo('');
      setSenha('');
      setConfirmarSenha('');
      toasts.sucesso(
        'Perfil criado! A senha é temporária: no primeiro acesso, a pessoa terá de trocá-la antes de usar o sistema.',
      );
      recarregar();
    } catch (err) {
      toasts.erro(err, 'Erro ao criar perfil');
    } finally {
      setCriando(false);
    }
  }

  function abrirEdicao(p: Perfil) {
    if (editandoId === p.id) {
      setEditandoId(null);
      return;
    }
    setEditandoId(p.id);
    setEdNome(p.name);
    setEdUsuario(p.username);
    setEdEmail(p.email ?? '');
    setEdPerfil(p.role);
    setEdPodeExcluir(p.canDelete);
    setEdWhatsapp(p.whatsapp ?? '');
    setEdDocumento(p.document ?? '');
    setEdNascimento(p.birthDate ?? '');
    setEdTipoPessoa(p.personType ?? '');
    setEdEnderecos(
      p.addresses && p.addresses.length > 0
        ? normalizarEnderecos(p.addresses)
        : p.address?.trim()
          ? [
              {
                rotulo: '',
                endereco: p.address,
                cep: '',
                numero: '',
                referencia: '',
                principal: true,
              },
            ]
          : [],
    );
  }

  async function salvarEdicao(p: Perfil) {
    if (edEmail.trim() && !emailValido(edEmail)) {
      toasts.erro(new Error('Informe um e-mail válido.'), 'E-mail inválido');
      return;
    }
    if (!edUsuario.trim()) {
      toasts.erro(new Error('Informe o usuário de entrada.'), 'Usuário vazio');
      return;
    }
    // Conta antiga com espaço continua editável; só a TROCA para um
    // usuário novo com espaço é recusada (manual §30).
    if (edUsuario.trim().toLowerCase() !== p.username && /\s/.test(edUsuario.trim())) {
      toasts.erro(
        new Error(
          'O usuário não pode ter espaços. Use letras, números, ponto ou underline, sem espaços (ex.: maria.silva).',
        ),
        'Usuário com espaço',
      );
      return;
    }
    if (edNascimento && maiorDeIdade(edNascimento) === false) {
      toasts.erro(
        new Error('É preciso ter 18 anos ou mais. Confira a data de nascimento.'),
        'Menor de 18 anos',
      );
      return;
    }
    const enderecosSalvar = normalizarEnderecos(
      edEnderecos.filter(
        (end) => end.endereco.trim() || end.rotulo.trim() || end.cep.trim() || end.numero.trim(),
      ),
    );
    const principal = enderecosSalvar.find((end) => end.principal) ?? enderecosSalvar[0];
    setSalvandoEdicao(true);
    try {
      await usersService.atualizarUsuario(p.id, {
        name: edNome,
        username: edUsuario.trim(),
        email: edEmail.trim() || null,
        role: edPerfil,
        canDelete: edPodeExcluir,
        whatsapp: edWhatsapp || null,
        document: edDocumento || null,
        birthDate: edNascimento || null,
        personType: edTipoPessoa || null,
        addresses: enderecosSalvar,
        address: principal?.endereco || null,
        // Senha não muda na edição (3B): é a ação "Redefinir senha".
      });
      setEditandoId(null);
      toasts.sucesso(`Perfil de ${edNome} atualizado!`);
      recarregar();
    } catch (err) {
      toasts.erro(err, 'Erro ao salvar o perfil');
    } finally {
      setSalvandoEdicao(false);
    }
  }

  /**
   * Confirma o e-mail manualmente (sem código): caminho quando o envio
   * de e-mail ainda não foi ativado e o código não chega para a pessoa.
   * Salva junto o e-mail que estiver no campo.
   */
  async function confirmarEmailManual(p: Perfil) {
    if (!edEmail.trim() || !emailValido(edEmail)) {
      toasts.erro(new Error('Informe um e-mail válido para confirmar.'), 'E-mail inválido');
      return;
    }
    if (
      !confirm(
        `Confirmar manualmente o e-mail ${edEmail.trim()} de ${p.name}, sem código de verificação?`,
      )
    )
      return;
    setSalvandoEdicao(true);
    try {
      await usersService.atualizarUsuario(p.id, {
        email: edEmail.trim(),
        emailVerified: true,
      });
      toasts.sucesso(`E-mail de ${p.name} confirmado manualmente!`);
      recarregar();
    } catch (err) {
      toasts.erro(err, 'Erro ao confirmar o e-mail manualmente');
    } finally {
      setSalvandoEdicao(false);
    }
  }

  const rotuloPerfil: Record<string, string> = {
    admin: 'Administrador',
    atendente: 'Atendente',
    designer: 'Designer gráfico',
    cliente: 'Cliente',
  };
  // Funcionários separados de clientes: funcionário trabalha na gráfica
  // (admin/atendente/designer); cliente é quem compra.
  const ehFuncionario = (p: Perfil) => (p.grupo ? p.grupo === 'funcionario' : p.role !== 'cliente');
  const funcionarios = perfis.filter(ehFuncionario);
  const clientes = perfis.filter((p) => !ehFuncionario(p));
  const opcoesPerfil = (
    <>
      <optgroup label="Funcionários">
        <option value="atendente">Atendente</option>
        <option value="designer">Designer gráfico</option>
        <option value="admin">Administrador</option>
      </optgroup>
      <optgroup label="Clientes">
        <option value="cliente">Cliente</option>
      </optgroup>
    </>
  );

  // Redefinir senha de outra pessoa: só administradora com a
  // permissão sensível (o servidor confere de novo).
  const podeRedefinirSenha =
    usuario?.role === 'admin' && temPermissao(usuario, 'pessoas.redefinir_senha');

  return (
    <div className="space-y-3">
      {redefinindo && (
        <RedefinirSenhaModal
          pessoa={redefinindo}
          aoFechar={() => setRedefinindo(null)}
          aoConcluir={(resultado) => {
            setPerfis((atuais) =>
              atuais.map((item) => (item.id === resultado.user.id ? resultado.user : item)),
            );
            recarregar().catch(() => undefined);
          }}
        />
      )}
      <form
        onSubmit={criar}
        className="space-y-3 cg-card min-w-0 rounded-3xl p-4 shadow sm:p-5 lg:p-6"
      >
        <h3 className="cg-titulo">Criar perfil de login</h3>
        <p className="cg-descricao">
          O e-mail é obrigatório: a pessoa confirma a conta por ele e usa para recuperar a senha. A
          senha definida aqui é <strong>temporária</strong>: no primeiro acesso, a pessoa é obrigada
          a trocá-la antes de usar o sistema.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Campo rotulo="Nome">
            <input
              className={classeInput}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              required
            />
          </Campo>
          <Campo rotulo="Usuário (sem espaços)">
            <input
              className={classeInput}
              value={usuarioNovo}
              onChange={(e) => setUsuarioNovo(e.target.value)}
              required
              placeholder="ex.: maria.silva"
              autoComplete="off"
            />
          </Campo>
          <Campo rotulo="E-mail (obrigatório)">
            <input
              type="email"
              className={classeInput}
              value={emailNovo}
              onChange={(e) => setEmailNovo(e.target.value)}
              required
              inputMode="email"
              placeholder="pessoa@exemplo.com"
            />
          </Campo>
          <Campo rotulo="Senha temporária">
            <InputSenha
              value={senha}
              onChange={setSenha}
              required
              autoComplete="new-password"
              rotuloMostrarOcultar="senha temporária"
            />
          </Campo>
          <Campo rotulo="Confirmar senha temporária">
            <InputSenha
              value={confirmarSenha}
              onChange={setConfirmarSenha}
              required
              autoComplete="new-password"
              rotuloMostrarOcultar="confirmação da senha temporária"
            />
          </Campo>
          <Campo rotulo="Perfil">
            <select
              className={classeInput}
              value={perfil}
              onChange={(e) => setPerfil(e.target.value)}
            >
              {opcoesPerfil}
            </select>
          </Campo>
        </div>
        <p className="cg-descricao">
          Funcionários (atendente, designer gráfico e administrador) ficam separados dos clientes. O
          designer gráfico começa com as mesmas permissões do atendente; depois, os perfis de acesso
          abaixo podem deixar os dois diferentes.
        </p>
        {(perfil === 'atendente' || perfil === 'designer') && (
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={podeExcluir}
              onChange={(e) => setPodeExcluir(e.target.checked)}
            />
            Permitir excluir pedidos cancelados
          </label>
        )}
        <Botao type="submit" className="min-h-11" disabled={criando}>
          {criando ? 'Criando...' : 'Criar perfil'}
        </Botao>
      </form>

      <PerfisAcesso usuario={usuario} usuarios={perfis} aoRecarregarUsuarios={recarregar} />

      {(
        [
          {
            titulo: 'Funcionários',
            descricao:
              `Quem trabalha na ${identidade.shortName}: administradora, atendentes e designers gráficos.`,
            lista: funcionarios,
            vazio: 'Nenhum funcionário cadastrado ainda.',
          },
          {
            titulo: 'Clientes',
            descricao: `Quem compra na ${identidade.shortName} (contas de acesso de clientes).`,
            lista: clientes,
            vazio: 'Nenhum cliente com conta de acesso ainda.',
          },
        ] as const
      ).map((secao) => (
        <section key={secao.titulo} aria-label={secao.titulo} className="space-y-3">
          <div>
            <h3 className="cg-titulo">
              {secao.titulo} ({secao.lista.length})
            </h3>
            <p className="cg-descricao">{secao.descricao}</p>
          </div>
          {secao.lista.length === 0 && (
            <p className="cg-card rounded-2xl p-5 cg-descricao shadow">{secao.vazio}</p>
          )}
          {secao.lista.map((p) => (
            <article key={p.id} className="cg-card min-w-0 rounded-3xl p-4 shadow sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-bold break-words">
                    {p.name} {p.mustChangePassword && <SeloTrocaSenhaPendente />}
                  </p>
                  <p className="cg-descricao break-words">
                    @{p.username} • {rotuloPerfil[p.role] ?? p.role}
                    {p.accessProfileName ? ` • acesso: ${p.accessProfileName}` : ''}
                    {p.isPrimaryAdmin ? ' • administradora principal' : ''}
                    {p.role === 'atendente' || p.role === 'designer'
                      ? p.canDelete
                        ? ' • pode excluir cancelados'
                        : ' • sem permissão de excluir'
                      : ''}
                  </p>
                  <p className="cg-descricao break-words">
                    {p.email
                      ? `E-mail: ${p.email} (${p.emailVerified ? 'verificado ✓' : 'não verificado'})`
                      : 'E-mail: não cadastrado'}
                    {p.pendingEmail ? ` • aguardando confirmação: ${p.pendingEmail}` : ''}
                  </p>
                  {p.lastEditedAt && (
                    <p className="cg-descricao break-words">
                      Última edição{p.lastEditedBy ? ` por ${p.lastEditedBy}` : ''} em{' '}
                      {dataBR(p.lastEditedAt)}
                    </p>
                  )}
                </div>
                <Botao
                  variante="claro"
                  className="min-h-11"
                  aria-expanded={editandoId === p.id}
                  onClick={() => abrirEdicao(p)}
                >
                  {editandoId === p.id ? 'Fechar edição' : 'Editar'}
                </Botao>
                {podeRedefinirSenha && !(p.isPrimaryAdmin && usuario?.id !== p.id) && (
                  <Botao
                    variante="claro"
                    className="min-h-11"
                    aria-label={`Redefinir senha de ${p.name}`}
                    onClick={() => setRedefinindo(p)}
                  >
                    Redefinir senha
                  </Botao>
                )}
                <Botao
                  variante="claro"
                  className="min-h-11 !text-red-600"
                  onClick={async () => {
                    if (
                      !confirm(
                        `Excluir a conta de acesso de ${p.name}? Os pedidos e a ficha de cliente ficam guardados no sistema, só a conta de entrada é removida.`,
                      )
                    )
                      return;
                    try {
                      await usersService.excluir(p.id);
                      toasts.sucesso(`Conta de ${p.name} excluída. Pedidos preservados.`);
                      recarregar();
                    } catch (err) {
                      toasts.erro(err, 'Erro ao excluir');
                    }
                  }}
                >
                  Excluir
                </Botao>
              </div>

              {editandoId === p.id && (
                <div className="mt-3 space-y-3 border-t cg-borda pt-3">
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    <Campo rotulo="Nome">
                      <input
                        className={classeInput}
                        value={edNome}
                        onChange={(e) => setEdNome(e.target.value)}
                        required
                      />
                    </Campo>
                    <Campo rotulo="Usuário (para entrar, sem espaços)">
                      <input
                        className={classeInput}
                        value={edUsuario}
                        onChange={(e) => setEdUsuario(e.target.value)}
                        required
                        autoComplete="off"
                        placeholder="ex.: maria.silva"
                      />
                    </Campo>
                    <Campo rotulo="E-mail (administradora pode alterar)">
                      <input
                        type="email"
                        className={classeInput}
                        value={edEmail}
                        onChange={(e) => setEdEmail(e.target.value)}
                        inputMode="email"
                        placeholder="pessoa@exemplo.com"
                      />
                    </Campo>
                    <Campo rotulo="WhatsApp">
                      <input
                        className={classeInput}
                        value={edWhatsapp}
                        onChange={(e) => setEdWhatsapp(e.target.value)}
                        placeholder="(81) 90000-0000"
                        autoComplete="off"
                      />
                    </Campo>
                    <Campo rotulo="CPF/CNPJ">
                      <input
                        className={classeInput}
                        value={edDocumento}
                        onChange={(e) => setEdDocumento(e.target.value)}
                      />
                    </Campo>
                    <Campo rotulo="Data de nascimento (18+)">
                      <input
                        type="date"
                        className={classeInput}
                        value={edNascimento}
                        max={new Date().toISOString().slice(0, 10)}
                        onChange={(e) => setEdNascimento(e.target.value)}
                      />
                    </Campo>
                    <Campo rotulo="Tipo de pessoa">
                      <select
                        className={classeInput}
                        value={edTipoPessoa}
                        onChange={(e) => setEdTipoPessoa(e.target.value)}
                      >
                        <option value="">Não informado</option>
                        <option value="fisica">Pessoa física</option>
                        <option value="juridica">Pessoa jurídica</option>
                      </select>
                    </Campo>
                    <Campo rotulo="Perfil">
                      <select
                        className={classeInput}
                        value={edPerfil}
                        onChange={(e) => setEdPerfil(e.target.value)}
                      >
                        {opcoesPerfil}
                      </select>
                    </Campo>
                  </div>
                  {p.mustChangePassword && (
                    <p className="flex flex-wrap items-center gap-2">
                      <SeloTrocaSenhaPendente />
                      <span className="cg-descricao">
                        A senha atual é temporária e será trocada no próximo acesso.
                      </span>
                    </p>
                  )}
                  <p className="cg-descricao">
                    A senha não é alterada nesta edição.
                    {podeRedefinirSenha
                      ? ' Para trocar a senha desta pessoa, use o botão “Redefinir senha” (com identidade conferida e motivo).'
                      : ' Só a administradora pode redefinir a senha de outra pessoa.'}
                  </p>
                  <p className="cg-descricao">
                    {p.email
                      ? p.emailVerified
                        ? 'E-mail atual verificado. Ao trocar o e-mail, a pessoa pode precisar verificar o novo.'
                        : 'E-mail atual ainda não verificado. Se o código não chega (envio de e-mail não ativado), confirme manualmente no botão abaixo.'
                      : 'Esta conta ainda não tem e-mail cadastrado.'}
                    {p.pendingEmail
                      ? ` Há uma troca aguardando confirmação para ${p.pendingEmail}.`
                      : ''}
                    {p.lastEditedAt
                      ? ` Última edição${p.lastEditedBy ? ` por ${p.lastEditedBy}` : ''} em ${dataBR(p.lastEditedAt)}.`
                      : ''}
                  </p>
                  {!p.emailVerified && (
                    <div>
                      <Botao
                        type="button"
                        variante="claro"
                        className="min-h-11"
                        disabled={salvandoEdicao}
                        onClick={() => void confirmarEmailManual(p)}
                      >
                        Confirmar e-mail manualmente (sem código)
                      </Botao>
                    </div>
                  )}
                  <EditorEnderecos
                    enderecos={edEnderecos}
                    aoMudar={setEdEnderecos}
                    rotuloDono={p.name}
                  />
                  {(edPerfil === 'atendente' || edPerfil === 'designer') && (
                    <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        className="h-5 w-5"
                        checked={edPodeExcluir}
                        onChange={(e) => setEdPodeExcluir(e.target.checked)}
                      />
                      Permitir excluir pedidos cancelados
                    </label>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Botao
                      className="min-h-11"
                      disabled={salvandoEdicao}
                      onClick={() => void salvarEdicao(p)}
                    >
                      {salvandoEdicao ? 'Salvando...' : 'Salvar alterações'}
                    </Botao>
                    <Botao
                      variante="claro"
                      className="min-h-11"
                      onClick={() => setEditandoId(null)}
                    >
                      Cancelar
                    </Botao>
                  </div>
                </div>
              )}
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}
