import { useCallback, useEffect, useRef, useState } from 'react';
import { BannerTopo } from '../components/BannerTopo';
import { EditorRodape } from '../components/EditorRodape';
import { EditorVitrine } from '../components/EditorVitrine';
import { Rodape } from '../components/Rodape';
import { Botao, Campo, ModalConfirmacao, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { configService, productsService } from '../services/cardgrafService';
import type {
  Aparencia,
  ConfiguracaoRecuperacao,
  PontoRetirada,
  Produto,
  StatusCopiaRestauracao,
  Usuario,
} from '../types';
import logoCardGraf from '../assets/logo-cardgraf.svg';
import { normalizarAparencia, variaveisTema } from '../utils/tema';
import { preservarInterruptoresAvisos } from '../utils/restauracao-personalizar';
import { dataBR, reais } from '../utils/format';
import { temPermissao } from '../utils/permissoes';
import { comprimirImagemDoAparelho } from '../utils/imagem';

/**
 * Personalizar (só administradora): tema modular inteiro (cores de fonte,
 * card, banner, menu, rodapé e fundo + tamanhos de título/descrição, com
 * prévia ao vivo), aviso, banner do topo com animações, logomarca, vitrine
 * da página inicial (EditorVitrine: faixa, banners, seções rolantes,
 * categorias redondas e selos — tudo no formulário local, salvo pelo botão
 * "Salvar personalização" e pré-visualizável no "Ver como cliente") e
 * cadastro de pontos de retirada. O rodapé inteiro (textos, links,
 * formas de pagamento e cores) é editado no EditorRodape, no mesmo
 * formulário local: prévia inerte abaixo + "Ver como cliente".
 * "Restaurar padrão CardGraf" (Rodada 6) pede confirmação, guarda no
 * servidor a cópia do que está na tela (inclusive não salvo) e aplica
 * o padrão visual completo; "Desfazer restauração" volta à cópia.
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
  const [form, setForm] = useState<Aparencia | null>(() =>
    aparencia ? normalizarAparencia(aparencia) : null,
  );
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
      setForm(normalizarAparencia(aparencia));
    }
  }, [aparencia]);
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
      const r = await configService.enviarImagemAparencia(destino, dataUrl);
      const salva = normalizarAparencia(r.appearance);
      setForm((atual) =>
        atual
          ? {
              ...atual,
              [destino === 'logo' ? 'logoUrl' : 'bannerImagemUrl']:
                salva[destino === 'logo' ? 'logoUrl' : 'bannerImagemUrl'],
            }
          : atual,
      );
      aoSalvarAparencia(salva);
      toasts.sucesso(
        destino === 'logo'
          ? 'Logomarca do aparelho salva! Já aparece no topo e nas boas-vindas.'
          : 'Imagem do banner do aparelho salva! Já aparece no banner.',
      );
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível usar essa imagem');
    } finally {
      setEnviandoImagem(null);
    }
  }

  async function removerImagem(destino: 'logo' | 'banner') {
    try {
      const r = await configService.removerImagemAparencia(destino);
      const salva = normalizarAparencia(r.appearance);
      setForm((atual) =>
        atual ? { ...atual, [destino === 'logo' ? 'logoUrl' : 'bannerImagemUrl']: '' } : atual,
      );
      aoSalvarAparencia(salva);
      toasts.sucesso('Imagem enviada removida.');
    } catch (erro) {
      toasts.erro(erro, 'Erro ao remover imagem');
    }
  }

  /** Botão "escolher do aparelho" + remover (quando a imagem veio do aparelho). */
  const seletorImagem = (destino: 'logo' | 'banner', rotulo: string) => {
    const urlAtual = destino === 'logo' ? form.logoUrl : form.bannerImagemUrl;
    const veioDoAparelho = urlAtual.startsWith(`/api/appearance/images/${destino}`);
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

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    try {
      // corTopo (campo antigo) acompanha a cor do menu do topo.
      const r = await configService.salvarAparencia(
        normalizarAparencia({ ...form, corTopo: form.corMenu }),
      );
      aoSalvarAparencia(normalizarAparencia(r.appearance));
      toasts.sucesso('Dashboard personalizado salvo!');
    } catch (erro) {
      toasts.erro(erro, 'Erro ao salvar personalização');
    }
  }

  async function restaurarPadrao() {
    if (!form || processandoRestauracao) return;
    const formularioAtual = normalizarAparencia({ ...form, corTopo: form.corMenu });
    setProcessandoRestauracao(true);
    try {
      const r = await configService.restaurarPadraoPersonalizar(formularioAtual);
      const aplicada = normalizarAparencia(r.appearance);
      // Interruptor de aviso mexido e não salvo continua na tela.
      setForm(preservarInterruptoresAvisos(aplicada, formularioAtual));
      aoSalvarAparencia(aplicada);
      setCopiaRestauracao({
        backupDisponivel: r.backupDisponivel,
        backupCriadoEm: r.backupCriadoEm,
      });
      setModalRestauracao(null);
      toasts.sucesso(
        'Padrão CardGraf restaurado! A cópia anterior ficou guardada em “Desfazer restauração”.',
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
      const aplicada = normalizarAparencia(r.appearance);
      setForm(preservarInterruptoresAvisos(aplicada, formularioAtual));
      aoSalvarAparencia(aplicada);
      setCopiaRestauracao({
        backupDisponivel: r.backupDisponivel,
        backupCriadoEm: r.backupCriadoEm,
      });
      setModalRestauracao(null);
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
        timeZone: 'America/Recife',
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

  return (
    <div className="space-y-4">
      <form
        onSubmit={salvar}
        className="cg-card min-w-0 space-y-4 rounded-3xl p-4 shadow sm:p-5 lg:p-6"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="cg-titulo">Personalizar dashboard</h3>
          {aoVerComoCliente && (
            <Botao
              type="button"
              variante="preto"
              className="ml-auto"
              onClick={() => aoVerComoCliente(normalizarAparencia(form))}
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
            className={`min-h-11 ${aoVerComoCliente || copiaRestauracao.backupDisponivel ? '' : 'ml-auto'}`}
            disabled={!podeRestaurar || processandoRestauracao || enviandoImagem !== null}
            onClick={() => setModalRestauracao('restaurar')}
          >
            Restaurar padrão CardGraf
          </Botao>
        </div>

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
        {/* Rodapé configurável: mexe só no formulário (form.rodape);
            a prévia inerte abaixo e o "Ver como cliente" refletem. */}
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
        </section>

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

        <EditorRodape form={form} setForm={setForm} />

        <Campo rotulo="Aviso para todos (aparece no topo; vazio = sem aviso)">
          <input
            className={classeInput}
            placeholder="Ex.: Promoção de sacolas kraft esta semana!"
            {...campo('aviso')}
          />
        </Campo>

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
              mesmo e salva na hora.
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

        <h4 className="cg-titulo">Logomarca no letreiro do topo</h4>
        <div className="flex flex-wrap items-center gap-3">
          <img
            src={form.logoUrl || logoCardGraf}
            alt="Logomarca CardGraf SG"
            className="h-16 w-16 rounded-2xl object-cover"
          />
          <div className="min-w-0 flex-1 basis-56 space-y-2">
            <Campo rotulo="URL da logomarca (vazio = logo CardGraf padrão)">
              <input className={classeInput} placeholder="https://..." {...campo('logoUrl')} />
            </Campo>
            <p className="cg-descricao">
              Ou escolha a logomarca do aparelho (galeria/arquivos): otimizada aqui mesmo e salva na
              hora, aparece no topo e nas boas-vindas.
            </p>
            {seletorImagem('logo', 'Escolher logomarca do aparelho')}
          </div>
        </div>

        {/* Vitrine da página inicial: mexe só no formulário local; o
            "Ver como cliente" (topo) pré-visualiza sem salvar e o botão
            "Salvar personalização" (fim) é quem grava. */}
        <EditorVitrine form={form} setForm={setForm} produtos={produtos} />

        <div>
          <p className="cg-descricao mb-2 font-bold">
            Prévia ao vivo (menu, banner, card e resumo):
          </p>
          <div
            className="space-y-3 rounded-3xl p-3 sm:p-4"
            style={{ ...variaveisTema(form), background: form.corFundo }}
          >
            <div className="cg-menu flex flex-wrap items-center gap-2 rounded-2xl px-4 py-3">
              <span className="font-black">Menu do topo</span>
              <span className="cg-primaria rounded-full px-3 py-1 text-sm font-bold">
                Aba ativa
              </span>
              <span className="rounded-full bg-white/10 px-3 py-1 text-sm font-bold">
                Outra aba
              </span>
            </div>
            <BannerTopo
              aparencia={{
                ...form,
                bannerTitulo: form.bannerTitulo || 'Banner do topo',
                bannerTexto: form.bannerTexto || 'Texto do banner com a cor escolhida.',
              }}
            />
            <article className="cg-card rounded-3xl p-4 shadow">
              <p className="cg-titulo">Título do card</p>
              <p className="cg-texto">
                Texto geral do sistema, na cor e no tamanho que você escolher.
              </p>
              <p className="cg-descricao">
                Descrição do produto ou ajuda da tela, menor e mais discreta.
              </p>
              <Botao type="button" className="mt-2">
                Botão principal
              </Botao>
            </article>
            <div className="cg-resumo rounded-2xl p-4">
              <div className="flex flex-wrap justify-between gap-x-4 text-xl font-black">
                <span>Total</span>
                <span className="cg-resumo-destaque">{reais(15000)}</span>
              </div>
              <p className="text-sm">
                Resumo do pedido: branco + amarelo de destaque, só duas cores.
              </p>
            </div>
            {/* Prévia real do rodapé (inerte: clique aqui não navega). */}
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
            />
          </div>
        </div>
        <Botao type="submit" className="w-full py-3" disabled={!podePersonalizar}>
          Salvar personalização
        </Botao>
        {modalRestauracao === 'restaurar' && (
          <ModalConfirmacao
            titulo="Restaurar padrão CardGraf?"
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
              Não mudam: interruptores de avisos por e-mail/WhatsApp, recuperação de pedidos, pontos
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
              Isso substitui o visual atual, inclusive edição feita depois da restauração. Os
              interruptores de avisos atuais são preservados e, depois de desfazer, a cópia é
              apagada.
            </p>
          </ModalConfirmacao>
        )}
      </form>

      <section className="cg-card min-w-0 space-y-3 rounded-3xl p-4 shadow sm:p-5 lg:p-6">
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
                placeholder="Rua, número, bairro, cidade/PE"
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
              placeholder="Ex.: Retirada no Pina"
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
      </section>
    </div>
  );
}
