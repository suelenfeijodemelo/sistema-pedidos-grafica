import { Suspense, lazy, type Dispatch, type SetStateAction } from 'react';
import { BannerTopo } from './BannerTopo';
import { FormularioPedido } from './FormularioPedido';
import { GerenciarStatus } from './GerenciarStatus';
import type { Aparencia, Pedido, Produto, StatusPersonalizado, Usuario } from '../types';
import type { AbaCliente, PreviaCliente } from './app-base';
import { normalizarAparencia } from '../utils/tema';
import type { AcabamentosItemSalvo } from '../utils/carrinho';
import { temAlgumaPermissao, temPermissao } from '../utils/permissoes';

// Code splitting: cada aba pesada só é baixada quando a usuária abre a aba,
// o que deixa a abertura inicial do sistema mais rápida no celular.
const ListaPedidos = lazy(() =>
  import('../pages/Pedidos').then((m) => ({ default: m.ListaPedidos })),
);
const AbaProdutos = lazy(() =>
  import('../pages/Produtos').then((m) => ({ default: m.AbaProdutos })),
);
const AbaClientes = lazy(() =>
  import('../pages/ClientesResumoPerfis').then((m) => ({ default: m.AbaClientes })),
);
const AbaResumo = lazy(() =>
  import('../pages/ClientesResumoPerfis').then((m) => ({ default: m.AbaResumo })),
);
const AbaPerfis = lazy(() =>
  import('../pages/ClientesResumoPerfis').then((m) => ({ default: m.AbaPerfis })),
);
const AbaPersonalizar = lazy(() =>
  import('../pages/Personalizar').then((m) => ({ default: m.AbaPersonalizar })),
);
const BoasVindas = lazy(() =>
  import('../pages/BoasVindas').then((m) => ({ default: m.BoasVindas })),
);
const MeuPerfil = lazy(() => import('../pages/MeuPerfil').then((m) => ({ default: m.MeuPerfil })));
const AbaDados = lazy(() => import('../pages/Dados').then((m) => ({ default: m.AbaDados })));
const AbaIntegracoes = lazy(() =>
  import('../pages/Integracoes').then((m) => ({ default: m.AbaIntegracoes })),
);
const AbaPlanoLicenca = lazy(() =>
  import('../pages/PlanoLicenca').then((m) => ({ default: m.AbaPlanoLicenca })),
);

interface Props {
  mostrarBannerTopo: boolean;
  aparenciaEfetiva: Aparencia | null;
  aparencia: Aparencia | null;
  previa: PreviaCliente | null;
  usuario: Usuario | null;
  equipe: boolean;
  produtos: Produto[];
  personalizados: StatusPersonalizado[];
  aba: string;
  abaCliente: AbaCliente;
  abaPreviaCliente: AbaCliente;
  buscaCatalogo: string;
  categoriaCatalogo: string;
  carrinhoSalvo: number[];
  acabamentosCarrinhoSalvo: AcabamentosItemSalvo[];
  abrirCarrinhoNonce: number;
  abrirPedido: { id: number; nonce: number } | null;
  origemPedido: 'clientes' | null;
  clientesVisitada: boolean;
  versaoLista: number;
  recarregar: () => Promise<void>;
  aoMudarCarrinho: (ids: number[]) => void;
  aoMudarAcabamentosCarrinho: (itens: AcabamentosItemSalvo[]) => void;
  pedirLogin: () => void;
  bloquearAcaoPrevia: () => void;
  abrirPedidoPorId: (id: number, origem?: 'clientes' | null) => void;
  aoAtualizarUsuario: (u: Usuario, token?: string) => void;
  entrarPrevia: (aparenciaPrevia: Aparencia, naoSalva: boolean) => void;
  setOrcamento: Dispatch<SetStateAction<Pedido | null>>;
  setAba: Dispatch<SetStateAction<string>>;
  setAbaCliente: Dispatch<SetStateAction<AbaCliente>>;
  setAbaPreviaCliente: Dispatch<SetStateAction<AbaCliente>>;
  setBuscaCatalogo: Dispatch<SetStateAction<string>>;
  setCategoriaCatalogo: Dispatch<SetStateAction<string>>;
  setQuantidadeCarrinhoCliente: Dispatch<SetStateAction<number>>;
  setIdsCarrinhoEquipe: Dispatch<SetStateAction<number[]>>;
  setTotalCarrinhoConfigurado: Dispatch<SetStateAction<number | null>>;
  setVersaoLista: Dispatch<SetStateAction<number>>;
  setOrigemPedido: Dispatch<SetStateAction<'clientes' | null>>;
  setAparencia: Dispatch<SetStateAction<Aparencia | null>>;
}

