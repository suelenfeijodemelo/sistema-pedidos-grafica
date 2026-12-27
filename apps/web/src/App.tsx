import { temAlgumaPermissao, temPermissao } from './utils/permissoes';
import { useEffect, useState } from 'react';
import { CascaLogin } from './components/CascaLogin';
import { ModaisApp } from './components/ModaisApp';
import { TelasApp } from './components/TelasApp';
import { TopoApp } from './components/TopoApp';
import type { ItemNavegacao } from './components/MenuNavegacao';
import { useProdutosEStatus } from './hooks/useProdutosEStatus';
import { lerSessao, sair } from './services/apiClient';
import type { Aparencia, Pedido, Usuario } from './types';
import { configService, authService } from './services/cardgrafService';
import { salvarSessao, lerSessao as lerSessaoAtual } from './services/apiClient';
import { Rodape, type AcoesRodape } from './components/Rodape';
import type { AbaCliente, PreviaCliente } from './components/app-base';
import {
  lerAcabamentosCarrinhoSalvo,
  lerCarrinhoSalvo,
  limparCarrinhoSalvo,
  salvarAcabamentosCarrinho,
  salvarCarrinho,
  totalEstimadoCarrinhoCents,
  type AcabamentosItemSalvo,
} from './utils/carrinho';
import { aplicarTema, normalizarAparencia, variaveisTema } from './utils/tema';
import { EVENTO_SESSAO_EXPIRADA, EVENTO_TROCA_SENHA_OBRIGATORIA } from './utils/sessao-expirada';
import { TrocaSenhaObrigatoria } from './pages/TrocaSenhaObrigatoria';

