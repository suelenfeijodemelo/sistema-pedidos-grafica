/**
 * Estudo (Rodada 6B): webhook é aviso, não cópia do pedido — payload
 * mínimo assinado (HMAC) para o outro sistema (ex.: n8n) confirmar a
 * origem sem receber dado do cliente. Falha de entrega nunca trava o
 * pedido: fila com tentativas, registro e reenvio manual. URL só
 * HTTPS pública (proteção SSRF) e segredo/chave aparecem uma única
 * vez, guardados cifrados/como hash.
 */
import {
  ESPERA_WEBHOOK_MS,
  LIMITE_CHAVE_API_MINUTO,
  MAX_TENTATIVAS_WEBHOOK,
  assinarWebhook,
  cifrarSegredoWebhook,
  decifrarSegredoWebhook,
  ehEscopoApi,
  ehEventoWebhook,
  montarPayloadWebhook,
  pedidoMinimo,
  segredoAleatorio,
  sha256Base64Url,
  validarUrlWebhook,
  type EscopoApi,
  type EventoWebhook,
  type PedidoIntegracao,
} from '../domain/integracoes';
import { temPermissao } from '../domain/permissions';
import { AppError, forbidden, notFound } from '../http/errors';
import type {
  AtualizarWebhookDto,
  CriarChaveApiDto,
  CriarWebhookDto,
} from '../dto/integracoes.dto';
import type {
  ChaveApiRegistro,
  IntegracoesRepository,
  WebhookEndpointRegistro,
  WebhookEntregaRegistro,
} from '../repositories/integracoes.repository';
import type { TokenPayload } from '../security/auth';
import type { LicenseService } from './license.service';

const agora = () => new Date().toISOString();
type FetchWebhook = (url: string, init: RequestInit) => Promise<Response>;

function listaJson<T extends string>(bruto: string, valido: (v: string) => v is T): T[] {
  try {
    const lista = JSON.parse(bruto) as unknown;
    return Array.isArray(lista) ? lista.filter((v): v is T => typeof v === 'string' && valido(v)) : [];
  } catch {
    return [];
  }
}
const endpointDto = (e: WebhookEndpointRegistro) => ({
  id: e.id,
  name: e.name,
  url: e.url,
  events: listaJson(e.eventsJson, ehEventoWebhook),
  active: e.active === 1,
  createdByName: e.createdByName,
  createdAt: e.createdAt,
  updatedAt: e.updatedAt,
  // secretCiphertext NUNCA sai: segredo só aparece na criação.
});
const entregaDto = (e: WebhookEntregaRegistro) => ({
  id: e.id,
  endpointId: e.endpointId,
  orderId: e.orderId,
  eventType: e.eventType,
  eventId: e.eventId,
  status: e.status,
  attempts: e.attempts,
  responseStatus: e.responseStatus,
  lastError: e.lastError,
  nextAttemptAt: e.nextAttemptAt,
  createdAt: e.createdAt,
  updatedAt: e.updatedAt,
  sentAt: e.sentAt,
});
const chaveDto = (c: ChaveApiRegistro) => ({
  id: c.id,
  name: c.name,
  prefix: c.prefix,
  scopes: listaJson(c.scopesJson, ehEscopoApi),
  lastUsedAt: c.lastUsedAt,
  revokedAt: c.revokedAt,
  createdByName: c.createdByName,
  createdAt: c.createdAt,
  // keyHash NUNCA sai: chave completa só aparece na criação.
});

/**
 * Webhooks de saída + chaves de API somente leitura (4C).
 *
 * Evento de pedido só ENFILEIRA (dedupe por endpoint+evento) e agenda
 * o processamento para depois da resposta quando há waitUntil; falha
 * de webhook nunca derruba criar/atualizar pedido. Entrega assina o
 * corpo com HMAC, não segue redirect, tem timeout curto e lê no
 * máximo 4 KB da resposta. Retry com espera crescente até 5
 * tentativas, processado oportunisticamente e pelo Cron de 30 min.
 */
export class IntegracoesService {
  constructor(
    private repo: IntegracoesRepository,
    private segredoServidor: string,
    private agendarPosResposta?: (tarefa: Promise<void>) => void,
    /** Injetável só p/ teste local/mock; produção usa o fetch global. */
    private fetchWebhook: FetchWebhook = (url, init) => fetch(url, init),
    /** Só testes locais: enfileira sem chamar endereço externo real. */
    private desativado = false,
    private licenca?: LicenseService,
  ) {}

  exigirAdmin(usuario: TokenPayload) {
    // Sensível: temPermissao já exige role=admin p/ esta chave.
    if (!temPermissao(usuario, 'integracoes.gerenciar')) throw forbidden();
  }

