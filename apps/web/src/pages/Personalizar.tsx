import { useCallback, useEffect, useRef, useState } from 'react';
import { BannerTopo } from '../components/BannerTopo';
import { BannersVitrine, FaixaTopo } from '../components/Vitrine';
import { EditorRodape } from '../components/EditorRodape';
import { EditorVitrine } from '../components/EditorVitrine';
import { Rodape } from '../components/Rodape';
import { Botao, Campo, ModalConfirmacao, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { configService, productsService } from '../services/cardgrafService';
import type {
  AlteracaoAreaAparencia,
  Aparencia,
  ConfiguracaoRecuperacao,
  PontoRetirada,
  Produto,
  RascunhoAparencia,
  StatusCopiaRestauracao,
  Usuario,
  VersaoAparencia,
} from '../types';
import { IdentidadeInstalacaoForm } from './IdentidadeInstalacaoForm';
import { useIdentidade } from '../contexts/IdentidadeContext';
import { ICONE_INSTALACAO_URL } from '../utils/identidade-atual';
import { normalizarAparencia, variaveisTema } from '../utils/tema';
import { preservarInterruptoresAvisos } from '../utils/restauracao-personalizar';
import { dataBR, reais } from '../utils/format';
import { temPermissao } from '../utils/permissoes';
import { comprimirImagemDoAparelho } from '../utils/imagem';
import { alteracoesPorAreaAparencia } from '@cardgraf/regras/aparencia-editor';
import {
  AREAS_PAINEL_EDITOR,
  calcularLayoutEditorPersonalizar,
  type AreaPainelEditor,
} from '../utils/editor-personalizar';

/**
 * Personalizar — editor visual (Fase 4, Rodada 4A): prévia central
 * clicável por áreas (topo, logo, banner, vitrine, tema, rodapé e
 * pontos) com destaque da selecionada e painel ao lado no desktop /
 * abaixo no celular. Editar mexe no rascunho; publicar pede
 * confirmação com as áreas alteradas e registra versão no histórico
 * (últimas 20, voltar exige site.restaurar_padrao). Avisos,
 * recuperação e pontos são operação: salvam pelas rotas próprias,
 * fora do rascunho. Restaurar padrão/desfazer operam o publicado e
 * descartam o rascunho (avisado no modal).
 */
export function AbaPersonalizar({
  usuario,
  aparencia,
  aoSalvarAparencia,
  aoVerComoCliente,
}: {
  usuario?: Usuario | null;
  aparencia: Aparencia | null;
  aoSalvarAparencia: (a: Aparencia) => void;
  /** Pré-visualiza como cliente usando o formulário atual (mesmo sem salvar). */
  aoVerComoCliente?: (a: Aparencia) => void;
}) {
  const toasts = useToasts();
  const podePersonalizar = temPermissao(usuario, 'site.personalizar');
  const podeRestaurar = temPermissao(usuario, 'site.restaurar_padrao');
  const podePontos = temPermissao(usuario, 'site.pontos_retirada');
  const podeRecuperacao = temPermissao(usuario, 'site.recuperacao_automatica');
  const podeIdentidade = temPermissao(usuario, 'site.identidade');
  const { identidade } = useIdentidade();
  const [form, setForm] = useState<Aparencia | null>(() =>
    aparencia ? normalizarAparencia(aparencia, identidade) : null,
  );
  const [publicado, setPublicado] = useState<Aparencia | null>(() =>
    aparencia ? normalizarAparencia(aparencia, identidade) : null,
  );
  const [rascunho, setRascunho] = useState<RascunhoAparencia | null>(null);
  const [versoes, setVersoes] = useState<VersaoAparencia[]>([]);
  const [areaSelecionada, setAreaSelecionada] = useState<AreaPainelEditor>('topo');
  const [processandoEditor, setProcessandoEditor] = useState(false);
  const [modalEditor, setModalEditor] = useState<'publicar' | 'descartar' | null>(null);
  const [versaoParaVoltar, setVersaoParaVoltar] = useState<VersaoAparencia | null>(null);
  const [alteracoesPublicacao, setAlteracoesPublicacao] = useState<AlteracaoAreaAparencia[]>([]);
  const [larguraJanela, setLarguraJanela] = useState(() =>
    typeof window === 'undefined' ? 1280 : window.innerWidth,
  );
  useEffect(() => {
    const aoRedimensionar = () => setLarguraJanela(window.innerWidth);
    window.addEventListener('resize', aoRedimensionar);
    return () => window.removeEventListener('resize', aoRedimensionar);
  }, []);
  const [pontos, setPontos] = useState<PontoRetirada[]>([]);
  const [novoPonto, setNovoPonto] = useState({ name: '', address: '', notes: '' });
  // Edição do ponto já cadastrado (nome/endereço/observações): só a adm
  // vê esta aba e o servidor recusa qualquer outro perfil.
  const [editandoPonto, setEditandoPonto] = useState<{
    id: number;
    name: string;
    address: string;
    notes: string;
  } | null>(null);
  // Produtos só para o editor da vitrine (marcar nas seções e listar as
  // categorias reais). É a mesma listagem pública do catálogo, sem rota nova.
  const [produtos, setProdutos] = useState<Produto[]>([]);
  // Recuperação de pedidos (4.6): seção própria, chave separada da
  // aparência — restaurar o visual não apaga esta configuração.
  const [recuperacao, setRecuperacao] = useState<ConfiguracaoRecuperacao | null>(null);
  const [salvandoRecuperacao, setSalvandoRecuperacao] = useState(false);
  useEffect(() => {
    if (!podeRecuperacao) return;
    configService
      .recuperacao()
      .then((r) => setRecuperacao(r.recovery))
      .catch((erro) =>
        toasts.erro(erro, 'Erro ao carregar a recuperação de pedidos (o resto continua)'),
      );
  }, []);
  async function salvarRecuperacao() {
    if (!recuperacao) return;
    setSalvandoRecuperacao(true);
    try {
      const r = await configService.salvarRecuperacao({
        enabled: recuperacao.enabled,
        text: recuperacao.text,
      });
      setRecuperacao(r.recovery);
      toasts.sucesso('Recuperação de pedidos salva.');
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível salvar a recuperação de pedidos');
    } finally {
      setSalvandoRecuperacao(false);
    }
  }
  useEffect(() => {
    productsService
      .listar()
      .then((r) => setProdutos(r.products))
      .catch((erro) =>
        toasts.erro(
          erro,
          'Erro ao carregar produtos para a vitrine (o resto da personalização continua)',
        ),
      );
  }, []);

  const formPreenchidoRef = useRef(form !== null);
  useEffect(() => {
    if (aparencia && !formPreenchidoRef.current) {
      formPreenchidoRef.current = true;
      setForm(normalizarAparencia(aparencia, identidade));
    }
  }, [aparencia]);
  const editorCarregadoRef = useRef(false);
  useEffect(() => {
    if (!podePersonalizar || editorCarregadoRef.current) return;
    editorCarregadoRef.current = true;
    configService
      .editorAparencia()
      .then((editor) => {
        const publicadoNormalizado = normalizarAparencia(editor.published, identidade);
        setPublicado(publicadoNormalizado);
        setRascunho(editor.draft);
        setVersoes(editor.versions);
        formPreenchidoRef.current = true;
        setForm(
          editor.draft
            ? normalizarAparencia(editor.draft.appearance, identidade)
            : publicadoNormalizado,
        );
        aoSalvarAparencia(publicadoNormalizado);
      })
      .catch((erro) =>
        toasts.erro(erro, 'Erro ao carregar o rascunho do editor (o publicado continua)'),
      );
  }, [podePersonalizar]);
  const [enviandoImagem, setEnviandoImagem] = useState<'logo' | 'banner' | null>(null);
  // Cópia de segurança da restauração (Rodada 6): consultada ao abrir p/
  // o botão de desfazer continuar visível depois de recarregar a tela.
  const [copiaRestauracao, setCopiaRestauracao] = useState<StatusCopiaRestauracao>({
    backupDisponivel: false,
    backupCriadoEm: null,
  });
  const [modalRestauracao, setModalRestauracao] = useState<'restaurar' | 'desfazer' | null>(null);
  const [processandoRestauracao, setProcessandoRestauracao] = useState(false);
  useEffect(() => {
    if (!podeRestaurar) return;
    configService
      .statusCopiaRestauracao()
      .then(setCopiaRestauracao)
      .catch((erro) =>
        toasts.erro(
          erro,
          'Erro ao consultar a cópia de segurança da personalização (o resto continua)',
        ),
      );
  }, []);
  const recarregarPontos = useCallback(async () => {
    const r = await configService.pontosRetirada(true);
    setPontos(r.pickupPoints);
  }, []);
  useEffect(() => {
    recarregarPontos().catch((erro) => toasts.erro(erro, 'Erro ao carregar pontos de retirada'));
  }, [recarregarPontos]);

  if (!form) return <p className="cg-descricao">Carregando personalização...</p>;
  // Só as chaves de texto de verdade da aparência: números (tamanhos do
  // banner/fontes) e o objeto `vitrine` ficam fora — a vitrine é editada
  // pelo EditorVitrine, nunca por um input de texto comum.
  type ChaveTexto =
    | 'corPrimaria'
    | 'corSecundaria'
    | 'corFundo'
    | 'corTopo'
    | 'corFonteTitulo'
    | 'corFonteGeral'
    | 'corFonteDescricao'
    | 'corCard'
    | 'corBanner'
    | 'corMenu'
    | 'aviso'
    | 'bannerTitulo'
    | 'bannerTexto'
    | 'bannerImagemUrl'
    | 'bannerAnimacao'
    | 'logoUrl';
  const campo = (chave: ChaveTexto) => ({
    value: form[chave],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm({ ...form, [chave]: e.target.value }),
  });
  const tamanhoCampo = (
    rotulo: string,
    chave: 'tamanhoTitulo' | 'tamanhoDescricao',
    min: number,
    max: number,
  ) => (
    <Campo rotulo={`${rotulo}: ${form[chave]}px`}>
      <span className="flex items-center gap-2">
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          className="min-w-0 flex-1"
          value={form[chave]}
          onChange={(e) => setForm({ ...form, [chave]: Number(e.target.value) })}
          aria-label={rotulo}
        />
        <input
          type="number"
          min={min}
          max={max}
          className={`${classeInput.replace('w-full', '')} w-20 shrink-0`}
          value={form[chave]}
          onChange={(e) =>
            setForm({
              ...form,
              [chave]: Math.min(max, Math.max(min, Number(e.target.value) || min)),
            })
          }
          aria-label={`${rotulo} em pixels`}
        />
      </span>
    </Campo>
  );

  /**
   * Escolher imagem do aparelho: otimiza aqui mesmo (canvas) e envia;
   * o servidor guarda e já aponta a aparência para ela (salva na hora,
   * sem apagar as outras edições ainda não salvas do formulário).
   */
  async function escolherImagem(destino: 'logo' | 'banner', arquivo: File | undefined) {
    if (!arquivo || !form) return;
    setEnviandoImagem(destino);
    try {
      const dataUrl = await comprimirImagemDoAparelho(arquivo, destino === 'logo' ? 512 : 1600);
      const r = await configService.enviarImagemAparencia(destino, dataUrl, true);
      const salva = normalizarAparencia(r.appearance, identidade);
      setForm((atual) =>
        atual
          ? {
              ...atual,
              [destino === 'logo' ? 'logoUrl' : 'bannerImagemUrl']:
                salva[destino === 'logo' ? 'logoUrl' : 'bannerImagemUrl'],
            }
          : atual,
      );
      toasts.sucesso(
        destino === 'logo'
          ? 'Logomarca enviada para o rascunho! Publique para aparecer no site.'
          : 'Imagem do banner enviada para o rascunho! Publique para aparecer no site.',
      );
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível usar essa imagem');
    } finally {
      setEnviandoImagem(null);
    }
  }

  async function removerImagem(destino: 'logo' | 'banner') {
    try {
      await configService.removerImagemAparencia(destino, true);
      setForm((atual) =>
        atual ? { ...atual, [destino === 'logo' ? 'logoUrl' : 'bannerImagemUrl']: '' } : atual,
      );
      toasts.sucesso('Imagem removida do rascunho. O site publicado não mudou.');
    } catch (erro) {
      toasts.erro(erro, 'Erro ao remover imagem');
    }
  }

  /** Botão "escolher do aparelho" + remover (quando a imagem veio do aparelho). */
  const seletorImagem = (destino: 'logo' | 'banner', rotulo: string) => {
    const urlAtual = destino === 'logo' ? form.logoUrl : form.bannerImagemUrl;
    const veioDoAparelho =
      urlAtual.startsWith(`/api/appearance/images/${destino}`) ||
      urlAtual.startsWith(`/api/appearance/draft/images/${destino}`);
    return (
      <span className="flex flex-wrap items-center gap-2">
        <label className="cg-primaria inline-flex min-h-11 cursor-pointer items-center rounded-xl px-4 py-2.5 font-bold focus-within:outline-2 focus-within:outline-offset-2">
          {enviandoImagem === destino ? 'Otimizando e salvando...' : rotulo}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={enviandoImagem !== null}
            aria-label={rotulo}
            onChange={(e) => {
              void escolherImagem(destino, e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        {veioDoAparelho && (
          <Botao type="button" variante="claro" onClick={() => void removerImagem(destino)}>
            Remover imagem enviada
          </Botao>
        )}
      </span>
    );
  };

  const formularioNormalizado = () =>
    normalizarAparencia({ ...form, corTopo: form.corMenu });
  const alteracoesLocais = publicado
    ? alteracoesPorAreaAparencia(
        publicado as unknown as Record<string, unknown>,
        formularioNormalizado() as unknown as Record<string, unknown>,
      )
    : [];
  const temAlteracaoLocal = alteracoesLocais.some((item) => item.alterada);
  const rascunhoDesatualizado = rascunho
    ? alteracoesPorAreaAparencia(
        normalizarAparencia(rascunho.appearance) as unknown as Record<string, unknown>,
        formularioNormalizado() as unknown as Record<string, unknown>,
      ).some((item) => item.alterada)
    : temAlteracaoLocal;

  async function salvarRascunho(): Promise<boolean> {
    if (processandoEditor) return false;
    setProcessandoEditor(true);
    try {
      const r = await configService.salvarRascunhoAparencia(formularioNormalizado());
      setRascunho(r.draft);
      setVersoes(r.versions);
      if (r.draft) setForm(normalizarAparencia(r.draft.appearance));
      toasts.sucesso('Rascunho salvo! O site publicado ainda não mudou.');
      return true;
    } catch (erro) {
      toasts.erro(erro, 'Erro ao salvar o rascunho');
      return false;
    } finally {
      setProcessandoEditor(false);
    }
  }

  async function abrirPublicacao() {
    if (rascunhoDesatualizado && !(await salvarRascunho())) return;
    const base = publicado ?? form;
    setAlteracoesPublicacao(
      alteracoesPorAreaAparencia(
        base as unknown as Record<string, unknown>,
        formularioNormalizado() as unknown as Record<string, unknown>,
      ),
    );
    setModalEditor('publicar');
  }

  async function publicarRascunho() {
    if (processandoEditor) return;
    setProcessandoEditor(true);
    try {
      const r = await configService.publicarRascunhoAparencia();
      const aplicada = normalizarAparencia(r.appearance, identidade);
      setPublicado(aplicada);
      setForm(aplicada);
      setRascunho(null);
      setVersoes(r.versions);
      setModalEditor(null);
      aoSalvarAparencia(aplicada);
      toasts.sucesso('Personalização publicada! Já está valendo no site.');
    } catch (erro) {
      toasts.erro(erro, 'Erro ao publicar a personalização');
    } finally {
      setProcessandoEditor(false);
    }
  }

  async function descartarRascunho() {
    if (processandoEditor) return;
    setProcessandoEditor(true);
    try {
      const r = await configService.descartarRascunhoAparencia();
      const aplicada = normalizarAparencia(r.appearance, identidade);
      setPublicado(aplicada);
      setForm(aplicada);
      setRascunho(null);
      setVersoes(r.versions);
      setModalEditor(null);
      aoSalvarAparencia(aplicada);
      toasts.sucesso('Rascunho descartado. Voltou ao que está publicado.');
    } catch (erro) {
      toasts.erro(erro, 'Erro ao descartar o rascunho');
    } finally {
      setProcessandoEditor(false);
    }
  }

  async function voltarVersao() {
    if (!versaoParaVoltar || processandoEditor) return;
    setProcessandoEditor(true);
    try {
      const r = await configService.voltarVersaoAparencia(versaoParaVoltar.id);
      const aplicada = normalizarAparencia(r.appearance, identidade);
      setPublicado(aplicada);
      setForm(aplicada);
      setRascunho(null);
      setVersoes(r.versions);
      setVersaoParaVoltar(null);
      aoSalvarAparencia(aplicada);
      toasts.sucesso('Versão anterior restaurada e registrada no histórico.');
    } catch (erro) {
      toasts.erro(erro, 'Erro ao voltar a versão da personalização');
    } finally {
      setProcessandoEditor(false);
    }
  }

  /** Avisos são operação: salvam direto, fora do rascunho visual. */
  async function salvarAvisos() {
    if (processandoEditor || !form) return;
    setProcessandoEditor(true);
    try {
      const r = await configService.salvarAparencia({
        notificacoesEmailAtivas: form.notificacoesEmailAtivas,
        notificacoesWhatsappAtivas: form.notificacoesWhatsappAtivas,
      });
      const aplicada = normalizarAparencia(r.appearance, identidade);
      setPublicado(aplicada);
      aoSalvarAparencia(aplicada);
      toasts.sucesso('Avisos ao cliente salvos!');
    } catch (erro) {
      toasts.erro(erro, 'Erro ao salvar os avisos ao cliente');
    } finally {
      setProcessandoEditor(false);
    }
  }

  async function restaurarPadrao() {
    if (!form || processandoRestauracao) return;
    const formularioAtual = normalizarAparencia({ ...form, corTopo: form.corMenu });
    setProcessandoRestauracao(true);
    try {
      const r = await configService.restaurarPadraoPersonalizar(formularioAtual);
      const aplicada = normalizarAparencia(r.appearance, identidade);
      // Interruptor de aviso mexido e não salvo continua na tela.
      setForm(preservarInterruptoresAvisos(aplicada, formularioAtual));
      setPublicado(aplicada);
      setRascunho(null);
      aoSalvarAparencia(aplicada);
      setCopiaRestauracao({
        backupDisponivel: r.backupDisponivel,
        backupCriadoEm: r.backupCriadoEm,
      });
      setModalRestauracao(null);
      void configService.versoesAparencia().then((v) => setVersoes(v.versions)).catch(() => undefined);
      toasts.sucesso(
        'Padrão da instalação restaurado! A cópia anterior ficou guardada em “Desfazer restauração”.',
      );
    } catch (erro) {
      toasts.erro(erro, 'Erro ao restaurar o padrão da personalização');
    } finally {
      setProcessandoRestauracao(false);
    }
  }

  async function desfazerRestauracao() {
    if (!form || processandoRestauracao) return;
    const formularioAtual = form;
    setProcessandoRestauracao(true);
    try {
      const r = await configService.desfazerRestauracaoPersonalizar();
      const aplicada = normalizarAparencia(r.appearance, identidade);
      setForm(preservarInterruptoresAvisos(aplicada, formularioAtual));
      setPublicado(aplicada);
      setRascunho(null);
      aoSalvarAparencia(aplicada);
      setCopiaRestauracao({
        backupDisponivel: r.backupDisponivel,
        backupCriadoEm: r.backupCriadoEm,
      });
      setModalRestauracao(null);
      void configService.versoesAparencia().then((v) => setVersoes(v.versions)).catch(() => undefined);
      toasts.sucesso('Restauração desfeita! A personalização anterior voltou.');
    } catch (erro) {
      toasts.erro(erro, 'Erro ao desfazer a restauração da personalização');
    } finally {
      setProcessandoRestauracao(false);
    }
  }

  const dataCopiaRestauracao = copiaRestauracao.backupCriadoEm
    ? new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: identidade.timezone,
      }).format(new Date(copiaRestauracao.backupCriadoEm))
    : null;

  async function criarPonto(e: React.FormEvent) {
    e.preventDefault();
    try {
      await configService.criarPontoRetirada(novoPonto);
      setNovoPonto({ name: '', address: '', notes: '' });
      toasts.sucesso('Ponto de retirada cadastrado!');
      recarregarPontos();
    } catch (erro) {
      toasts.erro(erro, 'Erro ao cadastrar ponto de retirada');
    }
  }

  async function salvarEdicaoPonto(e: React.FormEvent) {
    e.preventDefault();
    if (!editandoPonto) return;
    try {
      await configService.atualizarPontoRetirada(editandoPonto.id, {
        name: editandoPonto.name,
        address: editandoPonto.address,
        notes: editandoPonto.notes,
      });
      setEditandoPonto(null);
      toasts.sucesso('Ponto de retirada atualizado!');
      recarregarPontos();
    } catch (erro) {
      toasts.erro(erro, 'Erro ao editar ponto de retirada');
    }
  }

  const corCampo = (rotulo: string, chave: ChaveTexto) => (
    <Campo rotulo={rotulo}>
      <span className="flex items-center gap-2">
        <input
          type="color"
          className="cg-card cg-borda h-11 w-14 shrink-0 cursor-pointer rounded-xl border p-1"
          {...campo(chave)}
        />
        <input className={classeInput} {...campo(chave)} />
      </span>
    </Campo>
  );

  const layoutEditor = calcularLayoutEditorPersonalizar(
    larguraJanela,
    typeof window === 'undefined' ? 900 : window.innerHeight,
  );
  const rotuloOrigemVersao = (origem: string) =>
    ({
      publicacao: 'Publicação do rascunho',
      salvamento: 'Salvamento direto',
      restauracao: 'Restaurar padrão',
      desfazer_restauracao: 'Desfazer restauração',
      volta_versao: 'Volta de versão',
    })[origem] ?? (origem.startsWith('anterior_') ? 'Versão anterior registrada' : origem);
  const formatarDataHora = (iso: string) =>
    new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: identidade.timezone,
    }).format(new Date(iso));

  /** Área clicável da prévia: destaque, teclado (Enter/Espaço) e 44px+. */
  const areaPrevia = (area: AreaPainelEditor, rotulo: string, conteudo: React.ReactNode) => {
    const selecionada = areaSelecionada === area;
    return (
      <div
        role="button"
        tabIndex={0}
        aria-pressed={selecionada}
        aria-label={`Editar ${rotulo}`}
        data-area-editor={area}
        className={`min-h-11 cursor-pointer rounded-3xl outline-offset-2 transition focus-visible:outline-2 focus-visible:outline-[var(--cg-primaria)] ${
          selecionada ? 'outline-2 outline-[var(--cg-primaria)]' : 'outline-1 outline-transparent hover:outline-[var(--cg-primaria)]'
        }`}
        onClick={() => setAreaSelecionada(area)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setAreaSelecionada(area);
          }
        }}
      >
        <div className="pointer-events-none" aria-hidden="true">
          {conteudo}
        </div>
      </div>
    );
  };

  return (
    <div className="min-w-0 space-y-4">
      <section className="cg-card min-w-0 space-y-3 rounded-3xl p-4 shadow sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="cg-titulo">Personalizar — editor visual</h3>
          {aoVerComoCliente && (
            <Botao
              type="button"
              variante="preto"
              className="ml-auto min-h-11"
              onClick={() => aoVerComoCliente(formularioNormalizado())}
            >
              Ver como cliente
            </Botao>
          )}
          {copiaRestauracao.backupDisponivel && (
            <Botao
              type="button"
              variante="claro"
              className="min-h-11"
              disabled={!podeRestaurar || processandoRestauracao || enviandoImagem !== null}
              onClick={() => setModalRestauracao('desfazer')}
            >
              Desfazer restauração
            </Botao>
          )}
          <Botao
            type="button"
            variante="claro"
            className="min-h-11"
            disabled={!podeRestaurar || processandoRestauracao || enviandoImagem !== null}
            onClick={() => setModalRestauracao('restaurar')}
          >
            Restaurar padrão da instalação
          </Botao>
        </div>
        <p className="cg-descricao" role="status">
          {rascunho
            ? `Rascunho salvo em ${formatarDataHora(rascunho.updatedAt)}${rascunho.authorName ? ` por ${rascunho.authorName}` : ''}. O site publicado ainda não mudou.`
            : temAlteracaoLocal
              ? 'Você tem alterações ainda não salvas no rascunho. O site publicado ainda não mudou.'
              : 'Sem rascunho: a prévia mostra o que está publicado. Toque numa área para editar.'}
          {rascunhoDesatualizado && rascunho ? ' Há edição nova ainda não salva.' : ''}
        </p>
        {alteracoesLocais.some((item) => item.alterada) && (
          <p className="flex flex-wrap gap-2" aria-label="Áreas alteradas no rascunho">
            {alteracoesLocais
              .filter((item) => item.alterada)
              .map((item) => (
                <span key={item.area} className="cg-primaria rounded-full px-3 py-1 text-sm font-bold">
                  {item.rotulo} alterado
                </span>
              ))}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Botao
            type="button"
            variante="claro"
            className="min-h-11"
            disabled={!podePersonalizar || processandoEditor || enviandoImagem !== null}
            onClick={() => void salvarRascunho()}
          >
            Salvar rascunho
          </Botao>
          <Botao
            type="button"
            className="min-h-11"
            disabled={!podePersonalizar || processandoEditor || enviandoImagem !== null || (!rascunho && !temAlteracaoLocal)}
            onClick={() => void abrirPublicacao()}
          >
            Publicar personalização
          </Botao>
          <Botao
            type="button"
            variante="claro"
            className="min-h-11"
            disabled={!podePersonalizar || processandoEditor || (!rascunho && !temAlteracaoLocal)}
            onClick={() => setModalEditor('descartar')}
          >
            Descartar rascunho
          </Botao>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="Áreas do editor visual">
          {AREAS_PAINEL_EDITOR.map(({ area, rotulo }) => (
            <Botao
              key={area}
              type="button"
              variante={areaSelecionada === area ? 'preto' : 'claro'}
              className="min-h-11"
              aria-pressed={areaSelecionada === area}
              onClick={() => setAreaSelecionada(area)}
            >
              {rotulo}
            </Botao>
          ))}
        </nav>
      </section>

      {podeIdentidade && <IdentidadeInstalacaoForm />}

      <div
        data-layout-editor={layoutEditor.modo}
        className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_420px]"
      >
        <section aria-label="Prévia clicável do site" className="cg-card min-w-0 space-y-3 rounded-3xl p-3 shadow sm:p-4">
          <p className="cg-descricao font-bold">
            Prévia do rascunho — toque numa área para editar no painel {layoutEditor.modo === 'lado' ? 'ao lado' : 'abaixo'}:
          </p>
          <div
            className="min-w-0 space-y-3 rounded-3xl p-3 sm:p-4"
            style={{ ...variaveisTema(form), background: form.corFundo }}
          >
            {areaPrevia(
              'topo',
              'Topo e aviso',
              <div className="space-y-2">
                <FaixaTopo aparencia={form} />
                <div className="cg-menu flex min-h-11 flex-wrap items-center gap-2 rounded-2xl px-4 py-3">
                  <span className="font-black">Menu do topo</span>
                  <span className="cg-primaria rounded-full px-3 py-1 text-sm font-bold">Aba ativa</span>
                  <span className="rounded-full bg-white/10 px-3 py-1 text-sm font-bold">Outra aba</span>
                </div>
                {form.aviso && (
                  <p className="cg-primaria rounded-2xl px-4 py-2.5 text-center text-sm font-bold break-words shadow">
                    {form.aviso}
                  </p>
                )}
              </div>,
            )}
            {areaPrevia(
              'logo',
              'Logomarca',
              <div className="cg-card flex min-h-11 items-center gap-3 rounded-3xl p-4 shadow">
                <img src={form.logoUrl || ICONE_INSTALACAO_URL} alt="" className="h-14 w-14 rounded-2xl object-cover" />
                <span className="cg-titulo">{identidade.shortName}</span>
              </div>,
            )}
            {areaPrevia(
              'banner',
              'Banner',
              <BannerTopo
                aparencia={{
                  ...form,
                  bannerTitulo: form.bannerTitulo || 'Banner do topo',
                  bannerTexto: form.bannerTexto || 'Texto do banner com a cor escolhida.',
                }}
              />,
            )}
            {areaPrevia(
              'vitrine',
              'Vitrine',
              <div className="cg-card min-h-11 rounded-3xl p-3 shadow">
                <BannersVitrine aparencia={form} somentePrevia />
              </div>,
            )}
            {areaPrevia(
              'tema',
              'Tema e cores',
              <div className="space-y-3">
                <article className="cg-card rounded-3xl p-4 shadow">
                  <p className="cg-titulo">Título do card</p>
                  <p className="cg-texto">Texto geral do sistema, na cor e no tamanho que você escolher.</p>
                  <p className="cg-descricao">Descrição do produto ou ajuda da tela, menor e mais discreta.</p>
                  <span className="cg-primaria mt-2 inline-flex min-h-11 items-center rounded-xl px-4 py-2.5 font-bold">
                    Botão principal
                  </span>
                </article>
                <div className="cg-resumo rounded-2xl p-4">
                  <div className="flex flex-wrap justify-between gap-x-4 text-xl font-black">
                    <span>Total</span>
                    <span className="cg-resumo-destaque">{reais(15000)}</span>
                  </div>
                  <p className="text-sm">Resumo do pedido: branco + amarelo de destaque, só duas cores.</p>
                </div>
              </div>,
            )}
            {areaPrevia(
              'pontos',
              'Pontos de retirada',
              <div className="cg-card min-h-11 space-y-1 rounded-3xl p-4 shadow">
                <p className="cg-titulo">Pontos de retirada</p>
                {pontos.filter((ponto) => ponto.active).length === 0 ? (
                  <p className="cg-descricao">Nenhum ponto ativo.</p>
                ) : (
                  pontos
                    .filter((ponto) => ponto.active)
                    .map((ponto) => (
                      <p key={ponto.id} className="cg-texto">
                        {ponto.name} — {ponto.address}
                      </p>
                    ))
                )}
              </div>,
            )}
            {areaPrevia(
              'rodape',
              'Rodapé',
              <Rodape
                aparencia={form}
                inerte
                acoes={{
                  aoIrInicio: () => undefined,
                  aoMeusDados: () => undefined,
                  aoPagamentos: () => undefined,
                  aoMeusPedidos: () => undefined,
                  aoCarrinho: () => undefined,
                }}
              />,
            )}
          </div>
        </section>

        <section
          aria-label={`Painel ${AREAS_PAINEL_EDITOR.find((item) => item.area === areaSelecionada)?.rotulo ?? ''}`}
          className="cg-card min-w-0 space-y-4 overflow-y-auto rounded-3xl p-4 shadow sm:p-5 lg:sticky lg:top-4"
          style={
            layoutEditor.alturaMaximaPainelPx
              ? { maxHeight: layoutEditor.alturaMaximaPainelPx }
              : undefined
          }
        >
          {areaSelecionada === 'topo' && (
            <>
              <h4 className="cg-titulo">Topo e aviso</h4>
        <Campo rotulo="Aviso para todos (aparece no topo; vazio = sem aviso)">
          <input
            className={classeInput}
            placeholder="Ex.: Promoção de sacolas kraft esta semana!"
            {...campo('aviso')}
          />
        </Campo>
              <div className="grid gap-3">{corCampo('Cor do menu (topo)', 'corMenu')}</div>
            </>
          )}
          {areaSelecionada === 'logo' && (
            <>
        <h4 className="cg-titulo">Logomarca no letreiro do topo</h4>
        <div className="flex flex-wrap items-center gap-3">
          <img
            src={form.logoUrl || ICONE_INSTALACAO_URL}
            alt={`Logomarca ${identidade.shortName}`}
            className="h-16 w-16 rounded-2xl object-cover"
          />
          <div className="min-w-0 flex-1 basis-56 space-y-2">
            <Campo rotulo="URL da logomarca (vazio = ícone com as iniciais da gráfica)">
              <input className={classeInput} placeholder="https://..." {...campo('logoUrl')} />
            </Campo>
            <p className="cg-descricao">
              Ou escolha a logomarca do aparelho (galeria/arquivos): otimizada aqui mesmo e vai para o rascunho; aparece no site depois de publicar.
            </p>
            {seletorImagem('logo', 'Escolher logomarca do aparelho')}
          </div>
        </div>
            </>
          )}
          {areaSelecionada === 'banner' && (
            <>
        <h4 className="cg-titulo">Banner do topo</h4>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Campo rotulo="Título do banner">
            <input
              className={classeInput}
              placeholder="Ex.: Sacolas personalizadas"
              {...campo('bannerTitulo')}
            />
          </Campo>
          <Campo rotulo="Texto do banner">
            <input
              className={classeInput}
              placeholder="Ex.: Peça pelo catálogo e pague 50% de sinal"
              {...campo('bannerTexto')}
            />
          </Campo>
          <Campo rotulo="Imagem do banner (URL pública, opcional)">
            <input
              className={classeInput}
              placeholder="https://..."
              {...campo('bannerImagemUrl')}
            />
          </Campo>
          <div className="space-y-2">
            <p className="cg-descricao font-medium">
              Ou escolha a imagem do banner do aparelho (galeria/arquivos): ela é otimizada aqui
              mesmo e vai para o rascunho.
            </p>
            {form.bannerImagemUrl && (
              <img
                src={form.bannerImagemUrl}
                alt="Imagem atual do banner"
                className="h-20 w-full max-w-xs rounded-2xl object-cover"
              />
            )}
            {seletorImagem('banner', 'Escolher imagem do banner do aparelho')}
          </div>
          <Campo rotulo="Animação pré-definida da imagem/banner">
            <select className={classeInput} {...campo('bannerAnimacao')}>
              <option value="nenhuma">Sem animação</option>
              <option value="deslizar">Deslizar ao abrir</option>
              <option value="pulso">Pulso leve</option>
              <option value="zoom">Zoom lento na imagem</option>
              <option value="letreiro">Letreiro (vai e volta)</option>
              <option value="brilho">Brilho pulsante</option>
            </select>
          </Campo>
        </div>

        <h4 className="cg-titulo">Tamanho do banner</h4>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo
            rotulo={
              form.bannerAlturaPx > 0
                ? `Altura do banner: ${form.bannerAlturaPx}px (no celular encolhe sozinha)`
                : 'Altura do banner: automática (padrão)'
            }
          >
            <span className="space-y-2">
              <label className="flex min-h-11 items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={form.bannerAlturaPx === 0}
                  onChange={(e) => setForm({ ...form, bannerAlturaPx: e.target.checked ? 0 : 220 })}
                />
                Altura automática
              </label>
              <input
                type="range"
                min={120}
                max={560}
                step={10}
                className="w-full"
                disabled={form.bannerAlturaPx === 0}
                value={form.bannerAlturaPx || 220}
                onChange={(e) => setForm({ ...form, bannerAlturaPx: Number(e.target.value) })}
                aria-label="Altura do banner em pixels"
              />
            </span>
          </Campo>
          <Campo
            rotulo={`Largura do banner: ${form.bannerLarguraPercentual}% (no celular fica total)`}
          >
            <input
              type="range"
              min={60}
              max={100}
              step={5}
              className="w-full"
              value={form.bannerLarguraPercentual}
              onChange={(e) =>
                setForm({ ...form, bannerLarguraPercentual: Number(e.target.value) })
              }
              aria-label="Largura do banner em porcentagem"
            />
          </Campo>
        </div>
            </>
          )}
          {areaSelecionada === 'vitrine' && (
            <EditorVitrine form={form} setForm={setForm} produtos={produtos} />
          )}
          {areaSelecionada === 'tema' && (
            <>
        <h4 className="cg-titulo">Cores das fontes</h4>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {corCampo('Cor da fonte dos títulos', 'corFonteTitulo')}
          {corCampo('Cor da fonte geral', 'corFonteGeral')}
          {corCampo('Cor da fonte das descrições', 'corFonteDescricao')}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {tamanhoCampo('Tamanho dos títulos', 'tamanhoTitulo', 14, 40)}
          {tamanhoCampo('Tamanho das descrições', 'tamanhoDescricao', 11, 24)}
        </div>

        <h4 className="cg-titulo">Cores das áreas</h4>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {corCampo('Cor dos cards', 'corCard')}
          {corCampo('Cor do banner', 'corBanner')}
          {corCampo('Cor do menu (topo)', 'corMenu')}
          {corCampo('Cor de fundo', 'corFundo')}
          {corCampo('Cor principal (botões/destaques)', 'corPrimaria')}
          {corCampo('Cor secundária (destaque do resumo)', 'corSecundaria')}
        </div>
            </>
          )}
          {areaSelecionada === 'rodape' && <EditorRodape form={form} setForm={setForm} />}
          {areaSelecionada === 'pontos' && (
            <>
              <p className="cg-descricao">
                Pontos de retirada salvam na hora (operação), fora do rascunho visual.
              </p>
        <h3 className="cg-titulo">Pontos de retirada</h3>
        <p className="cg-descricao">O cliente vê estes pontos ao escolher “Retirada” no pedido.</p>
        {pontos.map((ponto) => (
          <div
            key={ponto.id}
            className="flex flex-wrap items-center gap-2 rounded-2xl border cg-borda p-3"
          >
            <div className="min-w-0 flex-1">
              <p className="font-bold">
                {ponto.name}{' '}
                {!ponto.active && <span className="text-xs text-red-600">(inativo)</span>}
              </p>
              <p className="cg-descricao">{ponto.address}</p>
              {ponto.notes && <p className="cg-descricao">{ponto.notes}</p>}
            </div>
            <Botao
              variante="claro"
              disabled={!podePontos}
              onClick={() =>
                setEditandoPonto({
                  id: ponto.id,
                  name: ponto.name,
                  address: ponto.address,
                  notes: ponto.notes,
                })
              }
            >
              Editar
            </Botao>
            <Botao
              variante="claro"
              disabled={!podePontos}
              onClick={async () => {
                await configService.atualizarPontoRetirada(ponto.id, { active: !ponto.active });
                recarregarPontos();
              }}
            >
              {ponto.active ? 'Desativar' : 'Ativar'}
            </Botao>
            <Botao
              variante="claro"
              className="!text-red-600"
              disabled={!podePontos}
              onClick={async () => {
                if (!confirm(`Excluir o ponto de retirada ${ponto.name}?`)) return;
                await configService.excluirPontoRetirada(ponto.id);
                recarregarPontos();
              }}
            >
              Excluir
            </Botao>
          </div>
        ))}
        {editandoPonto && (
          <form
            onSubmit={salvarEdicaoPonto}
            className="grid gap-3 rounded-2xl border cg-borda p-3 sm:grid-cols-2"
          >
            <p className="cg-titulo sm:col-span-2">Editar ponto de retirada</p>
            <Campo rotulo="Nome do ponto">
              <input
                className={classeInput}
                value={editandoPonto.name}
                onChange={(e) => setEditandoPonto({ ...editandoPonto, name: e.target.value })}
                required
              />
            </Campo>
            <Campo rotulo="Endereço de retirada">
              <input
                className={classeInput}
                value={editandoPonto.address}
                onChange={(e) => setEditandoPonto({ ...editandoPonto, address: e.target.value })}
                placeholder="Rua, número, bairro, cidade/UF"
              />
            </Campo>
            <Campo rotulo="Observações (horário etc.)">
              <input
                className={classeInput}
                value={editandoPonto.notes}
                onChange={(e) => setEditandoPonto({ ...editandoPonto, notes: e.target.value })}
                placeholder="Ex.: seg a sex, 9h às 17h"
              />
            </Campo>
            <div className="flex items-end gap-2">
              <Botao type="submit" disabled={!podePontos}>Salvar edição</Botao>
              <Botao variante="claro" type="button" onClick={() => setEditandoPonto(null)}>
                Cancelar
              </Botao>
            </div>
          </form>
        )}
        {pontos.length === 0 && <p className="cg-descricao">Nenhum ponto cadastrado ainda.</p>}
        <form onSubmit={criarPonto} className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Nome do ponto">
            <input
              className={classeInput}
              value={novoPonto.name}
              onChange={(e) => setNovoPonto({ ...novoPonto, name: e.target.value })}
              required
              placeholder="Ex.: Retirada na loja"
            />
          </Campo>
          <Campo rotulo="Endereço">
            <input
              className={classeInput}
              value={novoPonto.address}
              onChange={(e) => setNovoPonto({ ...novoPonto, address: e.target.value })}
            />
          </Campo>
          <Campo rotulo="Observações (horário etc.)">
            <input
              className={classeInput}
              value={novoPonto.notes}
              onChange={(e) => setNovoPonto({ ...novoPonto, notes: e.target.value })}
              placeholder="Ex.: seg a sex, 9h às 17h"
            />
          </Campo>
          <div className="flex items-end">
            <Botao type="submit" disabled={!podePontos}>Cadastrar ponto de retirada</Botao>
          </div>
        </form>
            </>
          )}
          {areaSelecionada === 'avisos' && (
            <>
        <section className="cg-card rounded-3xl border p-4">
          <h3 className="cg-titulo">Avisos ao cliente (e-mail e WhatsApp)</h3>
          <p className="cg-descricao">
            Quando um pedido é registrado, o cliente recebe o orçamento em PDF por e-mail e o aviso
            no WhatsApp; a cada mudança de status, recebe a atualização nos dois canais. Desligar
            aqui pausa os próximos avisos (o pedido e o sininho interno continuam normais). O
            WhatsApp só sai de verdade quando o WAHA estiver conectado.
          </p>
          <label className="mt-3 flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.notificacoesEmailAtivas}
              onChange={(e) => setForm({ ...form, notificacoesEmailAtivas: e.target.checked })}
            />
            Avisar o cliente por e-mail
          </label>
          <label className="mt-2 flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.notificacoesWhatsappAtivas}
              onChange={(e) => setForm({ ...form, notificacoesWhatsappAtivas: e.target.checked })}
            />
            Avisar o cliente no WhatsApp
          </label>
                  <Botao type="button" className="mt-3 min-h-11" disabled={processandoEditor} onClick={() => void salvarAvisos()}>
            Salvar avisos ao cliente
          </Botao>
        </section>
            </>
          )}
          {areaSelecionada === 'recuperacao' && (
            <>
        <section className="cg-card rounded-3xl border p-4">
          <h3 className="cg-titulo">Recuperação de pedidos</h3>
          <p className="cg-descricao">
            Um dia depois do pedido sem sinal confirmado, o sistema envia uma única mensagem por
            ciclo (segunda a sábado, das 8h às 18h), no WhatsApp se ele estiver ativo ou no e-mail.
            Só recebe quem tem conta, aceitou os termos e — no e-mail — tem o endereço verificado;
            pedido de balcão sem conta fica no bloco “Pedidos abandonados” para contato manual.
            Pedidos antigos, de antes de ligar este recurso, não recebem mensagem automática.
            Restaurar o padrão visual não apaga esta configuração.
          </p>
          {recuperacao ? (
            <>
              <label className="mt-3 flex min-h-11 items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={recuperacao.enabled}
                  onChange={(e) => setRecuperacao({ ...recuperacao, enabled: e.target.checked })}
                />
                Enviar mensagem automática de recuperação
              </label>
              {recuperacao.enabledSince && (
                <p className="cg-descricao">
                  Ligado desde {dataBR(recuperacao.enabledSince)} — só pedidos criados depois dessa
                  data entram na mensagem automática.
                </p>
              )}
              <Campo rotulo="Texto da mensagem">
                <textarea
                  className={classeInput}
                  rows={5}
                  maxLength={1000}
                  value={recuperacao.text}
                  onChange={(e) => setRecuperacao({ ...recuperacao, text: e.target.value })}
                />
              </Campo>
              <p className="cg-descricao">
                Variáveis que o sistema troca sozinho: {'{nome}'} (primeiro nome), {'{codigo}'}{' '}
                (código do pedido), {'{valor}'} (valor que falta pagar) e {'{link}'} (link do
                sistema). Se faltar código, valor ou link no texto, o sistema acrescenta essas
                informações no fim da mensagem.
              </p>
              <Botao
                type="button"
                className="mt-3 min-h-11"
                disabled={!podeRecuperacao || salvandoRecuperacao}
                onClick={() => void salvarRecuperacao()}
              >
                {salvandoRecuperacao ? 'Salvando...' : 'Salvar recuperação de pedidos'}
              </Botao>
            </>
          ) : (
            <p className="cg-descricao">Carregando recuperação de pedidos...</p>
          )}
        </section>
            </>
          )}
          {areaSelecionada === 'historico' && (
            <>
              <h4 className="cg-titulo">Histórico de versões</h4>
              <p className="cg-descricao">
                Últimas 20 versões publicadas. Voltar registra uma nova versão e descarta o
                rascunho atual.
              </p>
              {versoes.length === 0 ? (
                <p className="cg-descricao">
                  Ainda não há versão registrada. A primeira publicação guarda também a versão
                  anterior, para poder voltar.
                </p>
              ) : (
                <ul className="space-y-2">
                  {versoes.map((versao) => (
                    <li key={versao.id} className="cg-borda flex flex-wrap items-center gap-2 rounded-2xl border p-3">
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">
                          {rotuloOrigemVersao(versao.origin)}
                          {versao.atual ? ' — atual' : ''}
                        </span>
                        <span className="cg-descricao">
                          {formatarDataHora(versao.createdAt)}
                          {versao.authorName ? ` · ${versao.authorName}` : ''}
                        </span>
                      </span>
                      <Botao
                        type="button"
                        variante="claro"
                        className="min-h-11"
                        disabled={!podeRestaurar || processandoEditor || versao.atual}
                        onClick={() => setVersaoParaVoltar(versao)}
                      >
                        Voltar para esta versão
                      </Botao>
                    </li>
                  ))}
                </ul>
              )}
              {!podeRestaurar && (
                <p className="cg-descricao">
                  Voltar uma versão exige a permissão de restaurar o padrão.
                </p>
              )}
            </>
          )}
        </section>
      </div>

      {modalEditor === 'publicar' && (
        <ModalConfirmacao
          titulo="Publicar personalização?"
          rotuloConfirmar="Publicar"
          processando={processandoEditor}
          aoCancelar={() => setModalEditor(null)}
          aoConfirmar={() => void publicarRascunho()}
        >
          {alteracoesPublicacao.some((item) => item.alterada) ? (
            <>
              <p className="cg-descricao">Áreas que mudam no site publicado:</p>
              <ul className="list-disc space-y-1 pl-5">
                {alteracoesPublicacao
                  .filter((item) => item.alterada)
                  .map((item) => (
                    <li key={item.area} className="cg-texto font-semibold">
                      {item.rotulo}
                    </li>
                  ))}
              </ul>
            </>
          ) : (
            <p className="cg-descricao">
              Nenhuma área visual mudou em relação ao publicado. Publicar só limpa o rascunho.
            </p>
          )}
          <p className="cg-descricao">
            A versão anterior fica no histórico (últimas 20) para voltar se precisar. Avisos,
            recuperação e pontos de retirada não mudam com esta publicação.
          </p>
        </ModalConfirmacao>
      )}
      {modalEditor === 'descartar' && (
        <ModalConfirmacao
          titulo="Descartar rascunho?"
          rotuloConfirmar="Descartar rascunho"
          processando={processandoEditor}
          aoCancelar={() => setModalEditor(null)}
          aoConfirmar={() => void descartarRascunho()}
        >
          <p className="cg-descricao">
            As alterações do rascunho serão apagadas e a prévia volta ao que está publicado.
            O site publicado não muda.
          </p>
        </ModalConfirmacao>
      )}
      {versaoParaVoltar && (
        <ModalConfirmacao
          titulo="Voltar para esta versão?"
          rotuloConfirmar="Voltar versão"
          processando={processandoEditor}
          aoCancelar={() => setVersaoParaVoltar(null)}
          aoConfirmar={() => void voltarVersao()}
        >
          <p className="cg-descricao">
            O site publicado volta para a versão de {formatarDataHora(versaoParaVoltar.createdAt)}
            {versaoParaVoltar.authorName ? ` (${versaoParaVoltar.authorName})` : ''}. O rascunho
            atual será descartado e a volta entra no histórico como nova versão.
          </p>
        </ModalConfirmacao>
      )}
        {modalRestauracao === 'restaurar' && (
          <ModalConfirmacao
            titulo="Restaurar padrão da instalação?"
            rotuloConfirmar="Restaurar padrão"
            processando={processandoRestauracao}
            aoCancelar={() => setModalRestauracao(null)}
            aoConfirmar={() => void restaurarPadrao()}
          >
            <p className="cg-descricao">
              Voltam ao padrão: cores e tamanhos, aviso do topo, título, texto, imagem, animação e
              tamanho do banner, logomarca, vitrine da página inicial e rodapé completo.
            </p>
            <p className="cg-descricao">
              Antes de aplicar, o sistema guarda uma cópia de segurança da personalização exatamente
              como está nesta tela, inclusive edição ainda não salva. Depois aparece “Desfazer
              restauração” para voltar a ela.
            </p>
            {copiaRestauracao.backupDisponivel && (
              <p className="cg-descricao font-semibold">
                Atenção: já existe uma cópia de segurança
                {dataCopiaRestauracao ? ` de ${dataCopiaRestauracao}` : ''}. Restaurar de novo
                substitui essa cópia pela personalização atual da tela.
              </p>
            )}
            <p className="cg-descricao">
              O rascunho atual do editor será descartado. Não mudam: interruptores de avisos por e-mail/WhatsApp, recuperação de pedidos, pontos
              de retirada, produtos, preços, valores de arte, pedidos, clientes, usuários e
              pagamentos.
            </p>
          </ModalConfirmacao>
        )}
        {modalRestauracao === 'desfazer' && (
          <ModalConfirmacao
            titulo="Desfazer restauração?"
            rotuloConfirmar="Desfazer restauração"
            processando={processandoRestauracao}
            aoCancelar={() => setModalRestauracao(null)}
            aoConfirmar={() => void desfazerRestauracao()}
          >
            <p className="cg-descricao">
              A personalização guardada na cópia de segurança
              {dataCopiaRestauracao ? ` de ${dataCopiaRestauracao}` : ''} volta exatamente como
              estava, inclusive logomarca, banner, vitrine e rodapé.
            </p>
            <p className="cg-descricao">
              Isso substitui o visual atual e descarta o rascunho do editor, inclusive edição feita depois da restauração. Os
              interruptores de avisos atuais são preservados e, depois de desfazer, a cópia é
              apagada.
            </p>
          </ModalConfirmacao>
        )}
    </div>
  );
}
