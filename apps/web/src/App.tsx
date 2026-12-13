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
import { aplicarTema, normalizarAparencia, variaveisTema } from './utils/tema';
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
      .then((r) => setAparencia(normalizarAparencia(r.appearance)))
      .catch(() => undefined);
  }, []);
  // Tema modular: variáveis --cg-* na página inteira a partir da aparência.
  useEffect(() => {
    aplicarTema(aparencia);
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
    <div className="cg-container flex min-h-screen flex-col" style={variaveisTema(aparencia)}>
      <header className="cg-menu sticky top-0 z-40 -mx-[clamp(0.75rem,2.5vw,2.5rem)] px-[clamp(0.75rem,2.5vw,2.5rem)] py-3 shadow sm:rounded-b-3xl">
        <div className="flex flex-wrap items-center gap-3">
          {/* Área do letreiro do topo para a logomarca */}
          <img
            src={aparencia?.logoUrl || logoCardGraf}
            alt="Logomarca CardGraf SG"
            className="h-11 w-11 shrink-0 rounded-2xl object-cover sm:h-14 sm:w-14"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-black sm:text-lg lg:text-xl">
              CARD <span className="cg-texto-primaria">GRAF</span>{' '}
              <span style={{ color: 'var(--cg-secundaria)' }}>SG</span>
              <span className="ml-2 hidden text-sm font-medium opacity-80 md:inline">
                Pedidos e orçamentos
              </span>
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
            className="shrink-0 rounded-xl bg-[#1faa55] px-3 py-2 text-sm font-bold whitespace-nowrap text-white"
          >
            Fale conosco
          </a>
          <button
            className="shrink-0 rounded-xl bg-white/10 px-3 py-2 text-sm font-bold whitespace-nowrap"
            onClick={() => {
              sair();
              setUsuario(null);
            }}
          >
            Sair
          </button>
        </div>
        {equipe && (
          <nav
            className="cg-abas mt-3 flex flex-nowrap gap-2 overflow-x-auto pb-1"
            aria-label="Abas do sistema"
          >
            {abasEquipe.map((item) => (
              <button
                key={item.chave}
                onClick={() => setAba(item.chave)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-bold whitespace-nowrap ${
                  aba === item.chave ? 'cg-primaria' : 'bg-white/10 text-white'
                }`}
              >
                {item.rotulo}
              </button>
            ))}
          </nav>
        )}
      </header>

      <main className="min-w-0 flex-1 space-y-3 pt-4 pb-8">
        <BannerTopo aparencia={aparencia} />
        <Suspense fallback={<p className="cg-descricao">Carregando...</p>}>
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
            <AbaPersonalizar
              aparencia={aparencia}
              aoSalvarAparencia={(a) => setAparencia(normalizarAparencia(a))}
            />
          )}
        </Suspense>
      </main>

      <footer className="cg-rodape -mx-[clamp(0.75rem,2.5vw,2.5rem)] mt-auto px-[clamp(0.75rem,2.5vw,2.5rem)] py-5 text-sm sm:rounded-t-3xl">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <p className="font-black">
            CARD <span className="cg-texto-primaria">GRAF</span>{' '}
            <span style={{ color: 'var(--cg-secundaria)' }}>SG</span>
            <span className="ml-2 font-medium opacity-80">Gráfica Online • Recife/PE</span>
          </p>
          <p className="opacity-90">WhatsApp: (81) 99658-7414 • (81) 99624-3106</p>
          <p className="opacity-90">Instagram: @cardgrafsg</p>
          <a
            href={LINK_FALE_CONOSCO}
            target="_blank"
            rel="noreferrer"
            className="ml-auto font-bold underline underline-offset-2"
          >
            Fale conosco
          </a>
        </div>
      </footer>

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
