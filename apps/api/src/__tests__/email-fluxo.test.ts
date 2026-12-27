import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import {
  FLUXO_COM_CRIACAO_ARTE,
  FLUXO_SEM_CRIACAO_ARTE,
  etapaFluxo,
  etapasFluxo,
} from '@cardgraf/regras/status';
import { dataPrevistaEntrega } from '@cardgraf/regras/pagamento';
import { notificacaoDto } from '../dto/notifications.dto';
import { atualizarPedidoSchema, listarPedidosQuerySchema, pedidoDto } from '../dto/orders.dto';
import { tratarErro } from '../http/responses';
import type { AppEnv } from '../middleware/auth';
import { rateLimit } from '../middleware/rate-limit';
import type { ConfigRepository } from '../repositories/config.repository';
import type { NotificationsRepository } from '../repositories/notifications.repository';
import type { OrdersRepository, PedidoRegistro } from '../repositories/orders.repository';
import type { ProductsRepository } from '../repositories/products.repository';
import type { StatusesRepository } from '../repositories/statuses.repository';
import type { Storage } from '../repositories/storage';
import type { UsersRepository, UsuarioRegistro } from '../repositories/users.repository';
import { criarToken, hashSenha, validarToken, type TokenPayload } from '../security/auth';
import { AuthService } from '../services/auth.service';
import { ConfigService } from '../services/config.service';
import { EmailService } from '../services/email.service';
import { NotificationsService } from '../services/notifications.service';
import { OrdersService } from '../services/orders.service';
import { UsersService } from '../services/users.service';

const SEGREDO = 'segredo-so-de-teste-email';
const admin: TokenPayload = {
  sub: 1,
  name: 'Admin',
  role: 'admin',
  canDelete: true,
  sv: 0,
  exp: 0,
};

/** Repositório de usuários em memória (mesma interface do Drizzle). */
class UsuariosMemoria implements UsersRepository {
  lista: UsuarioRegistro[] = [];
  private proximoId = 1;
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
    return this.lista.some((u) => u.role === 'admin');
  }
  async listar() {
    return [...this.lista];
  }
  async criar(dados: Parameters<UsersRepository['criar']>[0]) {
    const registro: UsuarioRegistro = {
      id: this.proximoId++,
      name: dados.name,
      username: dados.username,
      passwordHash: dados.passwordHash,
      role: dados.role,
      canDelete: dados.canDelete ?? 0,
      accessProfileId: dados.accessProfileId ?? null,
      isPrimaryAdmin: dados.isPrimaryAdmin ?? 0,
      whatsapp: dados.whatsapp ?? null,
      document: dados.document ?? null,
      address: dados.address ?? null,
      birthDate: dados.birthDate ?? null,
      maritalStatus: dados.maritalStatus ?? null,
      personType: dados.personType ?? null,
      lgpdAcceptedAt: dados.lgpdAcceptedAt ?? null,
      lgpdVersion: dados.lgpdVersion ?? null,
      email: dados.email ?? null,
      emailVerifiedAt: dados.emailVerifiedAt ?? null,
      emailVerificationCodeHash: dados.emailVerificationCodeHash ?? null,
      emailVerificationExpiresAt: dados.emailVerificationExpiresAt ?? null,
      emailVerificationAttempts: dados.emailVerificationAttempts ?? 0,
      emailCodeLastSentAt: dados.emailCodeLastSentAt ?? null,
      passwordResetCodeHash: dados.passwordResetCodeHash ?? null,
      passwordResetExpiresAt: dados.passwordResetExpiresAt ?? null,
      passwordResetAttempts: dados.passwordResetAttempts ?? 0,
      passwordResetLastSentAt: dados.passwordResetLastSentAt ?? null,
      sessionVersion: dados.sessionVersion ?? 0,
      birthDateLockedAt: dados.birthDateLockedAt ?? null,
      maritalStatusLockedAt: dados.maritalStatusLockedAt ?? null,
      personTypeLockedAt: dados.personTypeLockedAt ?? null,
      emailChangeUsedAt: dados.emailChangeUsedAt ?? null,
      pendingEmail: dados.pendingEmail ?? null,
      pendingEmailCodeHash: dados.pendingEmailCodeHash ?? null,
      pendingEmailExpiresAt: dados.pendingEmailExpiresAt ?? null,
      pendingEmailAttempts: dados.pendingEmailAttempts ?? 0,
      pendingEmailLastSentAt: dados.pendingEmailLastSentAt ?? null,
      lastEditedBy: dados.lastEditedBy ?? null,
      lastEditedAt: dados.lastEditedAt ?? null,
      recoveryOptOutAt: null,
      recoveryOptOutById: null,
      recoveryOptOutByName: null,
      mustChangePassword: 0,
      passwordChangedAt: null,
      createdAt: dados.createdAt,
    };
    this.lista.push(registro);
    return registro;
  }
  async atualizar(id: number, dados: Partial<UsuarioRegistro>) {
    const registro = this.lista.find((u) => u.id === id);
    if (registro) Object.assign(registro, dados);
  }
  async excluir(id: number) {
    this.lista = this.lista.filter((u) => u.id !== id);
    this.enderecos = this.enderecos.filter((e) => e.userId !== id);
  }
  enderecos: import('../repositories/users.repository').EnderecoRegistro[] = [];
  auditoria: unknown[] = [];
  private proximoEnderecoId = 1;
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
        id: this.proximoEnderecoId++,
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

interface EnvioCapturado {
  url: string;
  init: RequestInit;
}

