import { useCallback, useEffect, useState } from 'react';
import { BannerTopo } from '../components/BannerTopo';
import { Botao, Campo, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { configService } from '../services/cardgrafService';
import type { Aparencia, PontoRetirada } from '../types';
import logoCardGraf from '../assets/logo-cardgraf.svg';

/**
 * Personalizar (só administradora): cores do dashboard, aviso, banner do
 * topo com animações pré-definidas, área de logomarca no letreiro e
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
  const [form, setForm] = useState<Aparencia | null>(aparencia);
  const [pontos, setPontos] = useState<PontoRetirada[]>([]);
  const [novoPonto, setNovoPonto] = useState({ name: '', address: '', notes: '' });

  useEffect(() => setForm(aparencia), [aparencia]);
  const recarregarPontos = useCallback(async () => {
    const r = await configService.pontosRetirada(true);
    setPontos(r.pickupPoints);
  }, []);
  useEffect(() => {
    recarregarPontos().catch((erro) => toasts.erro(erro, 'Erro ao carregar pontos de retirada'));
  }, [recarregarPontos]);

  if (!form) return <p className="text-neutral-500">Carregando personalização...</p>;
  const campo = (chave: keyof Aparencia) => ({
    value: form[chave],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm({ ...form, [chave]: e.target.value }),
  });

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    try {
      const r = await configService.salvarAparencia(form);
      aoSalvarAparencia(r.appearance);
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

  const corCampo = (rotulo: string, chave: keyof Aparencia) => (
    <Campo rotulo={rotulo}>
      <span className="flex items-center gap-2">
        <input
          type="color"
          className="h-11 w-16 cursor-pointer rounded-xl border border-neutral-300 bg-white p-1"
          {...campo(chave)}
        />
        <input className={classeInput} {...campo(chave)} />
      </span>
    </Campo>
  );

  return (
    <div className="space-y-4">
      <form onSubmit={salvar} className="space-y-4 rounded-3xl bg-white p-5 shadow">
        <h3 className="text-lg font-black">Personalizar dashboard</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {corCampo('Cor principal (botões/destaques)', 'corPrimaria')}
          {corCampo('Cor secundária', 'corSecundaria')}
          {corCampo('Cor do letreiro do topo', 'corTopo')}
          {corCampo('Cor de fundo', 'corFundo')}
        </div>
        <Campo rotulo="Aviso para todos (aparece no topo; vazio = sem aviso)">
          <input
            className={classeInput}
            placeholder="Ex.: Promoção de sacolas kraft esta semana!"
            {...campo('aviso')}
          />
        </Campo>

        <h4 className="font-black">Banner do topo</h4>
        <div className="grid gap-3 sm:grid-cols-2">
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

        <h4 className="font-black">Logomarca no letreiro do topo</h4>
        <div className="flex flex-wrap items-center gap-3">
          <img
            src={form.logoUrl || logoCardGraf}
            alt="Logomarca CardGraf SG"
            className="h-16 w-16 rounded-2xl object-cover"
          />
          <div className="min-w-56 flex-1">
            <Campo rotulo="URL da logomarca (vazio = logo CardGraf padrão)">
              <input className={classeInput} placeholder="https://..." {...campo('logoUrl')} />
            </Campo>
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-bold text-neutral-500">Prévia do aviso/banner:</p>
          <BannerTopo aparencia={form} />
        </div>
        <Botao type="submit" className="w-full py-3">
          Salvar personalização
        </Botao>
      </form>

      <section className="space-y-3 rounded-3xl bg-white p-5 shadow">
        <h3 className="text-lg font-black">Pontos de retirada</h3>
        <p className="text-sm text-neutral-600">
          O cliente vê estes pontos ao escolher “Retirada” no pedido.
        </p>
        {pontos.map((ponto) => (
          <div
            key={ponto.id}
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-neutral-200 p-3"
          >
            <div className="min-w-0 flex-1">
              <p className="font-bold">
                {ponto.name}{' '}
                {!ponto.active && <span className="text-xs text-red-600">(inativo)</span>}
              </p>
              <p className="text-sm text-neutral-600">{ponto.address}</p>
              {ponto.notes && <p className="text-xs text-neutral-500">{ponto.notes}</p>}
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
        {pontos.length === 0 && (
          <p className="text-sm text-neutral-500">Nenhum ponto cadastrado ainda.</p>
        )}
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