  async listar(usuario: TokenPayload) {
    this.exigirAdmin(usuario);
    const [endpoints, entregas, chaves] = await Promise.all([
      this.repo.listarEndpoints(),
      this.repo.listarEntregas(50),
      this.repo.listarChaves(),
    ]);
    return {
      webhooks: endpoints.map(endpointDto),
      deliveries: entregas.map(entregaDto),
      apiKeys: chaves.map(chaveDto),
    };
  }

  async criarWebhook(usuario: TokenPayload, dto: CriarWebhookDto) {
    this.exigirAdmin(usuario);
    await this.licenca?.exigirRecursoNovo('integracoes', 'Criar webhook');
    let url: string;
    try {
      url = validarUrlWebhook(dto.url).url;
    } catch (erro) {
      throw new AppError(
        'WEBHOOK_URL_INVALIDA',
        erro instanceof Error ? erro.message : undefined,
      );
    }
    const segredo = segredoAleatorio('whsec_');
    const carimbo = agora();
    const endpoint = await this.repo.criarEndpoint({
      name: dto.name,
      url,
      eventsJson: JSON.stringify([...new Set(dto.events)]),
      secretCiphertext: await cifrarSegredoWebhook(segredo, this.segredoServidor),
      active: 1,
      createdById: usuario.sub,
      createdByName: usuario.name,
      createdAt: carimbo,
      updatedAt: carimbo,
    });
    // Única vez que o segredo sai da API: guarde no sistema receptor.
    return { webhook: endpointDto(endpoint), secret: segredo };
  }

  async atualizarWebhook(usuario: TokenPayload, id: number, dto: AtualizarWebhookDto) {
    this.exigirAdmin(usuario);
    const atual = await this.repo.buscarEndpoint(id);
    if (!atual) throw notFound('Webhook');
    let url = atual.url;
    if (dto.url !== undefined) {
      try {
        url = validarUrlWebhook(dto.url).url;
      } catch (erro) {
        throw new AppError(
          'WEBHOOK_URL_INVALIDA',
          erro instanceof Error ? erro.message : undefined,
        );
      }
    }
    await this.repo.atualizarEndpoint(id, {
      name: dto.name ?? atual.name,
      url,
      eventsJson: dto.events ? JSON.stringify([...new Set(dto.events)]) : atual.eventsJson,
      active: dto.active === undefined ? atual.active : dto.active ? 1 : 0,
      updatedAt: agora(),
    });
    return { webhook: endpointDto((await this.repo.buscarEndpoint(id))!) };
  }

  async excluirWebhook(usuario: TokenPayload, id: number) {
    this.exigirAdmin(usuario);
    if (!(await this.repo.buscarEndpoint(id))) throw notFound('Webhook');
    await this.repo.excluirEndpoint(id);
    return { ok: true };
  }

  /** Reenvio manual: nova tentativa da mesma entrega, sem duplicar. */
  async reenviarEntrega(usuario: TokenPayload, id: number) {
    this.exigirAdmin(usuario);
    const entrega = await this.repo.buscarEntrega(id);
    if (!entrega) throw notFound('Entrega de webhook');
    if (entrega.status === 'enviado') return { delivery: entregaDto(entrega) };
    await this.repo.atualizarEntrega(id, {
      status: 'pendente',
      attempts: 0,
      nextAttemptAt: agora(),
      updatedAt: agora(),
    });
    await this.processarPendentes(10);
    return { delivery: entregaDto((await this.repo.buscarEntrega(id))!) };
  }

  async criarChave(usuario: TokenPayload, dto: CriarChaveApiDto) {
    this.exigirAdmin(usuario);
    await this.licenca?.exigirRecursoNovo('integracoes', 'Criar chave de API');
    const prefixo = segredoAleatorio('gk_', 6);
    const chaveCompleta = `${prefixo}.${segredoAleatorio('', 32)}`;
    const carimbo = agora();
    const chave = await this.repo.criarChave({
      name: dto.name,
      prefix: prefixo,
      keyHash: await sha256Base64Url(chaveCompleta),
      scopesJson: JSON.stringify([...new Set(dto.scopes)]),
      rateWindowStartedAt: null,
      rateWindowCount: 0,
      lastUsedAt: null,
      revokedAt: null,
      createdById: usuario.sub,
      createdByName: usuario.name,
      createdAt: carimbo,
      updatedAt: carimbo,
    });
    // Única vez que a chave completa sai da API.
    return { apiKey: chaveDto(chave), key: chaveCompleta };
  }