function montarAuth(opcoes: { configurado?: boolean; provedorFalha?: boolean } = {}) {
  const repo = new UsuariosMemoria();
  const enviados: EnvioCapturado[] = [];
  const email = opcoes.configurado
    ? new EmailService(
        { provider: 'resend', apiKey: 'chave-de-teste', from: 'contato@exemplo.com' },
        async (url, init) => {
          enviados.push({ url, init });
          return new Response('{}', { status: opcoes.provedorFalha ? 500 : 200 });
        },
      )
    : new EmailService();
  const auth = new AuthService(repo, SEGREDO, async () => undefined, undefined, undefined, email);
  const codigoDoUltimoEnvio = () => {
    const corpo = JSON.parse(String(enviados.at(-1)?.init.body)) as { text: string };
    const achado = corpo.text.match(/(\d{6})/);
    if (!achado) throw new Error('código não encontrado no e-mail capturado');
    return achado[1];
  };
  return { auth, repo, enviados, codigoDoUltimoEnvio };
}

const cadastroCliente = {
  name: 'Maria Cliente',
  email: 'maria@exemplo.com',
  whatsapp: '(81) 99999-0000',
  password: 'senha123',
  birthDate: '1990-05-10',
  lgpdAccepted: true,
};

describe('cadastro público com verificação de e-mail', () => {
  it('sem provedor: fica pendente, não finge envio e login é bloqueado', async () => {
    const { auth, enviados } = montarAuth();
    const resposta = await auth.registrarCliente(cadastroCliente);
    expect(resposta).toEqual({
      needsEmailVerification: true,
      email: 'maria@exemplo.com',
      emailDeliveryConfigured: false,
      emailSent: false,
      canaisCodigo: { email: false, whatsapp: false },
      canalCodigo: 'email',
      canalAtivo: false,
      codigoEnviado: false,
      mensagem:
        'O canal escolhido (e-mail) não está ativo no momento, então nenhum código foi enviado por ele. Escolha o outro canal, se estiver disponível, ou fale com a gráfica.',
    });
    expect(resposta).not.toHaveProperty('token');
    expect(enviados).toHaveLength(0);
    await expect(auth.login({ username: 'maria', password: 'senha123' })).rejects.toMatchObject({
      codigo: 'EMAIL_NAO_VERIFICADO',
      httpStatus: 403,
    });
    // Reenvio sem provedor: genérico e honesto sobre a configuração.
    await expect(auth.reenviarVerificacao('maria@exemplo.com')).resolves.toEqual({
      ok: true,
      emailDeliveryConfigured: false,
      canaisCodigo: { email: false, whatsapp: false },
      canalCodigo: 'email',
      canalAtivo: false,
      mensagem:
        'O canal escolhido (e-mail) não está ativo no momento, então nenhum código foi enviado por ele. Escolha o outro canal, se estiver disponível, ou fale com a gráfica.',
    });
  });

  it('com provedor: envia código (só hash no banco), verifica e entra por usuário ou e-mail', async () => {
    const { auth, repo, enviados, codigoDoUltimoEnvio } = montarAuth({ configurado: true });
    const resposta = await auth.registrarCliente(cadastroCliente);
    expect(resposta).toMatchObject({
      needsEmailVerification: true,
      emailDeliveryConfigured: true,
      emailSent: true,
    });
    expect(enviados).toHaveLength(1);
    const codigo = codigoDoUltimoEnvio();
    const guardado = repo.lista[0];
    expect(guardado.emailVerificationCodeHash).toBeTruthy();
    expect(guardado.emailVerificationCodeHash).not.toBe(codigo);
    expect(JSON.stringify(guardado)).not.toContain(`"${codigo}"`);

    const errado = codigo === '000000' ? '000001' : '000000';
    await expect(
      auth.verificarEmail({ email: cadastroCliente.email, code: errado }),
    ).rejects.toMatchObject({ codigo: 'EMAIL_CODIGO_INVALIDO' });
    expect(repo.lista[0].emailVerificationAttempts).toBe(1);

    const sessao = await auth.verificarEmail({ email: cadastroCliente.email, code: codigo });
    expect(sessao.token).toBeTruthy();
    expect(sessao.user).toMatchObject({
      email: 'maria@exemplo.com',
      emailVerified: true,
    });
    expect(sessao.user.emailVerifiedAt).toBeTruthy();
    expect(repo.lista[0].emailVerificationCodeHash).toBeNull();

    await expect(auth.login({ username: 'maria', password: 'senha123' })).resolves.toMatchObject({
      user: { username: 'maria' },
    });
    await expect(
      auth.login({ username: 'MARIA@exemplo.com', password: 'senha123' }),
    ).resolves.toMatchObject({ user: { username: 'maria' } });
  });

  it('falha do provedor: conta pendente permanece e pode reenviar', async () => {
    const { auth } = montarAuth({ configurado: true, provedorFalha: true });
    const resposta = await auth.registrarCliente(cadastroCliente);
    expect(resposta).toMatchObject({ emailDeliveryConfigured: true, emailSent: false });
    await expect(auth.login({ username: 'maria', password: 'senha123' })).rejects.toMatchObject({
      codigo: 'EMAIL_NAO_VERIFICADO',
    });
  });

  it('código expirado e limite de 5 tentativas', async () => {
    const { auth, repo, codigoDoUltimoEnvio } = montarAuth({ configurado: true });
    await auth.registrarCliente(cadastroCliente);
    const codigo = codigoDoUltimoEnvio();
    repo.lista[0].emailVerificationExpiresAt = new Date(Date.now() - 1000).toISOString();
    await expect(
      auth.verificarEmail({ email: cadastroCliente.email, code: codigo }),
    ).rejects.toMatchObject({ codigo: 'EMAIL_CODIGO_EXPIRADO' });

    const segundo = montarAuth({ configurado: true });
    await segundo.auth.registrarCliente(cadastroCliente);
    const codigo2 = segundo.codigoDoUltimoEnvio();
    const errado = codigo2 === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) {
      await expect(
        segundo.auth.verificarEmail({ email: cadastroCliente.email, code: errado }),
      ).rejects.toMatchObject({ codigo: 'EMAIL_CODIGO_INVALIDO' });
    }
    // Mesmo o código certo não passa depois de 5 erros: pede um novo.
    await expect(
      segundo.auth.verificarEmail({ email: cadastroCliente.email, code: codigo2 }),
    ).rejects.toMatchObject({ codigo: 'EMAIL_CODIGO_INVALIDO' });
  });

  it('reenvio respeita cooldown de 60s, invalida o anterior e não vaza existência', async () => {
    const { auth, repo, enviados, codigoDoUltimoEnvio } = montarAuth({ configurado: true });
    await auth.registrarCliente(cadastroCliente);
    const primeiro = codigoDoUltimoEnvio();
    await expect(auth.reenviarVerificacao(cadastroCliente.email)).resolves.toEqual({
      ok: true,
      emailDeliveryConfigured: true,
      canaisCodigo: { email: true, whatsapp: false },
      canalCodigo: 'email',
      canalAtivo: true,
      mensagem:
        'Se houver uma conta aguardando confirmação com esse e-mail, um código pode ser enviado pelo canal escolhido. A entrega depende do provedor e pode demorar ou falhar; se não chegar, tente de novo ou fale com a gráfica.',
    });
    expect(enviados).toHaveLength(1); // cooldown: não reenviou
    await expect(auth.reenviarVerificacao('ninguem@exemplo.com')).resolves.toEqual({
      ok: true,
      emailDeliveryConfigured: true,
      canaisCodigo: { email: true, whatsapp: false },
      canalCodigo: 'email',
      canalAtivo: true,
      mensagem:
        'Se houver uma conta aguardando confirmação com esse e-mail, um código pode ser enviado pelo canal escolhido. A entrega depende do provedor e pode demorar ou falhar; se não chegar, tente de novo ou fale com a gráfica.',
    });
    expect(enviados).toHaveLength(1); // e-mail inexistente: mesma resposta, sem envio

    repo.lista[0].emailCodeLastSentAt = new Date(Date.now() - 61_000).toISOString();
    await auth.reenviarVerificacao(cadastroCliente.email);
    expect(enviados).toHaveLength(2);
    const novo = codigoDoUltimoEnvio();
    if (novo !== primeiro) {
      await expect(
        auth.verificarEmail({ email: cadastroCliente.email, code: primeiro }),
      ).rejects.toMatchObject({ codigo: 'EMAIL_CODIGO_INVALIDO' });
    }
    await expect(
      auth.verificarEmail({ email: cadastroCliente.email, code: novo }),
    ).resolves.toMatchObject({ user: { emailVerified: true } });
  });

  it('e-mail duplicado é recusado (EMAIL_JA_CADASTRADO)', async () => {
    const { auth } = montarAuth({ configurado: true });
    await auth.registrarCliente(cadastroCliente);
    await expect(
      auth.registrarCliente({ ...cadastroCliente, name: 'Outra' }),
    ).rejects.toMatchObject({ codigo: 'EMAIL_JA_CADASTRADO' });
  });
});

