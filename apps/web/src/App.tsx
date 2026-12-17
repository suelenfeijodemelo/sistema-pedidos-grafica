import { Suspense, lazy, useEffect, useState } from 'react';
import { FormularioPedido } from './components/FormularioPedido';
import { GerenciarStatus } from './components/GerenciarStatus';
import { MenuNavegacao, type ItemNavegacao } from './components/MenuNavegacao';
import { ModalOrcamento } from './components/ModalOrcamento';
import { classeModal, classeModalFundo } from './components/ui';
import { useProdutosEStatus } from './hooks/useProdutosEStatus';
import { TelaLogin } from './pages/TelaLogin';
import { lerSessao, sair } from './services/apiClient';
import type { Aparencia, Pedido, Usuario } from './types';
import { BannerTopo } from './components/BannerTopo';
import { SinoNotificacoes } from './components/Notificacoes';
import { ModalLgpd } from './components/Lgpd';
import { configService, authService } from './services/cardgrafService';
import { salvarSessao, lerSessao as lerSessaoAtual } from './services/apiClient';
import { Rodape, type AcoesRodape } from './components/Rodape';
import { FaixaTopo } from './components/Vitrine';
import { reais, rotuloPrecoProduto } from './utils/format';
import {
  lerCarrinhoSalvo,
  limparCarrinhoSalvo,
  salvarCarrinho,
  totalEstimadoCarrinhoCents,
} from './utils/carrinho';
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
const AbaPersonalizar = lazy(() =>
  import('./pages/Personalizar').then((m) => ({ default: m.AbaPersonalizar })),
);
const BoasVindas = lazy(() =>
  import('./pages/BoasVindas').then((m) => ({ default: m.BoasVindas })),
);
const MeuPerfil = lazy(() => import('./pages/MeuPerfil').then((m) => ({ default: m.MeuPerfil })));

type AbaCliente = 'catalogo' | 'pedir' | 'meus' | 'perfil';

/**
 * Pré-visualização "ver como cliente" da administradora: mesma tela que
 * visitante/cliente vê (tema, banner, boas-vindas, catálogo), sem sair
 * da conta adm e sem nenhuma ação de cliente acontecer de verdade.
 */
interface PreviaCliente {
  aparencia: Aparencia;
  /** true quando veio do formulário de Personalizar ainda não salvo. */
  naoSalva: boolean;
  modo: 'visitante' | 'cliente';
  /** Aba adm para onde o botão "Voltar à visão adm" retorna. */
  voltarAba: string;
}

/**
 * Componente principal: decide a tela conforme o perfil logado.
 * As telas em si ficam em pages/ e components/ (ver AGENTS.md).
 */