/**
 * Componente principal: guarda o estado e a navegação e decide a tela
 * conforme o perfil logado. A casca (topo/categorias/prévia) fica em
 * components/TopoApp, as telas/rotas por perfil em components/TelasApp,
 * os modais da casca em components/ModaisApp e a tela de entrar do
 * visitante em components/CascaLogin (Passo 12, Rodada 4 — sem mudar
 * tela nem comportamento). As telas em si ficam em pages/ (ver AGENTS.md).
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
  const [acabamentosCarrinhoSalvo, setAcabamentosCarrinhoSalvo] = useState<AcabamentosItemSalvo[]>(
    () => lerAcabamentosCarrinhoSalvo(),
  );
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
    if (ids.length === 0) {
      limparCarrinhoSalvo();
      setAcabamentosCarrinhoSalvo([]);
    } else salvarCarrinho(ids);
  };
  const aoMudarAcabamentosCarrinho = (itens: AcabamentosItemSalvo[]) => {
    setAcabamentosCarrinhoSalvo(itens);
    salvarAcabamentosCarrinho(itens);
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

  const precisaTrocarSenha = usuario?.mustChangePassword === true;
  useEffect(() => {
    // Senha temporária: só /me e a troca de senha respondem; a
    // aparência carrega depois da troca (sem gerar 403 à toa).
    if (precisaTrocarSenha) return;
    configService
      .aparencia()
      .then((r) => setAparencia(normalizarAparencia(r.appearance)))
      .catch(() => undefined);
  }, [precisaTrocarSenha]);
  // Tema modular: variáveis --cg-* na página inteira a partir da aparência.
  useEffect(() => {
    aplicarTema(aparenciaEfetiva);
  }, [aparenciaEfetiva]);
  // Sessão expirada no aparelho: o apiClient limpa o token e avisa
  // aqui; a tela vai ao login uma vez, sem avisos empilhados e sem a
  // pessoa ficar presa "logada" numa sessão que o servidor recusou.
  useEffect(() => {
    const aoExpirar = () => {
      setUsuario(null);
      setPrevia(null);
      setTelaVisitante('login');
      window.scrollTo({ top: 0 });
    };
    window.addEventListener(EVENTO_SESSAO_EXPIRADA, aoExpirar);
    return () => window.removeEventListener(EVENTO_SESSAO_EXPIRADA, aoExpirar);
  }, []);
  // Senha temporária descoberta numa sessão antiga (403 do servidor):
  // marca a troca como pendente e mostra só a tela de troca, sem
  // limpar a sessão (o token ainda serve para trocar a senha) e sem
  // loop — marcar de novo o que já está marcado não muda nada.
  useEffect(() => {
    const aoExigirTroca = () => {
      setPrevia(null);
      setUsuario((atual) => {
        if (!atual || atual.mustChangePassword) return atual;
        const marcado = { ...atual, mustChangePassword: true };
        const sessao = lerSessaoAtual();
        if (sessao) salvarSessao(sessao.token, marcado);
        return marcado;
      });
      window.scrollTo({ top: 0 });
    };
    window.addEventListener(EVENTO_TROCA_SENHA_OBRIGATORIA, aoExigirTroca);
    return () => window.removeEventListener(EVENTO_TROCA_SENHA_OBRIGATORIA, aoExigirTroca);
  }, []);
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

  // Senha temporária (login novo, sessão restaurada ou 403 de sessão
  // antiga): SOMENTE a tela de troca, antes de qualquer tela do
  // sistema — sem topo, menu, catálogo, rodapé ou modal de LGPD.
  if (usuario && precisaTrocarSenha) {
    return (
      <div className="cg-container min-h-screen" style={variaveisTema(aparenciaEfetiva)}>
        <TrocaSenhaObrigatoria
          usuario={usuario}
          aoConcluir={(u, token) => {
            aoAtualizarUsuario(u, token);
            if (u.role !== 'cliente') setAba('inicio');
            window.scrollTo({ top: 0 });
          }}
          aoSair={() => {
            sairDaConta();
            setTelaVisitante('login');
          }}
        />
      </div>
    );
  }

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
      <CascaLogin
        aparencia={aparencia}
        acoesRodapeLogin={acoesRodapeLogin}
        carrinhoSalvo={carrinhoSalvo}
        setUsuario={setUsuario}
        setTelaVisitante={setTelaVisitante}
        setAba={setAba}
        setAbaCliente={setAbaCliente}
      />
    );
  }

  const equipe = usuario !== null && usuario.role !== 'cliente';
  const abasEquipe = [
    { chave: 'inicio', rotulo: 'Início' },
    ...(temPermissao(usuario, 'pedidos.ver_todos')
      ? [{ chave: 'pedidos', rotulo: 'Pedidos' }]
      : []),
    ...(temPermissao(usuario, 'pedidos.criar_equipe')
      ? [{ chave: 'novo', rotulo: 'Novo pedido' }]
      : []),
    ...(temPermissao(usuario, 'clientes.ver') ? [{ chave: 'clientes', rotulo: 'Clientes' }] : []),
    ...(temAlgumaPermissao(usuario, [
      'produtos.ver_interno',
      'produtos.criar_editar',
      'produtos.precos',
      'produtos.acabamentos',
    ])
      ? [{ chave: 'produtos', rotulo: 'Produtos / Tabela' }]
      : []),
    ...(temPermissao(usuario, 'resumo.ver') ? [{ chave: 'resumo', rotulo: 'Resumo' }] : []),
    { chave: 'perfil', rotulo: 'Meu perfil' },
    ...(temPermissao(usuario, 'pessoas.ver_perfis') ? [{ chave: 'perfis', rotulo: 'Perfis' }] : []),
    ...(temAlgumaPermissao(usuario, ['dados.exportar', 'dados.importar'])
      ? [{ chave: 'dados', rotulo: 'Dados' }]
      : []),
    ...(temPermissao(usuario, 'integracoes.gerenciar')
      ? [{ chave: 'integracoes', rotulo: 'Integrações' }]
      : []),
    ...(temPermissao(usuario, 'site.licenca') ? [{ chave: 'plano', rotulo: 'Plano e licença' }] : []),
    ...(temAlgumaPermissao(usuario, [
      'site.personalizar',
      'site.restaurar_padrao',
      'site.pontos_retirada',
      'site.recuperacao_automatica',
      'site.identidade',
    ])
      ? [{ chave: 'personalizar', rotulo: 'Personalizar' }]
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

  /** Aceite LGPD do modal da casca: registra e atualiza a sessão. */
  const aoAceitarLgpd = async () => {
    if (!usuario) return;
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
            ...(temPermissao(usuario, 'site.personalizar')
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
      <TopoApp
        aparenciaEfetiva={aparenciaEfetiva}
        previa={previa}
        usuario={usuario}
        equipe={equipe}
        produtos={produtos}
        categoriasTopo={categoriasTopo}
        buscaCatalogo={buscaCatalogo}
        categoriaCatalogo={categoriaCatalogo}
        categoriaDropdown={categoriaDropdown}
        quantidadeCarrinhoTopo={quantidadeCarrinhoTopo}
        totalCarrinhoTopo={totalCarrinhoTopo}
        itensNavegacao={itensNavegacao}
        irParaInicio={irParaInicio}
        irParaCatalogoTopo={irParaCatalogoTopo}
        aoMudarBuscaTopo={aoMudarBuscaTopo}
        escolherCategoriaTopo={escolherCategoriaTopo}
        escolherProdutoTopo={escolherProdutoTopo}
        abrirDropdownHover={abrirDropdownHover}
        bloquearAcaoPrevia={bloquearAcaoPrevia}
        pedirLogin={pedirLogin}
        aoClicarPerfilTopo={aoClicarPerfilTopo}
        aoClicarCarrinhoTopo={aoClicarCarrinhoTopo}
        abrirPedidoPorId={abrirPedidoPorId}
        sairPrevia={sairPrevia}
        setAba={setAba}
        setAbaCliente={setAbaCliente}
        setAbaPreviaCliente={setAbaPreviaCliente}
        setCategoriaDropdown={setCategoriaDropdown}
        setPrevia={setPrevia}
      />
      <TelasApp
        mostrarBannerTopo={mostrarBannerTopo}
        aparenciaEfetiva={aparenciaEfetiva}
        aparencia={aparencia}
        previa={previa}
        usuario={usuario}
        equipe={equipe}
        produtos={produtos}
        personalizados={personalizados}
        aba={aba}
        abaCliente={abaCliente}
        abaPreviaCliente={abaPreviaCliente}
        buscaCatalogo={buscaCatalogo}
        categoriaCatalogo={categoriaCatalogo}
        carrinhoSalvo={carrinhoSalvo}
        abrirCarrinhoNonce={abrirCarrinhoNonce}
        abrirPedido={abrirPedido}
        origemPedido={origemPedido}
        clientesVisitada={clientesVisitada}
        versaoLista={versaoLista}
        recarregar={recarregar}
        acabamentosCarrinhoSalvo={acabamentosCarrinhoSalvo}
        aoMudarCarrinho={aoMudarCarrinho}
        aoMudarAcabamentosCarrinho={aoMudarAcabamentosCarrinho}
        pedirLogin={pedirLogin}
        bloquearAcaoPrevia={bloquearAcaoPrevia}
        abrirPedidoPorId={abrirPedidoPorId}
        aoAtualizarUsuario={aoAtualizarUsuario}
        entrarPrevia={entrarPrevia}
        setOrcamento={setOrcamento}
        setAba={setAba}
        setAbaCliente={setAbaCliente}
        setAbaPreviaCliente={setAbaPreviaCliente}
        setBuscaCatalogo={setBuscaCatalogo}
        setCategoriaCatalogo={setCategoriaCatalogo}
        setQuantidadeCarrinhoCliente={setQuantidadeCarrinhoCliente}
        setIdsCarrinhoEquipe={setIdsCarrinhoEquipe}
        setTotalCarrinhoConfigurado={setTotalCarrinhoConfigurado}
        setVersaoLista={setVersaoLista}
        setOrigemPedido={setOrigemPedido}
        setAparencia={setAparencia}
      />
      <Rodape aparencia={aparenciaEfetiva} acoes={acoesRodape} />

      <ModaisApp
        orcamento={orcamento}
        avisoPrevia={avisoPrevia}
        previa={previa}
        usuario={usuario}
        aceitandoLgpd={aceitandoLgpd}
        aoAceitarLgpd={aoAceitarLgpd}
        setOrcamento={setOrcamento}
        setAvisoPrevia={setAvisoPrevia}
      />
    </div>
  );
}