describe('setup do administrador e contas legadas', () => {
  it('setup sem provedor não tranca a instalação: sessão e e-mail verificado', async () => {
    const { auth } = montarAuth();
    const resposta = await auth.setup({
      name: 'Suelen',
      username: 'suelen',
      email: 'suelen@exemplo.com',
      password: 'senha123',
      lgpdAccepted: true,
    });
    expect(resposta).toMatchObject({ user: { role: 'admin', emailVerified: true } });
    expect('token' in resposta && resposta.token).toBeTruthy();
  });

  it('setup com provedor exige verificação, sem token antes do código', async () => {
    const { auth, codigoDoUltimoEnvio } = montarAuth({ configurado: true });
    const resposta = await auth.setup({
      name: 'Suelen',
      username: 'suelen',
      email: 'suelen@exemplo.com',
      password: 'senha123',
      lgpdAccepted: true,
    });
    expect(resposta).toEqual({
      needsEmailVerification: true,
      catalogMode: 'vazio',
      email: 'suelen@exemplo.com',
      emailDeliveryConfigured: true,
      emailSent: true,
    });
    await expect(auth.login({ username: 'suelen', password: 'senha123' })).rejects.toMatchObject({
      codigo: 'EMAIL_NAO_VERIFICADO',
    });
    const sessao = await auth.verificarEmail({
      email: 'suelen@exemplo.com',
      code: codigoDoUltimoEnvio(),
    });
    expect(sessao.user.role).toBe('admin');
  });

  it('conta antiga sem e-mail (grandfather) entra normalmente', async () => {
    const { auth, repo } = montarAuth({ configurado: true });
    await repo.criar({
      name: 'Antiga',
      username: 'antiga',
      passwordHash: await hashSenha('senha123'),
      role: 'atendente',
      email: null,
      emailVerifiedAt: '2026-01-01T00:00:00Z', // grandfather da migration V7
      createdAt: '2026-01-01T00:00:00Z',
    });
    const sessao = await auth.login({ username: 'antiga', password: 'senha123' });
    expect(sessao.user.email).toBeNull();
    expect(sessao.token).toBeTruthy();
    // Token antigo sem sv vale 0 e confere com session_version=0.
    const tokenAntigo = await criarToken(
      { sub: sessao.user.id, name: 'Antiga', role: 'atendente', canDelete: false },
      SEGREDO,
    );
    const payload = await validarToken(tokenAntigo, SEGREDO);
    expect(payload?.sv).toBe(0);
    await expect(auth.conferirSessao(payload as TokenPayload)).resolves.toBe(true);
  });
});

