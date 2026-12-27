import { describe, expect, it, vi } from 'vitest';
import { normalizarRodape, rodapePadrao, AVISO_PRAZO_PRODUCAO } from '../domain/rodape';
import {
  idadeEm,
  maiorDeIdade,
  normalizarEnderecos,
  podeDefinirCampoTravavel,
} from '../domain/perfil';
import {
  FLUXO_COM_CRIACAO_ARTE,
  estadoPrazo,
  etapaFluxo,
  fluxoPedido,
  pagamentoConfirmado,
  statusEfetivo,
} from '@cardgraf/regras/status';
import { rodapeSchema } from '../dto/config.dto';
import { montarDuasEntradas } from '@cardgraf/regras/pagamento';
import { normalizarWhatsappBr, whatsappBrValido } from '../domain/whatsapp';
import { atualizarPedidoSchema, pedidoDto } from '../dto/orders.dto';
import type { PedidoRegistro } from '../repositories/orders.repository';
import type { UsersRepository, UsuarioRegistro } from '../repositories/users.repository';
import type { TokenPayload } from '../security/auth';
import { AuthService } from '../services/auth.service';
import { EmailService } from '../services/email.service';
import { OrdersService } from '../services/orders.service';
import { UsersService } from '../services/users.service';

const admin: TokenPayload = {
  sub: 1,
  name: 'Admin',
  role: 'admin',
  canDelete: true,
  sv: 0,
  exp: 0,
};
const cliente: TokenPayload = {
  ...admin,
  sub: 2,
  name: 'Maria',
  role: 'cliente',
  canDelete: false,
};

function usuarioBase(extra: Partial<UsuarioRegistro> = {}): UsuarioRegistro {
  return {
    id: 2,
    name: 'Maria',
    username: 'maria',
    passwordHash: 'hash',
    role: 'cliente',
    canDelete: 0,
    accessProfileId: null,
    isPrimaryAdmin: 0,
    whatsapp: null,
    document: null,
    address: null,
    birthDate: null,
    maritalStatus: null,
    personType: null,
    lgpdAcceptedAt: null,
    lgpdVersion: null,
    email: 'maria@exemplo.com',
    emailVerifiedAt: '2026-12-13T00:00:00Z',
    emailVerificationCodeHash: null,
    emailVerificationExpiresAt: null,
    emailVerificationAttempts: 0,
    emailCodeLastSentAt: null,
    passwordResetCodeHash: null,
    passwordResetExpiresAt: null,
    passwordResetAttempts: 0,
    passwordResetLastSentAt: null,
    sessionVersion: 0,
    birthDateLockedAt: null,
    maritalStatusLockedAt: null,
    personTypeLockedAt: null,
    emailChangeUsedAt: null,
    pendingEmail: null,
    pendingEmailCodeHash: null,
    pendingEmailExpiresAt: null,
    pendingEmailAttempts: 0,
    pendingEmailLastSentAt: null,
    lastEditedBy: null,
    lastEditedAt: null,
    recoveryOptOutAt: null,
    recoveryOptOutById: null,
    recoveryOptOutByName: null,
    mustChangePassword: 0,
    passwordChangedAt: null,
    createdAt: '2026-12-13T00:00:00Z',
    ...extra,
  };
}