  async revogarChave(usuario: TokenPayload, id: number) {
    this.exigirAdmin(usuario);
    const chave = (await this.repo.listarChaves()).find((c) => c.id === id);
    if (!chave) throw notFound('Chave de API');
    if (!chave.revokedAt) {
      await this.repo.atualizarChave(id, { revokedAt: agora(), updatedAt: agora() });
    }
    return { ok: true };
  }

  /**
   * Autentica X-Api-Key p/ leitura: prefixo localiza, hash confere em
   * tempo constante, revogada não entra, escopo é conferido e o
   * limite de 60/min por chave é persistente. Sem escrita: só os
   * três GETs de integração chamam isto.
   */
  async autenticarChave(bruta: string | undefined, escopo: EscopoApi) {
    const chaveTexto = (bruta ?? '').trim();
    const prefixo = chaveTexto.split('.')[0] ?? '';
    if ((!prefixo.startsWith('gk_') && !prefixo.startsWith('cgk_')) || !chaveTexto.includes('.')) {
      throw new AppError('CHAVE_API_INVALIDA');
    }
    const chave = await this.repo.buscarChavePorPrefixo(prefixo);
    const hash = await sha256Base64Url(chaveTexto);
    const esperado = chave?.keyHash ?? '';
    let diferenca = hash.length ^ esperado.length;
    for (let i = 0; i < Math.max(hash.length, esperado.length); i++) {
      diferenca |= (hash.charCodeAt(i) || 0) ^ (esperado.charCodeAt(i) || 0);
    }
    if (!chave || chave.revokedAt || diferenca !== 0) throw new AppError('CHAVE_API_INVALIDA');
    if (!listaJson(chave.scopesJson, ehEscopoApi).includes(escopo)) {
      throw new AppError('CHAVE_API_SEM_ESCOPO');
    }
    if (!(await this.repo.consumirLimiteChave(chave.id, agora(), LIMITE_CHAVE_API_MINUTO))) {
      throw new AppError('MUITAS_REQUISICOES', undefined, undefined, 30);
    }
    return chave;
  }