describe('recuperação e troca de senha', () => {
  async function clienteVerificada() {
    const contexto = montarAuth({ configurado: true });
    await contexto.auth.registrarCliente(cadastroCliente);
    await contexto.auth.verificarEmail({
      email: cadastroCliente.email,
      code: contexto.codigoDoUltimoEnvio(),
    });
    return contexto;
  }

  it('forgot não vaza existência; reset troca a senha e revoga sessões', async () => {
    const { auth, enviados, codigoDoUltimoEnvio } = await clienteVerificada();
    const sessaoAntes = await auth.login({ username: 'maria', password: 'senha123' });
    const payloadAntes = (await validarToken(sessaoAntes.token, SEGREDO)) as TokenPayload;

    const conhecido = await auth.esqueciSenha(cadastroCliente.email);
    const desconhecido = await auth.esqueciSenha('ninguem@exemplo.com');
    expect(conhecido).toEqual({
      ok: true,
      emailDeliveryConfigured: true,
      canaisCodigo: { email: true, whatsapp: false },
      canalCodigo: 'email',
      canalAtivo: true,
      mensagem:
        'Se houver uma conta com esse e-mail verificado, um código de recuperação pode ser enviado pelo canal escolhido. A entrega depende do provedor e pode demorar ou falhar; se não chegar, tente de novo ou fale com a gráfica.',
    });
    expect(desconhecido).toEqual(conhecido);
    const codigo = codigoDoUltimoEnvio();
    expect(enviados.length).toBeGreaterThan(1);

    const errado = codigo === '000000' ? '000001' : '000000';
    await expect(
      auth.redefinirSenha({ email: cadastroCliente.email, code: errado, password: 'nova123' }),
    ).rejects.toMatchObject({ codigo: 'RESET_CODIGO_INVALIDO' });
    const resultado = await auth.redefinirSenha({
      email: cadastroCliente.email,
      code: codigo,
      password: 'nova123',
    });
    expect(resultado).toEqual({ ok: true });
    expect(resultado).not.toHaveProperty('token');
    // Sessão antiga revogada (sv mudou); senha antiga não entra, a nova sim.
    await expect(auth.conferirSessao(payloadAntes)).resolves.toBe(false);
    await expect(auth.login({ username: 'maria', password: 'senha123' })).rejects.toMatchObject({
      codigo: 'CREDENCIAIS_INVALIDAS',
    });
    await expect(auth.login({ username: 'maria', password: 'nova123' })).resolves.toBeTruthy();
  });

  it('forgot para conta não verificada não envia código', async () => {
    const { auth, enviados } = montarAuth({ configurado: true });
    await auth.registrarCliente(cadastroCliente);
    const antes = enviados.length;
    await expect(auth.esqueciSenha(cadastroCliente.email)).resolves.toEqual({
      ok: true,
      emailDeliveryConfigured: true,
      canaisCodigo: { email: true, whatsapp: false },
      canalCodigo: 'email',
      canalAtivo: true,
      mensagem:
        'Se houver uma conta com esse e-mail verificado, um código de recuperação pode ser enviado pelo canal escolhido. A entrega depende do provedor e pode demorar ou falhar; se não chegar, tente de novo ou fale com a gráfica.',
    });
    expect(enviados).toHaveLength(antes);
  });

  it('change-password valida a atual, revoga outras sessões e devolve sessão nova', async () => {
    const { auth } = await clienteVerificada();
    const sessao = await auth.login({ username: 'maria', password: 'senha123' });
    const payload = (await validarToken(sessao.token, SEGREDO)) as TokenPayload;
    await expect(
      auth.trocarSenha(payload, { currentPassword: 'errada', newPassword: 'nova123' }),
    ).rejects.toMatchObject({ codigo: 'SENHA_ATUAL_INVALIDA' });
    const nova = await auth.trocarSenha(payload, {
      currentPassword: 'senha123',
      newPassword: 'nova123',
    });
    const novoPayload = (await validarToken(nova.token, SEGREDO)) as TokenPayload;
    expect(novoPayload.sv).toBe((payload.sv ?? 0) + 1);
    await expect(auth.conferirSessao(payload)).resolves.toBe(false);
    await expect(auth.conferirSessao(novoPayload)).resolves.toBe(true);
  });
});