/** Repositório de usuários em memória com endereços/auditoria. */
class UsuariosMemoria implements UsersRepository {
  lista: UsuarioRegistro[] = [usuarioBase()];
  enderecos: Awaited<ReturnType<UsersRepository['enderecosDoUsuario']>> = [];
  auditoria: unknown[] = [];
  private proximoEndereco = 1;
  async buscarPorId(id: number) {
    return this.lista.find((u) => u.id === id);
  }
  async buscarPorUsername(username: string) {
    return this.lista.find((u) => u.username === username);
  }
  async buscarPorEmail(email: string) {
    return this.lista.find((u) => u.email === email);
  }
  async existeAdmin() {
    return true;
  }
  async listar() {
    return [...this.lista];
  }
  async criar(dados: Parameters<UsersRepository['criar']>[0]) {
    const registro = usuarioBase({ ...dados, id: 99 } as Partial<UsuarioRegistro>);
    this.lista.push(registro);
    return registro;
  }
  async atualizar(id: number, dados: Partial<UsuarioRegistro>) {
    const registro = this.lista.find((u) => u.id === id);
    if (registro) Object.assign(registro, dados);
  }
  async excluir(id: number) {
    this.lista = this.lista.filter((u) => u.id !== id);
  }
  async enderecosDosUsuarios(ids: number[]) {
    return this.enderecos.filter((e) => ids.includes(e.userId));
  }
  async enderecosDoUsuario(userId: number) {
    return this.enderecos.filter((e) => e.userId === userId);
  }
  async substituirEnderecos(
    userId: number,
    lista: Parameters<UsersRepository['substituirEnderecos']>[1],
  ) {
    this.enderecos = this.enderecos.filter((e) => e.userId !== userId);
    for (const e of lista) {
      this.enderecos.push({
        id: this.proximoEndereco++,
        userId,
        label: e.label ?? '',
        address: e.address ?? '',
        cep: e.cep ?? '',
        number: e.number ?? '',
        reference: e.reference ?? '',
        isPrimary: e.isPrimary ?? 0,
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
      });
    }
    return this.enderecosDoUsuario(userId);
  }
  async registrarAuditoria(dados: Parameters<UsersRepository['registrarAuditoria']>[0]) {
    this.auditoria.push(dados);
  }
}

describe('rodapé editável', () => {
  it('padrão traz os textos que a dona colou e o aviso novo de prazo', () => {
    const padrao = rodapePadrao();
    expect(padrao.tituloInstitucional).toBe('Institucional');
    expect(padrao.linksMinhaConta.map((l) => l.rotulo)).toEqual([
      'Meus dados',
      'Pagamentos',
      'Meus pedidos',
      'Carrinho',
    ]);
    expect(padrao.formasPagamento).toContain('Pix');
    expect(padrao.avisoPrazo).toBe(AVISO_PRAZO_PRODUCAO);
    expect(padrao.textoDireitos).toBe('© {ano} Minha Gráfica'); // padrão neutro (5A); identidade salva preserva
  });

  it('JSON antigo ganha padrão + legados; texto apagado é respeitado', () => {
    const antigo = normalizarRodape(undefined, {
      rodapeEndereco: 'Pina, Recife/PE',
      rodapeHorario: 'Seg a sex',
      corRodape: '#222222',
    });
    expect(antigo.endereco).toBe('Pina, Recife/PE');
    expect(antigo.corFundo).toBe('#222222');
    const editado = normalizarRodape({ ...rodapePadrao(), textoFale: '', formasPagamento: [] });
    expect(editado.textoFale).toBe('');
    expect(editado.formasPagamento).toEqual([]);
  });

  it('DTO valida o rodapé completo e recusa cor inválida', () => {
    expect(rodapeSchema.safeParse(rodapePadrao()).success).toBe(true);
    expect(rodapeSchema.safeParse({ ...rodapePadrao(), corFundo: 'azul' }).success).toBe(false);
  });
});

