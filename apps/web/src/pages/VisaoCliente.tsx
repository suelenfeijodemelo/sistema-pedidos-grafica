import { useState } from 'react';
import { FormularioPedido } from '../components/FormularioPedido';
import { Botao } from '../components/ui';
import type { Pedido, Produto, StatusPersonalizado, Usuario } from '../types';
import { reais } from '../utils/format';
import { ListaPedidos } from './Pedidos';

/** Visão do cliente: catálogo + registrar pedido + acompanhar os seus. */
export function VisaoCliente({
  usuario,
  produtos,
  personalizados,
  abrirOrcamento,
}: {
  usuario: Usuario;
  produtos: Produto[];
  personalizados: StatusPersonalizado[];
  abrirOrcamento: (p: Pedido) => void;
}) {
  const [aba, setAba] = useState<'catalogo' | 'pedir' | 'meus'>('catalogo');
  const [produtoEscolhido, setProdutoEscolhido] = useState<number | undefined>(undefined);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {[
          { chave: 'catalogo', rotulo: 'Catálogo' },
          { chave: 'pedir', rotulo: 'Registrar pedido' },
          { chave: 'meus', rotulo: 'Meus pedidos' },
        ].map((item) => (
          <button
            key={item.chave}
            onClick={() => setAba(item.chave as typeof aba)}
            className={`rounded-full px-4 py-2 font-bold ${
              aba === item.chave
                ? 'bg-[#ff2e88] text-white'
                : 'bg-white text-neutral-700 border border-neutral-300'
            }`}
          >
            {item.rotulo}
          </button>
        ))}
      </div>

      {aba === 'catalogo' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {produtos.map((produto) => (
            <article key={produto.id} className="overflow-hidden rounded-3xl bg-white shadow">
              {produto.photoUrl ? (
                <img
                  loading="lazy"
                  decoding="async"
                  src={produto.photoUrl}
                  alt={produto.name}
                  className="h-40 w-full object-cover"
                />
              ) : (
                <div className="flex h-40 items-center justify-center bg-neutral-100 text-5xl">
                  📦
                </div>
              )}
              <div className="p-4">
                <p className="font-bold">{produto.name}</p>
                <p className="text-sm text-neutral-600">{produto.description}</p>
                <p className="mt-1">
                  a partir de{' '}
                  <strong className="text-[#ff2e88]">{reais(produto.basePriceCents)}</strong>
                </p>
                <Botao
                  className="mt-2 w-full"
                  onClick={() => {
                    setProdutoEscolhido(produto.id);
                    setAba('pedir');
                  }}
                >
                  Pedir este produto
                </Botao>
              </div>
            </article>
          ))}
        </div>
      )}

      {aba === 'pedir' && (
        <FormularioPedido
          produtos={produtos}
          usuario={usuario}
          produtoInicial={produtoEscolhido}
          aoSalvar={(pedido) => {
            abrirOrcamento(pedido);
            setAba('meus');
          }}
        />
      )}

      {aba === 'meus' && (
        <ListaPedidos
          usuario={usuario}
          personalizados={personalizados}
          abrirOrcamento={abrirOrcamento}
        />
      )}
    </div>
  );
}