describe('e-mail só o admin altera; admin criando confirma manualmente', () => {
  it('cliente não troca o próprio e-mail; mesmo e-mail é ignorado', async () => {
    const { auth, repo, codigoDoUltimoEnvio } = montarAuth({ configurado: true });
    await auth.registrarCliente(cadastroCliente);
    const sessao = await auth.verificarEmail({
      email: cadastroCliente.email,
      code: codigoDoUltimoEnvio(),
    });
    const payload = (await validarToken(sessao.token, SEGREDO)) as TokenPayload;
    await expect(
      auth.atualizarMeuPerfil(payload, { email: 'outro@exemplo.com' }),
    ).rejects.toMatchObject({ codigo: 'EMAIL_SOMENTE_ADMIN', httpStatus: 403 });
    await expect(
      auth.atualizarMeuPerfil(payload, { email: cadastroCliente.email, name: 'Maria S.' }),
    ).resolves.toMatchObject({ email: cadastroCliente.email, name: 'Maria S.' });
    expect(repo.lista[0].email).toBe(cadastroCliente.email);
  });

  it('adm troca e-mail de outro: código no novo, aviso no antigo, só vale ao confirmar', async () => {
    const { auth, repo, enviados } = montarAuth({ configurado: true });
    await repo.criar({
      name: 'Admin',
      username: 'admin',
      email: 'admin@exemplo.com',
      emailVerifiedAt: '2026-01-01T00:00:00Z',
      passwordHash: await hashSenha('senha123'),
      role: 'admin',
      canDelete: 1,
      createdAt: '2026-01-01T00:00:00Z',
    });
    const email = new EmailService(
      { provider: 'resend', apiKey: 'chave-de-teste', from: 'contato@exemplo.com' },
      async (url, init) => {
        enviados.push({ url, init });
        return new Response('{}', { status: 200 });
      },
    );
    const users = new UsersService(repo, undefined, email, SEGREDO);
    const atendente = await users.criar(admin, {
      name: 'Atendente',
      username: 'atendente',
      email: 'atendente@exemplo.com',
      password: 'senha123',
      role: 'atendente',
    });
    expect(atendente).toMatchObject({ emailVerified: true });
    await expect(
      users.criar(admin, {
        name: 'Outra',
        username: 'outra',
        email: 'atendente@exemplo.com',
        password: 'senha123',
        role: 'atendente',
      }),
    ).rejects.toMatchObject({ codigo: 'EMAIL_JA_CADASTRADO' });

    await users.atualizar(admin, atendente.id, { email: 'novo@exemplo.com' });
    // Não vale na hora: atual continua, pendência gravada.
    expect(repo.lista[1].email).toBe('atendente@exemplo.com');
    expect(repo.lista[1].pendingEmail).toBe('novo@exemplo.com');
    const corpos = enviados.map(
      (e) => JSON.parse(String(e.init.body)) as { to: string; text: string; subject: string },
    );
    const codigoEmail = corpos.find((c) => c.to === 'novo@exemplo.com');
    const avisoAntigo = corpos.find((c) => c.to === 'atendente@exemplo.com');
    expect(codigoEmail?.text).toMatch(/\d{6}/);
    expect(avisoAntigo?.subject).toContain('troca de e-mail');
    await expect(
      users.atualizar(admin, atendente.id, { email: 'admin@exemplo.com' }),
    ).rejects.toMatchObject({ codigo: 'EMAIL_JA_CADASTRADO' });

    // A pessoa confirma o código em Meu perfil e aí sim troca.
    const codigo = codigoEmail?.text.match(/(\d{6})/)?.[1] as string;
    const payloadAtendente: TokenPayload = {
      sub: atendente.id,
      name: 'Atendente',
      role: 'atendente',
      canDelete: false,
      sv: 0,
      exp: 0,
    };
    const perfil = await auth.confirmarTrocaEmail(payloadAtendente, codigo);
    expect(perfil).toMatchObject({ email: 'novo@exemplo.com', emailVerified: true });

    // Nem a adm troca o próprio e-mail na hora pelo Meu perfil.
    await expect(
      auth.atualizarMeuPerfil(admin, { email: 'chefe@exemplo.com' }),
    ).rejects.toMatchObject({ codigo: 'EMAIL_SOMENTE_ADMIN', httpStatus: 403 });
    const lista = await users.listar(admin);
    expect(lista.map((u) => u.email)).toContain('novo@exemplo.com');
    expect(JSON.stringify(lista)).not.toContain('passwordHash');
  });
});

describe('adaptadores de e-mail (Resend/Brevo)', () => {
  it('Resend: POST com Bearer e corpo {from,to,subject,text,html}', async () => {
    const enviados: EnvioCapturado[] = [];
    const email = new EmailService(
      {
        provider: 'resend',
        apiKey: 'chave-resend',
        from: 'contato@exemplo.com',
        fromName: 'CardGraf SG',
      },
      async (url, init) => {
        enviados.push({ url, init });
        return new Response('{}', { status: 200 });
      },
    );
    await expect(
      email.enviarCodigoVerificacao('maria@exemplo.com', 'Maria', '123456'),
    ).resolves.toEqual({ configurado: true, enviado: true });
    expect(enviados[0].url).toBe('https://api.resend.com/emails');
    expect((enviados[0].init.headers as Record<string, string>).Authorization).toBe(
      'Bearer chave-resend',
    );
    const corpo = JSON.parse(String(enviados[0].init.body));
    expect(corpo.from).toBe('CardGraf SG <contato@exemplo.com>');
    expect(corpo.to).toBe('maria@exemplo.com');
    expect(corpo.text).toContain('123456');
    expect(corpo.html).toContain('123456');
  });

  it('Brevo: POST com header api-key e corpo {sender,to,subject,textContent,htmlContent}', async () => {
    const enviados: EnvioCapturado[] = [];
    const email = new EmailService(
      { provider: 'brevo', apiKey: 'chave-brevo', from: 'contato@exemplo.com' },
      async (url, init) => {
        enviados.push({ url, init });
        return new Response('{}', { status: 201 });
      },
    );
    await email.enviarCodigoRecuperacao('maria@exemplo.com', 'Maria', '654321');
    expect(enviados[0].url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((enviados[0].init.headers as Record<string, string>)['api-key']).toBe('chave-brevo');
    const corpo = JSON.parse(String(enviados[0].init.body));
    expect(corpo.sender).toEqual({ email: 'contato@exemplo.com', name: 'Minha Gráfica' }); // sem identidade: neutro (5A)
    expect(corpo.to).toEqual([{ email: 'maria@exemplo.com' }]);
    expect(corpo.textContent).toContain('654321');
    expect(corpo.htmlContent).toContain('654321');
  });

  it('sem provedor não finge; falha vira EMAIL_ENVIO_FALHOU sem vazar a chave', async () => {
    const semProvedor = new EmailService();
    expect(semProvedor.configurado).toBe(false);
    await expect(
      semProvedor.enviarCodigoVerificacao('maria@exemplo.com', 'Maria', '123456'),
    ).resolves.toEqual({ configurado: false, enviado: false });

    const falhando = new EmailService(
      { provider: 'resend', apiKey: 'chave-secreta', from: 'contato@exemplo.com' },
      async () => new Response('detalhe interno do provedor', { status: 500 }),
    );
    const erro = await falhando
      .enviarCodigoVerificacao('maria@exemplo.com', 'Maria', '123456')
      .catch((e: Error & { codigo?: string }) => e);
    expect(erro).toMatchObject({ codigo: 'EMAIL_ENVIO_FALHOU' });
    expect((erro as Error).message).not.toContain('chave-secreta');
    expect((erro as Error).message).not.toContain('detalhe interno');
  });
});

describe('rate limit das rotas de código (10/min por IP+e-mail)', () => {
  it('barra a 11ª tentativa do mesmo e-mail, sem afetar outro e-mail', async () => {
    const app = new Hono<AppEnv>();
    app.use('/api/*', rateLimit);
    app.onError((erro, c) => tratarErro(erro, c));
    app.post('/api/auth/verify-email', (c) => c.json({ ok: true }));
    const pedir = (email: string) =>
      app.request(
        '/api/auth/verify-email',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' },
          body: JSON.stringify({ email, code: '123456' }),
        },
        {} as never,
      );
    for (let i = 0; i < 10; i++) {
      expect((await pedir('limite-teste@exemplo.com')).status).toBe(200);
    }
    expect((await pedir('limite-teste@exemplo.com')).status).toBe(429);
    expect((await pedir('outra-pessoa@exemplo.com')).status).toBe(200);
  });
});

