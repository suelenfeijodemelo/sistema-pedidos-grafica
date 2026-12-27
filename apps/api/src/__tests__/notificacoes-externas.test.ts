import { describe, expect, it, vi } from 'vitest';
import {
  gerarPdfOrcamento,
  mensagemPedidoRegistrado,
  mensagemStatusAlterado,
  type PedidoExterno,
} from '../domain/notificacoes-externas';
import { EmailService } from '../services/email.service';
import { WhatsappCodigoService } from '../services/whatsapp-codigo.service';
import { NotificacoesExternasService } from '../services/notificacoes-externas.service';
import type {
  ExternalNotificationsRepository,
  NotificacaoExternaRegistro,
  NovaNotificacaoExterna,
} from '../repositories/external-notifications.repository';
import type { ConfigRepository } from '../repositories/config.repository';
import type { UsersRepository, UsuarioRegistro } from '../repositories/users.repository';

/**
 * Notificações externas (manual §31): pedido registrado com PDF por
 * e-mail, status por e-mail/WhatsApp, anti-duplicação, canal inativo
 * sem fingir envio e falha sem derrubar o pedido.
 */

function pedido(extra: Partial<PedidoExterno> = {}): PedidoExterno {
  return {
    id: 7,
    code: 'CG-0007',
    clientUserId: 9,
    clientName: 'Maria Silva',
    whatsapp: '5581999998888',
    status: 'pago_50',
    productionStatus: 'orcamento_enviado',
    paymentStatus: 'pago_50',
    productionStatusLabel: 'Orçamento enviado',
    paymentStatusLabel: 'Pago 50%',
    customStatusId: null,
    artOption: 'enviar',
    subtotalCents: 17100,
    discountCents: 0,
    artFeeCents: 0,
    totalCents: 17100,
    entry1AmountCents: 8550,
    entry1Method: 'Pix',
    entry2AmountCents: 0,
    entry2Method: 'Pix',
    remainingCents: 8550,
    deliveryType: 'retirada',
    pickupPointName: 'Balcão Recife',
    address: '',
    dueDate: null,
    flow: {
      steps: [
        { status: 'aguardando_pagamento', label: 'Aguardando pagamento' },
        { status: 'pago_50', label: 'Pago 50%' },
        { status: 'pagamento_confirmado', label: 'Pagamento confirmado' },
      ],
      currentStep: 1,
    },
    items: [
      {
        productName: 'Cartão de visita',
        variationLabel: '',
        size: '9x5',
        colors: 4,
        quantity: 100,
        unitPriceCents: 171,
        totalCents: 17100,
        widthMeters: null,
        heightMeters: null,
        areaM2: null,
        pricePerM2Cents: null,
        cutExtraPerM2Cents: null,
        cutOption: '',
      },
    ],
    identidade: {
      businessName: 'CardGraf SG',
      shortName: 'CardGraf SG',
      whatsapp: '5581996587414',
      instagram: '@cardgrafsg',
      city: 'Recife',
      state: 'PE',
      timezone: 'America/Recife',
      orderPrefix: 'CG',
    },
    ...extra,
  };
}

/** Fila falsa com dedupe real (Map por dedupe_key). */
function filaFalsa() {
  const linhas = new Map<string, NotificacaoExternaRegistro>();
  let proximoId = 1;
  const repo: ExternalNotificationsRepository = {
    reservar: vi.fn(async (dados: NovaNotificacaoExterna) => {
      if (linhas.has(dados.dedupeKey)) return null;
      const linha = { ...dados, id: proximoId++ } as NotificacaoExternaRegistro;
      linhas.set(dados.dedupeKey, linha);
      return linha;
    }),
    atualizar: vi.fn(async (id: number, dados: Partial<NovaNotificacaoExterna>) => {
      for (const linha of linhas.values()) if (linha.id === id) Object.assign(linha, dados);
    }),
    buscarPorDedupe: vi.fn(async (chave: string) => linhas.get(chave)),
    reivindicarPendentes: vi.fn(async (agoraISO: string, limite: number) =>
      [...linhas.values()]
        .filter(
          (l) =>
            l.status === 'pendente' && (!l.nextAttemptAt || l.nextAttemptAt <= agoraISO),
        )
        .slice(0, limite)
        .map((l) => {
          l.status = 'enviando';
          return l;
        }),
    ),
    contarEnviadosDesde: vi.fn(async () => 0),
  };
  return { repo, linhas };
}

const contaCliente = {
  id: 9,
  name: 'Maria Silva',
  email: 'maria@exemplo.com',
  emailVerifiedAt: '2026-12-13T00:00:00Z',
  whatsapp: '5581999998888',
  lgpdAcceptedAt: '2026-12-13T00:00:00Z',
} as unknown as UsuarioRegistro;

function montar(opcoes: { emailOk?: boolean; wahaOk?: boolean; aparencia?: string } = {}) {
  const { repo, linhas } = filaFalsa();
  const chamadas: { url: string; corpo: Record<string, unknown> }[] = [];
  const buscar = vi.fn(async (url: string, init: RequestInit) => {
    chamadas.push({ url, corpo: JSON.parse(String(init.body)) as Record<string, unknown> });
    return new Response('{}', { status: 201 });
  });
  const email = new EmailService(
    opcoes.emailOk === false
      ? {}
      : { provider: 'brevo', apiKey: 'chave-teste', from: 'loja@exemplo.com', fromName: 'CardGraf SG' },
    buscar,
  );
  const whatsapp = new WhatsappCodigoService(
    opcoes.wahaOk ? { baseUrl: 'https://waha.exemplo.com', apiKey: 'chave-teste' } : {},
    buscar,
  );
  const config = {
    lerConfig: vi.fn(async () => opcoes.aparencia ?? null),
  } as unknown as ConfigRepository;
  const users = {
    buscarPorId: vi.fn(async () => contaCliente),
  } as unknown as UsersRepository;
  return {
    servico: new NotificacoesExternasService(repo, email, whatsapp, config, users),
    linhas,
    chamadas,
    buscar,
  };
}

