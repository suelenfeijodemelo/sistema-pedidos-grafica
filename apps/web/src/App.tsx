import { Suspense, lazy, useState } from 'react';
import { FormularioPedido } from './components/FormularioPedido';
import { GerenciarStatus } from './components/GerenciarStatus';
import { ModalOrcamento } from './components/ModalOrcamento';
import { useProdutosEStatus } from './hooks/useProdutosEStatus';
import { TelaLogin } from './pages/TelaLogin';
import { lerSessao, sair } from './services/apiClient';
import type { Pedido, Usuario } from './types';

// Code splitting: cada aba pesada só é baixada quando a usuária abre a aba,
// o que deixa a abertura inicial do sistema mais rápida no celular.
const ListaPedidos = lazy(() =>
  import('./pages/Pedidos').then((m) => ({ default: m.ListaPedidos })),
);
const AbaProdutos = lazy(() =>
  import('./pages/Produtos').then((m) => ({ default: m.AbaProdutos })),
);
const AbaClientes = lazy(() =>
  import('./pages/ClientesResumoPerfis').then((m) => ({ default: m.AbaClientes })),
);
const AbaResumo = lazy(() =>
  import('./pages/ClientesResumoPerfis').then((m) => ({ default: m.AbaResumo })),
);
const AbaPerfis = lazy(() =>
  import('./pages/ClientesResumoPerfis').then((m) => ({ default: m.AbaPerfis })),
);
const VisaoCliente = lazy(() =>
  import('./pages/VisaoCliente').then((m) => ({ default: m.VisaoCliente })),
);

/**
 * Componente principal: decide a tela conforme o perfil logado.
 * As telas em si ficam em pages/ e components/ (ver AGENTS.md).
 */
export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(() => lerSessao()?.user ?? null);
  const { produtos, personalizados, recarregar } = useProdutosEStatus(usuario);
  const [orcamento, setOrcamento] = useState<Pedido | null>(null);
  const [aba, setAba] = useState('pedidos');
  const [versaoLista, setVersaoLista] = useState(0);

  if (!usuario) return <TelaLogin aoEntrar={setUsuario} />;

  const equipe = usuario.role !== 'cliente';
  const abasEquipe = [
    { chave: 'pedidos', rotulo: 'Pedidos' },
    { chave: 'novo', rotulo: 'Novo pedido' },
    { chave: 'clientes', rotulo: 'Clientes' },
    { chave: 'produtos', rotulo: 'Produtos / Tabela' },
    { chave: 'resumo', rotulo: 'Resumo' },
    ...(usuario.role === 'admin' ? [{ chave: 'perfis', rotulo: 'Perfis' }] : []),
  ];

  return (
    <div className="mx-auto min-h-screen max-w-5xl px-3 pb-10 sm:px-4">
      <header className="sticky top-0 z-40 -mx-3 bg-[#111111] px-4 py-3 text-white shadow sm:-mx-4 sm:rounded-b-3xl">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-black">
              CARD <span className="text-[#ff2e88]">GRAF</span>{' '}
              <span className="text-[#ffc400]">SG</span>
              <span className="ml-2 text-sm font-medium opacity-80">Pedidos e orçamentos</span>
            </p>
            <p className="text-xs opacity-70">
              {usuario.name} •{' '}
              {usuario.role === 'admin'
                ? 'Administrador'
                : usuario.role === 'atendente'
                  ? 'Atendente'
                  : 'Cliente'}
            </p>
          </div>
          <button
            className="rounded-xl bg-white/10 px-3 py-2 text-sm font-bold"
            onClick={() => {
              sair();
              setUsuario(null);
            }}
          >
            Sair
          </button>
        </div>
        {equipe && (
          <nav className="mt-3 flex flex-wrap gap-2">
            {abasEquipe.map((item) => (
              <button
                key={item.chave}
                onClick={() => setAba(item.chave)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${
                  aba === item.chave ? 'bg-[#ff2e88] text-white' : 'bg-white/10 text-white'
                }`}
              >
                {item.rotulo}
              </button>
            ))}
          </nav>
        )}
      </header>

      <main className="pt-4">
        <Suspense fallback={<p className="text-neutral-500">Carregando...</p>}>
          {!equipe && (
            <VisaoCliente
              usuario={usuario}
              produtos={produtos}
              personalizados={personalizados}
              abrirOrcamento={setOrcamento}
            />
          )}

          {equipe && aba === 'pedidos' && (
            <div className="space-y-3">
              <GerenciarStatus
                usuario={usuario}
                personalizados={personalizados}
                recarregar={recarregar}
              />
              <ListaPedidos
                key={versaoLista}
                usuario={usuario}
                personalizados={personalizados}
                abrirOrcamento={setOrcamento}
              />
            </div>
          )}

          {equipe && aba === 'novo' && (
            <FormularioPedido
              produtos={produtos}
              usuario={usuario}
              aoSalvar={(pedido) => {
                setOrcamento(pedido);
                setVersaoLista((v) => v + 1);
                setAba('pedidos');
              }}
            />
          )}

          {equipe && aba === 'clientes' && <AbaClientes />}
          {equipe && aba === 'produtos' && (
            <AbaProdutos usuario={usuario} produtos={produtos} recarregar={recarregar} />
          )}
          {equipe && aba === 'resumo' && <AbaResumo personalizados={personalizados} />}
          {usuario.role === 'admin' && aba === 'perfis' && <AbaPerfis />}
        </Suspense>
      </main>

      {orcamento && <ModalOrcamento pedido={orcamento} fechar={() => setOrcamento(null)} />}
    </div>
  );
}