describe('fluxo do pedido e prazo após aprovação', () => {
  it('etapas com/sem criação de arte e mapeamento de legados', () => {
    expect(FLUXO_SEM_CRIACAO_ARTE).toEqual([
      'aguardando_pagamento',
      'pago_50',
      'pagamento_confirmado',
      'pedido_em_verificacao',
      'em_producao',
      'pronto',
      'pago',
      'pagamento_confirmado_final',
      'entregue',
    ]);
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
    expect(etapasFluxo('contratar').map((e) => e.label)).toContain('Arte aprovada');
    expect(etapaFluxo('pagamento_pendente_aprovacao', '')).toBe(0);
    expect(etapaFluxo('orcamento_enviado', 'contratar')).toBe(0);
    expect(etapaFluxo('arte_aprovada', 'contratar')).toBe(6);
    expect(etapaFluxo('pedido_em_verificacao', 'contratar')).toBe(3);
    expect(etapaFluxo('pago', '', true)).toBe(6);
    // Pago tudo no início, sem arte aprovada: fica na verificação.
    expect(etapaFluxo('pago', '')).toBe(3);
    expect(etapaFluxo('cancelado', '')).toBeNull();
    expect(etapaFluxo('atrasado', 'contratar')).toBeNull();
    expect(etapaFluxo('custom:3', '')).toBeNull();
  });

  function pedidoBase(extra: Partial<PedidoRegistro> = {}): PedidoRegistro {
    return {
      id: 1,
      code: 'CG-0001',
      clientUserId: 4,
        clientEmail: '',
      clientName: 'Maria',
      whatsapp: '',
      address: '',
      cep: '',
      addressNumber: '',
      addressReference: '',
      document: '',
      paymentMethod: 'Pix',
      status: 'aguardando_pagamento',
      productionStatus: 'orcamento_enviado',
      paymentStatus: 'aguardando_pagamento',
      customStatusId: null,
      subtotalCents: 10000,
      discountCents: 0,
      tierDiscountCents: 0,
      globalDiscountCents: 0,
      totalCents: 10000,
      depositPercent: 50,
      paidOption: '',
      dueDate: null,
      notes: '',
      customerId: 7,
      entry1AmountCents: 0,
      entry1Method: 'Pix',
      entry1Installments: 1,
      entry1InterestCents: 0,
      entry2AmountCents: 0,
      entry2Method: '',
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
      attendantId: 2,
      attendantName: 'Atendente',
      approvedBy: null,
      approvedAt: null,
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
      createdAt: '2026-12-13T00:00:00Z',
      updatedAt: '2026-12-13T00:00:00Z',
      ...extra,
    };
  }

  it('DTO: sem aprovação dueDate é null (mesmo legado) e deadline aguardando arte', () => {
    const dto = pedidoDto(pedidoBase({ dueDate: '2020-01-01' }), [], []);
    expect(dto.dueDate).toBeNull();
    expect(dto.artApprovedAt).toBeNull();
    expect(dto.deadlineState).toBe('aguardando_aprovacao_arte');
    expect(dto.effectiveStatus).toBe('aguardando_pagamento');
    expect(dto.flow).toMatchObject({ comCriacaoArte: true, currentStep: 0 });
    expect(dto.flow.steps).toHaveLength(12);

    const entregue = pedidoDto(
      pedidoBase({
        status: 'entregue',
        productionStatus: 'entregue',
        paymentStatus: 'pago_50',
        approvedAt: '2026-12-01T00:00:00Z',
        dueDate: '2026-12-10',
      }),
      [],
      [],
    );
    expect(entregue.deadlineState).toBe('entregue');
    expect(entregue.dueDate).toBe('2026-12-10');
    expect(entregue.flow.currentStep).toBe(11);
    expect(
      pedidoDto(pedidoBase({ status: 'cancelado', productionStatus: 'cancelado' }), [], [])
        .deadlineState,
    ).toBe('cancelado');
    expect(
      pedidoDto(pedidoBase({ status: 'cancelado', productionStatus: 'cancelado' }), [], []).flow
        .currentStep,
    ).toBeNull();
  });

  function montarOrders(pedidoInicial: PedidoRegistro, temLayout: boolean) {
    const eventos: { tipo: string }[] = [];
    // Cópias a cada leitura/escrita, como o banco real (o service compara
    // o status de antes com o de depois para notificar a mudança).
    let atual = { ...pedidoInicial };
    const orders = {
      buscarPorId: vi.fn(async () => ({ ...atual })),
      temArquivoDoTipo: vi.fn(async () => temLayout),
      atualizar: vi.fn(async (_id: number, dados: Partial<PedidoRegistro>) => {
        atual = { ...atual, ...dados };
        return { ...atual };
      }),
      itensDosPedidos: vi.fn(async () => []),
      arquivosDosPedidos: vi.fn(async () => []),
    } as unknown as OrdersRepository;
    const notifications = {
      notificarPedido: vi.fn(async (_ator: unknown, _pedido: unknown, evento: { tipo: string }) => {
        eventos.push(evento);
      }),
    } as unknown as NotificationsService;
    const service = new OrdersService(
      orders,
      {} as ProductsRepository,
      {} as Storage,
      async () => undefined,
      {
        config: {} as ConfigRepository,
        users: {} as UsersRepository,
        // Status personalizado 9 existe neste dublê (o service confere
        // a existência antes de gravar — erro conhecido nº 6).
        statuses: {
          buscarPorId: vi.fn(async (id: number) => ({ id })),
        } as unknown as StatusesRepository,
      },
      notifications,
    );
    return { service, eventos };
  }

  it('PATCH arte_aprovada exige layout; com layout nasce o prazo e voltar mantém o original', async () => {
    const semLayout = montarOrders(
      pedidoBase({
        status: 'arte_em_aprovacao',
        productionStatus: 'arte_em_aprovacao',
        paymentStatus: 'pagamento_pendente_aprovacao',
      }),
      false,
    );
    await expect(
      semLayout.service.atualizar(
        admin,
        1,
        atualizarPedidoSchema.parse({ status: 'arte_aprovada' }),
      ),
    ).rejects.toMatchObject({ codigo: 'ARTE_SEM_LAYOUT' });

    const pedido = pedidoBase({
      status: 'arte_em_aprovacao',
      productionStatus: 'arte_em_aprovacao',
      paymentStatus: 'pago_50',
      entry1AmountCents: 5000,
    });
    const { service, eventos } = montarOrders(pedido, true);
    const dto = await service.atualizar(
      admin,
      1,
      atualizarPedidoSchema.parse({ status: 'arte_aprovada' }),
    );
    expect(dto.status).toBe('arte_aprovada');
    expect(dto.approvedAt).toBeTruthy();
    expect(dto.dueDate).toBe(dataPrevistaEntrega(7, new Date(dto.approvedAt as string)));
    expect(eventos.some((e) => e.tipo === 'arte_aprovada')).toBe(true);

    const aprovadoEm = dto.approvedAt;
    const prazo = dto.dueDate;
    await service.atualizar(admin, 1, atualizarPedidoSchema.parse({ status: 'em_producao' }));
    const voltou = await service.atualizar(
      admin,
      1,
      atualizarPedidoSchema.parse({ status: 'arte_aprovada' }),
    );
    expect(voltou.approvedAt).toBe(aprovadoEm);
    expect(voltou.dueDate).toBe(prazo);
  });

  it('PATCH dueDate manual antes da aprovação é recusado; produção sem aprovação também', async () => {
    const { service } = montarOrders(pedidoBase(), true);
    await expect(
      service.atualizar(admin, 1, atualizarPedidoSchema.parse({ dueDate: '2030-01-01' })),
    ).rejects.toMatchObject({
      codigo: 'PRAZO_ANTES_ARTE_APROVADA',
    });
    await expect(
      service.atualizar(admin, 1, atualizarPedidoSchema.parse({ status: 'em_producao' })),
    ).rejects.toMatchObject({
      codigo: 'ARTE_NAO_APROVADA',
    });
    // Data vazia (formulário inteiro da tela) não trava.
    await expect(
      service.atualizar(admin, 1, atualizarPedidoSchema.parse({ dueDate: '' })),
    ).resolves.toMatchObject({
      dueDate: null,
    });
  });

  it('mudança de status (inclusive personalizado) notifica com o evento certo', async () => {
    const { service, eventos } = montarOrders(
      pedidoBase({
        status: 'em_producao',
        productionStatus: 'em_producao',
        paymentStatus: 'pago_50',
        approvedAt: '2026-12-13T00:00:00Z',
      }),
      true,
    );
    await service.atualizar(admin, 1, atualizarPedidoSchema.parse({ status: 'pronto' }));
    await service.atualizar(admin, 1, atualizarPedidoSchema.parse({ status: 'custom:9' }));
    expect(eventos.map((e) => e.tipo)).toEqual(['status_alterado', 'status_alterado']);
  });
});