export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(() => lerSessao()?.user ?? null);
  const { produtos, personalizados, recarregar } = useProdutosEStatus(usuario);
  const [orcamento, setOrcamento] = useState<Pedido | null>(null);
  // Equipe começa na página de início (apresentação + catálogo).
  const [aba, setAba] = useState(() =>
    lerSessao()?.user.role && lerSessao()?.user.role !== 'cliente' ? 'inicio' : 'pedidos',
  );
  const [abaCliente, setAbaCliente] = useState<AbaCliente>(() =>
    lerSessao()?.user.role === 'cliente' && lerCarrinhoSalvo().length > 0 ? 'pedir' : 'catalogo',
  );
  const [abaPreviaCliente, setAbaPreviaCliente] = useState<AbaCliente>('catalogo');
  const [quantidadeCarrinhoCliente, setQuantidadeCarrinhoCliente] = useState(0);
  // Ids do carrinho da equipe (só memória, p/ total no topo desktop).
  const [idsCarrinhoEquipe, setIdsCarrinhoEquipe] = useState<number[]>([]);
  // Valor total do pedido em montagem, vindo do formulário (soma dos
  // totais dos itens configurados). Null = formulário ainda não montou:
  // o topo usa a estimativa pelos ids, com a configuração padrão.
  const [totalCarrinhoConfigurado, setTotalCarrinhoConfigurado] = useState<number | null>(null);
  // Clique no carrinho do topo: nonce que abre o carrinho da equipe no
  // início (adm/atendente), em vez de rolar para o catálogo.
  const [abrirCarrinhoNonce, setAbrirCarrinhoNonce] = useState(0);
  const [versaoLista, setVersaoLista] = useState(0);
  const [aparencia, setAparencia] = useState<Aparencia | null>(null);
  const [previa, setPrevia] = useState<PreviaCliente | null>(null);
  const [avisoPrevia, setAvisoPrevia] = useState(false);
  const [aceitandoLgpd, setAceitandoLgpd] = useState(false);
  // Visitante sem login: boas-vindas/catálogo primeiro; login só ao
  // finalizar (ou pelo botão Entrar), sem perder o carrinho guardado.
  const [telaVisitante, setTelaVisitante] = useState<'boas-vindas' | 'login'>('boas-vindas');
  const [carrinhoSalvo, setCarrinhoSalvo] = useState<number[]>(() => lerCarrinhoSalvo());
  // Pedido p/ abrir direto no detalhe (notificação ou clique num cliente).
  const [abrirPedido, setAbrirPedido] = useState<{ id: number; nonce: number } | null>(null);
  // De onde veio a abertura: permite "voltar aos clientes" sem perder o contexto.
  const [origemPedido, setOrigemPedido] = useState<'clientes' | null>(null);
  // Clientes fica montada (oculta) depois da 1ª visita p/ preservar
  // cliente aberto/pedidos ao ir ao detalhe e voltar.
  const [clientesVisitada, setClientesVisitada] = useState(false);
  // Busca/categoria do topo, compartilhadas com o catálogo
  // (App → BoasVindas → VisaoCliente, props controladas).
  const [buscaCatalogo, setBuscaCatalogo] = useState('');
  const [categoriaCatalogo, setCategoriaCatalogo] = useState('');
  const [categoriaDropdown, setCategoriaDropdown] = useState<string | null>(null);
  const aoMudarCarrinho = (ids: number[]) => {
    setCarrinhoSalvo(ids);
    // Limpar carrinho (ids vazios) apaga também o guardado no aparelho.
    if (ids.length === 0) limparCarrinhoSalvo();
    else salvarCarrinho(ids);
  };
  const pedirLogin = () => {
    setTelaVisitante('login');
    window.scrollTo({ top: 0 });
  };
  /** Atualiza usuário/sessão (Meu perfil e troca de senha). */
  const aoAtualizarUsuario = (u: Usuario, token?: string) => {
    setUsuario(u);
    const sessao = lerSessaoAtual();
    salvarSessao(token ?? sessao?.token ?? '', u);
  };
  /** Abre um pedido no detalhe: equipe em Pedidos, cliente em Meus pedidos. */
  const abrirPedidoPorId = (id: number, origem: 'clientes' | null = null) => {
    setAbrirPedido({ id, nonce: Date.now() + Math.random() });
    setOrigemPedido(origem);
    if (usuario && usuario.role !== 'cliente') setAba('pedidos');
    else setAbaCliente('meus');
    window.scrollTo({ top: 0 });
  };
  // Aparência em uso: na prévia vale a dela (salva ou ainda não salva).
  const aparenciaEfetiva = previa?.aparencia ?? aparencia;

  useEffect(() => {
    configService
      .aparencia()
      .then((r) => setAparencia(normalizarAparencia(r.appearance)))
      .catch(() => undefined);
  }, []);
  // Tema modular: variáveis --cg-* na página inteira a partir da aparência.
  useEffect(() => {
    aplicarTema(aparenciaEfetiva);
  }, [aparenciaEfetiva]);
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

  if (!usuario && telaVisitante === 'login') {
    // Rodapé também no login: é ele que traz o único "Fale por WhatsApp"
    // da tela (a TelaLogin não tem botão de contato próprio).
    const acoesRodapeLogin: AcoesRodape = {
      aoIrInicio: () => {
        setTelaVisitante('boas-vindas');
        window.scrollTo({ top: 0 });
      },
      // Já está na tela de entrar: dados/pagamentos/pedidos pedem login.
      aoMeusDados: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
      aoPagamentos: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
      aoMeusPedidos: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
      aoCarrinho: () => {
        setTelaVisitante('boas-vindas');
        setTimeout(
          () => document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth' }),
          80,
        );
      },
    };
    return (
      <div className="cg-container flex min-h-screen flex-col" style={variaveisTema(aparencia)}>
        <div className="-mx-[clamp(0.75rem,2.5vw,2.5rem)]">
          <FaixaTopo aparencia={aparencia} />
        </div>
        <div className="flex flex-1 flex-col justify-center">
          <TelaLogin
            aoEntrar={(u) => {
              setUsuario(u);
              setTelaVisitante('boas-vindas');
              if (u.role !== 'cliente') setAba('inicio');
              // Carrinho do visitante restaurado: cliente cai no finalizar.
              if (u.role === 'cliente' && carrinhoSalvo.length > 0) setAbaCliente('pedir');
            }}
            aoVoltar={() => setTelaVisitante('boas-vindas')}
            itensCarrinho={carrinhoSalvo.length}
            logoUrl={aparencia?.logoUrl}
          />
        </div>
        <Rodape aparencia={aparencia} acoes={acoesRodapeLogin} />
      </div>
    );
  }

  const equipe = usuario !== null && usuario.role !== 'cliente';
  const abasEquipe = [
    { chave: 'inicio', rotulo: 'Início' },
    { chave: 'pedidos', rotulo: 'Pedidos' },
    { chave: 'novo', rotulo: 'Novo pedido' },
    { chave: 'clientes', rotulo: 'Clientes' },
    { chave: 'produtos', rotulo: 'Produtos / Tabela' },
    { chave: 'resumo', rotulo: 'Resumo' },
    { chave: 'perfil', rotulo: 'Meu perfil' },
    ...(usuario?.role === 'admin'
      ? [
          { chave: 'perfis', rotulo: 'Perfis' },
          { chave: 'personalizar', rotulo: 'Personalizar' },
        ]
      : []),
  ];

  const rolarParaTopo = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const rolarParaCatalogo = () =>
    document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth' });

  // ---- Topo estilo loja: busca, categorias e carrinho ----
  const categoriasTopo = [...new Set(produtos.map((prod) => prod.category).filter(Boolean))].sort();
  /** Leva ao catálogo/início conforme o perfil (prévia fica na prévia). */
  const irParaCatalogoTopo = (rolar = true) => {
    if (previa) setAbaPreviaCliente('catalogo');
    else if (!usuario) setTelaVisitante('boas-vindas');
    else if (!equipe) setAbaCliente('catalogo');
    else setAba('inicio');
    if (rolar) setTimeout(rolarParaCatalogo, 80);
  };
  const escolherCategoriaTopo = (categoria: string) => {
    setCategoriaCatalogo(categoria);
    setBuscaCatalogo('');
    setCategoriaDropdown(null);
    irParaCatalogoTopo();
  };
  const escolherProdutoTopo = (produto: (typeof produtos)[number]) => {
    // Clique no dropdown filtra a categoria e busca o produto no
    // catálogo (adicionar continua sendo um toque no card, sem surpresa).
    setCategoriaCatalogo(produto.category);
    setBuscaCatalogo(produto.name);
    setCategoriaDropdown(null);
    irParaCatalogoTopo();
  };
  const aoMudarBuscaTopo = (texto: string) => {
    setBuscaCatalogo(texto);
    // Digitar já leva ao catálogo do perfil, sem rolar a cada tecla.
    if (previa) {
      if (abaPreviaCliente !== 'catalogo') setAbaPreviaCliente('catalogo');
    } else if (!usuario) {
      setTelaVisitante('boas-vindas');
    } else if (!equipe) {
      if (abaCliente !== 'catalogo') setAbaCliente('catalogo');
    } else if (aba !== 'inicio') {
      setAba('inicio');
    }
  };
  const abrirDropdownHover = (categoria: string) => {
    // Hover só onde há mouse de verdade; no celular quem abre é a seta.
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      setCategoriaDropdown(categoria);
    }
  };
  // Carrinho do topo em todos os perfis: valor = soma do TOTAL do
  // pedido em montagem (totais dos itens configurados no formulário;
  // antes dele montar, estimativa pelos ids com a configuração
  // padrão) — nunca a soma dos preços unitários. Prévia nunca mostra
  // carrinho real.
  const quantidadeCarrinhoTopo = previa
    ? 0
    : !usuario
      ? carrinhoSalvo.length
      : quantidadeCarrinhoCliente;
  const idsTotalTopo = equipe ? idsCarrinhoEquipe : carrinhoSalvo;
  const totalCarrinhoTopo =
    previa || quantidadeCarrinhoTopo === 0
      ? 0
      : (totalCarrinhoConfigurado ?? totalEstimadoCarrinhoCents(idsTotalTopo, produtos));
  /** Abre o carrinho/pedido em montagem da equipe (início, aba pedir). */
  const abrirCarrinhoEquipe = () => {
    setAba('inicio');
    setAbrirCarrinhoNonce((n) => n + 1);
    rolarParaTopo();
  };
  const aoClicarCarrinhoTopo = () => {
    if (previa) return bloquearAcaoPrevia();
    if (!usuario) {
      // Visitante só conclui logado: com itens, vai ao login sem perder
      // o carrinho guardado; vazio, vai escolher no catálogo.
      if (quantidadeCarrinhoTopo > 0) return pedirLogin();
      return irParaCatalogoTopo();
    }
    // Logado (cliente, atendente e adm): clicar no carrinho abre o
    // carrinho de compras, nunca o catálogo.
    if (!equipe) {
      setAbaCliente('pedir');
      return rolarParaTopo();
    }
    abrirCarrinhoEquipe();
  };
  const aoClicarPerfilTopo = () => {
    if (previa) return bloquearAcaoPrevia();
    if (!equipe) setAbaCliente('perfil');
    else {
      setQuantidadeCarrinhoCliente(0);
      setIdsCarrinhoEquipe([]);
      setTotalCarrinhoConfigurado(null);
      setAba('perfil');
    }
    rolarParaTopo();
  };

  /**
   * Clique na logomarca = página inicial de cada perfil, sem perder a
   * sessão: visitante volta às boas-vindas, cliente ao catálogo e a
   * equipe à página de início dela. Na prévia, volta ao início
   * da prévia (continua "como cliente").
   */
  const irParaInicio = () => {
    setBuscaCatalogo('');
    setCategoriaCatalogo('');
    setCategoriaDropdown(null);
    if (previa) {
      setAbaPreviaCliente('catalogo');
    } else if (!usuario) {
      setTelaVisitante('boas-vindas');
    } else if (!equipe) {
      setAbaCliente('catalogo');
    } else {
      setAba('inicio');
    }
    rolarParaTopo();
  };

  const entrarPrevia = (aparenciaPrevia: Aparencia, naoSalva: boolean) => {
    setPrevia({
      aparencia: normalizarAparencia(aparenciaPrevia),
      naoSalva,
      modo: 'visitante',
      voltarAba: aba,
    });
    setAbaPreviaCliente('catalogo');
    window.scrollTo({ top: 0 });
  };
  const sairPrevia = () => {
    if (previa) setAba(previa.voltarAba);
    setPrevia(null);
    window.scrollTo({ top: 0 });
  };
  const bloquearAcaoPrevia = () => setAvisoPrevia(true);

  const sairDaConta = () => {
    sair();
    setUsuario(null);
    setQuantidadeCarrinhoCliente(0);
    setIdsCarrinhoEquipe([]);
    setTotalCarrinhoConfigurado(null);
    setBuscaCatalogo('');
    setCategoriaCatalogo('');
    setPrevia(null);
    setTelaVisitante('boas-vindas');
  };

  // Um único conjunto de itens de navegação por perfil: no celular eles
  // ficam atrás do hambúrguer; em telas maiores, visíveis em linha.
  const itensNavegacao: ItemNavegacao[] = previa
    ? [
        { chave: 'inicio', rotulo: 'Início', aoEscolher: irParaInicio },
        {
          chave: 'catalogo',
          rotulo: 'Catálogo',
          ativo: abaPreviaCliente === 'catalogo',
          aoEscolher: () => {
            setAbaPreviaCliente('catalogo');
            if (previa.modo === 'visitante') rolarParaCatalogo();
          },
        },
        { chave: 'pedir', rotulo: 'Registrar pedido', aoEscolher: bloquearAcaoPrevia },
        { chave: 'meus', rotulo: 'Meus pedidos', aoEscolher: bloquearAcaoPrevia },
        { chave: 'perfil', rotulo: 'Meu perfil', aoEscolher: bloquearAcaoPrevia },
        // "Voltar à visão adm" fica só na barra da prévia (sem duplicar).
      ]
    : !usuario
      ? [
          { chave: 'inicio', rotulo: 'Início', aoEscolher: irParaInicio },
          { chave: 'catalogo', rotulo: 'Catálogo', aoEscolher: rolarParaCatalogo },
          // "Entrar / cadastre-se" fica só no topo, sem duplicar no menu/banner.
        ]
      : !equipe
        ? [
            {
              chave: 'catalogo',
              rotulo: 'Catálogo',
              ativo: abaCliente === 'catalogo',
              aoEscolher: () => setAbaCliente('catalogo'),
            },
            {
              chave: 'pedir',
              rotulo:
                quantidadeCarrinhoCliente > 0
                  ? `Ver carrinho / finalizar (${quantidadeCarrinhoCliente})`
                  : 'Registrar pedido',
              ativo: abaCliente === 'pedir',
              aoEscolher: () => setAbaCliente('pedir'),
            },
            {
              chave: 'meus',
              rotulo: 'Meus pedidos',
              ativo: abaCliente === 'meus',
              aoEscolher: () => setAbaCliente('meus'),
            },
            {
              chave: 'perfil',
              rotulo: 'Meu perfil',
              ativo: abaCliente === 'perfil',
              aoEscolher: () => setAbaCliente('perfil'),
            },
            { chave: 'sair', rotulo: 'Sair', aoEscolher: sairDaConta },
          ]
        : [
            ...abasEquipe.map((item) => ({
              chave: item.chave,
              rotulo: item.rotulo,
              ativo: aba === item.chave,
              aoEscolher: () => {
                // Carrinho da equipe vive no início: sair dele zera o
                // contador do topo (a tela desmonta e perde os itens).
                if (item.chave !== 'inicio') {
                  setQuantidadeCarrinhoCliente(0);
                  setIdsCarrinhoEquipe([]);
                  setTotalCarrinhoConfigurado(null);
                }
                if (item.chave === 'clientes') setClientesVisitada(true);
                if (item.chave !== 'pedidos') setOrigemPedido(null);
                setAba(item.chave);
              },
            })),
            ...(usuario.role === 'admin'
              ? [
                  {
                    chave: 'ver-como-cliente',
                    rotulo: 'Ver como cliente',
                    aoEscolher: () => entrarPrevia(aparencia ?? normalizarAparencia(null), false),
                  },
                ]
              : []),
            { chave: 'sair', rotulo: 'Sair', aoEscolher: sairDaConta },
          ];

  // Cliente fictício da prévia: nunca carrega pedidos/dados internos.
  const clientePrevia: Usuario = {
    id: 0,
    name: 'Cliente (pré-visualização)',
    role: 'cliente',
    canDelete: false,
    lgpdAcceptedAt: 'previa',
  };

  // Links do rodapé por perfil (nenhum link morto):
  // - prévia: início navega na prévia; o resto cai no pop-up de prévia
  //   (nunca cria pedido nem mostra dado real);
  // - visitante: conta/pedidos/pagamentos pedem login; carrinho vai ao
  //   catálogo, onde o carrinho do visitante fica;
  // - cliente: perfil, meus pedidos (pagamentos moram neles) e finalizar;
  // - equipe: perfil, pedidos (pagamentos) e início (catálogo/carrinho).
  const irParaAbaCliente = (abaDestino: AbaCliente) => () => {
    setAbaCliente(abaDestino);
    rolarParaTopo();
  };
  const irParaAbaEquipe = (abaDestino: string) => () => {
    if (abaDestino === 'clientes') setClientesVisitada(true);
    setOrigemPedido(null);
    setAba(abaDestino);
    rolarParaTopo();
  };
  const acoesRodape: AcoesRodape = previa
    ? {
        aoIrInicio: irParaInicio,
        aoMeusDados: bloquearAcaoPrevia,
        aoPagamentos: bloquearAcaoPrevia,
        aoMeusPedidos: bloquearAcaoPrevia,
        aoCarrinho: bloquearAcaoPrevia,
      }
    : !usuario
      ? {
          aoIrInicio: irParaInicio,
          aoMeusDados: pedirLogin,
          aoPagamentos: pedirLogin,
          aoMeusPedidos: pedirLogin,
          aoCarrinho: () => (carrinhoSalvo.length > 0 ? pedirLogin() : irParaCatalogoTopo()),
        }
      : !equipe
        ? {
            aoIrInicio: irParaInicio,
            aoMeusDados: irParaAbaCliente('perfil'),
            aoPagamentos: irParaAbaCliente('meus'),
            aoMeusPedidos: irParaAbaCliente('meus'),
            aoCarrinho: irParaAbaCliente('pedir'),
          }
        : {
            aoIrInicio: irParaInicio,
            aoMeusDados: irParaAbaEquipe('perfil'),
            aoPagamentos: irParaAbaEquipe('pedidos'),
            aoMeusPedidos: irParaAbaEquipe('pedidos'),
            aoCarrinho: abrirCarrinhoEquipe,
          };

  const mostrarBannerTopo =
    (!!usuario &&
      !previa &&
      !(equipe && aba === 'inicio') &&
      !(!equipe && abaCliente === 'catalogo')) ||
    (previa?.modo === 'cliente' && abaPreviaCliente !== 'catalogo');

  return (
    <div
      className="cg-container flex min-h-screen flex-col"
      style={variaveisTema(aparenciaEfetiva)}
    >
      <div className="-mx-[clamp(0.75rem,2.5vw,2.5rem)]">
        <FaixaTopo aparencia={aparenciaEfetiva} />
      </div>
      <header className="cg-menu relative sticky top-0 z-40 -mx-[clamp(0.75rem,2.5vw,2.5rem)] px-[clamp(0.75rem,2.5vw,2.5rem)] py-2.5 shadow sm:rounded-b-3xl">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Logomarca clicável: volta à página inicial do perfil. */}
          <button
            type="button"
            onClick={irParaInicio}
            aria-label="CardGraf SG — ir para a página inicial"
            className="shrink-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <img
              src={aparenciaEfetiva?.logoUrl || logoCardGraf}
              alt="Logomarca CardGraf SG"
              className="h-11 w-11 rounded-2xl object-cover sm:h-14 sm:w-14"
            />
          </button>
          <div className="hidden min-w-0 shrink-0 min-[480px]:block">
            <p className="truncate text-base font-black sm:text-lg lg:text-xl">
              CARD <span className="cg-texto-primaria">GRAF</span>{' '}
              <span style={{ color: 'var(--cg-secundaria)' }}>SG</span>
            </p>
            <p className="hidden text-xs opacity-70 lg:block">
              {previa
                ? 'Pré-visualização como cliente'
                : usuario
                  ? 'Pedidos e orçamentos'
                  : 'Gráfica Online • Recife/PE'}
            </p>
          </div>

          {/* Busca do catálogo: controla a busca da VisaoCliente. */}
          <form
            role="search"
            className="order-10 min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-auto"
            onSubmit={(e) => {
              e.preventDefault();
              irParaCatalogoTopo();
            }}
          >
            <label className="sr-only" htmlFor="busca-topo">
              O que você procura?
            </label>
            <div className="relative">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-gray-500"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                id="busca-topo"
                type="search"
                value={buscaCatalogo}
                onChange={(e) => aoMudarBuscaTopo(e.target.value)}
                placeholder="O que você procura?"
                className="cg-busca-topo min-h-11 w-full rounded-full pr-4 pl-11 font-semibold"
              />
            </div>
          </form>

          {/* Entrar/cadastre-se do visitante (único, sem duplicar no
              banner/menu) ou nome/perfil clicável de quem está logado. */}
          {!usuario || previa?.modo === 'visitante' ? (
            <button
              type="button"
              onClick={() => (previa ? bloquearAcaoPrevia() : pedirLogin())}
              className="min-h-11 shrink-0 rounded-full bg-white px-3.5 py-2 text-sm font-bold whitespace-nowrap text-black shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:px-4"
            >
              Entrar<span className="hidden md:inline"> / cadastre-se</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={aoClicarPerfilTopo}
              aria-label={`Meu perfil: ${previa ? 'Cliente (pré-visualização)' : usuario.name}`}
              className="min-h-11 max-w-[7.5rem] shrink-0 rounded-full bg-white/10 px-3.5 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:max-w-[12rem]"
            >
              <span className="block truncate text-sm leading-tight font-bold">
                {previa ? 'Cliente' : usuario.name}
              </span>
              <span className="block text-[0.68rem] leading-tight opacity-75">
                {previa
                  ? 'Pré-visualização'
                  : usuario.role === 'admin'
                    ? 'Administrador'
                    : usuario.role === 'atendente'
                      ? 'Atendente'
                      : usuario.role === 'designer'
                        ? 'Designer gráfico'
                        : 'Cliente'}{' '}
                • meu perfil
              </span>
            </button>
          )}

          {/* Carrinho: itens e valor total do pedido, em todos os perfis. */}
          <button
            type="button"
            onClick={aoClicarCarrinhoTopo}
            aria-label={
              quantidadeCarrinhoTopo > 0
                ? `Carrinho com ${quantidadeCarrinhoTopo} ${quantidadeCarrinhoTopo === 1 ? 'item' : 'itens'}${totalCarrinhoTopo > 0 ? `, total estimado de ${reais(totalCarrinhoTopo)}` : ''}`
                : usuario
                  ? 'Abrir carrinho de compras'
                  : 'Carrinho vazio — ver catálogo'
            }
            className="relative flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-2 font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-6 w-6"
              aria-hidden="true"
            >
              <path d="M3 4h2l2.4 12.2a1.5 1.5 0 0 0 1.5 1.2h8.9a1.5 1.5 0 0 0 1.5-1.2L21 8H6" />
              <circle cx="10" cy="21" r="1.2" />
              <circle cx="18" cy="21" r="1.2" />
            </svg>
            {quantidadeCarrinhoTopo > 0 && (
              <span className="cg-primaria absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[0.68rem] font-black">
                {quantidadeCarrinhoTopo}
              </span>
            )}
            {totalCarrinhoTopo > 0 && (
              <span className="hidden text-sm whitespace-nowrap md:inline">
                {quantidadeCarrinhoTopo} {quantidadeCarrinhoTopo === 1 ? 'item' : 'itens'} •{' '}
                {reais(totalCarrinhoTopo)}
              </span>
            )}
          </button>

          {/* Sem botão de contato no topo: o único CTA de WhatsApp da
              tela fica no rodapé (components/Rodape), sem duplicar. */}
          {/* Sino no canto direito do topo (só logado; fora da prévia,
              pois as notificações da adm são dados internos). */}
          {usuario && !previa && (
            <SinoNotificacoes
              ehEquipe={equipe}
              aoAbrirPedidos={() => {
                if (equipe) setAba('pedidos');
                else setAbaCliente('meus');
              }}
              aoAbrirPedido={(pedidoId) => abrirPedidoPorId(pedidoId)}
            />
          )}
          <MenuNavegacao itens={itensNavegacao} />

          {/* Linha de categorias sob a barra: clique filtra o catálogo;
              hover (desktop) ou seta (celular) abre os produtos dela.
              Sem "Fale conosco" aqui p/ não duplicar o do rodapé. */}
          <div
            className="order-20 min-w-0 basis-full"
            onMouseLeave={() => setCategoriaDropdown(null)}
          >
            <nav aria-label="Categorias do catálogo" className="cg-linha-categorias">
              <button
                type="button"
                aria-pressed={!categoriaCatalogo}
                onClick={() => escolherCategoriaTopo('')}
                className={`min-h-10 shrink-0 rounded-full px-3.5 py-1.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                  !categoriaCatalogo ? 'cg-primaria' : 'bg-white/10 text-white'
                }`}
              >
                Todas as categorias
              </button>
              {categoriasTopo.map((categoria) => (
                <span
                  key={categoria}
                  className="flex shrink-0 items-center"
                  onMouseEnter={() => abrirDropdownHover(categoria)}
                >
                  <button
                    type="button"
                    aria-pressed={categoriaCatalogo === categoria}
                    onClick={() => escolherCategoriaTopo(categoria)}
                    className={`min-h-10 rounded-l-full py-1.5 pr-1 pl-3.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      categoriaCatalogo === categoria ? 'cg-primaria' : 'bg-white/10 text-white'
                    }`}
                  >
                    {categoria}
                  </button>
                  <button
                    type="button"
                    aria-label={`Ver produtos de ${categoria}`}
                    aria-expanded={categoriaDropdown === categoria}
                    onClick={() =>
                      setCategoriaDropdown(categoriaDropdown === categoria ? null : categoria)
                    }
                    className={`grid min-h-10 w-8 place-items-center rounded-r-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      categoriaCatalogo === categoria ? 'cg-primaria' : 'bg-white/10 text-white'
                    }`}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={`h-4 w-4 transition-transform ${categoriaDropdown === categoria ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                </span>
              ))}
            </nav>
            {categoriaDropdown && (
              <div className="cg-dropdown-categoria mt-1.5 rounded-3xl p-3 shadow-xl">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <strong className="min-w-0 flex-1 truncate">{categoriaDropdown}</strong>
                  <button
                    type="button"
                    onClick={() => escolherCategoriaTopo(categoriaDropdown)}
                    className="cg-texto-primaria min-h-10 shrink-0 rounded-full px-3 py-1.5 text-sm font-bold underline underline-offset-2"
                  >
                    Ver todos da categoria
                  </button>
                  <button
                    type="button"
                    aria-label="Fechar produtos da categoria"
                    onClick={() => setCategoriaDropdown(null)}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full cg-painel font-black"
                  >
                    ✕
                  </button>
                </div>
                <ul className="grid max-h-[55dvh] grid-cols-1 gap-1.5 overflow-y-auto min-[480px]:grid-cols-2 lg:grid-cols-3">
                  {produtos
                    .filter((prod) => prod.category === categoriaDropdown)
                    .slice(0, 9)
                    .map((produto) => (
                      <li key={produto.id} className="min-w-0">
                        <button
                          type="button"
                          onClick={() => escolherProdutoTopo(produto)}
                          className="flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-2xl p-1.5 text-left cg-hover"
                        >
                          {produto.photoUrl ? (
                            <img
                              src={produto.photoUrl}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              className="h-11 w-11 shrink-0 rounded-xl object-cover"
                            />
                          ) : (
                            <span
                              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl cg-painel"
                              aria-hidden="true"
                            >
                              📦
                            </span>
                          )}
                          <span className="min-w-0">
                            <span className="block truncate font-bold">{produto.name}</span>
                            <span className="cg-texto-primaria block text-sm font-bold">
                              {rotuloPrecoProduto(produto)}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            )}
          </div>

          {previa && (
            <div
              role="status"
              className="order-40 flex basis-full flex-wrap items-center gap-2 rounded-2xl px-3 py-2 text-sm font-bold text-black"
              style={{ background: 'var(--cg-secundaria)' }}
            >
              <span className="min-w-0 flex-1">
                Pré-visualização: você está vendo como o cliente vê
                {previa.naoSalva ? ' (com alterações ainda não salvas)' : ''}. Sua conta adm
                continua logada e nada aqui cria pedido de verdade.
              </span>
              <span
                className="flex shrink-0 flex-wrap gap-1"
                role="group"
                aria-label="Modo da prévia"
              >
                {(
                  [
                    { modo: 'visitante', rotulo: 'Visitante' },
                    { modo: 'cliente', rotulo: 'Cliente logado' },
                  ] as const
                ).map((opcao) => (
                  <button
                    key={opcao.modo}
                    type="button"
                    aria-pressed={previa.modo === opcao.modo}
                    onClick={() => {
                      setPrevia({ ...previa, modo: opcao.modo });
                      setAbaPreviaCliente('catalogo');
                      window.scrollTo({ top: 0 });
                    }}
                    className={`min-h-11 rounded-full px-3 py-1.5 font-bold ${
                      previa.modo === opcao.modo ? 'bg-black text-white' : 'bg-black/10'
                    }`}
                  >
                    {opcao.rotulo}
                  </button>
                ))}
              </span>
              <button
                type="button"
                onClick={sairPrevia}
                className="min-h-11 shrink-0 rounded-full bg-black px-4 py-1.5 font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
              >
                Voltar à visão adm
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="min-w-0 flex-1 space-y-3 pt-4 pb-8">
        {/* Banner do topo só onde o hero das boas-vindas não aparece
            (senão duplicaria a apresentação na mesma tela). */}
        {mostrarBannerTopo && <BannerTopo aparencia={aparenciaEfetiva} />}
        <Suspense fallback={<p className="cg-descricao">Carregando...</p>}>
          {previa?.modo === 'visitante' && (
            <BoasVindas
              produtos={produtos}
              aparencia={previa.aparencia}
              buscaControlada={buscaCatalogo}
              aoMudarBuscaControlada={setBuscaCatalogo}
              categoriaControlada={categoriaCatalogo}
              aoMudarCategoriaControlada={setCategoriaCatalogo}
              carrinhoInicial={[]}
              aoPedirLogin={bloquearAcaoPrevia}
              somentePrevia
              aoAcaoBloqueadaPrevia={bloquearAcaoPrevia}
            />
          )}
          {previa?.modo === 'cliente' && (
            <BoasVindas
              usuario={clientePrevia}
              produtos={produtos}
              aparencia={previa.aparencia}
              buscaControlada={buscaCatalogo}
              aoMudarBuscaControlada={setBuscaCatalogo}
              categoriaControlada={categoriaCatalogo}
              aoMudarCategoriaControlada={setCategoriaCatalogo}
              personalizados={[]}
              carrinhoInicial={[]}
              somentePrevia
              aoAcaoBloqueadaPrevia={bloquearAcaoPrevia}
              abaControlada={abaPreviaCliente}
              aoMudarAbaControlada={setAbaPreviaCliente}
            />
          )}

          {!previa && !usuario && (
            <BoasVindas
              produtos={produtos}
              aparencia={aparencia}
              buscaControlada={buscaCatalogo}
              aoMudarBuscaControlada={setBuscaCatalogo}
              categoriaControlada={categoriaCatalogo}
              aoMudarCategoriaControlada={setCategoriaCatalogo}
              carrinhoInicial={carrinhoSalvo}
              aoMudarCarrinho={aoMudarCarrinho}
              aoPedirLogin={pedirLogin}
            />
          )}

          {!previa && usuario && !equipe && (
            <BoasVindas
              usuario={usuario}
              produtos={produtos}
              aparencia={aparencia}
              buscaControlada={buscaCatalogo}
              aoMudarBuscaControlada={setBuscaCatalogo}
              categoriaControlada={categoriaCatalogo}
              aoMudarCategoriaControlada={setCategoriaCatalogo}
              personalizados={personalizados}
              abrirOrcamento={setOrcamento}
              carrinhoInicial={carrinhoSalvo}
              aoMudarCarrinho={aoMudarCarrinho}
              aoEntrarSistema={() => setAbaCliente('meus')}
              abaControlada={abaCliente}
              aoMudarAbaControlada={setAbaCliente}
              aoMudarQuantidadeCarrinho={setQuantidadeCarrinhoCliente}
              aoMudarTotalCarrinho={setTotalCarrinhoConfigurado}
              abrirPedidoId={abrirPedido?.id ?? null}
              abrirPedidoNonce={abrirPedido?.nonce ?? 0}
              aoAtualizarUsuario={aoAtualizarUsuario}
            />
          )}

          {/* Página de início da equipe: apresentação + catálogo com
              carrinho multi-itens, finalizando como equipe. Sem
              aoMudarCarrinho: nada grava no carrinho do cliente
              (localStorage); ao salvar, abre o orçamento. */}
          {!previa && usuario && equipe && aba === 'inicio' && (
            <BoasVindas
              usuario={usuario}
              produtos={produtos}
              aparencia={aparencia}
              buscaControlada={buscaCatalogo}
              aoMudarBuscaControlada={setBuscaCatalogo}
              categoriaControlada={categoriaCatalogo}
              aoMudarCategoriaControlada={setCategoriaCatalogo}
              personalizados={personalizados}
              abrirOrcamento={(pedido) => {
                setOrcamento(pedido);
                setVersaoLista((v) => v + 1);
              }}
              carrinhoInicial={[]}
              aoMudarCarrinho={setIdsCarrinhoEquipe}
              aoMudarQuantidadeCarrinho={setQuantidadeCarrinhoCliente}
              aoMudarTotalCarrinho={setTotalCarrinhoConfigurado}
              abrirCarrinhoNonce={abrirCarrinhoNonce}
              aoEntrarSistema={() => setAba('pedidos')}
            />
          )}

          {!previa && equipe && aba === 'pedidos' && (
            <div className="space-y-3">
              {origemPedido === 'clientes' && (
                <button
                  type="button"
                  className="cg-card min-h-11 rounded-full border cg-borda px-4 py-2 font-bold"
                  onClick={() => {
                    setOrigemPedido(null);
                    setAba('clientes');
                    window.scrollTo({ top: 0 });
                  }}
                >
                  ← Voltar aos clientes
                </button>
              )}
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
                abrirPedidoId={abrirPedido?.id ?? null}
                abrirPedidoNonce={abrirPedido?.nonce ?? 0}
              />
            </div>
          )}

          {!previa && usuario && equipe && aba === 'novo' && (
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

          {!previa && equipe && (aba === 'clientes' || clientesVisitada) && (
            <div className={aba === 'clientes' ? '' : 'hidden'}>
              <AbaClientes
                aoAbrirPedido={(id) => abrirPedidoPorId(id, 'clientes')}
                ehAdmin={usuario?.role === 'admin'}
              />
            </div>
          )}
          {!previa && usuario && equipe && aba === 'perfil' && (
            <MeuPerfil usuario={usuario} aoAtualizarUsuario={aoAtualizarUsuario} />
          )}
          {!previa && equipe && aba === 'produtos' && (
            <AbaProdutos usuario={usuario} produtos={produtos} recarregar={recarregar} />
          )}
          {!previa && equipe && aba === 'resumo' && <AbaResumo personalizados={personalizados} />}
          {!previa && usuario?.role === 'admin' && aba === 'perfis' && <AbaPerfis />}
          {!previa && usuario?.role === 'admin' && aba === 'personalizar' && (
            <AbaPersonalizar
              aparencia={aparencia}
              aoSalvarAparencia={(a) => setAparencia(normalizarAparencia(a))}
              aoVerComoCliente={(a) => entrarPrevia(a, true)}
            />
          )}
        </Suspense>
      </main>

      <Rodape aparencia={aparenciaEfetiva} acoes={acoesRodape} />

      {orcamento && <ModalOrcamento pedido={orcamento} fechar={() => setOrcamento(null)} />}

      {/* Pop-up da prévia: ação de cliente não acontece de verdade aqui. */}
      {avisoPrevia && (
        <div
          className={`${classeModalFundo} z-[70] items-center bg-black/60`}
          role="alertdialog"
          aria-modal="true"
          aria-label="Pré-visualização como cliente"
        >
          <div
            className={`${classeModal('sm')} cg-card rounded-3xl p-5 text-center shadow-xl sm:p-6`}
          >
            <h2 className="cg-titulo">Isto é só uma pré-visualização</h2>
            <p className="cg-descricao mt-1">
              Você está vendo o site como o cliente vê, mas continua na sua conta de administradora.
              Carrinho, pedido e dados do cliente não são criados nem mostrados aqui. Para trabalhar
              de verdade, toque em “Voltar à visão adm”.
            </p>
            <button
              type="button"
              autoFocus
              className="cg-primaria mt-4 min-h-11 w-full rounded-xl px-4 py-3 font-bold"
              onClick={() => setAvisoPrevia(false)}
            >
              Entendi, continuar vendo
            </button>
          </div>
        </div>
      )}

      {!previa && usuario && !usuario.lgpdAcceptedAt && (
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
