import { useCallback, useEffect, useState } from 'react';
import { Botao, Campo, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { configService, ordersService, usersService } from '../services/cardgrafService';
import type { ClienteCadastrado, Perfil, Resumo, StatusPersonalizado } from '../types';
import { STATUS_ROTULOS, dataBR, linkWhatsApp, reais } from '../utils/format';

/** Abas de clientes, resumo de valores e perfis de login. */
const ROTULO_TIPO: Record<string, string> = {
  fisica: 'Pessoa física',
  juridica: 'Pessoa jurídica',
};

export function AbaClientes() {
  const toasts = useToasts();
  const [clientes, setClientes] = useState<ClienteCadastrado[]>([]);
  const [abertoId, setAbertoId] = useState<number | null>(null);
  const [detalhe, setDetalhe] = useState<ClienteCadastrado | null>(null);
  const [nascimento, setNascimento] = useState('');
  const [estadoCivil, setEstadoCivil] = useState('');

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
      return;
    }
    setAbertoId(cliente.id);
    try {
      const r = await configService.cliente(cliente.id);
      setDetalhe(r.customer);
      setNascimento(r.customer.birthDate ?? '');
      setEstadoCivil(r.customer.maritalStatus ?? '');
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível abrir o cliente');
    }
  }

  async function salvarExtras() {
    if (!detalhe) return;
    try {
      await configService.atualizarCliente(detalhe.id, {
        birthDate: nascimento || null,
        maritalStatus: estadoCivil || null,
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
          <button className="w-full text-left" onClick={() => abrir(cliente)}>
            <p className="font-bold">
              {cliente.name}{' '}
              <span className="text-sm font-semibold cg-descricao">
                • {cliente.orders} pedido{cliente.orders === 1 ? '' : 's'}
              </span>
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
              <p>
                <strong>Estado civil:</strong> {detalhe.maritalStatus || 'não informado'}
              </p>
              <p>
                <strong>Número de pedidos:</strong> {detalhe.orders}
              </p>
              {detalhe.pedidos && detalhe.pedidos.length > 0 && (
                <ul className="space-y-1">
                  {detalhe.pedidos.map((pedido) => (
                    <li key={pedido.id} className="flex justify-between gap-2">
                      <span>
                        {pedido.code} • {dataBR(pedido.createdAt)}
                      </span>
                      <strong>{reais(pedido.totalCents)}</strong>
                    </li>
                  ))}
                </ul>
              )}
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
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
              </div>
              <div className="flex flex-wrap gap-2">
                <Botao onClick={salvarExtras}>Salvar dados extras</Botao>
                {detalhe.whatsapp && (
                  <a
                    href={linkWhatsApp(
                      detalhe.whatsapp,
                      `Olá, ${detalhe.name}! Aqui é da CardGraf SG.`,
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
      <div className="cg-card min-w-0 rounded-3xl p-4 shadow sm:p-5 lg:p-6">
        <h3 className="cg-titulo mb-2">Pedidos por status</h3>
        {Object.entries(resumo.byStatus).map(([chave, quantidade]) => (
          <div
            key={chave}
            className="flex justify-between border-b border-neutral-100 py-1.5 text-sm last:border-0"
          >
            <span>{rotuloDe(chave)}</span>
            <strong>{quantidade}</strong>
          </div>
        ))}
        {Object.keys(resumo.byStatus).length === 0 && (
          <p className="cg-descricao">Nenhum pedido ainda.</p>
        )}
      </div>
    </div>
  );
}

export function AbaPerfis() {
  const toasts = useToasts();
  const [perfis, setPerfis] = useState<Perfil[]>([]);
  const [nome, setNome] = useState('');
  const [usuarioNovo, setUsuarioNovo] = useState('');
  const [senha, setSenha] = useState('');
  const [perfil, setPerfil] = useState('atendente');
  const [podeExcluir, setPodeExcluir] = useState(false);
  const [erro, setErro] = useState('');

  const recarregar = useCallback(async () => {
    const resposta = await usersService.listar();
    setPerfis(resposta.users);
  }, []);

  useEffect(() => {
    recarregar().catch((erro) => toasts.erro(erro, 'Não foi possível carregar os perfis'));
  }, [recarregar]);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    try {
      await usersService.criar({
        name: nome,
        username: usuarioNovo,
        password: senha,
        role: perfil,
        canDelete: podeExcluir,
      });
      setNome('');
      setUsuarioNovo('');
      setSenha('');
      recarregar();
    } catch (err) {
      toasts.erro(err, 'Erro ao criar perfil');
    }
  }

  const rotuloPerfil: Record<string, string> = {
    admin: 'Administrador',
    atendente: 'Atendente',
    cliente: 'Cliente',
  };

  return (
    <div className="space-y-3">
      <form
        onSubmit={criar}
        className="space-y-3 cg-card min-w-0 rounded-3xl p-4 shadow sm:p-5 lg:p-6"
      >
        <h3 className="cg-titulo">Criar perfil de login</h3>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Campo rotulo="Nome">
            <input
              className={classeInput}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              required
            />
          </Campo>
          <Campo rotulo="Usuário">
            <input
              className={classeInput}
              value={usuarioNovo}
              onChange={(e) => setUsuarioNovo(e.target.value)}
              required
            />
          </Campo>
          <Campo rotulo="Senha">
            <input
              type="password"
              className={classeInput}
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              required
            />
          </Campo>
          <Campo rotulo="Perfil">
            <select
              className={classeInput}
              value={perfil}
              onChange={(e) => setPerfil(e.target.value)}
            >
              <option value="atendente">Atendente</option>
              <option value="cliente">Cliente</option>
              <option value="admin">Administrador</option>
            </select>
          </Campo>
        </div>
        {perfil === 'atendente' && (
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={podeExcluir}
              onChange={(e) => setPodeExcluir(e.target.checked)}
            />
            Permitir excluir pedidos cancelados
          </label>
        )}
        {erro && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{erro}</p>
        )}
        <Botao type="submit">Criar perfil</Botao>
      </form>

      {perfis.map((p) => (
        <article
          key={p.id}
          className="flex flex-wrap items-center gap-2 cg-card min-w-0 rounded-3xl p-4 shadow sm:p-5"
        >
          <div className="min-w-0 flex-1">
            <p className="font-bold">{p.name}</p>
            <p className="cg-descricao">
              @{p.username} • {rotuloPerfil[p.role] ?? p.role}
              {p.role === 'atendente'
                ? p.canDelete
                  ? ' • pode excluir cancelados'
                  : ' • sem permissão de excluir'
                : ''}
            </p>
          </div>
          {p.role === 'atendente' && (
            <Botao
              variante="claro"
              onClick={async () => {
                await usersService.atualizar(p.id, { canDelete: !p.canDelete });
                recarregar();
              }}
            >
              {p.canDelete ? 'Tirar permissão de excluir' : 'Permitir excluir'}
            </Botao>
          )}
          <Botao
            variante="claro"
            className="!text-red-600"
            onClick={async () => {
              if (!confirm(`Excluir o perfil de ${p.name}?`)) return;
              try {
                await usersService.excluir(p.id);
                recarregar();
              } catch (err) {
                toasts.erro(err, 'Erro ao excluir');
              }
            }}
          >
            Excluir
          </Botao>
        </article>
      ))}
    </div>
  );
}