describe('notificações para todos + link, clientes clicáveis', () => {
  it('novo pedido do cliente notifica admin e TODOS os atendentes, com link no DTO', async () => {
    const criadas: Record<string, unknown>[] = [];
    const notificationsRepo = {
      criarVarias: vi.fn(async (linhas: Record<string, unknown>[]) => {
        criadas.push(...linhas);
      }),
    } as unknown as NotificationsRepository;
    const users = {
      listar: vi.fn(async () => [
        { id: 1, role: 'admin' },
        { id: 2, role: 'atendente' },
        { id: 3, role: 'atendente' },
        { id: 4, role: 'cliente' },
        { id: 5, role: 'cliente' },
      ]),
    } as unknown as UsersRepository;
    const service = new NotificationsService(notificationsRepo, users);
    const cliente: TokenPayload = {
      sub: 4,
      name: 'Maria',
      role: 'cliente',
      canDelete: false,
      sv: 0,
      exp: 0,
    };
    await service.notificarPedido(
      cliente,
      { id: 10, code: 'CG-0010', clientUserId: 4, attendantId: 2 },
      { tipo: 'novo_pedido', titulo: 'Novo pedido', mensagem: '...', dedupe: 'novo_pedido:10' },
    );
    expect(criadas.map((c) => c.userId)).toEqual([1, 2, 3]);

    const dto = notificacaoDto({
      id: 1,
      userId: 1,
      type: 'novo_pedido',
      title: 'Novo pedido',
      message: '...',
      orderId: 10,
      actorName: 'Maria',
      dedupeKey: 'novo_pedido:10',
      isRead: 0,
      createdAt: '2026-12-13',
      readAt: null,
    });
    expect(dto.link).toBe('/pedidos/10');
    expect(notificacaoDto({ ...dto, orderId: null } as never).link).toBeNull();
  });

  it('GET /clients traz customerId/clientUserId e pedidos filtram por cliente', async () => {
    const config = {
      listarClientes: vi.fn(async () => [
        {
          id: 7,
          userId: 4,
          name: 'Maria',
          whatsapp: '',
          address: '',
          document: '',
          birthDate: null,
          maritalStatus: null,
          personType: null,
          createdAt: 'x',
          updatedAt: 'x',
        },
      ]),
    } as unknown as ConfigRepository;
    const ordersRepo = {
      agregacaoPorCliente: vi.fn(async () => [
        {
          customerId: 7,
          clientUserId: 4,
          clientName: 'Maria',
          whatsapp: '',
          orders: 2,
          totalCents: 20000,
          receivableCents: 5000,
          lastOrderAt: '2026-12-13',
        },
      ]),
    } as unknown as OrdersRepository;
    const clientes = await new ConfigService(config, ordersRepo).clientes(admin);
    expect(clientes[0]).toMatchObject({ customerId: 7, clientUserId: 4, orders: 2 });

    const filtros: Record<string, unknown>[] = [];
    const ordersListar = {
      listar: vi.fn(async (filtro: Record<string, unknown>) => {
        filtros.push(filtro);
        return { pedidos: [], total: 0 };
      }),
      itensDosPedidos: vi.fn(async () => []),
      arquivosDosPedidos: vi.fn(async () => []),
    } as unknown as OrdersRepository;
    const service = new OrdersService(
      ordersListar,
      {} as ProductsRepository,
      {} as Storage,
      async () => undefined,
    );
    expect(listarPedidosQuerySchema.parse({ customerId: '7', clientUserId: '' })).toMatchObject({
      customerId: 7,
      clientUserId: undefined,
    });
    const query = { page: 1, limit: 20, busca: '', status: '', customerId: 7, clientUserId: 4 };
    await service.listar(admin, query);
    expect(filtros[0]).toMatchObject({ customerId: 7, clientUserId: 4 });
    // Cliente logado ignora o filtro: sempre só os próprios pedidos.
    const cliente: TokenPayload = {
      sub: 99,
      name: 'Outro',
      role: 'cliente',
      canDelete: false,
      exp: 0,
    };
    await service.listar(cliente, query);
    expect(filtros[1]).toMatchObject({ clientUserId: 99 });
    expect(filtros[1].customerId).toBeUndefined();
  });
});