describe('PDF do orçamento', () => {
  it('gera PDF válido com os dados do pedido', () => {
    const pdf = gerarPdfOrcamento(pedido());
    const texto = Buffer.from(pdf).toString('latin1');
    expect(texto.startsWith('%PDF-1.4')).toBe(true);
    expect(texto).toContain('CG-0007');
    expect(texto).toContain('Maria Silva');
    expect(texto).toContain('%%EOF');
    expect(pdf.length).toBeGreaterThan(500);
    expect(pdf.length).toBeLessThan(100_000);
  });

  it('mensagens trazem etapa, falta pagar e não exibem número da loja', () => {
    const registro = mensagemPedidoRegistrado(pedido());
    expect(registro.texto).toContain('Falta pagar: R$');
    expect(registro.texto).toContain('85,50');
    expect(registro.texto).not.toContain('99658-7414');
    expect(registro.texto).toContain('Fale conosco no WhatsApp: https://wa.me/');
    const status = mensagemStatusAlterado(pedido({ status: 'pronto', productionStatus: 'pronto' }), 'em_producao');
    expect(status.assunto).toContain('Pronto');
    expect(status.whatsapp).toContain('Falta pagar');
  });
});

describe('NotificacoesExternasService', () => {
  it('pedido registrado: e-mail Brevo com PDF anexo; WhatsApp inativo não finge', async () => {
    const { servico, linhas, chamadas } = montar();
    await servico.notificarPedidoRegistrado(pedido());
    const email = linhas.get('pedido_registrado:7:email');
    const whats = linhas.get('pedido_registrado:7:whatsapp');
    expect(email?.status).toBe('enviado');
    expect(whats?.status).toBe('nao_enviado');
    expect(whats?.lastError).toBe('WHATSAPP_NAO_CONFIGURADO');
    const envio = chamadas.find((c) => c.url.includes('brevo'));
    expect(envio).toBeTruthy();
    const anexo = (envio!.corpo.attachment as { name: string; content: string }[])[0];
    expect(anexo.name).toBe('orcamento-CG-0007.pdf');
    expect(Buffer.from(anexo.content, 'base64').toString('latin1')).toContain('%PDF');
  });

  it('anti-duplicação: mesmo evento duas vezes envia uma só', async () => {
    const { servico, chamadas } = montar();
    await servico.notificarPedidoRegistrado(pedido());
    await servico.notificarPedidoRegistrado(pedido());
    expect(chamadas.filter((c) => c.url.includes('brevo'))).toHaveLength(1);
  });

  it('status alterado avisa e-mail e WhatsApp quando o WAHA está ativo', async () => {
    const { servico, linhas, chamadas } = montar({ wahaOk: true });
    await servico.notificarStatusAlterado(
      pedido({ status: 'em_producao', productionStatus: 'em_producao', productionStatusLabel: 'Em produção' }),
      'arte_aprovada',
      '2026-12-14T00:00:00Z',
    );
    expect(linhas.get('status:7:em_producao:pago_50:2026-12-14T00:00:00Z:email')?.status).toBe('enviado');
    expect(linhas.get('status:7:em_producao:pago_50:2026-12-14T00:00:00Z:whatsapp')?.status).toBe(
      'enviado',
    );
    expect(chamadas.some((c) => c.url.endsWith('/api/sendText'))).toBe(true);
  });

  it('pedido registrado com WAHA ativo manda o PDF como arquivo', async () => {
    const { servico, chamadas } = montar({ wahaOk: true });
    await servico.notificarPedidoRegistrado(pedido());
    const arquivo = chamadas.find((c) => c.url.endsWith('/api/sendFile'));
    expect(arquivo).toBeTruthy();
    expect((arquivo!.corpo.file as { filename: string }).filename).toBe('orcamento-CG-0007.pdf');
  });

  it('desligado no Personalizar registra nao_enviado e não chama provedor', async () => {
    const { servico, linhas, chamadas } = montar({
      aparencia: JSON.stringify({ notificacoesEmailAtivas: false }),
    });
    await servico.notificarPedidoRegistrado(pedido());
    expect(linhas.get('pedido_registrado:7:email')?.lastError).toBe('DESLIGADO_NO_PERSONALIZAR');
    expect(chamadas.filter((c) => c.url.includes('brevo'))).toHaveLength(0);
  });

  it('falha do provedor vira pendente p/ retry, sem lançar erro', async () => {
    const { repo, linhas } = filaFalsa();
    const email = new EmailService(
      { provider: 'brevo', apiKey: 'x', from: 'loja@exemplo.com' },
      async () => new Response('erro', { status: 500 }),
    );
    const users = { buscarPorId: vi.fn(async () => contaCliente) } as unknown as UsersRepository;
    const servico = new NotificacoesExternasService(
      repo,
      email,
      new WhatsappCodigoService({}),
      undefined,
      users,
    );
    await expect(servico.notificarPedidoRegistrado(pedido())).resolves.toBeUndefined();
    const linha = linhas.get('pedido_registrado:7:email');
    expect(linha?.status).toBe('pendente');
    expect(linha?.attempts).toBe(1);
    expect(linha?.lastError).toBe('EMAIL_ENVIO_FALHOU');
    expect(linha?.nextAttemptAt).toBeTruthy();
  });
});