describe('perfil: maioridade, edição única e endereços', () => {
  it('18 anos exatos pode; 17 não; data inválida não', () => {
    const ref = new Date('2026-12-13T12:00:00Z');
    expect(idadeEm('2008-12-13', ref)).toBe(18);
    expect(maiorDeIdade('2008-12-13', ref)).toBe(true);
    expect(maiorDeIdade('2008-12-14', ref)).toBe(false);
    expect(maiorDeIdade('2026-02-31', ref)).toBe(false);
  });

  it('campo travado só aceita repetir o mesmo valor', () => {
    expect(podeDefinirCampoTravavel({ travadoEm: null, valorAtual: null, valorNovo: 'x' })).toBe(
      true,
    );
    expect(
      podeDefinirCampoTravavel({ travadoEm: '2026-01-01', valorAtual: 'x', valorNovo: 'x' }),
    ).toBe(true);
    expect(
      podeDefinirCampoTravavel({ travadoEm: '2026-01-01', valorAtual: 'x', valorNovo: 'y' }),
    ).toBe(false);
  });

  it('no máximo 2 endereços, exatamente um principal', () => {
    expect(
      normalizarEnderecos([{ endereco: 'A' }, { endereco: 'B' }, { endereco: 'C' }]),
    ).toBeNull();
    const dois = normalizarEnderecos([{ endereco: 'A' }, { endereco: 'B', principal: true }]);
    expect(dois?.filter((e) => e.principal)).toHaveLength(1);
    expect(dois?.[1].principal).toBe(true);
  });

  it('cliente define nascimento 1 vez (18+), depois trava; estado civil legado é ignorado', async () => {
    const repo = new UsuariosMemoria();
    const auth = new AuthService(repo, 'segredo-teste', async () => undefined);
    await expect(
      auth.atualizarMeuPerfil(cliente, { birthDate: '2020-01-01' }),
    ).rejects.toMatchObject({ codigo: 'MENOR_DE_IDADE' });
    const perfil = await auth.atualizarMeuPerfil(cliente, {
      birthDate: '2000-05-10',
      maritalStatus: 'Solteiro(a)',
      personType: 'fisica',
      addresses: [
        { rotulo: 'Casa', endereco: 'Rua A', principal: true },
        { rotulo: 'Trabalho', endereco: 'Rua B' },
      ],
    });
    expect(perfil.birthDateLocked).toBe(true);
    expect(perfil).not.toHaveProperty('maritalStatus');
    expect(repo.lista[0].maritalStatus).toBeNull();
    expect(perfil.addresses).toHaveLength(2);
    expect(perfil.address).toContain('Rua A');
    await expect(
      auth.atualizarMeuPerfil(cliente, { birthDate: '2001-01-01' }),
    ).rejects.toMatchObject({ codigo: 'CAMPO_TRAVADO' });
    // Repetir o mesmo valor (formulário inteiro) continua permitido.
    await expect(
      auth.atualizarMeuPerfil(cliente, { birthDate: '2000-05-10' }),
    ).resolves.toMatchObject({ birthDate: '2000-05-10' });
    // Endereço edita sempre, mesmo depois das travas.
    const editado = await auth.atualizarMeuPerfil(cliente, {
      addresses: [{ rotulo: 'Casa', endereco: 'Rua C', principal: true }],
    });
    expect(editado.addresses).toHaveLength(1);
    expect(editado.address).toContain('Rua C');
  });

  it('adicionar e-mail sem provedor não finge envio nem consome a única vez', async () => {
    const repo = new UsuariosMemoria();
    repo.lista[0].email = null;
    const auth = new AuthService(repo, 'segredo-teste', async () => undefined);
    await expect(auth.solicitarTrocaEmail(cliente, 'nova@exemplo.com')).rejects.toMatchObject({
      codigo: 'EMAIL_NAO_CONFIGURADO',
    });
    expect(repo.lista[0].emailChangeUsedAt).toBeNull();
    expect(repo.lista[0].pendingEmail).toBeNull();
  });

  it('cliente com e-mail não altera sozinho; sem e-mail adiciona 1 vez com código', async () => {
    const repo = new UsuariosMemoria();
    const semProvedor = new AuthService(repo, 'segredo-teste', async () => undefined);
    await expect(
      semProvedor.solicitarTrocaEmail(cliente, 'nova@exemplo.com'),
    ).rejects.toMatchObject({
      codigo: 'EMAIL_SOMENTE_ADMIN',
    });
    repo.lista[0].email = null;
    repo.lista[0].emailVerifiedAt = null;
    const enviados: string[] = [];
    const email = new EmailService(
      { provider: 'brevo', apiKey: 'chave-teste', from: 'contato@exemplo.com' },
      async (_url, init) => {
        enviados.push(String(init.body));
        return new Response('{}', { status: 200 });
      },
    );
    const auth = new AuthService(
      repo,
      'segredo-teste',
      async () => undefined,
      undefined,
      undefined,
      email,
    );
    const pedido = await auth.solicitarTrocaEmail(cliente, 'nova@exemplo.com');
    expect(pedido).toMatchObject({ emailSent: true, pendingEmail: 'nova@exemplo.com' });
    expect(repo.lista[0].email).toBeNull(); // só vale após confirmar o código
    const codigo = enviados.at(-1)?.match(/(\d{6})/)?.[1] as string;
    const perfil = await auth.confirmarTrocaEmail(cliente, codigo);
    expect(perfil.email).toBe('nova@exemplo.com');
    expect(perfil.emailVerified).toBe(true);
    expect(perfil.emailChangeAvailable).toBe(false);
    await expect(auth.solicitarTrocaEmail(cliente, 'outra@exemplo.com')).rejects.toMatchObject({
      codigo: 'EMAIL_SOMENTE_ADMIN',
    });
  });

  it('adm edita qualquer usuário, confirma e-mail manualmente e audita', async () => {
    const repo = new UsuariosMemoria();
    repo.lista[0].emailVerifiedAt = null;
    repo.lista[0].birthDate = '2000-01-01';
    repo.lista[0].birthDateLockedAt = '2026-01-01T00:00:00Z';
    const users = new UsersService(repo);
    await users.atualizar(admin, 2, {
      birthDate: '1999-12-31',
      emailVerified: true,
      addresses: [
        { rotulo: 'Casa', endereco: 'Rua X', cep: '', numero: '', referencia: '', principal: true },
      ],
    });
    expect(repo.lista[0].birthDate).toBe('1999-12-31');
    expect(repo.lista[0].emailVerifiedAt).toBeTruthy();
    expect(repo.lista[0].lastEditedBy).toBe('Admin');
    expect(repo.auditoria).toHaveLength(1);
    const lista = await users.listar(admin);
    expect(lista[0].addresses).toHaveLength(1);
    expect(lista[0].lastEditedBy).toBe('Admin');
  });
});