/**
 * Telas/rotas por perfil (Passo 12, Rodada 4): prévia como cliente,
 * visitante, cliente e abas da equipe (início, pedidos, novo pedido,
 * clientes, perfil, produtos, resumo, perfis e Personalizar), com o
 * mesmo code splitting de antes. JSX movido na íntegra do App.tsx;
 * estado e navegação continuam lá, via props.
 */
export function TelasApp({
  mostrarBannerTopo,
  aparenciaEfetiva,
  aparencia,
  previa,
  usuario,
  equipe,
  produtos,
  personalizados,
  aba,
  abaCliente,
  abaPreviaCliente,
  buscaCatalogo,
  categoriaCatalogo,
  carrinhoSalvo,
  acabamentosCarrinhoSalvo,
  abrirCarrinhoNonce,
  abrirPedido,
  origemPedido,
  clientesVisitada,
  versaoLista,
  recarregar,
  aoMudarCarrinho,
  aoMudarAcabamentosCarrinho,
  pedirLogin,
  bloquearAcaoPrevia,
  abrirPedidoPorId,
  aoAtualizarUsuario,
  entrarPrevia,
  setOrcamento,
  setAba,
  setAbaCliente,
  setAbaPreviaCliente,
  setBuscaCatalogo,
  setCategoriaCatalogo,
  setQuantidadeCarrinhoCliente,
  setIdsCarrinhoEquipe,
  setTotalCarrinhoConfigurado,
  setVersaoLista,
  setOrigemPedido,
  setAparencia,
}: Props) {
  // Cliente fictício da prévia: nunca carrega pedidos/dados internos.
  const clientePrevia: Usuario = {
    id: 0,
    name: 'Cliente (pré-visualização)',
    role: 'cliente',
    canDelete: false,
    lgpdAcceptedAt: 'previa',
    mustChangePassword: false,
    passwordChangedAt: null,
  };

  return (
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
            acabamentosCarrinhoInicial={acabamentosCarrinhoSalvo}
            aoMudarCarrinho={aoMudarCarrinho}
            aoMudarAcabamentosCarrinho={aoMudarAcabamentosCarrinho}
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
            acabamentosCarrinhoInicial={acabamentosCarrinhoSalvo}
            aoMudarCarrinho={aoMudarCarrinho}
            aoMudarAcabamentosCarrinho={aoMudarAcabamentosCarrinho}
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

        {!previa && usuario && equipe && temPermissao(usuario, 'pedidos.ver_todos') && aba === 'pedidos' && (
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

        {!previa && usuario && equipe && temPermissao(usuario, 'pedidos.criar_equipe') && aba === 'novo' && (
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

        {!previa && equipe && temPermissao(usuario, 'clientes.ver') && (aba === 'clientes' || clientesVisitada) && (
          <div className={aba === 'clientes' ? '' : 'hidden'}>
            <AbaClientes
              aoAbrirPedido={(id) => abrirPedidoPorId(id, 'clientes')}
              ehAdmin={temPermissao(usuario, 'clientes.reativar')}
            />
          </div>
        )}
        {!previa && usuario && equipe && aba === 'perfil' && (
          <MeuPerfil usuario={usuario} aoAtualizarUsuario={aoAtualizarUsuario} />
        )}
        {!previa && usuario && equipe && temAlgumaPermissao(usuario, ['produtos.ver_interno', 'produtos.criar_editar', 'produtos.precos', 'produtos.acabamentos']) && aba === 'produtos' && (
          <AbaProdutos usuario={usuario} produtos={produtos} recarregar={recarregar} />
        )}
        {!previa && equipe && temPermissao(usuario, 'resumo.ver') && aba === 'resumo' && <AbaResumo personalizados={personalizados} />}
        {!previa && temPermissao(usuario, 'pessoas.ver_perfis') && aba === 'perfis' && <AbaPerfis usuario={usuario} />}
        {!previa && usuario && temAlgumaPermissao(usuario, ['dados.exportar', 'dados.importar']) && aba === 'dados' && (
          <AbaDados usuario={usuario} recarregar={recarregar} />
        )}
        {!previa && usuario && temPermissao(usuario, 'integracoes.gerenciar') && aba === 'integracoes' && (
          <AbaIntegracoes />
        )}
        {!previa && usuario && temPermissao(usuario, 'site.licenca') && aba === 'plano' && (
          <AbaPlanoLicenca />
        )}
        {!previa && temAlgumaPermissao(usuario, ['site.personalizar', 'site.restaurar_padrao', 'site.pontos_retirada', 'site.recuperacao_automatica', 'site.identidade']) && aba === 'personalizar' && (
          <AbaPersonalizar
            usuario={usuario}
            aparencia={aparencia}
            aoSalvarAparencia={(a) => setAparencia(normalizarAparencia(a))}
            aoVerComoCliente={(a) => entrarPrevia(a, true)}
          />
        )}
      </Suspense>
    </main>
  );
}
