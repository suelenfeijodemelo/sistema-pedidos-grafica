import { Suspense, lazy, useEffect, useState } from 'react';
import { FormularioPedido } from './components/FormularioPedido';
import { GerenciarStatus } from './components/GerenciarStatus';
import { ModalOrcamento } from './components/ModalOrcamento';
import { useProdutosEStatus } from './hooks/useProdutosEStatus';
import { TelaLogin } from './pages/TelaLogin';
import { lerSessao, sair } from './services/apiClient';
import type { Aparencia, Pedido, Usuario } from './types';
import { BannerTopo } from './components/BannerTopo';
import { SinoNotificacoes } from './components/Notificacoes';
import { ModalLgpd } from './components/Lgpd';
import { configService, authService } from './services/cardgrafService';
import { salvarSessao, lerSessao as lerSessaoAtual } from './services/apiClient';
import { LINK_FALE_CONOSCO } from './utils/format';
import logoCardGraf from './assets/logo-cardgraf.svg';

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
const AbaPersonalizar = lazy(() =>
  import('./pages/Personalizar').then((m) => ({ default: m.AbaPersonalizar })),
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
  const [aparencia, setAparencia] = useState<Aparencia | null>(null);
  const [aceitandoLgpd, setAceitandoLgpd] = useState(false);

  useEffect(() => {
    configService
      .aparencia()
      .then((r) => setAparencia(r.appearance))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (aparencia) document.body.style.background = aparencia.corFundo;
  }, [aparencia]);
  // Perfil completo (dados do cliente logado + aceite LGPD registrado).
  useEffect(() => {
    if (!usuario) return;
    authService
      .meuPerfil()
      .then((r) => {
        setUsuario(r.user);
        const sessao = lerSessaoAtual();
        if (sessao) salvarSessao(sessao.token, r.user);
      })
      .catch(() => undefined);
  }, [usuario?.id]);

  if (!usuario) return <TelaLogin aoEntrar={setUsuario} />;

  const equipe = usuario.role !== 'cliente';
  const abasEquipe = [
    { chave: 'pedidos', rotulo: 'Pedidos' },
    { chave: 'novo', rotulo: 'Novo pedido' },
    { chave: 'clientes', rotulo: 'Clientes' },
    { chave: 'produtos', rotulo: 'Produtos / Tabela' },
    { chave: 'resumo', rotulo: 'Resumo' },
    ...(usuario.role === 'admin'
      ? [
          { chave: 'perfis', rotulo: 'Perfis' },
          { chave: 'personalizar', rotulo: 'Personalizar' },
        ]
      : []),
  ];

  return (
    <div className="mx-auto min-h-screen max-w-5xl px-3 pb-10 sm:px-4">
      <header
        className="sticky top-0 z-40 -mx-3 px-4 py-3 text-white shadow sm:-mx-4 sm:rounded-b-3xl"
        style={{ background: aparencia?.corTopo ?? '#111111' }}
      >
        <div className="flex flex-wrap items-center gap-3">
          {/* Área do letreiro do topo para a logomarca */}
          <img
            src={aparencia?.logoUrl || logoCardGraf}
            alt="Logomarca CardGraf SG"
            className="h-14 w-14 shrink-0 rounded-2xl object-cover"
          />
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
          <SinoNotificacoes
            aoAbrirPedidos={() => {
              if (equipe) setAba('pedidos');
            }}
          />
          <a
            href={LINK_FALE_CONOSCO}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl bg-[#1faa55] px-3 py-2 text-sm font-bold text-white"
          >
            Fale conosco
          </a>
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
                style={
                  aba === item.chave
                    ? { background: aparencia?.corPrimaria ?? '#ff2e88' }
                    : undefined
                }
                className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${
                  aba === item.chave ? 'text-white' : 'bg-white/10 text-white'
                }`}
              >
                {item.rotulo}
              </button>
            ))}
          </nav>
        )}
      </header>

      <main className="space-y-3 pt-4">
        <BannerTopo aparencia={aparencia} />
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
          {usuario.role === 'admin' && aba === 'personalizar' && (
            <AbaPersonalizar aparencia={aparencia} aoSalvarAparencia={setAparencia} />
          )}
        </Suspense>
      </main>

      {orcamento && <ModalOrcamento pedido={orcamento} fechar={() => setOrcamento(null)} />}
      {!usuario.lgpdAcceptedAt && (
        <ModalLgpd
          aceitando={aceitandoLgpd}
          aoAceitar={async () => {
            setAceitandoLgpd(true);
            try {
              const r = (await authService.aceitarLgpd()) as { lgpdAcceptedAt: string };
              const atualizado = { ...usuario, lgpdAcceptedAt: r.lgpdAcceptedAt };
              setUsuario(atualizado);
              const sessao = lerSessaoAtual();
              if (sessao) salvarSessao(sessao.token, atualizado);
            } finally {
              setAceitandoLgpd(false);
            }
          }}
        />
      )}
    </div>
  );
}