describe('WhatsApp BR normalizado (preparo WAHA/n8n)', () => {
  it('salva só dígitos com 55; máscara/sem 55/antigo 8 dígitos', () => {
    expect(normalizarWhatsappBr('(81) 99999-9999')).toBe('5581999999999');
    expect(normalizarWhatsappBr('81999999999')).toBe('5581999999999');
    expect(normalizarWhatsappBr('+55 81 99999-9999')).toBe('5581999999999');
    expect(normalizarWhatsappBr('(81) 8888-7777')).toBe('5581988887777');
    expect(normalizarWhatsappBr('')).toBeNull();
    expect(whatsappBrValido('(81) 3333-4444')).toBe(false); // fixo
    expect(whatsappBrValido('123')).toBe(false);
  });
});

describe('2ª entrada mostra o devido (não 0,00)', () => {
  it('pago 50%: entry2 zerada no registro, remaining = metade a pagar', () => {
    const e = montarDuasEntradas({ totalCents: 17100, paidOption: 'pago_50' });
    expect(e.entry1.amountCents).toBe(8550);
    expect(e.entry2.amountCents).toBe(0);
    expect(e.remainingCents).toBe(8550); // exibido como "a pagar na 2ª entrada"
    const pago = montarDuasEntradas({ totalCents: 17100, paidOption: 'pago' });
    expect(pago.remainingCents).toBe(0);
  });
});

