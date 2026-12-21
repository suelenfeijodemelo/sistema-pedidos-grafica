import { useState } from 'react';
import { Botao, Campo, SeloIndisponivel, classeInput } from '../components/ui';
import { produtoDisponivel } from '../utils/carrinho';
import { useToasts } from '../components/Toasts';
import { productsService } from '../services/cardgrafService';
import type { Produto, Usuario, VariacaoProduto } from '../types';
import {
  ehPorM2,
  formatarAreaM2,
  precoM2Aplicado,
  precoUnitario,
  reais,
  rotuloArteProduto,
  rotuloPrazoDiasUteis,
} from '../utils/format';

/**
 * Produtos / tabela de preços (admin edita tudo).
 * Fase 2: opção alterar/editar produto completa, variações (cor/tamanho/
 * modelo) com foto e descrição próprias, prazo de produção por produto e
 * por variação, cálculo valor unitário × quantidade. Sem tarja "simulado".
 */
const paraCentavos = (texto: string) =>
  Math.round((parseFloat(texto.replace(/\./g, '').replace(',', '.')) || 0) * 100);
const paraTexto = (centavos: number) => (centavos / 100).toFixed(2).replace('.', ',');

/** Centavos da arte ou null se inválido (negativo/vazio) — erro nomeia o campo. */
function arteCentavos(texto: string, gratis: boolean): number | null {
  if (gratis) return 0;
  if (!texto.trim()) return null;
  const centavos = paraCentavos(texto);
  return centavos >= 0 ? centavos : null;
}
const erroArte = () =>
  new Error(
    'Informe o valor da criação de arte (ex.: 40,00) ou marque “Arte grátis”. O valor não pode ser negativo.',
  );

/** Campo “Valor da criação de arte” + “Arte grátis” (painel e cadastro). */
function CampoArteProduto({
  valor,
  setValor,
  gratis,
  setGratis,
}: {
  valor: string;
  setValor: (v: string) => void;
  gratis: boolean;
  setGratis: (v: boolean) => void;
}) {
  return (
    <div className="min-w-0">
      <Campo rotulo="Valor da criação de arte (R$)">
        <input
          className={classeInput}
          inputMode="decimal"
          placeholder="40,00"
          value={gratis ? '0,00' : valor}
          disabled={gratis}
          onChange={(e) => setValor(e.target.value)}
          aria-label="Valor da criação de arte"
        />
      </Campo>
      <label className="mt-1 flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={gratis} onChange={(e) => setGratis(e.target.checked)} />
        Arte grátis
      </label>
      <p className="cg-descricao">
        Cobrada uma vez por item do carrinho, separada do preço do produto.
      </p>
    </div>
  );
}

/** Edição rápida da arte no card do painel: salvar um por um, com retorno. */
function ArteProdutoRapida({ produto, recarregar }: { produto: Produto; recarregar: () => void }) {
  const toasts = useToasts();
  const [valor, setValor] = useState(paraTexto(produto.artFeeCents ?? 4000));
  const [gratis, setGratis] = useState((produto.artFeeCents ?? 4000) === 0);
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    const centavos = arteCentavos(valor, gratis);
    if (centavos == null) {
      toasts.erro(erroArte(), 'Valor da criação de arte');
      return;
    }
    setSalvando(true);
    try {
      await productsService.atualizar(produto.id, { artFeeCents: centavos });
      toasts.sucesso(
        centavos === 0
          ? `Arte de ${produto.name} agora é grátis.`
          : `Valor da criação de arte de ${produto.name} salvo: ${reais(centavos)}.`,
      );
      recarregar();
    } catch (err) {
      toasts.erro(err, 'Erro ao salvar o valor da criação de arte');
    } finally {
      setSalvando(false);
    }
  }
  return (
    <div className="mt-3 flex flex-wrap items-end gap-2 rounded-2xl cg-painel p-3">
      <CampoArteProduto valor={valor} setValor={setValor} gratis={gratis} setGratis={setGratis} />
      <Botao type="button" disabled={salvando} onClick={salvar}>
        {salvando ? 'Salvando...' : 'Salvar arte'}
      </Botao>
    </div>
  );
}