describe('migration V7 (SQLite aplica; Postgres espelhada)', () => {
  // import.meta.url como texto: os tipos do Workers e do Node brigam
  // sobre a classe URL neste tsconfig.
  const pastaTestes = path.dirname(decodeURIComponent(import.meta.url.replace('file://', '')));
  const colunas = [
    'email',
    'email_verified_at',
    'email_verification_code_hash',
    'email_verification_expires_at',
    'email_verification_attempts',
    'email_code_last_sent_at',
    'password_reset_code_hash',
    'password_reset_expires_at',
    'password_reset_attempts',
    'password_reset_last_sent_at',
    'session_version',
  ];

  it('preserva contas, grandfather, índice único parcial de e-mail', () => {
    const sql = readFileSync(
      path.join(pastaTestes, '../../migrations/V7__email_verificacao_e_sessao.sql'),
      'utf8',
    );
    const db = new DatabaseSync(':memory:');
    db.exec(
      'CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, username TEXT, created_at TEXT NOT NULL)',
    );
    db.exec(
      "INSERT INTO users (id, name, username, created_at) VALUES (1, 'Suelen', 'suelen', '2026-12-01T10:00:00Z'), (2, 'Atendente', 'atendente', '2026-12-02T10:00:00Z')",
    );
    db.exec(sql);
    const linhas = db
      .prepare('SELECT id, email, email_verified_at, session_version FROM users ORDER BY id')
      .all() as {
      id: number;
      email: string | null;
      email_verified_at: string;
      session_version: number;
    }[];
    expect(linhas).toEqual([
      { id: 1, email: null, email_verified_at: '2026-12-01T10:00:00Z', session_version: 0 },
      { id: 2, email: null, email_verified_at: '2026-12-02T10:00:00Z', session_version: 0 },
    ]);
    db.exec("UPDATE users SET email = 'a@exemplo.com' WHERE id = 1");
    expect(() => db.exec("UPDATE users SET email = 'a@exemplo.com' WHERE id = 2")).toThrow();
    // Vários NULL continuam permitidos (contas antigas sem e-mail).
    db.exec(
      "INSERT INTO users (id, name, username, created_at) VALUES (3, 'Outra', 'outra', '2026-12-03T10:00:00Z')",
    );
    db.close();
  });

  it('Postgres tem as mesmas colunas, índice parcial e grandfather', () => {
    const pg = readFileSync(
      path.join(pastaTestes, '../../migrations-postgres/V7__email_verificacao_e_sessao.sql'),
      'utf8',
    );
    for (const coluna of colunas) expect(pg).toContain(coluna);
    expect(pg).toContain('CREATE UNIQUE INDEX idx_users_email_unico');
    expect(pg).toContain('WHERE email IS NOT NULL');
    expect(pg).toContain('UPDATE users SET email_verified_at = created_at WHERE email IS NULL');
  });
});
