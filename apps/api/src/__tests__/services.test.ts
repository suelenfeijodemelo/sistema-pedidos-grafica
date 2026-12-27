import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../services/auth.service';
import { ProductsService } from '../services/products.service';
import { StatusesService } from '../services/statuses.service';
import { UsersService } from '../services/users.service';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { ProductsRepository } from '../repositories/products.repository';
import type { StatusesRepository } from '../repositories/statuses.repository';
import type { Storage } from '../repositories/storage';
import type { UsersRepository, UsuarioRegistro } from '../repositories/users.repository';
import type { TokenPayload } from '../security/auth';

const admin: TokenPayload = { sub: 1, name: 'Admin', role: 'admin', canDelete: true, exp: 0 };
const atendente: TokenPayload = {
  sub: 2,
  name: 'Atendente',
  role: 'atendente',
  canDelete: false,
  exp: 0,
};
const cliente: TokenPayload = {
  sub: 3,
  name: 'Cliente',
  role: 'cliente',
  canDelete: false,
  exp: 0,
};
const storageFake = { put: vi.fn(), get: vi.fn(), delete: vi.fn() } as unknown as Storage;

describe('ProductsService — permissões', () => {
  const repo = {
    existeAlgum: vi.fn(async () => true),
    criar: vi.fn(async (d: object) => ({
      id: 9,
      photoKey: null,
      templateKey: null,
      templateName: null,
      active: 1,
      simulated: 0,
      createdAt: 'x',
      ...d,
    })),
  } as unknown as ProductsRepository;
  const service = new ProductsService(repo, storageFake);

  it('atendente não cadastra produto (SEM_PERMISSAO)', async () => {
    await expect(
      service.criar(atendente, { name: 'Novo', basePriceCents: 100 }),
    ).rejects.toMatchObject({ codigo: 'SEM_PERMISSAO' });
  });

  it('admin cadastra produto', async () => {
    const dto = await service.criar(admin, { name: 'Novo', basePriceCents: 100 });
    expect(dto.name).toBe('Novo');
  });

  it('gabarito fora de CDR/PDF é recusado', async () => {
    const repoComProduto = {
      buscarPorId: vi.fn(async () => ({ id: 1 })),
    } as unknown as ProductsRepository;
    const svc = new ProductsService(repoComProduto, storageFake);
    const arquivo = new File(['x'], 'gabarito.png', { type: 'image/png' });
    await expect(svc.enviarFotoOuGabarito(admin, 1, 'template', arquivo)).rejects.toMatchObject({
      codigo: 'GABARITO_FORMATO_INVALIDO',
    });
  });
});

describe('StatusesService — status personalizados', () => {
  function montar() {
    const statuses = {
      listar: vi.fn(async () => []),
      buscarPorId: vi.fn(async (id: number) => ({
        id,
        name: 'Urgente',
        color: '#f00',
        createdAt: 'x',
      })),
      criar: vi.fn(async (d: object) => ({ id: 5, ...d })),
      atualizar: vi.fn(async (id: number, d: object) => ({
        id,
        name: 'Urgente',
        color: '#f00',
        createdAt: 'x',
        ...d,
      })),
      excluir: vi.fn(async () => undefined),
    } as unknown as StatusesRepository;
    const orders = {
      liberarStatusPersonalizado: vi.fn(async () => undefined),
    } as unknown as OrdersRepository;
    return { service: new StatusesService(statuses, orders), statuses, orders };
  }

  it('equipe cria status; cliente não', async () => {
    const { service } = montar();
    await expect(service.criar(atendente, { name: 'Urgente' })).resolves.toMatchObject({
      name: 'Urgente',
    });
    await expect(service.criar(cliente, { name: 'Urgente' })).rejects.toMatchObject({
      codigo: 'SEM_PERMISSAO',
    });
  });

  it('só admin exclui status e libera os pedidos dele', async () => {
    const { service, orders } = montar();
    await expect(service.excluir(atendente, 5)).rejects.toMatchObject({ codigo: 'SEM_PERMISSAO' });
    await service.excluir(admin, 5);
    expect(orders.liberarStatusPersonalizado).toHaveBeenCalledWith(5, expect.any(String));
  });
});

describe('UsersService/AuthService — perfis', () => {
  const registro = (extra: Partial<UsuarioRegistro> = {}): UsuarioRegistro => ({
    id: 10,
    name: 'Novo',
    username: 'novo',
    passwordHash: 'hash',
    role: 'atendente',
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
    email: null,
    emailVerifiedAt: null,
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
    createdAt: 'x',
    ...extra,
  });

  it('atendente criado sem permissão nasce sem poder excluir; cliente nunca pode', async () => {
    const criar = vi.fn(async (d: Partial<UsuarioRegistro>) => registro(d));
    const repo = {
      buscarPorUsername: vi.fn(async () => undefined),
      buscarPorEmail: vi.fn(async () => undefined),
      buscarPorId: vi.fn(async () => undefined),
      registrarAuditoria: vi.fn(async () => undefined),
      criar,
    } as unknown as UsersRepository;
    const service = new UsersService(repo);
    const criado = await service.criar(admin, {
      name: 'A',
      username: 'a',
      email: 'a@exemplo.com',
      password: '123456',
      role: 'cliente',
      canDelete: true,
    });
    expect(criar).toHaveBeenCalledWith(expect.objectContaining({ role: 'cliente', canDelete: 0 }));
    // Admin criando = confirmação manual: nasce verificado, sem vazar hash.
    expect(criado).toMatchObject({ email: 'a@exemplo.com', emailVerified: true });
    expect(criado).not.toHaveProperty('passwordHash');
    expect(criado).not.toHaveProperty('emailVerificationCodeHash');
    expect(criado).not.toHaveProperty('sessionVersion');
  });

  it('não-admin não gerencia perfis', async () => {
    const service = new UsersService({} as UsersRepository);
    await expect(service.listar(atendente)).rejects.toMatchObject({ codigo: 'SEM_PERMISSAO' });
  });

  it('setup recusado quando admin já existe (ADMIN_JA_CRIADO)', async () => {
    const repo = { existeAdmin: vi.fn(async () => true) } as unknown as UsersRepository;
    const auth = new AuthService(repo, 'segredo-de-teste', async () => undefined);
    await expect(
      auth.setup({
        name: 'Suelen',
        username: 'suelen',
        email: 'suelen@exemplo.com',
        password: '123456',
      }),
    ).rejects.toMatchObject({ codigo: 'ADMIN_JA_CRIADO' });
  });

  it('login com senha errada usa CREDENCIAIS_INVALIDAS', async () => {
    const repo = {
      buscarPorUsername: vi.fn(async () => registro({ passwordHash: 'pbkdf2$invalido$invalido' })),
    } as unknown as UsersRepository;
    const auth = new AuthService(repo, 'segredo-de-teste', async () => undefined);
    await expect(auth.login({ username: 'novo', password: 'errada' })).rejects.toMatchObject({
      codigo: 'CREDENCIAIS_INVALIDAS',
    });
  });
});
