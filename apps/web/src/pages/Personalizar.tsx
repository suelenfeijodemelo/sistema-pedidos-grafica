import { useCallback, useEffect, useState } from 'react';
import { BannerTopo } from '../components/BannerTopo';
import { Botao, Campo, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { configService } from '../services/cardgrafService';
import type { Aparencia, PontoRetirada } from '../types';
import logoCardGraf from '../assets/logo-cardgraf.svg';
import { TEMA_PADRAO, normalizarAparencia, variaveisTema } from '../utils/tema';
import { reais } from '../utils/format';

/**
 * Personalizar (só administradora): tema modular inteiro (cores de fonte,
 * card, banner, menu, rodapé e fundo + tamanhos de título/descrição, com
 * prévia ao vivo), aviso, banner do topo com animações, logomarca e
 * cadastro de pontos de retirada.
 */
export function AbaPersonalizar({
  aparencia,
  aoSalvarAparencia,
}: {
  aparencia: Aparencia | null;
  aoSalvarAparencia: (a: Aparencia) => void;
}) {
  const toasts = useToasts();
  const [form, setForm] = useState<Aparencia | null>(() =>
    aparencia ? normalizarAparencia(aparencia) : null,
  );
  const [pontos, setPontos] = useState<PontoRetirada[]>([]);
  const [novoPonto, setNovoPonto] = useState({ name: '', address: '', notes: '' });

  useEffect(() => {
    if (aparencia) setForm(normalizarAparencia(aparencia));
  }, [aparencia]);
  const recarregarPontos = useCallback(async () => {
    const r = await configService.pontosRetirada(true);
    setPontos(r.pickupPoints);
  }, []);
  useEffect(() => {
    recarregarPontos().catch((erro) => toasts.erro(erro, 'Erro ao carregar pontos de retirada'));
  }, [recarregarPontos]);

  if (!form) return <p className="cg-descricao">Carregando personalização...</p>;
  type ChaveTexto = {
    [K in keyof Aparencia]: Aparencia[K] extends string ? K : never;
  }[keyof Aparencia];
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
          <Botao
            type="button"
            variante="claro"
            className="ml-auto"
            onClick={() => {
              setForm({ ...form, ...TEMA_PADRAO });
              toasts.sucesso('Tema padrão CardGraf restaurado na prévia. Salve para aplicar.');
            }}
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
          {corCampo('Cor do rodapé', 'corRodape')}
          {corCampo('Cor de fundo', 'corFundo')}
          {corCampo('Cor principal (botões/destaques)', 'corPrimaria')}
          {corCampo('Cor secundária (destaque do resumo)', 'corSecundaria')}
        </div>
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

        <h4 className="cg-titulo">Logomarca no letreiro do topo</h4>
        <div className="flex flex-wrap items-center gap-3">
          <img
            src={form.logoUrl || logoCardGraf}
            alt="Logomarca CardGraf SG"
            className="h-16 w-16 rounded-2xl object-cover"
          />
          <div className="min-w-0 flex-1 basis-56">
            <Campo rotulo="URL da logomarca (vazio = logo CardGraf padrão)">
              <input className={classeInput} placeholder="https://..." {...campo('logoUrl')} />
            </Campo>
          </div>
        </div>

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
            <div className="cg-rodape rounded-2xl px-4 py-3 text-sm">
              Rodapé • WhatsApp: (81) 99658-7414 • Instagram: @cardgrafsg
            </div>
          </div>
        </div>
        <Botao type="submit" className="w-full py-3">
          Salvar personalização
        </Botao>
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
            <Botao type="submit">Cadastrar ponto de retirada</Botao>
          </div>
        </form>
      </section>
    </div>
  );
}
