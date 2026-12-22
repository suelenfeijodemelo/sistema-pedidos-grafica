import { useState } from 'react';
import { VisaoCliente } from './VisaoCliente';
import {
  BannersVitrine,
  CategoriasRedondas,
  SecoesVitrine,
  SelosConfianca,
} from '../components/Vitrine';
import type { Aparencia, Pedido, Produto, StatusPersonalizado, Usuario } from '../types';
import type { AcabamentosItemSalvo } from '../utils/carrinho';

/**
 * Boas-vindas / página de início (visitante, cliente, equipe e prévia):
 * vitrine da gráfica com a personalização da administradora — carrossel
 * de banners, selos de confiança, categorias redondas e seções de
 * produtos — e o catálogo logo abaixo.
 * - visitante: monta o carrinho sem conta; concluir pede login sem
 *   perder os itens. O "Entrar / cadastre-se" fica no topo (App), sem
 *   duplicar no banner.
 * - logado (adm/atendente/cliente): banner mostra "Entrar no sistema"
 *   levando à área do perfil; a equipe monta carrinho com vários itens
 *   e finaliza como equipe, sem gravar no carrinho do cliente.
 * - prévia da adm: ações bloqueadas com pop-up.
 * Busca/categoria podem vir controladas do topo (App); sem elas, esta
 * tela guarda o estado e desce para o catálogo (VisaoCliente).
 * Sem botão de contato aqui: o único da tela fica no rodapé (App).
 */