function EditorProduto({
  produto,
  recarregar,
  fechar,
}: {
  produto: Produto;
  recarregar: () => void;
  fechar: () => void;
}) {
  const toasts = useToasts();
  const [nome, setNome] = useState(produto.name);
  const [categoria, setCategoria] = useState(produto.category);
  const [descricao, setDescricao] = useState(produto.description);
  const [preco, setPreco] = useState(paraTexto(produto.basePriceCents));
  const [prazo, setPrazo] = useState(produto.productionDays);
  // Cobrança por unidade ou por m² (banner/adesivo), preço do m² e
  // adicional do recorte por m² — tudo editável pela administradora.
  const [pricingMode, setPricingMode] = useState<'unidade' | 'm2'>(produto.pricingMode);
  const [precoM2, setPrecoM2] = useState(paraTexto(produto.pricePerM2Cents));
  const [supportsCut, setSupportsCut] = useState(produto.supportsCut);
  const [recorteExtra, setRecorteExtra] = useState(paraTexto(produto.cutExtraPerM2Cents));
  const [arteValor, setArteValor] = useState(paraTexto(produto.artFeeCents ?? 4000));
  const [arteGratis, setArteGratis] = useState((produto.artFeeCents ?? 4000) === 0);
  const [tamanhos, setTamanhos] = useState(
    produto.sizes.map((s) => ({ ...s, description: s.description ?? '' })),
  );
  const [cores, setCores] = useState(
    produto.colorOptions.map((c) => ({ ...c, description: c.description ?? '' })),
  );
  const [variacoes, setVariacoes] = useState<VariacaoProduto[]>(produto.variations);
  const [qtdSimulacao, setQtdSimulacao] = useState(100);
  const [salvando, setSalvando] = useState(false);

  const unitarioSimulacao = Math.round(
    paraCentavos(preco) *
      (tamanhos[1]?.factor ?? tamanhos[0]?.factor ?? 1) *
      (cores[0]?.factor ?? 1),
  );
  // Exemplo por m²: peça de 1,20 × 0,80 m = 0,96 m².
  const precoM2Centavos = paraCentavos(precoM2);
  const precoM2ComRecorte = precoM2Centavos + paraCentavos(recorteExtra);
  const exemploM2Cents = Math.round(0.96 * (supportsCut ? precoM2ComRecorte : precoM2Centavos));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (pricingMode === 'm2' && paraCentavos(precoM2) <= 0) {
      toasts.erro(
        new Error('Informe o preço por m² (ex.: banner R$ 60,00/m²) para salvar o produto.'),
        'Preço por m²',
      );
      return;
    }
    const arte = arteCentavos(arteValor, arteGratis);
    if (arte == null) {
      toasts.erro(erroArte(), 'Valor da criação de arte');
      return;
    }
    setSalvando(true);
    try {
      await productsService.atualizar(produto.id, {
        name: nome,
        category: categoria,
        description: descricao,
        basePriceCents: pricingMode === 'm2' ? paraCentavos(precoM2) : paraCentavos(preco),
        productionDays: prazo,
        pricingMode,
        pricePerM2Cents: paraCentavos(precoM2),
        supportsCut,
        cutExtraPerM2Cents: paraCentavos(recorteExtra),
        artFeeCents: arte,
        sizes: tamanhos,
        colorOptions: cores,
        variations: variacoes.map((v) => ({
          id: v.id,
          label: v.label,
          description: v.description,
          productionDays: v.productionDays,
          factor: v.factor,
        })),
      });
      toasts.sucesso(`Produto ${nome} atualizado!`);
      recarregar();
      fechar();
    } catch (err) {
      toasts.erro(err, 'Erro ao editar produto');
    } finally {
      setSalvando(false);
    }
  }

  async function fotoVariacao(variacao: VariacaoProduto, arquivo: File | null) {
    if (!arquivo) return;
    const formulario = new FormData();
    formulario.append('arquivo', arquivo);
    try {
      await productsService.enviarFotoVariacao(produto.id, variacao.id, formulario);
      toasts.sucesso(`Foto da variação ${variacao.label} salva!`);
      recarregar();
    } catch (err) {
      toasts.erro(err, 'Erro ao enviar foto da variação');
    }
  }

  return (
    <form onSubmit={salvar} className="mt-3 space-y-3 rounded-2xl border-2 cg-borda-primaria p-3">
      <p className="font-black">Alterar / editar produto</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Campo rotulo="Nome">
          <input
            className={classeInput}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            required
          />
        </Campo>
        <Campo rotulo="Categoria">
          <input
            className={classeInput}
            value={categoria}
            onChange={(e) => setCategoria(e.target.value)}
          />
        </Campo>
        <Campo rotulo="Descrição">
          <input
            className={classeInput}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </Campo>
        <Campo rotulo="Forma de cobrança">
          <select
            className={classeInput}
            value={pricingMode}
            onChange={(e) => setPricingMode(e.target.value as 'unidade' | 'm2')}
          >
            <option value="unidade">Por unidade (unitário × quantidade)</option>
            <option value="m2">Por m² — largura × altura (banner/adesivo)</option>
          </select>
        </Campo>
        {pricingMode === 'unidade' ? (
          <Campo rotulo="Preço-base unitário (R$)">
            <input
              className={classeInput}
              inputMode="decimal"
              value={preco}
              onChange={(e) => setPreco(e.target.value)}
            />
          </Campo>
        ) : (
          <>
            <Campo rotulo="Preço por m² (R$/m²)">
              <input
                className={classeInput}
                inputMode="decimal"
                placeholder="60,00"
                value={precoM2}
                onChange={(e) => setPrecoM2(e.target.value)}
              />
            </Campo>
            <label className="flex items-end gap-2 pb-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={supportsCut}
                onChange={(e) => setSupportsCut(e.target.checked)}
              />
              Oferece com/sem recorte (adesivo)
            </label>
            {supportsCut && (
              <Campo rotulo="Adicional do recorte (R$ por m²)">
                <input
                  className={classeInput}
                  inputMode="decimal"
                  placeholder="20,00"
                  value={recorteExtra}
                  onChange={(e) => setRecorteExtra(e.target.value)}
                />
              </Campo>
            )}
          </>
        )}
        <Campo rotulo="Prazo de produção do produto (dias)">
          <input
            type="number"
            min={0}
            max={365}
            className={classeInput}
            value={prazo}
            onChange={(e) => setPrazo(Number(e.target.value))}
          />
        </Campo>
        <CampoArteProduto
          valor={arteValor}
          setValor={setArteValor}
          gratis={arteGratis}
          setGratis={setArteGratis}
        />
        <Campo
          rotulo={pricingMode === 'm2' ? 'Simular cálculo: peças' : 'Simular cálculo: quantidade'}
        >
          <input
            type="number"
            min={1}
            className={classeInput}
            value={qtdSimulacao}
            onChange={(e) => setQtdSimulacao(Math.max(1, Number(e.target.value) || 1))}
          />
        </Campo>
      </div>
      {pricingMode === 'm2' ? (
        <p className="rounded-xl cg-painel px-3 py-2 text-sm">
          Cálculo por m²: {reais(precoM2Centavos)}/m²
          {supportsCut &&
            ` sem recorte • ${reais(precoM2ComRecorte)}/m² com recorte (+${reais(paraCentavos(recorteExtra))}/m²)`}
          . Exemplo: 1,20 m × 0,80 m = {formatarAreaM2(0.96)} ={' '}
          <strong>{reais(exemploM2Cents)}</strong> por peça
          {supportsCut ? ' (com recorte)' : ''} × <strong>{qtdSimulacao}</strong> ={' '}
          <strong>{reais(exemploM2Cents * qtdSimulacao)}</strong>
        </p>
      ) : (
        <p className="rounded-xl cg-painel px-3 py-2 text-sm">
          Cálculo: <strong>{reais(unitarioSimulacao)}</strong> (unitário) ×{' '}
          <strong>{qtdSimulacao}</strong> ={' '}
          <strong>{reais(unitarioSimulacao * qtdSimulacao)}</strong>
        </p>
      )}

      <div>
        <p className="font-bold">Tamanhos (fator de preço e descrição)</p>
        {tamanhos.map((t, i) => (
          <div key={i} className="mt-2 grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
            <input
              className={classeInput}
              value={t.label}
              aria-label="Tamanho"
              onChange={(e) =>
                setTamanhos(tamanhos.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
              }
            />
            <input
              className={classeInput}
              type="number"
              step="0.01"
              min="0.01"
              value={t.factor}
              aria-label="Fator"
              onChange={(e) =>
                setTamanhos(
                  tamanhos.map((x, j) => (j === i ? { ...x, factor: Number(e.target.value) } : x)),
                )
              }
            />
            <input
              className={classeInput}
              value={t.description}
              placeholder="Descrição do tamanho"
              onChange={(e) =>
                setTamanhos(
                  tamanhos.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)),
                )
              }
            />
          </div>
        ))}
        <Botao
          type="button"
          variante="claro"
          className="mt-2"
          onClick={() => setTamanhos([...tamanhos, { label: 'Novo', factor: 1, description: '' }])}
        >
          + Tamanho
        </Botao>
      </div>

      <div>
        <p className="font-bold">Cores de impressão (fator de preço)</p>
        {cores.map((c, i) => (
          <div key={i} className="mt-2 grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
            <span className="self-center text-sm font-semibold">{c.colors} cor(es)</span>
            <input
              className={classeInput}
              type="number"
              step="0.01"
              min="0.01"
              value={c.factor}
              aria-label="Fator das cores"
              onChange={(e) =>
                setCores(
                  cores.map((x, j) => (j === i ? { ...x, factor: Number(e.target.value) } : x)),
                )
              }
            />
            <input
              className={classeInput}
              value={c.description}
              placeholder="Descrição"
              onChange={(e) =>
                setCores(cores.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))
              }
            />
          </div>
        ))}
      </div>

      <div>
        <p className="font-bold">Variações (cor / tamanho / modelo) — foto e descrição próprias</p>
        {variacoes.map((v, i) => (
          <div key={v.id} className="mt-2 space-y-2 rounded-xl border cg-borda p-3">
            <div className="flex gap-3">
              {v.photoUrl ? (
                <img
                  src={v.photoUrl}
                  alt={v.label}
                  loading="lazy"
                  className="h-16 w-16 rounded-xl object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-xl cg-painel text-xl">
                  📦
                </div>
              )}
              <div className="grid flex-1 gap-2 sm:grid-cols-2">
                <Campo rotulo="Nome da variação">
                  <input
                    className={classeInput}
                    value={v.label}
                    onChange={(e) =>
                      setVariacoes(
                        variacoes.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                      )
                    }
                  />
                </Campo>
                <Campo rotulo="Prazo desta variação (dias; vazio = produto)">
                  <input
                    type="number"
                    min={0}
                    max={365}
                    className={classeInput}
                    value={v.productionDays ?? ''}
                    placeholder={String(prazo)}
                    onChange={(e) =>
                      setVariacoes(
                        variacoes.map((x, j) =>
                          j === i
                            ? {
                                ...x,
                                productionDays:
                                  e.target.value === '' ? null : Number(e.target.value),
                              }
                            : x,
                        ),
                      )
                    }
                  />
                </Campo>
              </div>
            </div>
            <Campo rotulo="Descrição da variação">
              <input
                className={classeInput}
                value={v.description}
                onChange={(e) =>
                  setVariacoes(
                    variacoes.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)),
                  )
                }
              />
            </Campo>
            <div className="flex flex-wrap gap-2">
              <label className="cursor-pointer rounded-xl cg-primaria px-3 py-2 text-sm font-bold text-white">
                Foto da variação
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => fotoVariacao(v, e.target.files?.[0] ?? null)}
                />
              </label>
              <Botao
                type="button"
                variante="claro"
                className="!text-red-600"
                onClick={() => setVariacoes(variacoes.filter((_, j) => j !== i))}
              >
                Remover variação
              </Botao>
            </div>
          </div>
        ))}
        <Botao
          type="button"
          variante="claro"
          className="mt-2"
          onClick={() =>
            setVariacoes([
              ...variacoes,
              {
                id: `var-${Date.now().toString(36)}`,
                label: 'Nova variação',
                description: '',
                photoUrl: null,
                productionDays: null,
                factor: 1,
              },
            ])
          }
        >
          + Adicionar variação
        </Botao>
        <p className="mt-1 cg-descricao">
          Salve o produto antes de enviar a foto de uma variação nova.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Botao type="submit" disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar alterações do produto'}
        </Botao>
        <Botao type="button" variante="claro" onClick={fechar}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}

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
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [novoNome, setNovoNome] = useState('');
  const [novaCategoria, setNovaCategoria] = useState('Geral');
  const [novaDescricao, setNovaDescricao] = useState('');
  const [novoPreco, setNovoPreco] = useState('');
  const [novoPrazo, setNovoPrazo] = useState(7);
  const [novaQtd, setNovaQtd] = useState(100);
  const [novoPricingMode, setNovoPricingMode] = useState<'unidade' | 'm2'>('unidade');
  const [novoPrecoM2, setNovoPrecoM2] = useState('');
  const [novoSupportsCut, setNovoSupportsCut] = useState(false);
  const [novoRecorteExtra, setNovoRecorteExtra] = useState('20,00');
  const [novaArteValor, setNovaArteValor] = useState('40,00');
  const [novaArteGratis, setNovaArteGratis] = useState(false);
  const toasts = useToasts();

  async function enviarArquivo(produto: Produto, tipo: 'photo' | 'template', arquivo: File | null) {
    if (!arquivo) return;
    const formulario = new FormData();
    formulario.append('arquivo', arquivo);
    try {
      await productsService.enviarArquivo(produto.id, tipo, formulario);
      toasts.sucesso(tipo === 'photo' ? 'Foto do produto salva!' : 'Gabarito salvo!');
      recarregar();
    } catch (err) {
      toasts.erro(err, 'Erro ao enviar arquivo');
    }
  }

  async function alterarDisponibilidade(produto: Produto) {
    const disponivel = produtoDisponivel(produto);
    if (
      disponivel &&
      !confirm(
        `Desativar ${produto.name}? Ele continuará aparecendo no catálogo como Indisponível, sem botão de compra. Pedidos antigos não mudam.`,
      )
    )
      return;
    try {
      await productsService.atualizar(produto.id, { active: !disponivel });
      toasts.sucesso(
        disponivel
          ? `Produto ${produto.name} desativado e marcado como indisponível.`
          : `Produto ${produto.name} reativado e disponível para compra.`,
      );
      recarregar();
    } catch (err) {
      toasts.erro(err, disponivel ? 'Erro ao desativar produto' : 'Erro ao reativar produto');
    }
  }

  async function criarProduto(e: React.FormEvent) {
    e.preventDefault();
    if (novoPricingMode === 'm2' && paraCentavos(novoPrecoM2) <= 0) {
      toasts.erro(
        new Error('Informe o preço por m² (ex.: R$ 60,00/m²) para criar o produto.'),
        'Preço por m²',
      );
      return;
    }
    const arte = arteCentavos(novaArteValor, novaArteGratis);
    if (arte == null) {
      toasts.erro(erroArte(), 'Valor da criação de arte');
      return;
    }
    try {
      const porM2 = novoPricingMode === 'm2';
      await productsService.criar({
        name: novoNome,
        category: novaCategoria,
        description: novaDescricao,
        basePriceCents: porM2 ? paraCentavos(novoPrecoM2) : paraCentavos(novoPreco),
        productionDays: novoPrazo,
        pricingMode: novoPricingMode,
        pricePerM2Cents: paraCentavos(novoPrecoM2),
        supportsCut: novoSupportsCut,
        cutExtraPerM2Cents: paraCentavos(novoRecorteExtra),
        artFeeCents: arte,
        sizes: porM2
          ? []
          : [
              { label: 'PP', factor: 0.85 },
              { label: 'P', factor: 1 },
              { label: 'M', factor: 1.25 },
              { label: 'G', factor: 1.55 },
            ],
        colorOptions: porM2
          ? [{ colors: 1, factor: 1 }]
          : [
              { colors: 1, factor: 1 },
              { colors: 2, factor: 1.25 },
              { colors: 3, factor: 1.5 },
              { colors: 4, factor: 1.8 },
            ],
        variations: [],
      });
      setNovoNome('');
      setNovoPreco('');
      setNovaArteValor('40,00');
      setNovaArteGratis(false);
      setNovaDescricao('');
      toasts.sucesso('Produto criado! Use "Alterar / editar" para variações e foto.');
      recarregar();
    } catch (err) {
      toasts.erro(err, 'Erro ao criar produto');
    }
  }

  return (
    <div className="space-y-3">
      <p className="cg-card rounded-2xl px-4 py-3 cg-descricao shadow">
        Tabela de preços da CardGraf SG. O cálculo por tamanho, cores, variação e quantidade é
        automático no pedido; banner e adesivo são calculados por m² (largura × altura), com o preço
        do m² editável aqui.
        {!admin && ' Somente o administrador cadastra e edita produtos.'}
      </p>

      {produtos.map((produto) => (
        <article
          key={produto.id}
          className={`cg-card min-w-0 rounded-3xl p-4 shadow sm:p-5 ${produtoDisponivel(produto) ? '' : 'opacity-80'}`}
        >
          <div className="flex flex-col gap-3 min-[420px]:flex-row">
            {produto.photoUrl ? (
              <img
                loading="lazy"
                decoding="async"
                src={produto.photoUrl}
                alt={produto.name}
                className={`h-20 w-20 shrink-0 rounded-xl object-cover ${produtoDisponivel(produto) ? '' : 'opacity-50 grayscale'}`}
              />
            ) : (
              <div className="cg-painel flex h-20 w-20 shrink-0 items-center justify-center rounded-xl text-2xl">
                📦
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="cg-titulo">{produto.name}</p>
              {!produtoDisponivel(produto) && (
                <p className="mt-1">
                  <SeloIndisponivel />
                </p>
              )}
              <p className="cg-descricao">{produto.category}</p>
              <p className="cg-descricao">{produto.description}</p>
              {ehPorM2(produto) ? (
                <>
                  <p className="mt-1 text-sm">
                    Preço: <strong>{reais(produto.pricePerM2Cents)}/m²</strong>
                    {produto.supportsCut &&
                      ` • com recorte ${reais(precoM2Aplicado(produto, true))}/m² (+${reais(produto.cutExtraPerM2Cents)}/m²)`}{' '}
                    • prazo de produção:{' '}
                    <strong>{rotuloPrazoDiasUteis(produto.productionDays)}</strong>
                  </p>
                  <p className="cg-descricao">
                    Exemplo: 1,20 m × 0,80 m = {formatarAreaM2(0.96)} ×{' '}
                    {reais(
                      produto.supportsCut
                        ? precoM2Aplicado(produto, true)
                        : produto.pricePerM2Cents,
                    )}
                    /m²{produto.supportsCut ? ' (com recorte)' : ''} ={' '}
                    {reais(
                      Math.round(
                        0.96 *
                          (produto.supportsCut
                            ? precoM2Aplicado(produto, true)
                            : produto.pricePerM2Cents),
                      ),
                    )}{' '}
                    por peça
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-1 text-sm">
                    Preço-base: <strong>{reais(produto.basePriceCents)}</strong> • prazo de
                    produção: <strong>{rotuloPrazoDiasUteis(produto.productionDays)}</strong>
                    {produto.sizes.length > 0 &&
                      ` • tamanhos ${produto.sizes.map((s) => s.label).join('/')}`}
                    {produto.colorOptions.length > 1 &&
                      ` • ${produto.colorOptions.map((c) => c.colors).join(', ')} cores`}
                  </p>
                  <p className="cg-descricao">
                    Exemplo: {reais(precoUnitario(produto, produto.sizes[1]?.label ?? '', 1))} × 100
                    = {reais(precoUnitario(produto, produto.sizes[1]?.label ?? '', 1) * 100)}
                  </p>
                </>
              )}
              <p className="mt-1 text-sm">
                Criação de arte:{' '}
                <strong>
                  {rotuloArteProduto(produto.artFeeCents ?? 4000).replace('criação de arte ', '')}
                </strong>
              </p>
              {produto.variations.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {produto.variations.map((v) => (
                    <span
                      key={v.id}
                      className="inline-flex items-center gap-1.5 rounded-full cg-painel px-2.5 py-1 text-xs font-semibold"
                      title={v.description}
                    >
                      {v.photoUrl && (
                        <img
                          src={v.photoUrl}
                          alt=""
                          loading="lazy"
                          className="h-5 w-5 rounded-full object-cover"
                        />
                      )}
                      {v.label}
                      {v.productionDays !== null ? ` • ${v.productionDays} dia(s) úteis` : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {admin && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Botao onClick={() => setEditandoId(editandoId === produto.id ? null : produto.id)}>
                Alterar / editar produto
              </Botao>
              <Botao
                variante="claro"
                className={produtoDisponivel(produto) ? '!text-red-600' : '!text-green-700'}
                onClick={() => alterarDisponibilidade(produto)}
              >
                {produtoDisponivel(produto) ? 'Desativar produto' : 'Reativar produto'}
              </Botao>
              <label className="cursor-pointer rounded-xl cg-card border cg-borda px-4 py-2.5 font-bold">
                Foto do produto
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => enviarArquivo(produto, 'photo', e.target.files?.[0] ?? null)}
                />
              </label>
              <label className="cursor-pointer rounded-xl cg-card border cg-borda px-4 py-2.5 font-bold">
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
                  try {
                    await productsService.excluir(produto.id);
                    recarregar();
                  } catch (err) {
                    toasts.erro(err, 'Erro ao excluir produto');
                  }
                }}
              >
                Excluir
              </Botao>
            </div>
          )}
          {admin && <ArteProdutoRapida produto={produto} recarregar={recarregar} />}
          {admin && editandoId === produto.id && (
            <EditorProduto
              produto={produto}
              recarregar={recarregar}
              fechar={() => setEditandoId(null)}
            />
          )}
        </article>
      ))}

      {admin && (
        <form
          onSubmit={criarProduto}
          className="cg-card min-w-0 space-y-3 rounded-3xl p-4 shadow sm:p-5 lg:p-6"
        >
          <h3 className="cg-titulo">Adicionar produto</h3>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Campo rotulo="Nome do produto">
              <input
                className={classeInput}
                value={novoNome}
                onChange={(e) => setNovoNome(e.target.value)}
                required
              />
            </Campo>
            <Campo rotulo="Categoria">
              <input
                className={classeInput}
                value={novaCategoria}
                onChange={(e) => setNovaCategoria(e.target.value)}
              />
            </Campo>
            <Campo rotulo="Descrição">
              <input
                className={classeInput}
                value={novaDescricao}
                onChange={(e) => setNovaDescricao(e.target.value)}
              />
            </Campo>
            <Campo rotulo="Forma de cobrança">
              <select
                className={classeInput}
                value={novoPricingMode}
                onChange={(e) => setNovoPricingMode(e.target.value as 'unidade' | 'm2')}
              >
                <option value="unidade">Por unidade (unitário × quantidade)</option>
                <option value="m2">Por m² — largura × altura (banner/adesivo)</option>
              </select>
            </Campo>
            {novoPricingMode === 'unidade' ? (
              <Campo rotulo="Preço-base unitário (R$)">
                <input
                  className={classeInput}
                  value={novoPreco}
                  onChange={(e) => setNovoPreco(e.target.value)}
                  placeholder="1,80"
                  inputMode="decimal"
                />
              </Campo>
            ) : (
              <>
                <Campo rotulo="Preço por m² (R$/m²)">
                  <input
                    className={classeInput}
                    value={novoPrecoM2}
                    onChange={(e) => setNovoPrecoM2(e.target.value)}
                    placeholder="60,00"
                    inputMode="decimal"
                  />
                </Campo>
                <label className="flex items-end gap-2 pb-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={novoSupportsCut}
                    onChange={(e) => setNovoSupportsCut(e.target.checked)}
                  />
                  Oferece com/sem recorte (adesivo)
                </label>
                {novoSupportsCut && (
                  <Campo rotulo="Adicional do recorte (R$ por m²)">
                    <input
                      className={classeInput}
                      value={novoRecorteExtra}
                      onChange={(e) => setNovoRecorteExtra(e.target.value)}
                      placeholder="20,00"
                      inputMode="decimal"
                    />
                  </Campo>
                )}
              </>
            )}
            <Campo rotulo="Prazo de produção (dias)">
              <input
                type="number"
                min={0}
                max={365}
                className={classeInput}
                value={novoPrazo}
                onChange={(e) => setNovoPrazo(Number(e.target.value))}
              />
            </Campo>
            <CampoArteProduto
              valor={novaArteValor}
              setValor={setNovaArteValor}
              gratis={novaArteGratis}
              setGratis={setNovaArteGratis}
            />
            <Campo rotulo="Simular quantidade">
              <input
                type="number"
                min={1}
                className={classeInput}
                value={novaQtd}
                onChange={(e) => setNovaQtd(Math.max(1, Number(e.target.value) || 1))}
              />
            </Campo>
          </div>
          {novoPricingMode === 'm2' ? (
            <p className="text-sm">
              Cálculo por m²: <strong>{reais(paraCentavos(novoPrecoM2))}/m²</strong>
              {novoSupportsCut &&
                ` sem recorte • ${reais(paraCentavos(novoPrecoM2) + paraCentavos(novoRecorteExtra))}/m² com recorte (+${reais(paraCentavos(novoRecorteExtra))}/m²)`}
              . No pedido, largura × altura dão a área em m².
            </p>
          ) : (
            <p className="text-sm">
              Cálculo: <strong>{reais(paraCentavos(novoPreco))}</strong> ×{' '}
              <strong>{novaQtd}</strong> ={' '}
              <strong>{reais(paraCentavos(novoPreco) * novaQtd)}</strong>
            </p>
          )}
          <p className="cg-descricao">
            Produto por unidade nasce com tamanhos PP/P/M/G e impressão em 1–4 cores; produto por m²
            pede largura × altura no pedido. Depois de criar, use “Alterar / editar produto” para
            variações com foto/descrição e gabarito.
          </p>
          <Botao type="submit">Adicionar produto</Botao>
        </form>
      )}
    </div>
  );
}