  async lerProdutos(chaveBruta: string | undefined) {
    await this.autenticarChave(chaveBruta, 'produtos.ler');
    const produtos = await this.repo.produtosLeitura();
    return {
      products: produtos.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        description: p.description,
        priceCents: p.priceCents,
        pricingMode: p.pricingMode,
        pricePerM2Cents: p.pricePerM2Cents,
        artFeeCents: p.artFeeCents,
        productionDays: p.productionDays,
        active: p.active === 1,
        createdAt: p.createdAt,
      })),
    };
  }
  async lerPedidos(chaveBruta: string | undefined) {
    await this.autenticarChave(chaveBruta, 'pedidos.ler');
    const pedidos = await this.repo.pedidosLeitura(100);
    return {
      orders: pedidos.map((p) =>
        pedidoMinimo({
          id: Number(p.id),
          code: String(p.code ?? ''),
          clientName: String(p.clientName ?? ''),
          productionStatus: (p.productionStatus as string) ?? '',
          paymentStatus: (p.paymentStatus as string) ?? '',
          customStatusId: (p.customStatusId as number | null) ?? null,
          totalCents: Number(p.totalCents ?? 0),
          deliveryType: String(p.deliveryType ?? ''),
          dueDate: (p.dueDate as string | null) ?? null,
          createdAt: String(p.createdAt ?? ''),
          updatedAt: String(p.updatedAt ?? ''),
        }),
      ),
    };
  }
  async lerClientes(chaveBruta: string | undefined) {
    await this.autenticarChave(chaveBruta, 'clientes.ler');
    const clientes = await this.repo.clientesLeitura(100);
    return {
      customers: clientes.map((c) => ({
        id: c.id,
        name: c.name,
        whatsapp: c.whatsapp,
        archived: Boolean(c.archivedAt),
        createdAt: c.createdAt,
      })),
    };
  }

  /**
   * Enfileira o evento p/ cada endpoint ativo assinante. Nunca lança:
   * webhook é integração, não pode derrubar o pedido. Dedupe por
   * endpoint+chave do evento impede duplicar em retry da operação.
   */
  async emitir(
    evento: EventoWebhook,
    pedido: PedidoIntegracao,
    dedupeEvento: string,
    extras: Record<string, unknown> = {},
  ): Promise<void> {
    const tarefa = async () => {
      try {
        const endpoints = (await this.repo.endpointsAtivos()).filter((e) =>
          listaJson(e.eventsJson, ehEventoWebhook).includes(evento),
        );
        if (!endpoints.length) return;
        const eventId = `evt_${segredoAleatorio('', 18)}`;
        const payload = JSON.stringify(montarPayloadWebhook(evento, eventId, pedido, extras));
        const carimbo = agora();
        for (const endpoint of endpoints) {
          await this.repo.reservarEntrega({
            endpointId: endpoint.id,
            orderId: pedido.id,
            eventType: evento,
            eventId,
            dedupeKey: `webhook:${endpoint.id}:${dedupeEvento}`,
            payloadJson: payload,
            status: 'pendente',
            attempts: 0,
            responseStatus: null,
            lastError: null,
            nextAttemptAt: carimbo,
            createdAt: carimbo,
            updatedAt: carimbo,
            sentAt: null,
          });
        }
        await this.processarPendentes(10);
      } catch (erro) {
        console.error('Falha ao enfileirar webhook', evento, pedido.code, erro);
      }
    };
    const promessa = tarefa();
    if (this.agendarPosResposta) {
      try {
        this.agendarPosResposta(promessa);
        return;
      } catch {
        // cai para o await abaixo
      }
    }
    await promessa;
  }

  /** Processa entregas vencidas (oportunista + Cron de 30 min). */
  async processarPendentes(limite = 10): Promise<{ enviadas: number; falhas: number }> {
    if (this.desativado) return { enviadas: 0, falhas: 0 };
    const entregas = await this.repo.reivindicarEntregas(agora(), limite);
    let enviadas = 0;
    let falhas = 0;
    for (const entrega of entregas) {
      const ok = await this.entregar(entrega);
      if (ok) enviadas += 1;
      else falhas += 1;
    }
    return { enviadas, falhas };
  }

  private async entregar(entrega: WebhookEntregaRegistro): Promise<boolean> {
    const tentativas = entrega.attempts + 1;
    const falhar = async (erro: string, responseStatus: number | null = null) => {
      const esgotou = tentativas >= MAX_TENTATIVAS_WEBHOOK;
      await this.repo.atualizarEntrega(entrega.id, {
        status: esgotou ? 'falhou' : 'pendente',
        attempts: tentativas,
        responseStatus,
        lastError: erro.slice(0, 300),
        nextAttemptAt: esgotou
          ? null
          : new Date(
              Date.now() + (ESPERA_WEBHOOK_MS[tentativas - 1] ?? 2 * 3_600_000),
            ).toISOString(),
        updatedAt: agora(),
      });
      return false;
    };
    try {
      const endpoint = await this.repo.buscarEndpoint(entrega.endpointId);
      if (!endpoint || endpoint.active !== 1) return falhar('ENDPOINT_INATIVO_OU_EXCLUIDO');
      // Revalida na hora de enviar: cadastro antigo/editado não vira SSRF.
      const { url } = validarUrlWebhook(endpoint.url);
      const segredo = await decifrarSegredoWebhook(endpoint.secretCiphertext, this.segredoServidor);
      const timestamp = Math.floor(Date.now() / 1000);
      const controlador = new AbortController();
      const temporizador = setTimeout(() => controlador.abort(), 5_000);
      let resposta: Response;
      try {
        resposta = await this.fetchWebhook(url, {
          method: 'POST',
          redirect: 'manual',
          signal: controlador.signal,
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'Grafica-Pedidos-Webhook/1.0',
            'X-Grafica-Event': entrega.eventType,
            'X-Grafica-Delivery': String(entrega.id),
            'X-Grafica-Signature': await assinarWebhook(segredo, timestamp, entrega.payloadJson),
          },
          body: entrega.payloadJson,
        });
      } finally {
        clearTimeout(temporizador);
      }
      // Lê no máximo 4 KB e descarta: resposta gigante não segura o Worker.
      try {
        const leitor = resposta.body?.getReader();
        if (leitor) {
          let lidos = 0;
          for (;;) {
            const { done, value } = await leitor.read();
            if (done) break;
            lidos += value?.byteLength ?? 0;
            if (lidos > 4096) {
              await leitor.cancel();
              break;
            }
          }
        }
      } catch {
        // Corpo ilegível não muda o status HTTP da entrega.
      }
      if (resposta.status >= 300 && resposta.status < 400) {
        return falhar('REDIRECT_NAO_SEGUIDO', resposta.status);
      }
      if (!resposta.ok) return falhar(`HTTP_${resposta.status}`, resposta.status);
      await this.repo.atualizarEntrega(entrega.id, {
        status: 'enviado',
        attempts: tentativas,
        responseStatus: resposta.status,
        lastError: null,
        nextAttemptAt: null,
        sentAt: agora(),
        updatedAt: agora(),
      });
      return true;
    } catch (erro) {
      const mensagem =
        erro instanceof Error && erro.name === 'AbortError'
          ? 'TIMEOUT_5S'
          : erro instanceof Error
            ? erro.message
            : 'ERRO_DESCONHECIDO';
      return falhar(mensagem);
    }
  }
}
