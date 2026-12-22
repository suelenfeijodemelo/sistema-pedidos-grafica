import { useEffect, useState } from 'react';
import { Botao, Campo, ModalConfirmacao, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import {
  finishesService,
  type DadosAcabamento,
  type DadosVinculoAcabamento,
} from '../services/cardgrafService';
import type {
  Acabamento,
  ModoCobrancaAcabamento,
  ModoSelecaoAcabamento,
  Produto,
  VariacaoProduto,
} from '../types';
import {
  EXPLICACAO_COBRANCA_ACABAMENTO,
  ROTULOS_COBRANCA_ACABAMENTO,
  rotuloPrecoAcabamento,
} from '../utils/acabamentos';
import { reais } from '../utils/format';

/**
 * Painel de Acabamentos da administradora (Fase 1, Rodada 8B):
 * estrutura nasce vazia (decisão 6A) e os preços são definidos aqui
 * (decisão 7A) — nenhum acabamento/preço vem semeado. Só a adm vê e
 * edita; desativar não apaga (pedido antigo mantém o retrato).
 * Também mora aqui o editor de vínculos do cadastro/edição do
 * produto (produto inteiro ou variação, preço próprio/grátis,
 * obrigatório, escolha única/múltipla e grupo).
 */

const paraCentavosTexto = (texto: string): number | null => {
  if (!texto.trim()) return null;
  const valor = parseFloat(texto.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(valor) ? Math.round(valor * 100) : null;
};
const paraTexto = (centavos: number) => (centavos / 100).toFixed(2).replace('.', ',');

interface FormularioAcabamento {
  id: number | null;
  name: string;
  description: string;
  photoUrl: string | null;
  active: boolean;
  sortOrder: number;
  pricingMode: ModoCobrancaAcabamento;
  preco: string;
  gratis: boolean;
  additionalDays: number;
  quantityEnabled: boolean;
  minQuantity: string;
  maxQuantity: string;
  defaultQuantity: string;
  fotoArquivo: File | null;
}

const formularioVazio = (): FormularioAcabamento => ({
  id: null,
  name: '',
  description: '',
  photoUrl: null,
  active: true,
  sortOrder: 0,
  pricingMode: 'unidade',
  preco: '',
  gratis: false,
  additionalDays: 0,
  quantityEnabled: false,
  minQuantity: '1',
  maxQuantity: '',
  defaultQuantity: '1',
  fotoArquivo: null,
});

const formularioDoAcabamento = (a: Acabamento): FormularioAcabamento => ({
  id: a.id,
  name: a.name,
  description: a.description,
  photoUrl: a.photoUrl,
  active: a.active,
  sortOrder: a.sortOrder,
  pricingMode: a.pricingMode,
  preco: paraTexto(a.priceCents),
  gratis: a.priceCents === 0,
  additionalDays: a.additionalDays,
  quantityEnabled: a.quantityEnabled,
  minQuantity: a.minQuantityPerUnit != null ? String(a.minQuantityPerUnit) : '1',
  maxQuantity: a.maxQuantityPerUnit != null ? String(a.maxQuantityPerUnit) : '',
  defaultQuantity: a.defaultQuantityPerUnit != null ? String(a.defaultQuantityPerUnit) : '1',
  fotoArquivo: null,
});

/** Confere na tela nomeando o campo; o servidor confere tudo de novo. */
function prepararDadosAcabamento(form: FormularioAcabamento): DadosAcabamento {
  if (!form.name.trim()) throw new Error('Informe o nome do acabamento (ex.: Ilhós).');
  const priceCents = form.gratis ? 0 : paraCentavosTexto(form.preco);
  if (priceCents == null || priceCents < 0) {
    throw new Error(
      'Informe o preço do acabamento em R$ (ex.: 0,50) ou marque “Acabamento grátis”. O preço não pode ser negativo.',
    );
  }
  if (
    !Number.isInteger(form.additionalDays) ||
    form.additionalDays < 0 ||
    form.additionalDays > 365
  ) {
    throw new Error('O prazo adicional precisa ser um número inteiro de dias entre 0 e 365.');
  }
  if (!Number.isInteger(form.sortOrder)) {
    throw new Error('A ordem de exibição precisa ser um número inteiro (ex.: 0, 1, 2).');
  }
  let minQuantityPerUnit: number | null = null;
  let maxQuantityPerUnit: number | null = null;
  let defaultQuantityPerUnit: number | null = null;
  if (form.quantityEnabled) {
    minQuantityPerUnit = Number(form.minQuantity);
    maxQuantityPerUnit = form.maxQuantity.trim() ? Number(form.maxQuantity) : null;
    defaultQuantityPerUnit = Number(form.defaultQuantity);
    const rotulo =
      form.pricingMode === 'linha' || form.pricingMode === 'pedido' ? 'por item' : 'por peça';
    if (!Number.isInteger(minQuantityPerUnit) || minQuantityPerUnit < 1) {
      throw new Error(`A menor quantidade ${rotulo} precisa ser um inteiro a partir de 1.`);
    }
    if (
      maxQuantityPerUnit != null &&
      (!Number.isInteger(maxQuantityPerUnit) || maxQuantityPerUnit < minQuantityPerUnit)
    ) {
      throw new Error(
        `A maior quantidade ${rotulo} precisa ser maior ou igual à menor (${minQuantityPerUnit}).`,
      );
    }
    if (
      !Number.isInteger(defaultQuantityPerUnit) ||
      defaultQuantityPerUnit < minQuantityPerUnit ||
      (maxQuantityPerUnit != null && defaultQuantityPerUnit > maxQuantityPerUnit)
    ) {
      throw new Error(
        `A quantidade inicial ${rotulo} precisa ficar entre ${minQuantityPerUnit}${maxQuantityPerUnit != null ? ` e ${maxQuantityPerUnit}` : ''}.`,
      );
    }
  }
  return {
    name: form.name.trim(),
    description: form.description.trim(),
    active: form.active,
    sortOrder: form.sortOrder,
    pricingMode: form.pricingMode,
    priceCents,
    additionalDays: form.additionalDays,
    quantityEnabled: form.quantityEnabled,
    minQuantityPerUnit,
    maxQuantityPerUnit,
    defaultQuantityPerUnit,
  };
}

export function PainelAcabamentosAdmin({ recarregarProdutos }: { recarregarProdutos: () => void }) {
  const toasts = useToasts();
  const [acabamentos, setAcabamentos] = useState<Acabamento[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState('');
  const [form, setForm] = useState<FormularioAcabamento | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [desativando, setDesativando] = useState<Acabamento | null>(null);
  const [processando, setProcessando] = useState(false);

  async function carregar() {
    setCarregando(true);
    try {
      const resposta = await finishesService.listar();
      setAcabamentos(
        [...resposta.finishes].sort(
          (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR'),
        ),
      );
      setErroCarga('');
    } catch (err) {
      setErroCarga('Não foi possível carregar os acabamentos agora.');
      toasts.erro(err, 'Erro ao carregar acabamentos');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregar();
    // Só na abertura do painel; recarregarProdutos é do pai.
  }, []);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    let dados: DadosAcabamento;
    try {
      dados = prepararDadosAcabamento(form);
    } catch (err) {
      toasts.erro(err, 'Confira o acabamento');
      return;
    }
    setSalvando(true);
    try {
      const resposta =
        form.id == null
          ? await finishesService.criar(dados)
          : await finishesService.atualizar(form.id, dados);
      let salvo = resposta.finish;
      if (form.fotoArquivo) {
        const formulario = new FormData();
        formulario.append('arquivo', form.fotoArquivo);
        try {
          salvo = (await finishesService.enviarFoto(salvo.id, formulario)).finish;
        } catch (err) {
          toasts.erro(err, `Acabamento "${salvo.name}" salvo, mas a foto não foi enviada`);
        }
      }
      toasts.sucesso(
        form.id == null
          ? `Acabamento "${salvo.name}" criado. Agora vincule ele nos produtos que vão oferecer.`
          : `Acabamento "${salvo.name}" salvo.`,
      );
      setForm(null);
      await carregar();
      recarregarProdutos();
      // Editores de vínculo já abertos nesta tela atualizam a lista.
      window.dispatchEvent(new Event('cardgraf:acabamentos'));
    } catch (err) {
      toasts.erro(err, 'Erro ao salvar acabamento');
    } finally {
      setSalvando(false);
    }
  }

  async function alternarAtivo(acabamento: Acabamento) {
    setProcessando(true);
    try {
      if (acabamento.active) {
        await finishesService.desativar(acabamento.id);
        toasts.sucesso(
          `Acabamento "${acabamento.name}" desativado. Ele some das novas escolhas; pedidos antigos não mudam.`,
        );
      } else {
        await finishesService.atualizar(acabamento.id, { active: true });
        toasts.sucesso(`Acabamento "${acabamento.name}" reativado.`);
      }
      setDesativando(null);
      await carregar();
      recarregarProdutos();
      window.dispatchEvent(new Event('cardgraf:acabamentos'));
    } catch (err) {
      toasts.erro(
        err,
        acabamento.active ? 'Erro ao desativar acabamento' : 'Erro ao reativar acabamento',
      );
    } finally {
      setProcessando(false);
    }
  }

  const rotuloQuantidade =
    form && (form.pricingMode === 'linha' || form.pricingMode === 'pedido')
      ? 'por item'
      : 'por peça';

  return (
    <section
      className="cg-card min-w-0 space-y-3 rounded-3xl p-4 shadow sm:p-5"
      aria-label="Acabamentos"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="cg-titulo">Acabamentos</h3>
          <p className="cg-descricao break-words">
            Cadastre aqui (ex.: ilhós, laminação, furo) com o preço de cada um e depois vincule nos
            produtos, no “Alterar / editar produto”. Sem acabamento cadastrado, nenhum produto
            oferece acabamento.
          </p>
        </div>
        {!form && (
          <Botao type="button" onClick={() => setForm(formularioVazio())}>
            + Novo acabamento
          </Botao>
        )}
      </div>

      {carregando && <p className="cg-descricao">Carregando acabamentos...</p>}
      {!carregando && erroCarga && (
        <p className="rounded-xl bg-red-50 px-3 py-2 font-semibold text-red-800" role="alert">
          {erroCarga}{' '}
          <button
            type="button"
            className="underline underline-offset-2"
            onClick={() => void carregar()}
          >
            Tentar de novo
          </button>
        </p>
      )}
      {!carregando && !erroCarga && acabamentos.length === 0 && !form && (
        <p className="cg-painel rounded-2xl px-4 py-3 cg-descricao">
          Nenhum acabamento cadastrado ainda. Toque em “+ Novo acabamento” para criar o primeiro — o
          preço é você quem define aqui no painel.
        </p>
      )}

      {acabamentos.map((acabamento) => (
        <article
          key={acabamento.id}
          className={`cg-painel min-w-0 rounded-2xl p-3 ${acabamento.active ? '' : 'opacity-75'}`}
        >
          <div className="flex min-w-0 items-start gap-3">
            {acabamento.photoUrl ? (
              <img
                src={acabamento.photoUrl}
                alt=""
                loading="lazy"
                className="h-14 w-14 shrink-0 rounded-xl object-cover"
              />
            ) : (
              <span className="cg-card flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-2xl">
                ✨
              </span>
            )}
            <div className="min-w-0 flex-1 break-words">
              <p className="font-bold">
                {acabamento.name}
                {!acabamento.active && (
                  <span className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-black text-white uppercase">
                    Desativado
                  </span>
                )}
              </p>
              {acabamento.description && <p className="cg-descricao">{acabamento.description}</p>}
              <p className="text-sm">
                {rotuloPrecoAcabamento(acabamento.priceCents, acabamento)} (
                {ROTULOS_COBRANCA_ACABAMENTO[acabamento.pricingMode]})
                {acabamento.additionalDays > 0
                  ? ` • +${acabamento.additionalDays} dia(s) úteis de prazo`
                  : ' • sem prazo adicional'}
                {acabamento.quantityEnabled
                  ? ` • quantidade ${acabamento.pricingMode === 'linha' || acabamento.pricingMode === 'pedido' ? 'por item' : 'por peça'}: de ${acabamento.minQuantityPerUnit ?? 1}${acabamento.maxQuantityPerUnit != null ? ` a ${acabamento.maxQuantityPerUnit}` : ''}, começa em ${acabamento.defaultQuantityPerUnit ?? acabamento.minQuantityPerUnit ?? 1}`
                  : ''}
                {` • ordem ${acabamento.sortOrder}`}
              </p>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Botao
              type="button"
              variante="claro"
              onClick={() => setForm(formularioDoAcabamento(acabamento))}
            >
              Editar
            </Botao>
            {acabamento.active ? (
              <Botao
                type="button"
                variante="claro"
                className="!text-red-600"
                onClick={() => setDesativando(acabamento)}
              >
                Desativar
              </Botao>
            ) : (
              <Botao
                type="button"
                variante="claro"
                className="!text-green-700"
                disabled={processando}
                onClick={() => void alternarAtivo(acabamento)}
              >
                Reativar
              </Botao>
            )}
          </div>
        </article>
      ))}

      {form && (
        <form
          onSubmit={salvar}
          className="space-y-3 rounded-2xl border-2 cg-borda-primaria p-3"
          aria-label={form.id == null ? 'Novo acabamento' : `Editar ${form.name}`}
        >
          <p className="font-black">{form.id == null ? 'Novo acabamento' : 'Editar acabamento'}</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Campo rotulo="Nome do acabamento">
              <input
                className={classeInput}
                value={form.name}
                placeholder="Ex.: Ilhós"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </Campo>
            <Campo rotulo="Descrição (opcional)">
              <input
                className={classeInput}
                value={form.description}
                placeholder="Ex.: Anel metálico p/ pendurar"
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </Campo>
            <Campo rotulo="Foto do acabamento (opcional)">
              <input
                className={classeInput}
                type="file"
                accept="image/*"
                onChange={(e) => setForm({ ...form, fotoArquivo: e.target.files?.[0] ?? null })}
              />
            </Campo>
            {form.photoUrl && !form.fotoArquivo && (
              <div className="flex items-center gap-2 text-sm">
                <img
                  src={form.photoUrl}
                  alt=""
                  loading="lazy"
                  className="h-11 w-11 rounded-lg object-cover"
                />
                Foto atual (escolha outra p/ trocar)
              </div>
            )}
            <Campo rotulo="Forma de cobrança">
              <select
                className={classeInput}
                value={form.pricingMode}
                onChange={(e) =>
                  setForm({ ...form, pricingMode: e.target.value as ModoCobrancaAcabamento })
                }
              >
                <option value="unidade">Por peça do item</option>
                <option value="linha">Por item do carrinho (valor fixo na linha)</option>
                <option value="m2">Por m² da área cobrada</option>
                <option value="pedido">Uma vez por pedido</option>
              </select>
            </Campo>
            <div className="min-w-0">
              <Campo rotulo="Preço (R$)">
                <input
                  className={classeInput}
                  inputMode="decimal"
                  placeholder="0,50"
                  value={form.gratis ? '0,00' : form.preco}
                  disabled={form.gratis}
                  onChange={(e) => setForm({ ...form, preco: e.target.value })}
                  aria-label="Preço do acabamento"
                />
              </Campo>
              <label className="mt-1 flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={form.gratis}
                  onChange={(e) => setForm({ ...form, gratis: e.target.checked })}
                />
                Acabamento grátis
              </label>
            </div>
            <Campo rotulo="Prazo adicional (dias úteis)">
              <input
                className={classeInput}
                type="number"
                min={0}
                max={365}
                step={1}
                value={form.additionalDays}
                onChange={(e) => setForm({ ...form, additionalDays: Number(e.target.value) })}
              />
            </Campo>
            <Campo rotulo="Ordem de exibição">
              <input
                className={classeInput}
                type="number"
                step={1}
                value={form.sortOrder}
                onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })}
              />
            </Campo>
            <label className="flex items-end gap-2 pb-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.checked })}
              />
              Acabamento ativo
            </label>
          </div>
          <p className="cg-painel rounded-xl px-3 py-2 text-sm break-words">
            {EXPLICACAO_COBRANCA_ACABAMENTO[form.pricingMode]} O prazo do pedido usa o{' '}
            <strong>maior</strong> adicional entre os acabamentos escolhidos, sem somar. Acabamento
            não entra em faixa de preço nem no desconto geral.
          </p>
          <label className="flex items-start gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="mt-1"
              checked={form.quantityEnabled}
              onChange={(e) => setForm({ ...form, quantityEnabled: e.target.checked })}
            />
            <span>
              A pessoa escolhe a quantidade deste acabamento
              <span className="cg-descricao block">
                Ex.: 4 ilhós por banner. Sem marcar, vale 1 {rotuloQuantidade}.
              </span>
            </span>
          </label>
          {form.quantityEnabled && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Campo rotulo={`Menor quantidade ${rotuloQuantidade}`}>
                <input
                  className={classeInput}
                  type="number"
                  min={1}
                  step={1}
                  value={form.minQuantity}
                  onChange={(e) => setForm({ ...form, minQuantity: e.target.value })}
                />
              </Campo>
              <Campo rotulo={`Maior quantidade ${rotuloQuantidade} (vazio = sem teto)`}>
                <input
                  className={classeInput}
                  type="number"
                  min={1}
                  step={1}
                  value={form.maxQuantity}
                  onChange={(e) => setForm({ ...form, maxQuantity: e.target.value })}
                />
              </Campo>
              <Campo rotulo={`Quantidade inicial ${rotuloQuantidade}`}>
                <input
                  className={classeInput}
                  type="number"
                  min={1}
                  step={1}
                  value={form.defaultQuantity}
                  onChange={(e) => setForm({ ...form, defaultQuantity: e.target.value })}
                />
              </Campo>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Botao type="submit" disabled={salvando}>
              {salvando
                ? 'Salvando...'
                : form.id == null
                  ? 'Criar acabamento'
                  : 'Salvar acabamento'}
            </Botao>
            <Botao type="button" variante="claro" onClick={() => setForm(null)}>
              Cancelar
            </Botao>
          </div>
        </form>
      )}

      {desativando && (
        <ModalConfirmacao
          titulo={`Desativar "${desativando.name}"?`}
          rotuloConfirmar="Desativar acabamento"
          processando={processando}
          aoCancelar={() => setDesativando(null)}
          aoConfirmar={() => void alternarAtivo(desativando)}
        >
          <p className="cg-descricao break-words">
            Ele some das novas escolhas no catálogo e no carrinho. Quem já está com ele no carrinho
            vê a escolha marcada como indisponível e precisa remover ou trocar p/ finalizar. Pedidos
            antigos não mudam, e dá p/ reativar depois.
          </p>
        </ModalConfirmacao>
      )}
    </section>
  );
}

/** Linha do editor de vínculos (estado da tela do produto). */
export interface VinculoAcabamentoFormulario {
  chave: string;
  finishId: number;
  nome: string;
  variationId: string;
  /** 'painel' = preço do painel; 'gratis' = 0 explícito; 'proprio' = R$ digitado. */
  precoModo: 'painel' | 'gratis' | 'proprio';
  precoProprio: string;
  required: boolean;
  selectionMode: ModoSelecaoAcabamento;
  groupKey: string;
  active: boolean;
  sortOrder: number;
}

export const vinculosDoFormulario = (produto?: Produto): VinculoAcabamentoFormulario[] =>
  (produto?.finishes ?? []).map((v) => ({
    chave: `vinculo-${v.id}`,
    finishId: v.finishId,
    nome: v.finish.name,
    variationId: v.variationId ?? '',
    precoModo:
      v.priceOverrideCents == null ? 'painel' : v.priceOverrideCents === 0 ? 'gratis' : 'proprio',
    precoProprio: v.priceOverrideCents ? paraTexto(v.priceOverrideCents) : '',
    required: v.required,
    selectionMode: v.selectionMode,
    groupKey: v.groupKey ?? '',
    active: v.active,
    sortOrder: v.sortOrder,
  }));

/** Converte e confere na tela; o servidor confere tudo de novo. */
export function prepararVinculosAcabamento(
  vinculos: VinculoAcabamentoFormulario[],
): DadosVinculoAcabamento[] {
  const vistos = new Set<string>();
  return vinculos.map((v) => {
    const chaveEscopo = `${v.finishId}|${v.variationId}`;
    if (vistos.has(chaveEscopo)) {
      throw new Error(
        `O acabamento "${v.nome}" está vinculado duas vezes no mesmo escopo. Deixe só um vínculo dele ${v.variationId ? 'nesta variação' : 'no produto inteiro'}.`,
      );
    }
    vistos.add(chaveEscopo);
    if (v.selectionMode === 'unica' && !v.groupKey.trim()) {
      throw new Error(
        `Informe o grupo de escolha única do acabamento "${v.nome}" (ex.: laminação). Opções do mesmo grupo: a pessoa escolhe só uma.`,
      );
    }
    let priceOverrideCents: number | null = null;
    if (v.precoModo === 'gratis') priceOverrideCents = 0;
    if (v.precoModo === 'proprio') {
      priceOverrideCents = paraCentavosTexto(v.precoProprio);
      if (priceOverrideCents == null || priceOverrideCents < 0) {
        throw new Error(
          `Informe o preço próprio do acabamento "${v.nome}" neste produto (ex.: 2,50), use o preço do painel ou marque grátis neste produto.`,
        );
      }
    }
    if (!Number.isInteger(v.sortOrder)) {
      throw new Error(`A ordem do acabamento "${v.nome}" precisa ser um número inteiro.`);
    }
    return {
      finishId: v.finishId,
      variationId: v.variationId || null,
      priceOverrideCents,
      required: v.required,
      selectionMode: v.selectionMode,
      groupKey: v.selectionMode === 'unica' ? v.groupKey.trim() : v.groupKey.trim() || null,
      active: v.active,
      sortOrder: v.sortOrder,
    };
  });
}

/**
 * Editor dos vínculos de acabamento do produto (cadastro e edição):
 * acabamentos já cadastrados no painel, por produto inteiro ou
 * variação. Sem acabamento cadastrado, explica onde criar.
 */
export function EditorVinculosAcabamento({
  vinculos,
  setVinculos,
  variacoes,
}: {
  vinculos: VinculoAcabamentoFormulario[];
  setVinculos: (v: VinculoAcabamentoFormulario[]) => void;
  variacoes: VariacaoProduto[];
}) {
  const toasts = useToasts();
  const [disponiveis, setDisponiveis] = useState<Acabamento[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState(false);
  const [novoFinishId, setNovoFinishId] = useState<number | ''>('');

  useEffect(() => {
    let vivo = true;
    finishesService
      .listar()
      .then((r) => {
        if (!vivo) return;
        setDisponiveis(
          [...r.finishes].sort(
            (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR'),
          ),
        );
        setErroCarga(false);
      })
      .catch((err) => {
        if (!vivo) return;
        setErroCarga(true);
        toasts.erro(err, 'Erro ao carregar acabamentos p/ vincular');
      })
      .finally(() => {
        if (vivo) setCarregando(false);
      });
    const aoMudarPainel = () => {
      finishesService
        .listar()
        .then((r) => {
          if (!vivo) return;
          setDisponiveis(
            [...r.finishes].sort(
              (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR'),
            ),
          );
          setErroCarga(false);
        })
        .catch(() => undefined);
    };
    window.addEventListener('cardgraf:acabamentos', aoMudarPainel);
    return () => {
      vivo = false;
      window.removeEventListener('cardgraf:acabamentos', aoMudarPainel);
    };
  }, [toasts]);

  const alterar = (indice: number, mudanca: Partial<VinculoAcabamentoFormulario>) =>
    setVinculos(vinculos.map((v, i) => (i === indice ? { ...v, ...mudanca } : v)));

  function adicionar() {
    const acabamento = disponiveis.find((a) => a.id === novoFinishId);
    if (!acabamento) {
      toasts.erro(
        new Error('Escolha um acabamento cadastrado para vincular neste produto.'),
        'Vincular acabamento',
      );
      return;
    }
    setVinculos([
      ...vinculos,
      {
        chave: `novo-${Date.now()}-${vinculos.length}`,
        finishId: acabamento.id,
        nome: acabamento.name,
        variationId: '',
        precoModo: 'painel',
        precoProprio: '',
        required: false,
        selectionMode: 'multipla',
        groupKey: '',
        active: true,
        sortOrder: vinculos.length,
      },
    ]);
    setNovoFinishId('');
  }

  return (
    <div className="space-y-3 rounded-2xl border cg-borda p-3">
      <div>
        <p className="font-bold">Acabamentos deste produto</p>
        <p className="cg-descricao break-words">
          Vincule acabamentos já cadastrados no painel “Acabamentos” (acima, nesta tela). Vínculo da
          variação substitui o do produto inteiro p/ o mesmo acabamento. Sem vínculo, o produto não
          oferece acabamento.
        </p>
      </div>
      {carregando && <p className="cg-descricao">Carregando acabamentos cadastrados...</p>}
      {!carregando && erroCarga && (
        <p
          className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold break-words text-red-800"
          role="alert"
        >
          Não foi possível carregar os acabamentos cadastrados. Os vínculos já salvos continuam
          listados abaixo; confira antes de salvar o produto.
        </p>
      )}
      {!carregando && !erroCarga && disponiveis.length === 0 && (
        <p className="cg-painel rounded-xl px-3 py-2 text-sm break-words">
          Nenhum acabamento cadastrado ainda. Crie o primeiro no painel “Acabamentos”, no topo desta
          tela de Produtos / Tabela, e depois volte aqui p/ vincular.
        </p>
      )}

      {vinculos.map((vinculo, i) => {
        const acabamento = disponiveis.find((a) => a.id === vinculo.finishId);
        return (
          <div key={vinculo.chave} className="space-y-2 rounded-xl cg-painel p-3">
            <p className="font-bold break-words">
              {acabamento?.photoUrl ? (
                <img
                  src={acabamento.photoUrl}
                  alt=""
                  loading="lazy"
                  className="mr-2 inline h-8 w-8 rounded-lg object-cover align-middle"
                />
              ) : null}
              {vinculo.nome}
              {acabamento && !acabamento.active ? (
                <span className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-black text-white uppercase">
                  Desativado no painel
                </span>
              ) : null}
              {acabamento ? (
                <span className="cg-descricao block font-normal">
                  Painel: {rotuloPrecoAcabamento(acabamento.priceCents, acabamento)}
                  {acabamento.additionalDays > 0
                    ? ` • +${acabamento.additionalDays} dia(s) úteis`
                    : ''}
                </span>
              ) : null}
            </p>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              <Campo rotulo="Vale para">
                <select
                  className={classeInput}
                  value={vinculo.variationId}
                  onChange={(e) => alterar(i, { variationId: e.target.value })}
                >
                  <option value="">Produto inteiro</option>
                  {variacoes.map((v) => (
                    <option key={v.id} value={v.id}>
                      Só variação: {v.label}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo rotulo="Preço neste produto">
                <select
                  className={classeInput}
                  value={vinculo.precoModo}
                  onChange={(e) =>
                    alterar(i, {
                      precoModo: e.target.value as VinculoAcabamentoFormulario['precoModo'],
                    })
                  }
                >
                  <option value="painel">
                    Preço do painel{acabamento ? ` (${reais(acabamento.priceCents)})` : ''}
                  </option>
                  <option value="gratis">Grátis neste produto</option>
                  <option value="proprio">Preço próprio neste produto</option>
                </select>
              </Campo>
              {vinculo.precoModo === 'proprio' && (
                <Campo rotulo="Preço próprio (R$)">
                  <input
                    className={classeInput}
                    inputMode="decimal"
                    placeholder="2,50"
                    value={vinculo.precoProprio}
                    onChange={(e) => alterar(i, { precoProprio: e.target.value })}
                  />
                </Campo>
              )}
              <Campo rotulo="Escolha">
                <select
                  className={classeInput}
                  value={vinculo.selectionMode}
                  onChange={(e) =>
                    alterar(i, { selectionMode: e.target.value as ModoSelecaoAcabamento })
                  }
                >
                  <option value="multipla">Múltipla (pode marcar junto de outros)</option>
                  <option value="unica">Única dentro de um grupo (só uma opção)</option>
                </select>
              </Campo>
              {vinculo.selectionMode === 'unica' && (
                <Campo rotulo="Grupo da escolha única">
                  <input
                    className={classeInput}
                    placeholder="Ex.: laminação"
                    value={vinculo.groupKey}
                    onChange={(e) => alterar(i, { groupKey: e.target.value })}
                  />
                </Campo>
              )}
              <Campo rotulo="Ordem de exibição">
                <input
                  className={classeInput}
                  type="number"
                  step={1}
                  value={vinculo.sortOrder}
                  onChange={(e) => alterar(i, { sortOrder: Number(e.target.value) })}
                />
              </Campo>
              <label className="flex items-end gap-2 pb-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={vinculo.required}
                  onChange={(e) => alterar(i, { required: e.target.checked })}
                />
                {vinculo.selectionMode === 'unica'
                  ? 'Grupo obrigatório (escolher 1)'
                  : 'Obrigatório'}
              </label>
              <label className="flex items-end gap-2 pb-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={vinculo.active}
                  onChange={(e) => alterar(i, { active: e.target.checked })}
                />
                Vínculo ativo
              </label>
            </div>
            {vinculo.selectionMode === 'unica' && (
              <p className="cg-descricao break-words">
                Opções com o mesmo grupo: a pessoa marca só uma. Marcando “Grupo obrigatório” em
                qualquer opção, escolher 1 do grupo vira obrigatório p/ finalizar.
              </p>
            )}
            <Botao
              type="button"
              variante="claro"
              className="!text-red-600"
              onClick={() => setVinculos(vinculos.filter((_, j) => j !== i))}
            >
              Remover vínculo
            </Botao>
          </div>
        );
      })}

      {disponiveis.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-56 flex-1">
            <Campo rotulo="Acabamento cadastrado">
              <select
                className={classeInput}
                value={novoFinishId}
                onChange={(e) => setNovoFinishId(e.target.value ? Number(e.target.value) : '')}
              >
                <option value="">Escolha p/ vincular...</option>
                {disponiveis.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} — {rotuloPrecoAcabamento(a.priceCents, a)}
                    {a.active ? '' : ' (desativado)'}
                  </option>
                ))}
              </select>
            </Campo>
          </div>
          <Botao type="button" variante="claro" onClick={adicionar}>
            + Vincular acabamento
          </Botao>
        </div>
      )}
    </div>
  );
}
