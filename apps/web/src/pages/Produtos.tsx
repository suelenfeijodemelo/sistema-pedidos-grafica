import { useState } from 'react';
import { Botao, Campo, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { productsService } from '../services/cardgrafService';
import type { Produto, Usuario } from '../types';
import { reais } from '../utils/format';

/** Produtos / tabela de preços (foto e gabarito ficam no produto). */
export function AbaProdutos({
  usuario,
  produtos,
  recarregar,
}: {
  usuario: Usuario;
  produtos: Produto[];
  recarregar: () => void;
}) {
  const admin = usuario.role === 'admin';
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [novoNome, setNovoNome] = useState('');
  const [novoPreco, setNovoPreco] = useState('');
  const toasts = useToasts();

  async function salvarPreco(produto: Produto, valor: string) {
    const centavos = Math.round(parseFloat(valor.replace(',', '.')) * 100);
    if (Number.isNaN(centavos)) return;
    await productsService.atualizar(produto.id, { basePriceCents: centavos });
    setAviso(`Preço de ${produto.name} atualizado.`);
    recarregar();
  }

  async function enviarArquivo(produto: Produto, tipo: 'photo' | 'template', arquivo: File | null) {
    if (!arquivo) return;
    setErro('');
    const formulario = new FormData();
    formulario.append('arquivo', arquivo);
    try {
      await productsService.enviarArquivo(produto.id, tipo, formulario);
      setAviso(tipo === 'photo' ? 'Foto do produto salva!' : 'Gabarito salvo!');
      recarregar();
    } catch (err) {
      toasts.erro(err, 'Erro ao enviar arquivo');
    }
  }

  async function criarProduto(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    try {
      await productsService.criar({
        name: novoNome,
        basePriceCents: Math.round(parseFloat(novoPreco.replace(',', '.')) * 100) || 0,
        sizes: [
          { label: 'PP', factor: 0.85 },
          { label: 'P', factor: 1 },
          { label: 'M', factor: 1.25 },
          { label: 'G', factor: 1.55 },
        ],
        colorOptions: [
          { colors: 1, factor: 1 },
          { colors: 2, factor: 1.25 },
          { colors: 3, factor: 1.5 },
          { colors: 4, factor: 1.8 },
        ],
      });
      setNovoNome('');
      setNovoPreco('');
      recarregar();
    } catch (err) {
      toasts.erro(err, 'Erro ao criar produto');
    }
  }

  return (
    <div className="space-y-3">
      <p className="rounded-2xl bg-yellow-50 px-4 py-3 text-sm text-yellow-900">
        Os preços marcados como <strong>simulado</strong> são valores de exemplo. Edite o preço-base
        de cada produto para usar seus valores reais — o cálculo por tamanho, cores e quantidade é
        automático.
        {!admin && ' Somente o administrador cadastra e edita produtos.'}
      </p>
      {erro && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{erro}</p>
      )}
      {aviso && (
        <p className="rounded-xl bg-green-50 px-3 py-2 text-sm font-medium text-green-800">
          {aviso}
        </p>
      )}

      {produtos.map((produto) => (
        <article key={produto.id} className="rounded-3xl bg-white p-4 shadow">
          <div className="flex gap-3">
            {produto.photoUrl ? (
              <img
                loading="lazy"
                decoding="async"
                src={produto.photoUrl}
                alt={produto.name}
                className="h-20 w-20 rounded-xl object-cover"
              />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-xl bg-neutral-100 text-2xl">
                📦
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="font-bold">
                {produto.name}{' '}
                {produto.simulated && (
                  <span className="rounded-full bg-yellow-200 px-2 py-0.5 text-xs font-bold text-yellow-900">
                    simulado
                  </span>
                )}
              </p>
              <p className="text-xs text-neutral-500">{produto.category}</p>
              <p className="text-sm text-neutral-600">{produto.description}</p>
              <p className="mt-1 text-sm">
                Preço-base: <strong>{reais(produto.basePriceCents)}</strong>
                {produto.sizes.length > 0 &&
                  ` • tamanhos ${produto.sizes.map((s) => s.label).join('/')}`}
                {produto.colorOptions.length > 1 &&
                  ` • ${produto.colorOptions.map((c) => c.colors).join(', ')} cores`}
              </p>
            </div>
          </div>

          {admin && (
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <Campo rotulo="Novo preço-base (R$)">
                <input
                  className={`${classeInput} !w-36`}
                  placeholder={(produto.basePriceCents / 100).toFixed(2).replace('.', ',')}
                  onBlur={(e) => e.target.value && salvarPreco(produto, e.target.value)}
                  inputMode="decimal"
                />
              </Campo>
              <label className="cursor-pointer rounded-xl bg-[#ff2e88] px-4 py-2.5 font-bold text-white">
                Foto do produto
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => enviarArquivo(produto, 'photo', e.target.files?.[0] ?? null)}
                />
              </label>
              <label className="cursor-pointer rounded-xl border border-neutral-300 bg-white px-4 py-2.5 font-bold">
                Gabarito (CDR/PDF)
                <input
                  type="file"
                  accept=".cdr,.pdf"
                  className="hidden"
                  onChange={(e) => enviarArquivo(produto, 'template', e.target.files?.[0] ?? null)}
                />
              </label>
              {produto.hasTemplate && (
                <Botao
                  variante="claro"
                  onClick={() =>
                    productsService
                      .baixarGabarito(produto.id, produto.templateName ?? 'gabarito')
                      .catch((erro) => toasts.erro(erro))
                  }
                >
                  Baixar gabarito
                </Botao>
              )}
              <Botao
                variante="claro"
                className="!text-red-600"
                onClick={async () => {
                  if (!confirm(`Excluir o produto ${produto.name}?`)) return;
                  await productsService.excluir(produto.id);
                  recarregar();
                }}
              >
                Excluir
              </Botao>
            </div>
          )}
        </article>
      ))}

      {admin && (
        <form onSubmit={criarProduto} className="space-y-3 rounded-3xl bg-white p-5 shadow">
          <h3 className="font-bold">Adicionar produto</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo="Nome do produto">
              <input
                className={classeInput}
                value={novoNome}
                onChange={(e) => setNovoNome(e.target.value)}
                required
              />
            </Campo>
            <Campo rotulo="Preço-base (R$)">
              <input
                className={classeInput}
                value={novoPreco}
                onChange={(e) => setNovoPreco(e.target.value)}
                placeholder="1,80"
                inputMode="decimal"
              />
            </Campo>
          </div>
          <p className="text-xs text-neutral-500">
            O produto novo nasce com tamanhos PP/P/M/G e impressão em 1–4 cores. Depois de criar,
            adicione foto e gabarito na lista acima.
          </p>
          <Botao type="submit">Adicionar produto</Botao>
        </form>
      )}
    </div>
  );
}