export function BoasVindas({
  produtos,
  aparencia,
  usuario = null,
  personalizados = [],
  abrirOrcamento,
  carrinhoInicial = [],
  acabamentosCarrinhoInicial = [],
  aoMudarCarrinho,
  aoMudarAcabamentosCarrinho,
  aoPedirLogin,
  aoEntrarSistema,
  somentePrevia = false,
  aoAcaoBloqueadaPrevia,
  abaControlada,
  aoMudarAbaControlada,
  aoMudarQuantidadeCarrinho,
  aoMudarTotalCarrinho,
  abrirCarrinhoNonce = 0,
  abrirPedidoId,
  abrirPedidoNonce = 0,
  aoAtualizarUsuario,
  buscaControlada,
  aoMudarBuscaControlada,
  categoriaControlada,
  aoMudarCategoriaControlada,
}: {
  produtos: Produto[];
  aparencia: Aparencia | null;
  /** Usuário logado (cliente/equipe/prévia); null = visitante. */
  usuario?: Usuario | null;
  personalizados?: StatusPersonalizado[];
  abrirOrcamento?: (p: Pedido) => void;
  carrinhoInicial?: number[];
  acabamentosCarrinhoInicial?: AcabamentosItemSalvo[];
  /** Só visitante/cliente persistem o carrinho; equipe não passa isto. */
  aoMudarCarrinho?: (ids: number[]) => void;
  aoMudarAcabamentosCarrinho?: (itens: AcabamentosItemSalvo[]) => void;
  aoPedirLogin?: () => void;
  /** Logado: "Entrar no sistema" (adm → Pedidos, cliente → Meus pedidos). */
  aoEntrarSistema?: () => void;
  somentePrevia?: boolean;
  aoAcaoBloqueadaPrevia?: () => void;
  abaControlada?: 'catalogo' | 'pedir' | 'meus' | 'perfil';
  aoMudarAbaControlada?: (aba: 'catalogo' | 'pedir' | 'meus' | 'perfil') => void;
  aoMudarQuantidadeCarrinho?: (quantidade: number) => void;
  /** Valor total do pedido em montagem p/ o ícone do carrinho no topo. */
  aoMudarTotalCarrinho?: (totalCents: number) => void;
  /** Clique no carrinho do topo: abre o carrinho em todos os perfis. */
  abrirCarrinhoNonce?: number;
  abrirPedidoId?: number | null;
  abrirPedidoNonce?: number;
  aoAtualizarUsuario?: (u: Usuario, token?: string) => void;
  /** Busca do topo (App); sem ela, estado interno desta tela. */
  buscaControlada?: string;
  aoMudarBuscaControlada?: (busca: string) => void;
  /** Categoria do topo (App); sem ela, estado interno desta tela. */
  categoriaControlada?: string;
  aoMudarCategoriaControlada?: (categoria: string) => void;
}) {
  const [buscaInterna, setBuscaInterna] = useState('');
  const [categoriaInterna, setCategoriaInterna] = useState('');
  const busca = buscaControlada ?? buscaInterna;
  const categoria = categoriaControlada ?? categoriaInterna;
  const setBusca = (nova: string) => {
    setBuscaInterna(nova);
    aoMudarBuscaControlada?.(nova);
  };
  const setCategoria = (nova: string) => {
    setCategoriaInterna(nova);
    aoMudarCategoriaControlada?.(nova);
  };
  // Produto tocado numa seção da vitrine: a VisaoCliente adiciona ao
  // carrinho com as regras dela (prévia bloqueia; concluir só logado).
  const [adicaoExterna, setAdicaoExterna] = useState<{
    produto: Produto;
    nonce: number;
  } | null>(null);

  // Vitrine só na página de início/catálogo: no finalizar/meus pedidos
  // ela sai da frente do formulário e da lista.
  const mostrarVitrine = !abaControlada || abaControlada === 'catalogo';
  const rolarParaCatalogo = () =>
    document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth' });

  return (
    <div className="space-y-4">
      {mostrarVitrine && (
        <>
          <BannersVitrine
            aparencia={aparencia}
            logoUrl={aparencia?.logoUrl}
            somentePrevia={somentePrevia}
            aoAcaoBloqueadaPrevia={aoAcaoBloqueadaPrevia}
            aoVerCatalogo={rolarParaCatalogo}
            aoIrInicio={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            // Visitante entra pelo topo (sem duplicar); logado e prévia
            // de cliente veem "Entrar no sistema" no banner.
            rotuloEntrar={usuario ? 'Entrar no sistema' : undefined}
            aoEntrar={aoEntrarSistema}
          />
          <SelosConfianca aparencia={aparencia} />
          <CategoriasRedondas
            produtos={produtos}
            aparencia={aparencia}
            categoriaSelecionada={categoria}
            aoEscolherCategoria={(escolhida) => {
              setCategoria(escolhida);
              setBusca('');
              rolarParaCatalogo();
            }}
          />
          <SecoesVitrine
            produtos={produtos}
            aparencia={aparencia}
            aoEscolherProduto={(produto) =>
              setAdicaoExterna({ produto, nonce: Date.now() + Math.random() })
            }
          />
        </>
      )}

      <div id="catalogo" className="scroll-mt-36">
        <VisaoCliente
          usuario={usuario}
          produtos={produtos}
          personalizados={personalizados}
          abrirOrcamento={abrirOrcamento ?? (() => undefined)}
          carrinhoInicial={carrinhoInicial}
          acabamentosCarrinhoInicial={acabamentosCarrinhoInicial}
          aoMudarCarrinho={aoMudarCarrinho}
          aoMudarAcabamentosCarrinho={aoMudarAcabamentosCarrinho}
          aoPedirLogin={aoPedirLogin}
          buscaControlada={busca}
          aoMudarBuscaControlada={setBusca}
          categoriaControlada={categoria}
          aoMudarCategoriaControlada={setCategoria}
          adicaoExterna={adicaoExterna}
          somentePrevia={somentePrevia}
          aoAcaoBloqueadaPrevia={aoAcaoBloqueadaPrevia}
          abaControlada={abaControlada}
          aoMudarAbaControlada={aoMudarAbaControlada}
          aoMudarQuantidadeCarrinho={aoMudarQuantidadeCarrinho}
          aoMudarTotalCarrinho={aoMudarTotalCarrinho}
          abrirCarrinhoNonce={abrirCarrinhoNonce}
          abrirPedidoId={abrirPedidoId}
          abrirPedidoNonce={abrirPedidoNonce}
          aoAtualizarUsuario={aoAtualizarUsuario}
        />
      </div>
    </div>
  );
}