describe('fluxo com pagamento confirmado e prazo', () => {
  it('etapas oficiais com criação de arte (exemplo da dona)', () => {
    expect(FLUXO_COM_CRIACAO_ARTE).toEqual([
      'aguardando_pagamento',
      'pago_50',
      'pagamento_confirmado',
      'pedido_em_verificacao',
      'arte_em_criacao',
      'arte_em_aprovacao',
      'arte_aprovada',
      'em_producao',
      'pronto',
      'pago',
      'pagamento_confirmado_final',
      'entregue',
    ]);
    const fluxo = fluxoPedido({
      status: 'arte_em_aprovacao',
      customStatusId: null,
      artOption: 'contratar',
    });
    expect(fluxo.currentStep).toBe(5);
    expect(fluxo.steps[2].label).toBe('Pagamento confirmado');
    expect(etapaFluxo('pagamento_confirmado_final', 'contratar', true)).toBe(10);
    expect(fluxo.steps[3].label).toBe('Pedido em verificação');
  });

  it('prazo só conta com arte aprovada E pagamento confirmado', () => {
    const base = { status: 'arte_aprovada', approvedAt: '2026-12-13T00:00:00Z' };
    expect(estadoPrazo({ ...base, paymentConfirmedAt: null })).toBe(
      'aguardando_confirmacao_pagamento',
    );
    expect(estadoPrazo({ ...base, paymentConfirmedAt: '2026-12-13T00:00:00Z' })).toBe('contando');
    expect(pagamentoConfirmado({ status: 'pago_50', paymentConfirmedAt: null })).toBe(false);
    expect(
      statusEfetivo(
        { ...base, customStatusId: null, dueDate: '2020-01-01', paymentConfirmedAt: null },
        '2026-12-13',
      ),
    ).toBe('arte_aprovada');
  });

  function pedidoBase(extra: Partial<PedidoRegistro> = {}): PedidoRegistro {
    return {
      id: 1,
      code: 'CG-0001',
      clientUserId: 2,
        clientEmail: '',
      clientName: 'Maria',
      whatsapp: '',
      address: '',
      cep: '',
      addressNumber: '',
      addressReference: '',
      document: '',
      paymentMethod: 'Pix',
      status: 'arte_aprovada',
      productionStatus: 'arte_aprovada',
      paymentStatus: 'pago_50',
      customStatusId: null,
      subtotalCents: 10000,
      discountCents: 0,
      tierDiscountCents: 0,
      globalDiscountCents: 0,
      totalCents: 10000,
      depositPercent: 50,
      paidOption: 'pago_50',
      dueDate: null,
      notes: '',
      customerId: null,
      entry1AmountCents: 5000,
      entry1Method: 'Pix',
      entry1Installments: 1,
      entry1InterestCents: 0,
      entry2AmountCents: 0,
      entry2Method: 'Pix',
      entry2Installments: 1,
      entry2InterestCents: 0,
      interestCents: 0,
      amountDueCents: 10000,
      deliveryType: 'entrega',
      pickupPointId: null,
      pickupPointName: '',
      artOption: 'contratar',
      artFeeCents: 4000,
      finishesTotalCents: 0,
      productionDays: 7,
      attendantId: 1,
      attendantName: 'Admin',
      approvedBy: 'Admin',
      approvedAt: '2026-12-10T00:00:00Z',
      paymentConfirmedAt: null,
      paymentConfirmedBy: null,
      paymentFinalConfirmedAt: null,
      paymentFinalConfirmedBy: null,
      idempotencyKey: null,
      abandonedAt: null,
      abandonedRecoveredAt: null,
      abandonedRecoveredById: null,
      abandonedRecoveredByName: null,
      recoveryOptOutAt: null,
      recoveryOptOutById: null,
      recoveryOptOutByName: null,
      deliveredAt: null,
      deliveredById: null,
      deliveredByName: null,
      receiverName: null,
      receiverDocumentMasked: null,
      deliveryReceiptCurrentId: null,
      createdAt: '2026-12-09T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
      ...extra,
    };
  }

  it('DTO sem confirmação: dueDate null e aguardando confirmação', () => {
    const dto = pedidoDto(pedidoBase({ dueDate: '2026-12-20' }), [], []);
    expect(dto.dueDate).toBeNull();
    expect(dto.deadlineState).toBe('aguardando_confirmacao_pagamento');
    expect(dto.paymentConfirmed).toBe(false);
  });

  it('confirmar pagamento depois da arte aprovada nasce o prazo; produção sem confirmar trava', async () => {
    const pedido = pedidoBase();
    const orders = {
      buscarPorId: vi.fn(async () => pedido),
      temArquivoDoTipo: vi.fn(async () => true),
      atualizar: vi.fn(async (_id: number, dados: Partial<PedidoRegistro>) =>
        Object.assign(pedido, dados),
      ),
      itensDosPedidos: vi.fn(async () => []),
      arquivosDosPedidos: vi.fn(async () => []),
    };
    const service = new OrdersService(
      orders as never,
      {} as never,
      {} as never,
      async () => undefined,
    );
    // Sem sinal mínimo, confirmar é recusado.
    pedido.entry1AmountCents = 1000;
    await expect(
      service.atualizar(admin, 1, atualizarPedidoSchema.parse({ status: 'pagamento_confirmado' })),
    ).rejects.toMatchObject({ codigo: 'PAGAMENTO_NAO_CONFIRMADO' });
    await expect(
      service.atualizar(admin, 1, atualizarPedidoSchema.parse({ status: 'em_producao' })),
    ).rejects.toMatchObject({
      codigo: 'PAGAMENTO_NAO_CONFIRMADO',
    });
    pedido.entry1AmountCents = 5000;
    const confirmado = await service.atualizar(
      admin,
      1,
      atualizarPedidoSchema.parse({ status: 'pagamento_confirmado' }),
    );
    expect(confirmado.paymentConfirmedAt).toBeTruthy();
    expect(confirmado.paymentConfirmed).toBe(true);
    expect(confirmado.deadlineState).toBe('contando');
    expect(confirmado.dueDate).toBeTruthy();
    expect(confirmado.flow.steps[confirmado.flow.currentStep ?? -1].label).toBe(
      'Pagamento confirmado',
    );
  });
});
