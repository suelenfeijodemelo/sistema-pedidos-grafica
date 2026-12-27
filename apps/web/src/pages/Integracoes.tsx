import { useCallback, useEffect, useState } from 'react';
import { Botao, Campo, ModalConfirmacao, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { integracoesService } from '../services/cardgrafService';
import type {
  ChaveApiIntegracao,
  EntregaWebhook,
  EscopoApi,
  EventoWebhook,
  WebhookIntegracao,
} from '../types';
import { dataHoraBR } from '../utils/format';

/**
 * Tela Integrações (Fase 4, Rodada 4C), só administradora:
 * webhooks de saída assinados (segredo aparece uma única vez),
 * entregas/falhas com reenvio e chaves de API somente leitura
 * (chave completa aparece uma única vez; revogar corta na hora).
 */
const EVENTOS: [EventoWebhook, string][] = [
  ['order.created', 'Pedido criado'],
  ['order.status_changed', 'Status do pedido mudou'],
  ['order.payment_confirmed', 'Pagamento confirmado'],
  ['order.ready', 'Pedido pronto'],
  ['order.delivered', 'Pedido entregue/retirado'],
  ['order.abandoned', 'Pedido abandonado'],
];
const ESCOPOS: [EscopoApi, string][] = [
  ['produtos.ler', 'Ler produtos'],
  ['pedidos.ler', 'Ler pedidos (resumo mínimo)'],
  ['clientes.ler', 'Ler clientes (nome e WhatsApp)'],
];
const rotuloEvento = (evento: string) =>
  EVENTOS.find(([chave]) => chave === evento)?.[1] ?? evento;
const rotuloStatusEntrega = (status: string) =>
  ({ pendente: 'Pendente', enviando: 'Enviando', enviado: 'Enviado', falhou: 'Falhou' })[
    status
  ] ?? status;

function Seletor<T extends string>(props: {
  titulo: string;
  opcoes: [T, string][];
  selecionados: T[];
  aoMudar: (valores: T[]) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 font-bold">{props.titulo}</legend>
      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {props.opcoes.map(([valor, rotulo]) => (
          <label key={valor} className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0"
              checked={props.selecionados.includes(valor)}
              onChange={(e) =>
                props.aoMudar(
                  e.target.checked
                    ? [...props.selecionados, valor]
                    : props.selecionados.filter((v) => v !== valor),
                )
              }
            />
            <span>{rotulo}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function AbaIntegracoes() {
  const { erro: mostrarErro, sucesso: mostrarSucesso } = useToasts();
  const [webhooks, setWebhooks] = useState<WebhookIntegracao[]>([]);
  const [entregas, setEntregas] = useState<EntregaWebhook[]>([]);
  const [chaves, setChaves] = useState<ChaveApiIntegracao[]>([]);
  const [nomeWebhook, setNomeWebhook] = useState('');
  const [urlWebhook, setUrlWebhook] = useState('');
  const [eventos, setEventos] = useState<EventoWebhook[]>(['order.created']);
  const [nomeChave, setNomeChave] = useState('');
  const [escopos, setEscopos] = useState<EscopoApi[]>(['produtos.ler']);
  const [segredoNovo, setSegredoNovo] = useState<{ titulo: string; valor: string } | null>(null);
  const [confirmar, setConfirmar] = useState<{
    titulo: string;
    texto: string;
    acao: () => Promise<void>;
  } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const resposta = await integracoesService.listar();
    setWebhooks(resposta.webhooks);
    setEntregas(resposta.deliveries);
    setChaves(resposta.apiKeys);
  }, []);
  useEffect(() => {
    carregar().catch(mostrarErro);
  }, [carregar, mostrarErro]);

  const executar = async (acao: () => Promise<void>, sucesso?: string) => {
    setOcupado(true);
    try {
      await acao();
      if (sucesso) mostrarSucesso(sucesso);
      await carregar();
    } catch (erro) {
      mostrarErro(erro);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="space-y-4" aria-label="Integrações: webhooks e chaves de API">
      <div className="cg-card rounded-2xl border cg-borda p-4">
        <h2 className="text-xl font-bold">Integrações</h2>
        <p className="cg-descricao">
          Webhooks avisam outro sistema quando o pedido muda, com assinatura para conferir a
          origem. Chaves de API só leem produtos, pedidos ou clientes, conforme o escopo, com
          limite de 60 chamadas por minuto por chave.
        </p>
        <p className="mt-2 rounded-xl border cg-borda p-3" role="note">
          <strong>Segredo e chave aparecem uma única vez</strong>, na criação. Guarde em local
          seguro: o sistema não mostra de novo. Se vazar, revogue a chave ou exclua/recreie o
          webhook. O payload do webhook é mínimo: sem documento, endereço, contato ou assinatura.
        </p>
        {segredoNovo && (
          <div className="mt-3 rounded-xl border cg-borda p-3" role="alert">
            <p className="font-bold">{segredoNovo.titulo} — copie agora, não aparece de novo:</p>
            <code className="mt-1 block overflow-x-auto rounded-lg bg-black/10 p-2 break-all">
              {segredoNovo.valor}
            </code>
            <Botao
              className="mt-2"
              variante="claro"
              onClick={() => {
                void navigator.clipboard?.writeText(segredoNovo.valor);
                mostrarSucesso('Copiado.');
              }}
            >
              Copiar
            </Botao>{' '}
            <Botao className="mt-2" variante="claro" onClick={() => setSegredoNovo(null)}>
              Já guardei, esconder
            </Botao>
          </div>
        )}
      </div>

      <div className="cg-card space-y-4 rounded-2xl border cg-borda p-4">
        <h3 className="text-lg font-bold">Novo webhook</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Campo rotulo="Nome">
            <input
              className={classeInput}
              value={nomeWebhook}
              onChange={(e) => setNomeWebhook(e.target.value)}
              placeholder="Ex.: Planilha de produção"
            />
          </Campo>
          <Campo rotulo="Endereço HTTPS público">
            <input
              className={classeInput}
              value={urlWebhook}
              onChange={(e) => setUrlWebhook(e.target.value)}
              placeholder="https://exemplo.com/cardgraf"
              inputMode="url"
            />
          </Campo>
        </div>
        <Seletor titulo="Eventos" opcoes={EVENTOS} selecionados={eventos} aoMudar={setEventos} />
        <Botao
          disabled={ocupado || !nomeWebhook.trim() || !urlWebhook.trim() || !eventos.length}
          onClick={() =>
            void executar(async () => {
              const resposta = await integracoesService.criarWebhook({
                name: nomeWebhook.trim(),
                url: urlWebhook.trim(),
                events: eventos,
              });
              setSegredoNovo({ titulo: 'Segredo do webhook', valor: resposta.secret });
              setNomeWebhook('');
              setUrlWebhook('');
            }, 'Webhook criado.')
          }
        >
          Criar webhook
        </Botao>

        <h3 className="text-lg font-bold">Webhooks cadastrados</h3>
        {!webhooks.length && <p className="cg-descricao">Nenhum webhook cadastrado.</p>}
        <ul className="space-y-2">
          {webhooks.map((webhook) => (
            <li key={webhook.id} className="rounded-xl border cg-borda p-3">
              <p className="font-bold">
                {webhook.name} {webhook.active ? '' : '(desativado)'}
              </p>
              <p className="break-all">{webhook.url}</p>
              <p className="cg-descricao">{webhook.events.map(rotuloEvento).join(' · ')}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Botao
                  variante="claro"
                  disabled={ocupado}
                  onClick={() =>
                    void executar(
                      async () => {
                        await integracoesService.atualizarWebhook(webhook.id, {
                          active: !webhook.active,
                        });
                      },
                      webhook.active ? 'Webhook desativado.' : 'Webhook ativado.',
                    )
                  }
                >
                  {webhook.active ? 'Desativar' : 'Ativar'}
                </Botao>
                <Botao
                  variante="claro"
                  disabled={ocupado}
                  onClick={() =>
                    setConfirmar({
                      titulo: 'Excluir webhook?',
                      texto: `O webhook “${webhook.name}” para de receber eventos. As entregas já registradas ficam no histórico.`,
                      acao: async () => {
                        await integracoesService.excluirWebhook(webhook.id);
                      },
                    })
                  }
                >
                  Excluir
                </Botao>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="cg-card space-y-3 rounded-2xl border cg-borda p-4">
        <h3 className="text-lg font-bold">Entregas recentes</h3>
        {!entregas.length && <p className="cg-descricao">Nenhuma entrega registrada ainda.</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr>
                <th className="p-2">Evento</th>
                <th className="p-2">Pedido</th>
                <th className="p-2">Estado</th>
                <th className="p-2">Tentativas</th>
                <th className="p-2">Quando</th>
                <th className="p-2">Ação</th>
              </tr>
            </thead>
            <tbody>
              {entregas.map((entrega) => (
                <tr key={entrega.id} className="border-t cg-borda">
                  <td className="p-2">{rotuloEvento(entrega.eventType)}</td>
                  <td className="p-2">{entrega.orderId ?? '—'}</td>
                  <td className="p-2">
                    {rotuloStatusEntrega(entrega.status)}
                    {entrega.responseStatus ? ` (HTTP ${entrega.responseStatus})` : ''}
                    {entrega.lastError ? ` — ${entrega.lastError}` : ''}
                  </td>
                  <td className="p-2">{entrega.attempts}</td>
                  <td className="p-2">{dataHoraBR(entrega.sentAt ?? entrega.createdAt)}</td>
                  <td className="p-2">
                    {entrega.status !== 'enviado' && (
                      <Botao
                        variante="claro"
                        disabled={ocupado}
                        onClick={() =>
                          void executar(async () => {
                            await integracoesService.reenviarEntrega(entrega.id);
                          }, 'Reenvio tentado; confira o estado da entrega.')
                        }
                      >
                        Reenviar
                      </Botao>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="cg-card space-y-4 rounded-2xl border cg-borda p-4">
        <h3 className="text-lg font-bold">Nova chave de API (somente leitura)</h3>
        <Campo rotulo="Nome">
          <input
            className={classeInput}
            value={nomeChave}
            onChange={(e) => setNomeChave(e.target.value)}
            placeholder="Ex.: Relatório externo"
          />
        </Campo>
        <Seletor titulo="Escopos" opcoes={ESCOPOS} selecionados={escopos} aoMudar={setEscopos} />
        <Botao
          disabled={ocupado || !nomeChave.trim() || !escopos.length}
          onClick={() =>
            void executar(async () => {
              const resposta = await integracoesService.criarChave({
                name: nomeChave.trim(),
                scopes: escopos,
              });
              setSegredoNovo({ titulo: 'Chave de API', valor: resposta.key });
              setNomeChave('');
            }, 'Chave criada.')
          }
        >
          Criar chave
        </Botao>
        <p className="cg-descricao">
          Uso: cabeçalho <code>X-Api-Key</code> nos GETs{' '}
          <code>/api/integrations/data/products</code>, <code>/orders</code> e{' '}
          <code>/customers</code>, conforme o escopo. Nenhuma escrita é aceita com chave.
        </p>
        <h3 className="text-lg font-bold">Chaves cadastradas</h3>
        {!chaves.length && <p className="cg-descricao">Nenhuma chave cadastrada.</p>}
        <ul className="space-y-2">
          {chaves.map((chave) => (
            <li key={chave.id} className="rounded-xl border cg-borda p-3">
              <p className="font-bold">
                {chave.name} {chave.revokedAt ? '(revogada)' : ''}
              </p>
              <p>
                Prefixo <code>{chave.prefix}</code> ·{' '}
                {chave.scopes
                  .map((escopo) => ESCOPOS.find(([c]) => c === escopo)?.[1] ?? escopo)
                  .join(' · ')}
              </p>
              <p className="cg-descricao">
                Criada em {dataHoraBR(chave.createdAt)}
                {chave.lastUsedAt ? ` · último uso ${dataHoraBR(chave.lastUsedAt)}` : ' · nunca usada'}
              </p>
              {!chave.revokedAt && (
                <Botao
                  className="mt-2"
                  variante="claro"
                  disabled={ocupado}
                  onClick={() =>
                    setConfirmar({
                      titulo: 'Revogar chave?',
                      texto: `A chave “${chave.name}” para de funcionar na hora. Quem usa precisa de uma chave nova.`,
                      acao: async () => {
                        await integracoesService.revogarChave(chave.id);
                      },
                    })
                  }
                >
                  Revogar
                </Botao>
              )}
            </li>
          ))}
        </ul>
      </div>

      {confirmar && (
        <ModalConfirmacao
          titulo={confirmar.titulo}
          rotuloConfirmar="Confirmar"
          processando={ocupado}
          aoCancelar={() => setConfirmar(null)}
          aoConfirmar={() => {
            const acao = confirmar.acao;
            setConfirmar(null);
            void executar(acao, 'Feito.');
          }}
        >
          <p>{confirmar.texto}</p>
        </ModalConfirmacao>
      )}
    </section>
  );
}
