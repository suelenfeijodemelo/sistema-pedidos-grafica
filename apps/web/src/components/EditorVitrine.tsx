import { useState, type Dispatch, type SetStateAction } from 'react';
import { Botao, Campo, SeloIndisponivel, classeInput } from './ui';
import { produtoDisponivel } from '../utils/carrinho';
import { useToasts } from './Toasts';
import { configService } from '../services/cardgrafService';
import type {
  AnimacaoVitrine,
  Aparencia,
  BannerVitrine,
  CategoriaVitrine,
  Produto,
  SecaoVitrine,
  SeloVitrine,
  VitrineConfig,
} from '../types';
import { VITRINE_PADRAO } from '../utils/tema';
import { comprimirImagemDoAparelho } from '../utils/imagem';

/**
 * Editor da vitrine da página inicial (só administradora, dentro de
 * Personalizar): faixa de mensagens do topo, banners, seções rolantes de
 * produtos, categorias redondas e selos de confiança.
 *
 * Tudo aqui mexe SÓ no formulário local (`form`): nada vai para a página
 * do cliente até tocar em "Salvar personalização" (botão existente no fim
 * do formulário). O "Ver como cliente" já usa este mesmo formulário, então
 * a prévia mostra as alterações ainda não salvas. A única exceção parcial
 * é a imagem escolhida do aparelho: o arquivo é otimizado e enviado na
 * hora para gerar um endereço (URL), mas esse endereço só entra na página
 * depois de salvar.
 */

// Tetos combinados com o backend (a tela barra antes e explica).
const MAX_MENSAGENS_FAIXA = 8;
const MAX_BANNERS = 6;
const MAX_SECOES = 10;
const MAX_SELOS = 6;
const MAX_PRODUTOS_POR_SECAO = 60;

const OPCOES_ANIMACAO: { valor: AnimacaoVitrine; rotulo: string }[] = [
  { valor: 'rolagem', rotulo: 'Rolagem contínua (anda sem parar)' },
  { valor: 'deslizar', rotulo: 'Deslizar ao abrir' },
  { valor: 'pulso', rotulo: 'Pulso leve' },
  { valor: 'zoom', rotulo: 'Zoom lento na imagem' },
  { valor: 'brilho', rotulo: 'Brilho pulsante' },
  { valor: 'nenhuma', rotulo: 'Sem animação' },
];

const OPCOES_ICONE_SELO: { valor: SeloVitrine['icone']; rotulo: string }[] = [
  { valor: 'entrega', rotulo: 'Entrega (caminhão)' },
  { valor: 'preco', rotulo: 'Preço/pagamento (etiqueta)' },
  { valor: 'seguranca', rotulo: 'Segurança (cadeado/escudo)' },
  { valor: 'qualidade', rotulo: 'Qualidade (estrela/medalha)' },
];

let sequenciaId = 0;
/** ID curto e seguro para virar parte do destino da imagem enviada. */
function novoId(prefixo: string): string {
  sequenciaId += 1;
  return `${prefixo}-${Date.now().toString(36)}-${sequenciaId.toString(36)}`;
}

/** "Sacolas de Papel!" -> "sacolas-de-papel" (destino da imagem da categoria). */
export function slugCategoria(categoria: string): string {
  return (
    categoria
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'categoria'
  );
}

const semAcento = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Animação do banner antigo (legado) traduzida para as opções da vitrine. */
function animacaoDoBannerLegado(valor: string): AnimacaoVitrine {
  if (valor === 'letreiro') return 'rolagem';
  return OPCOES_ANIMACAO.some((opcao) => opcao.valor === valor)
    ? (valor as AnimacaoVitrine)
    : 'nenhuma';
}

/**
 * Completa a vitrine com os padrões: protege a tela se a aparência salva
 * (de antes desta versão) ainda não trouxer a vitrine ou trouxer parcial.
 */
function mesclarVitrine(vitrine: Partial<VitrineConfig> | null | undefined): VitrineConfig {
  const v = vitrine ?? {};
  return {
    faixaAtiva: typeof v.faixaAtiva === 'boolean' ? v.faixaAtiva : VITRINE_PADRAO.faixaAtiva,
    faixaMensagens: Array.isArray(v.faixaMensagens)
      ? v.faixaMensagens
      : [...VITRINE_PADRAO.faixaMensagens],
    banners: Array.isArray(v.banners) ? v.banners : [...VITRINE_PADRAO.banners],
    secoes: Array.isArray(v.secoes) ? v.secoes : [...VITRINE_PADRAO.secoes],
    categoriasRedondasAtiva:
      typeof v.categoriasRedondasAtiva === 'boolean'
        ? v.categoriasRedondasAtiva
        : VITRINE_PADRAO.categoriasRedondasAtiva,
    categorias: Array.isArray(v.categorias) ? v.categorias : [...VITRINE_PADRAO.categorias],
    selosAtivos: typeof v.selosAtivos === 'boolean' ? v.selosAtivos : VITRINE_PADRAO.selosAtivos,
    selos: Array.isArray(v.selos) ? v.selos : [...VITRINE_PADRAO.selos],
  };
}

