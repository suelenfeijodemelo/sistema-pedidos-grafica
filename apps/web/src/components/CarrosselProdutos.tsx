import { useState } from 'react';
import type { Produto } from '../types';
import { rotuloArteProduto, rotuloPrecoProduto, seloFaixaProduto } from '../utils/format';
import { produtoDisponivel } from '../utils/carrinho';
import { SeloFaixaPreco, SeloIndisponivel } from './ui';
import { AcabamentosCatalogo } from './Acabamentos';

/**
 * Carrossel infinito da tela de boas-vindas: os produtos deslizam de lado
 * em rolagem lateral suave (foto, nome e preço), em loop sem emenda — a
 * trilha tem duas metades idênticas e a animação anda exatamente -50%.
 * Pausa no hover/foco/toque e pelo botão pausar/retomar; com
 * prefers-reduced-motion a animação some e vira rolagem manual
 * (ver .cg-carrossel em index.css). Tocar num produto adiciona ao
 * carrinho (um item por toque, igual ao catálogo).
 */
export function CarrosselProdutos({
  produtos,
  aoEscolher,
}: {
  produtos: Produto[];
  aoEscolher: (produto: Produto) => void;
}) {
  const [pausado, setPausado] = useState(false);
  if (produtos.length === 0) return null;

  // Repete a lista até cada metade encher a tela (mesmo com poucos
  // produtos o loop não mostra buraco, do celular à TV).
  const repeticoes = Math.max(1, Math.ceil(8 / produtos.length));
  const metade = Array.from({ length: repeticoes }, () => produtos).flat();
  // Velocidade constante e calma: ~4s por produto da metade.
  const duracaoSegundos = Math.max(24, metade.length * 4);

  const cartao = (produto: Produto, chave: string, decorativo: boolean) => {
    const disponivel = produtoDisponivel(produto);
    const conteudo = (
      <>
        {produto.photoUrl ? (
          <img
            loading="lazy"
            decoding="async"
            src={produto.photoUrl}
            alt=""
            className={`h-28 w-full object-cover sm:h-32 lg:h-36 ${disponivel ? '' : 'opacity-50 grayscale'}`}
          />
        ) : (
          <div
            className={`flex h-28 items-center justify-center cg-painel text-4xl sm:h-32 lg:h-36 ${disponivel ? '' : 'opacity-50 grayscale'}`}
          >
            📦
          </div>
        )}
        <span className="block p-3">
          <span className="cg-descricao block font-bold uppercase">{produto.category}</span>
          <span className="cg-titulo block truncate">{produto.name}</span>
          {!disponivel && (
            <span className="mt-1 block">
              <SeloIndisponivel />
            </span>
          )}
          <strong className={`cg-texto-primaria block ${disponivel ? '' : 'opacity-50'}`}>
            {rotuloPrecoProduto(produto)}
          </strong>
          <SeloFaixaPreco texto={seloFaixaProduto(produto)} />
          <span className="cg-descricao block">
            {rotuloArteProduto(produto.artFeeCents ?? 4000)}
          </span>
          <AcabamentosCatalogo produto={produto} />
        </span>
      </>
    );
    const classe = `cg-card block w-[clamp(10rem,42vw,15rem)] overflow-hidden rounded-3xl text-left shadow sm:w-[clamp(11rem,26vw,15rem)] 2xl:w-64 ${disponivel ? 'transition hover:shadow-lg' : 'opacity-75'}`;
    return (
      <div key={chave} className="shrink-0 pr-3" aria-hidden={decorativo || undefined}>
        {disponivel ? (
          <button
            type="button"
            tabIndex={decorativo ? -1 : undefined}
            onClick={() => aoEscolher(produto)}
            aria-label={`Adicionar ${produto.name} ao carrinho`}
            className={classe}
          >
            {conteudo}
          </button>
        ) : (
          <article aria-label={`${produto.name} indisponível`} className={classe}>
            {conteudo}
          </article>
        )}
      </div>
    );
  };
  return (
    <div>
      {/* Hover/foco/toque pausam via CSS (.cg-carrossel em index.css). */}
      <div className={`cg-carrossel ${pausado ? 'cg-carrossel-pausado' : ''}`}>
        <div className="cg-carrossel-trilha" style={{ animationDuration: `${duracaoSegundos}s` }}>
          <div className="flex shrink-0">
            {metade.map((p, i) => cartao(p, `a-${i}-${p.id}`, false))}
          </div>
          <div className="flex shrink-0">
            {metade.map((p, i) => cartao(p, `b-${i}-${p.id}`, true))}
          </div>
        </div>
      </div>
      <div className="mt-1 flex justify-end">
        <button
          type="button"
          className="cg-descricao font-semibold underline underline-offset-2"
          onClick={() => setPausado((v) => !v)}
          aria-pressed={pausado}
        >
          {pausado ? 'Retomar carrossel' : 'Pausar carrossel'}
        </button>
      </div>
    </div>
  );
}