/** Move um item da lista uma posição para cima (-1) ou para baixo (+1). */
function mover<T>(lista: T[], indice: number, direcao: -1 | 1): T[] {
  const destino = indice + direcao;
  if (destino < 0 || destino >= lista.length) return lista;
  const copia = [...lista];
  [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
  return copia;
}

export function EditorVitrine({
  form,
  setForm,
  produtos,
}: {
  form: Aparencia;
  setForm: Dispatch<SetStateAction<Aparencia | null>>;
  produtos: Produto[];
}) {
  const toasts = useToasts();
  const vitrine = mesclarVitrine(form.vitrine);
  const [buscas, setBuscas] = useState<Record<string, string>>({});
  const [enviandoImagem, setEnviandoImagem] = useState<string | null>(null);

  /**
   * Atualiza só a vitrine do formulário local, sempre a partir do estado
   * mais recente (importante depois de um envio de imagem, para não
   * apagar outras edições ainda não salvas).
   */
  function atualizarVitrine(
    parcial: Partial<VitrineConfig> | ((atual: VitrineConfig) => Partial<VitrineConfig>),
  ) {
    setForm((atual) => {
      if (!atual) return atual;
      const vitrineAtual = mesclarVitrine(atual.vitrine);
      const mudanca = typeof parcial === 'function' ? parcial(vitrineAtual) : parcial;
      return { ...atual, vitrine: { ...vitrineAtual, ...mudanca } };
    });
  }

  // ---- Categorias reais dos produtos, na ordem guardada na vitrine ----
  // Ordem alfabética = mesma ordem que a vitrine usa quando ainda não há
  // ordem guardada; depois de guardar, vale a ordem da administradora.
  const categoriasReais = [...new Set(produtos.map((p) => p.category.trim()).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b, 'pt-BR'),
  );
  function listaCategorias(base: VitrineConfig): CategoriaVitrine[] {
    const guardadas = base.categorias.filter(
      (c, indice, todas) =>
        categoriasReais.includes(c.categoria) &&
        todas.findIndex((outra) => outra.categoria === c.categoria) === indice,
    );
    const novas = categoriasReais
      .filter((categoria) => !guardadas.some((c) => c.categoria === categoria))
      .map((categoria) => ({ categoria, imagemUrl: '', ativa: true }));
    return [...guardadas, ...novas];
  }
  const categorias = listaCategorias(vitrine);
  // Categoria de produto novo, ainda fora da ordem guardada: a vitrine só
  // mostra as guardadas quando já existe configuração, então o painel
  // avisa e oferece incluir (qualquer edição numa categoria também inclui).
  const categoriasNovas =
    vitrine.categorias.length === 0
      ? []
      : categorias.filter(
          (c) => !vitrine.categorias.some((guardada) => guardada.categoria === c.categoria),
        );

  /**
   * Imagem do aparelho: otimiza aqui mesmo e envia para gerar o endereço;
   * o endereço entra só no formulário local (salvar continua sendo o botão
   * "Salvar personalização"). Erro vira pop-up e nada é alterado.
   */
  async function escolherImagemDoAparelho({
    destino,
    arquivo,
    maiorLado,
    aoReceberUrl,
    urlDaResposta,
  }: {
    destino: string;
    arquivo: File | undefined;
    maiorLado: number;
    aoReceberUrl: (url: string) => void;
    urlDaResposta: (aparencia: Aparencia) => string | undefined;
  }) {
    if (!arquivo) return;
    setEnviandoImagem(destino);
    try {
      const dataUrl = await comprimirImagemDoAparelho(arquivo, maiorLado);
      const r = await configService.enviarImagemAparencia(destino, dataUrl);
      const url = r.imageUrl || urlDaResposta(r.appearance);
      if (!url) {
        throw new Error(
          'O servidor recebeu a imagem, mas não devolveu o endereço dela. Tente de novo ou use uma URL pública — nada foi alterado.',
        );
      }
      aoReceberUrl(url);
      toasts.sucesso(
        'Imagem enviada e colocada no formulário! Toque em "Salvar personalização" (no fim da tela) para ela aparecer na página.',
      );
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível usar essa imagem');
    } finally {
      setEnviandoImagem(null);
    }
  }

  /** URL pública OU imagem do aparelho, com prévia e botão de tirar. */
  const campoImagem = ({
    rotuloUrl,
    urlAtual,
    destino,
    maiorLado,
    rotuloAparelho,
    formatoPrevia,
    aoMudarUrl,
    urlDaResposta,
  }: {
    rotuloUrl: string;
    urlAtual: string;
    destino: string;
    maiorLado: number;
    rotuloAparelho: string;
    formatoPrevia: 'banner' | 'redonda';
    aoMudarUrl: (url: string) => void;
    urlDaResposta: (aparencia: Aparencia) => string | undefined;
  }) => (
    <div className="min-w-0 space-y-2">
      <Campo rotulo={rotuloUrl}>
        <input
          className={classeInput}
          placeholder="https://..."
          value={urlAtual}
          onChange={(e) => aoMudarUrl(e.target.value)}
        />
      </Campo>
      {urlAtual && (
        <img
          src={urlAtual}
          alt="Prévia da imagem escolhida"
          loading="lazy"
          className={
            formatoPrevia === 'redonda'
              ? 'h-16 w-16 rounded-full object-cover'
              : 'h-24 w-full max-w-sm rounded-2xl object-cover'
          }
        />
      )}
      <span className="flex flex-wrap items-center gap-2">
        <label className="cg-primaria inline-flex min-h-11 cursor-pointer items-center rounded-xl px-4 py-2.5 font-bold break-words focus-within:outline-2 focus-within:outline-offset-2">
          {enviandoImagem === destino ? 'Otimizando e enviando imagem...' : rotuloAparelho}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={enviandoImagem !== null}
            aria-label={rotuloAparelho}
            onChange={(e) => {
              void escolherImagemDoAparelho({
                destino,
                arquivo: e.target.files?.[0],
                maiorLado,
                aoReceberUrl: aoMudarUrl,
                urlDaResposta,
              });
              e.target.value = '';
            }}
          />
        </label>
        {urlAtual && (
          <Botao type="button" variante="claro" className="min-h-11" onClick={() => aoMudarUrl('')}>
            Tirar imagem
          </Botao>
        )}
      </span>
      <p className="cg-descricao">
        Do aparelho, a imagem é otimizada aqui mesmo (teto de 180 KiB enquanto o armazenamento R2
        não é ativado). Se não couber, aparece um aviso e você pode usar uma URL pública.
      </p>
    </div>
  );

  /** Botões subir/descer/remover de um item de lista. */
  const botoesOrdem = ({
    nome,
    indice,
    total,
    aoMover,
    aoRemover,
  }: {
    nome: string;
    indice: number;
    total: number;
    aoMover: (direcao: -1 | 1) => void;
    aoRemover?: () => void;
  }) => (
    <span className="flex flex-wrap gap-2">
      <Botao
        type="button"
        variante="claro"
        className="min-h-11"
        disabled={indice === 0}
        aria-label={`Subir ${nome}`}
        onClick={() => aoMover(-1)}
      >
        ↑ Subir
      </Botao>
      <Botao
        type="button"
        variante="claro"
        className="min-h-11"
        disabled={indice === total - 1}
        aria-label={`Descer ${nome}`}
        onClick={() => aoMover(1)}
      >
        ↓ Descer
      </Botao>
      {aoRemover && (
        <Botao
          type="button"
          variante="claro"
          className="min-h-11 !text-red-600"
          aria-label={`Remover ${nome}`}
          onClick={aoRemover}
        >
          Remover
        </Botao>
      )}
    </span>
  );

  const caixaAtiva = (rotulo: string, marcada: boolean, aoMudar: (valor: boolean) => void) => (
    <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
      <input
        type="checkbox"
        className="h-5 w-5 shrink-0"
        checked={marcada}
        onChange={(e) => aoMudar(e.target.checked)}
      />
      {rotulo}
    </label>
  );

  const campoAnimacao = (
    valor: AnimacaoVitrine,
    aoMudar: (valor: AnimacaoVitrine) => void,
    rotulo = 'Animação',
  ) => (
    <Campo rotulo={rotulo}>
      <select
        className={classeInput}
        value={valor}
        onChange={(e) => aoMudar(e.target.value as AnimacaoVitrine)}
      >
        {OPCOES_ANIMACAO.map((opcao) => (
          <option key={opcao.valor} value={opcao.valor}>
            {opcao.rotulo}
          </option>
        ))}
      </select>
    </Campo>
  );

  const atualizarBanner = (id: string, mudanca: Partial<BannerVitrine>) =>
    atualizarVitrine((atual) => ({
      banners: atual.banners.map((b) => (b.id === id ? { ...b, ...mudanca } : b)),
    }));

  const atualizarSecao = (id: string, mudanca: Partial<SecaoVitrine>) =>
    atualizarVitrine((atual) => ({
      secoes: atual.secoes.map((s) => (s.id === id ? { ...s, ...mudanca } : s)),
    }));

  const atualizarSelo = (id: string, mudanca: Partial<SeloVitrine>) =>
    atualizarVitrine((atual) => ({
      selos: atual.selos.map((s) => (s.id === id ? { ...s, ...mudanca } : s)),
    }));

  const atualizarCategoria = (categoria: string, mudanca: Partial<CategoriaVitrine>) =>
    atualizarVitrine((atual) => ({
      categorias: listaCategorias(atual).map((c) =>
        c.categoria === categoria ? { ...c, ...mudanca } : c,
      ),
    }));

  return (
    <section aria-labelledby="editor-vitrine-titulo" className="min-w-0 space-y-5">
      <div className="space-y-2">
        <h4 id="editor-vitrine-titulo" className="cg-titulo">
          Vitrine da página inicial
        </h4>
        <div className="rounded-2xl border cg-borda p-3">
          <p className="cg-texto font-semibold">
            Tudo aqui mexe só nesta tela. Nada muda para o cliente até você tocar em{' '}
            <strong>“Salvar personalização”</strong>, no fim do formulário.
          </p>
          <p className="cg-descricao mt-1">
            Para conferir antes de salvar, toque em <strong>“Ver como cliente”</strong> (no topo
            desta tela): a prévia já usa as alterações ainda não salvas. As animações respeitam quem
            pediu “reduzir movimento” no aparelho — para essa pessoa, a vitrine fica parada.
          </p>
        </div>
      </div>

      {/* ---------- Faixa de mensagens do topo ---------- */}
      <fieldset className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3 sm:p-4">
        <legend className="cg-titulo px-1">Faixa de mensagens do topo</legend>
        <p className="cg-descricao">
          Mensagens curtinhas que passam no topo da página (ex.: “Entrega combinada pelo WhatsApp”).
          Máximo de {MAX_MENSAGENS_FAIXA} mensagens.
        </p>
        {caixaAtiva('Mostrar a faixa de mensagens', vitrine.faixaAtiva, (valor) =>
          atualizarVitrine({ faixaAtiva: valor }),
        )}
        {vitrine.faixaMensagens.length === 0 && (
          <p className="cg-descricao">
            Nenhuma mensagem ainda. Adicione a primeira abaixo ou deixe a faixa desligada.
          </p>
        )}
        <div className="space-y-3">
          {vitrine.faixaMensagens.map((mensagem, indice) => (
            <div key={indice} className="flex min-w-0 flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1 basis-56">
                <Campo rotulo={`Mensagem ${indice + 1} da faixa`}>
                  <input
                    className={classeInput}
                    placeholder="Ex.: Pague 50% de sinal e o resto na retirada"
                    maxLength={120}
                    value={mensagem}
                    onChange={(e) =>
                      atualizarVitrine((atual) => ({
                        faixaMensagens: atual.faixaMensagens.map((m, i) =>
                          i === indice ? e.target.value : m,
                        ),
                      }))
                    }
                  />
                </Campo>
              </div>
              {botoesOrdem({
                nome: `a mensagem ${indice + 1} da faixa`,
                indice,
                total: vitrine.faixaMensagens.length,
                aoMover: (direcao) =>
                  atualizarVitrine((atual) => ({
                    faixaMensagens: mover(atual.faixaMensagens, indice, direcao),
                  })),
                aoRemover: () =>
                  atualizarVitrine((atual) => ({
                    faixaMensagens: atual.faixaMensagens.filter((_, i) => i !== indice),
                  })),
              })}
            </div>
          ))}
        </div>
        <Botao
          type="button"
          variante="claro"
          className="min-h-11"
          disabled={vitrine.faixaMensagens.length >= MAX_MENSAGENS_FAIXA}
          onClick={() =>
            atualizarVitrine((atual) =>
              atual.faixaMensagens.length >= MAX_MENSAGENS_FAIXA
                ? {}
                : { faixaMensagens: [...atual.faixaMensagens, ''], faixaAtiva: true },
            )
          }
        >
          + Adicionar mensagem
        </Botao>
        {vitrine.faixaMensagens.length >= MAX_MENSAGENS_FAIXA && (
          <p className="cg-descricao">
            Limite de {MAX_MENSAGENS_FAIXA} mensagens atingido. Remova uma para adicionar outra.
          </p>
        )}
        <p className="cg-descricao">Apague mensagens vazias antes de salvar.</p>
      </fieldset>

      {/* ---------- Banners ---------- */}
      <fieldset className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3 sm:p-4">
        <legend className="cg-titulo px-1">Banners da página inicial</legend>
        <p className="cg-descricao">
          Um ou mais banners no topo da vitrine, na ordem da lista. Banner desligado (“Mostrar este
          banner” desmarcado) não aparece para o cliente. Máximo de {MAX_BANNERS} banners.
        </p>
        {vitrine.banners.length === 0 && (
          <div className="space-y-2 rounded-2xl border cg-borda p-3">
            <p className="cg-texto">
              Nenhum banner editável ainda: vale o <strong>banner principal</strong> configurado
              acima nesta tela (título, texto, imagem e animação).
            </p>
            <p className="cg-descricao">
              Se quiser vários banners (ou reordenar), transforme o banner principal em banner
              editável: o título, o texto, a imagem e a animação dele são copiados para a lista
              abaixo e você edita tudo aqui.
            </p>
            <Botao
              type="button"
              className="min-h-11"
              onClick={() =>
                atualizarVitrine({
                  banners: [
                    {
                      id: novoId('banner'),
                      titulo: form.bannerTitulo,
                      texto: form.bannerTexto,
                      imagemUrl: form.bannerImagemUrl,
                      animacao: animacaoDoBannerLegado(form.bannerAnimacao),
                      ativa: true,
                    },
                  ],
                })
              }
            >
              Transformar o banner principal em banner editável
            </Botao>
          </div>
        )}
        <div className="space-y-3">
          {vitrine.banners.map((banner, indice) => (
            <article
              key={banner.id}
              className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3 sm:p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <h5 className="cg-titulo">
                  Banner {indice + 1}
                  {banner.titulo ? `: ${banner.titulo}` : ''}
                  {!banner.ativa && <span className="text-sm text-red-600"> (desligado)</span>}
                </h5>
                <span className="ml-auto">
                  {botoesOrdem({
                    nome: `o banner ${indice + 1}`,
                    indice,
                    total: vitrine.banners.length,
                    aoMover: (direcao) =>
                      atualizarVitrine((atual) => ({
                        banners: mover(atual.banners, indice, direcao),
                      })),
                    aoRemover: () =>
                      atualizarVitrine((atual) => ({
                        banners: atual.banners.filter((b) => b.id !== banner.id),
                      })),
                  })}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo rotulo="Título do banner">
                  <input
                    className={classeInput}
                    placeholder="Ex.: Sacolas personalizadas"
                    maxLength={120}
                    value={banner.titulo}
                    onChange={(e) => atualizarBanner(banner.id, { titulo: e.target.value })}
                  />
                </Campo>
                <Campo rotulo="Texto do banner">
                  <input
                    className={classeInput}
                    placeholder="Ex.: Peça pelo catálogo e pague 50% de sinal"
                    maxLength={300}
                    value={banner.texto}
                    onChange={(e) => atualizarBanner(banner.id, { texto: e.target.value })}
                  />
                </Campo>
                {campoImagem({
                  rotuloUrl: 'Imagem do banner (URL pública, opcional)',
                  urlAtual: banner.imagemUrl,
                  destino: `vitrine-banner-${banner.id}`,
                  maiorLado: 1600,
                  rotuloAparelho: 'Escolher imagem deste banner do aparelho',
                  formatoPrevia: 'banner',
                  aoMudarUrl: (url) => atualizarBanner(banner.id, { imagemUrl: url }),
                  urlDaResposta: (aparencia) =>
                    aparencia.vitrine?.banners?.find((b) => b.id === banner.id)?.imagemUrl,
                })}
                <div className="space-y-2">
                  {campoAnimacao(banner.animacao, (valor) =>
                    atualizarBanner(banner.id, { animacao: valor }),
                  )}
                  {caixaAtiva('Mostrar este banner', banner.ativa, (valor) =>
                    atualizarBanner(banner.id, { ativa: valor }),
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
        <Botao
          type="button"
          className="min-h-11"
          disabled={vitrine.banners.length >= MAX_BANNERS}
          onClick={() =>
            atualizarVitrine((atual) =>
              atual.banners.length >= MAX_BANNERS
                ? {}
                : {
                    banners: [
                      ...atual.banners,
                      {
                        id: novoId('banner'),
                        titulo: '',
                        texto: '',
                        imagemUrl: '',
                        animacao: 'nenhuma',
                        ativa: true,
                      },
                    ],
                  },
            )
          }
        >
          + Adicionar banner
        </Botao>
        {vitrine.banners.length >= MAX_BANNERS && (
          <p className="cg-descricao">
            Limite de {MAX_BANNERS} banners atingido. Remova um para adicionar outro.
          </p>
        )}
      </fieldset>

      {/* ---------- Seções rolantes de produtos ---------- */}
      <fieldset className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3 sm:p-4">
        <legend className="cg-titulo px-1">Seções rolantes de produtos</legend>
        <p className="cg-descricao">
          Fileiras de produtos que andam sozinhas na página inicial (ex.: “Mais pedidos”, “Sacolas
          em destaque”). Cada seção tem título, direção, animação e os produtos que você marcar — na
          ordem em que marcar. A rolagem não para quando o cliente toca/arrasta; só fica parada para
          quem pediu “reduzir movimento” no aparelho. Máximo de {MAX_SECOES} seções.
        </p>
        {vitrine.secoes.length === 0 && (
          <p className="cg-texto rounded-2xl border cg-borda p-3">
            Nenhuma seção criada: a página inicial mostra o padrão{' '}
            <strong>“Nossos produtos”</strong>, com todos os produtos do catálogo. Toque no botão
            grande abaixo para criar a primeira seção do seu jeito.
          </p>
        )}
        <div className="space-y-3">
          {vitrine.secoes.map((secao, indice) => {
            const busca = buscas[secao.id] ?? '';
            const termo = semAcento(busca.trim());
            const produtosFiltrados = termo
              ? produtos.filter((p) => semAcento(`${p.name} ${p.category}`).includes(termo))
              : produtos;
            const posicao = new Map(secao.produtoIds.map((id, i) => [id, i + 1]));
            const marcadosValidos = secao.produtoIds.filter((id) =>
              produtos.some((p) => p.id === id),
            ).length;
            const marcadosForaDoCatalogo = secao.produtoIds.length - marcadosValidos;
            const alternarProduto = (produtoId: number, marcar: boolean) =>
              atualizarSecao(secao.id, {
                produtoIds: marcar
                  ? [...secao.produtoIds.filter((id) => id !== produtoId), produtoId]
                  : secao.produtoIds.filter((id) => id !== produtoId),
              });
            return (
              <article
                key={secao.id}
                className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3 sm:p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h5 className="cg-titulo">
                    Seção {indice + 1}
                    {secao.titulo ? `: ${secao.titulo}` : ''}
                    {!secao.ativa && <span className="text-sm text-red-600"> (desligada)</span>}
                  </h5>
                  <span className="ml-auto">
                    {botoesOrdem({
                      nome: `a seção ${indice + 1}`,
                      indice,
                      total: vitrine.secoes.length,
                      aoMover: (direcao) =>
                        atualizarVitrine((atual) => ({
                          secoes: mover(atual.secoes, indice, direcao),
                        })),
                      aoRemover: () =>
                        atualizarVitrine((atual) => ({
                          secoes: atual.secoes.filter((s) => s.id !== secao.id),
                        })),
                    })}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <Campo rotulo="Título da seção">
                    <input
                      className={classeInput}
                      placeholder="Ex.: Mais pedidos (vazio vira “Nossos produtos”)"
                      maxLength={80}
                      value={secao.titulo}
                      onChange={(e) => atualizarSecao(secao.id, { titulo: e.target.value })}
                    />
                  </Campo>
                  <Campo rotulo="Direção da rolagem">
                    <select
                      className={classeInput}
                      value={secao.direcao}
                      onChange={(e) =>
                        atualizarSecao(secao.id, {
                          direcao: e.target.value as SecaoVitrine['direcao'],
                        })
                      }
                    >
                      <option value="esquerda">Para a esquerda</option>
                      <option value="direita">Para a direita</option>
                    </select>
                  </Campo>
                  {campoAnimacao(secao.animacao, (valor) =>
                    atualizarSecao(secao.id, { animacao: valor }),
                  )}
                  <Campo rotulo={`Quantidade de produtos (1 a ${MAX_PRODUTOS_POR_SECAO})`}>
                    <input
                      type="number"
                      min={1}
                      max={MAX_PRODUTOS_POR_SECAO}
                      className={classeInput}
                      value={secao.quantidade}
                      onChange={(e) =>
                        atualizarSecao(secao.id, {
                          quantidade: Math.min(
                            MAX_PRODUTOS_POR_SECAO,
                            Math.max(1, Math.round(Number(e.target.value)) || 1),
                          ),
                        })
                      }
                    />
                  </Campo>
                </div>
                {caixaAtiva('Mostrar esta seção', secao.ativa, (valor) =>
                  atualizarSecao(secao.id, { ativa: valor }),
                )}

                <div className="space-y-2">
                  <p className="cg-texto font-semibold">
                    Produtos desta seção: {marcadosValidos} selecionado
                    {marcadosValidos === 1 ? '' : 's'} de {produtos.length}
                  </p>
                  <p className="cg-descricao">
                    Marque na ordem que quer mostrar (o número ao lado é a posição). A vitrine
                    mostra até a quantidade escolhida acima, começando pelos primeiros marcados.
                  </p>
                  {marcadosValidos === 0 && produtos.length > 0 && (
                    <p className="cg-descricao font-semibold text-red-600">
                      Nenhum produto marcado nesta seção: marque pelo menos um para ela ter o que
                      mostrar.
                    </p>
                  )}
                  {marcadosForaDoCatalogo > 0 && (
                    <p className="cg-descricao font-semibold text-red-600">
                      {marcadosForaDoCatalogo} produto(s) marcado(s) não estão mais no catálogo. Use
                      “Limpar seleção” e marque de novo, ou eles simplesmente não aparecem.
                    </p>
                  )}
                  {produtos.length === 0 ? (
                    <p className="cg-descricao">
                      Nenhum produto carregado ainda. Se você acabou de abrir esta tela, aguarde um
                      instante — as seções já salvas não são apagadas por isso.
                    </p>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="min-w-0 flex-1 basis-56">
                          <Campo rotulo="Buscar produto para marcar (nome ou categoria)">
                            <input
                              className={classeInput}
                              placeholder="Ex.: sacola kraft"
                              value={busca}
                              onChange={(e) =>
                                setBuscas((atuais) => ({ ...atuais, [secao.id]: e.target.value }))
                              }
                            />
                          </Campo>
                        </div>
                        <Botao
                          type="button"
                          variante="claro"
                          className="min-h-11"
                          onClick={() =>
                            atualizarSecao(secao.id, {
                              produtoIds: [
                                ...secao.produtoIds,
                                ...produtos
                                  .map((p) => p.id)
                                  .filter((id) => !secao.produtoIds.includes(id)),
                              ],
                            })
                          }
                        >
                          Selecionar todos
                        </Botao>
                        <Botao
                          type="button"
                          variante="claro"
                          className="min-h-11"
                          onClick={() => atualizarSecao(secao.id, { produtoIds: [] })}
                        >
                          Limpar seleção
                        </Botao>
                      </div>
                      {produtosFiltrados.length === 0 ? (
                        <p className="cg-descricao">
                          Nenhum produto encontrado para “{busca}”. Apague a busca para ver todos —
                          os já marcados continuam marcados.
                        </p>
                      ) : (
                        <div className="grid max-h-72 gap-1 overflow-y-auto rounded-2xl border cg-borda p-2 sm:grid-cols-2 xl:grid-cols-3">
                          {produtosFiltrados.map((produto) => {
                            const pos = posicao.get(produto.id);
                            return (
                              <label
                                key={produto.id}
                                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 ${produtoDisponivel(produto) ? '' : 'opacity-75'}`}
                              >
                                <input
                                  type="checkbox"
                                  className="h-5 w-5 shrink-0"
                                  checked={pos !== undefined}
                                  onChange={(e) => alternarProduto(produto.id, e.target.checked)}
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="cg-texto block font-semibold break-words">
                                    {produto.name}
                                  </span>
                                  <span className="cg-descricao block break-words">
                                    {produto.category}
                                  </span>
                                  {!produtoDisponivel(produto) && <SeloIndisponivel />}
                                </span>
                                {pos !== undefined && (
                                  <span
                                    className="cg-primaria shrink-0 rounded-full px-2 py-0.5 text-xs font-bold"
                                    aria-label={`posição ${pos} na seção`}
                                  >
                                    {pos}º
                                  </span>
                                )}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        <Botao
          type="button"
          className="min-h-14 w-full py-4 text-lg"
          disabled={vitrine.secoes.length >= MAX_SECOES}
          onClick={() =>
            atualizarVitrine((atual) =>
              atual.secoes.length >= MAX_SECOES
                ? {}
                : {
                    secoes: [
                      ...atual.secoes,
                      {
                        id: novoId('secao'),
                        titulo: '',
                        produtoIds: [],
                        direcao: 'esquerda',
                        animacao: 'rolagem',
                        quantidade: 12,
                        ativa: true,
                      },
                    ],
                  },
            )
          }
        >
          + Adicionar seção
        </Botao>
        {vitrine.secoes.length >= MAX_SECOES && (
          <p className="cg-descricao">
            Limite de {MAX_SECOES} seções atingido. Remova uma para adicionar outra.
          </p>
        )}
      </fieldset>

      {/* ---------- Categorias redondas ---------- */}
      <fieldset className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3 sm:p-4">
        <legend className="cg-titulo px-1">Categorias redondas</legend>
        <p className="cg-descricao">
          Bolinhas com as categorias dos produtos na página inicial; tocar numa categoria filtra o
          catálogo. As categorias vêm dos produtos cadastrados — para criar uma categoria nova,
          cadastre/edite um produto com essa categoria. Aqui você liga/desliga cada uma, escolhe a
          imagem e a ordem. Sem imagem escolhida, a bolinha usa a foto de um produto da categoria,
          se houver.
        </p>
        {caixaAtiva('Mostrar as categorias redondas', vitrine.categoriasRedondasAtiva, (valor) =>
          atualizarVitrine((atual) => ({
            categoriasRedondasAtiva: valor,
            // Guarda a ordem atual junto, para a lista não mudar sozinha.
            categorias: listaCategorias(atual),
          })),
        )}
        {categoriasNovas.length > 0 && (
          <div className="space-y-2 rounded-2xl border cg-borda p-3">
            <p className="cg-texto">
              Categoria(s) nova(s) nos produtos:{' '}
              <strong>{categoriasNovas.map((c) => c.categoria).join(', ')}</strong>. Como já existe
              uma ordem guardada, ela(s) só entra(m) na página depois de incluir aqui (ou de editar
              qualquer categoria abaixo) e salvar.
            </p>
            <Botao
              type="button"
              variante="claro"
              className="min-h-11"
              onClick={() => atualizarVitrine((atual) => ({ categorias: listaCategorias(atual) }))}
            >
              Incluir categoria(s) nova(s) no fim da ordem
            </Botao>
          </div>
        )}
        {categorias.length === 0 ? (
          <p className="cg-descricao">
            Nenhuma categoria encontrada nos produtos carregados. Se você acabou de abrir esta tela,
            aguarde um instante; se ainda não há produtos, cadastre produtos com categoria primeiro.
          </p>
        ) : (
          <div className="space-y-3">
            {categorias.map((categoria, indice) => (
              <article
                key={categoria.categoria}
                className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3 sm:p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {categoria.imagemUrl ? (
                    <img
                      src={categoria.imagemUrl}
                      alt=""
                      loading="lazy"
                      className="h-12 w-12 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="cg-primaria flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-black"
                    >
                      {categoria.categoria.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <h5 className="cg-titulo min-w-0 break-words">
                    {categoria.categoria}
                    {!categoria.ativa && <span className="text-sm text-red-600"> (desligada)</span>}
                  </h5>
                  <span className="ml-auto">
                    {botoesOrdem({
                      nome: `a categoria ${categoria.categoria}`,
                      indice,
                      total: categorias.length,
                      aoMover: (direcao) =>
                        atualizarVitrine((atual) => ({
                          categorias: mover(listaCategorias(atual), indice, direcao),
                        })),
                    })}
                  </span>
                </div>
                {caixaAtiva(
                  `Mostrar a categoria ${categoria.categoria}`,
                  categoria.ativa,
                  (valor) => atualizarCategoria(categoria.categoria, { ativa: valor }),
                )}
                {campoImagem({
                  rotuloUrl: `Imagem da categoria ${categoria.categoria} (URL pública, opcional)`,
                  urlAtual: categoria.imagemUrl,
                  destino: `vitrine-cat-${slugCategoria(categoria.categoria)}`,
                  maiorLado: 600,
                  rotuloAparelho: `Escolher imagem da categoria ${categoria.categoria} do aparelho`,
                  formatoPrevia: 'redonda',
                  aoMudarUrl: (url) => atualizarCategoria(categoria.categoria, { imagemUrl: url }),
                  urlDaResposta: (aparencia) =>
                    aparencia.vitrine?.categorias?.find((c) => c.categoria === categoria.categoria)
                      ?.imagemUrl,
                })}
              </article>
            ))}
          </div>
        )}
      </fieldset>

      {/* ---------- Selos de confiança ---------- */}
      <fieldset className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3 sm:p-4">
        <legend className="cg-titulo px-1">Selos de confiança</legend>
        <p className="cg-descricao">
          Cartõezinhos curtos que tranquilizam o cliente (ex.: entrega combinada, pagamento com
          sinal de 50%). Máximo de {MAX_SELOS} selos.
        </p>
        {caixaAtiva('Mostrar os selos de confiança', vitrine.selosAtivos, (valor) =>
          atualizarVitrine({ selosAtivos: valor }),
        )}
        {vitrine.selos.length === 0 && (
          <p className="cg-descricao">
            Nenhum selo ainda. Adicione o primeiro abaixo ou deixe os selos desligados.
          </p>
        )}
        <div className="space-y-3">
          {vitrine.selos.map((selo, indice) => (
            <article
              key={selo.id}
              className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3 sm:p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <h5 className="cg-titulo">
                  Selo {indice + 1}
                  {selo.titulo ? `: ${selo.titulo}` : ''}
                  {!selo.ativa && <span className="text-sm text-red-600"> (desligado)</span>}
                </h5>
                <span className="ml-auto">
                  {botoesOrdem({
                    nome: `o selo ${indice + 1}`,
                    indice,
                    total: vitrine.selos.length,
                    aoMover: (direcao) =>
                      atualizarVitrine((atual) => ({ selos: mover(atual.selos, indice, direcao) })),
                    aoRemover: () =>
                      atualizarVitrine((atual) => ({
                        selos: atual.selos.filter((s) => s.id !== selo.id),
                      })),
                  })}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo rotulo="Título do selo">
                  <input
                    className={classeInput}
                    placeholder="Ex.: Sinal de 50%"
                    maxLength={80}
                    value={selo.titulo}
                    onChange={(e) => atualizarSelo(selo.id, { titulo: e.target.value })}
                  />
                </Campo>
                <Campo rotulo="Texto do selo">
                  <input
                    className={classeInput}
                    placeholder="Ex.: O resto você paga na retirada ou antes da entrega"
                    maxLength={160}
                    value={selo.texto}
                    onChange={(e) => atualizarSelo(selo.id, { texto: e.target.value })}
                  />
                </Campo>
                <Campo rotulo="Ícone do selo">
                  <select
                    className={classeInput}
                    value={selo.icone}
                    onChange={(e) =>
                      atualizarSelo(selo.id, { icone: e.target.value as SeloVitrine['icone'] })
                    }
                  >
                    {OPCOES_ICONE_SELO.map((opcao) => (
                      <option key={opcao.valor} value={opcao.valor}>
                        {opcao.rotulo}
                      </option>
                    ))}
                  </select>
                </Campo>
                <div className="flex items-end">
                  {caixaAtiva('Mostrar este selo', selo.ativa, (valor) =>
                    atualizarSelo(selo.id, { ativa: valor }),
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
        <Botao
          type="button"
          variante="claro"
          className="min-h-11"
          disabled={vitrine.selos.length >= MAX_SELOS}
          onClick={() =>
            atualizarVitrine((atual) =>
              atual.selos.length >= MAX_SELOS
                ? {}
                : {
                    selos: [
                      ...atual.selos,
                      {
                        id: novoId('selo'),
                        titulo: '',
                        texto: '',
                        icone: 'qualidade',
                        ativa: true,
                      },
                    ],
                    selosAtivos: true,
                  },
            )
          }
        >
          + Adicionar selo
        </Botao>
        {vitrine.selos.length >= MAX_SELOS && (
          <p className="cg-descricao">
            Limite de {MAX_SELOS} selos atingido. Remova um para adicionar outro.
          </p>
        )}
      </fieldset>
    </section>
  );
}
