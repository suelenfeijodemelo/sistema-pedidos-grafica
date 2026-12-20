import { describe, expect, it } from 'vitest';
import { criarAmbiente, SENHA_TESTE, type AmbienteTeste } from './ajuda';

/**
 * Integração — conta e acesso (Rodada 1): auth.routes.ts + users.routes.ts.
 *
 * O esperado vem das regras da Suelen (docs/REGRAS.md, AGENTS.md e
 * manual), NÃO do comportamento atual. Divergência conhecida fica
 * `it.fails` e listada em docs/TESTES.md §8 — nunca ajustar o teste
 * para passar.
 *
 * Por rota: sucesso; sem login (varredura em cobertura-rotas.test.ts +
 * casos aqui); cada perfil sem permissão; dados inválidos; registro
 * inexistente; cliente tentando ver/alterar dado de outro.
 */

const NASCIMENTO_ADULTO = '1990-05-10';
const NASCIMENTO_MENOR = '2015-05-10';

async function ambienteComEquipe() {
  const amb = criarAmbiente();
  const admin = await amb.criarAdmin();
  const atendente = await amb.criarPerfil(admin.token, 'atendente');
  const designer = await amb.criarPerfil(admin.token, 'designer');
  const cliente = await amb.criarPerfil(admin.token, 'cliente');
  const outroCliente = await amb.criarPerfil(admin.token, 'cliente');
  return { amb, admin, atendente, designer, cliente, outroCliente };
}

function dadosCadastro(amb: AmbienteTeste, extras: Record<string, unknown> = {}) {
  return {
    name: 'Maria Cliente',
    email: `maria${amb.sufixo}@teste.local`,
    password: SENHA_TESTE,
    whatsapp: '(81) 99999-0000',
    birthDate: NASCIMENTO_ADULTO,
    lgpdAccepted: true,
    ...extras,
  };
}

describe('primeiro acesso (setup) e canais de código', () => {
  it('status pede adm; setup cria adm com sessão; depois status muda e setup repete = 409', async () => {
    const amb = criarAmbiente();
    const antes = await amb.chamar('GET', '/api/setup/status');
    expect(antes.status).toBe(200);
    expect(antes.corpo.data).toMatchObject({ needsAdmin: true });

    const admin = await amb.criarAdmin();
    expect(admin.user).toMatchObject({ role: 'admin', canDelete: true, emailVerified: true });
    expect(JSON.stringify(admin.user)).not.toContain('passwordHash');

    const depois = await amb.chamar('GET', '/api/setup/status');
    expect(depois.corpo.data).toMatchObject({ needsAdmin: false });

    const repetido = await amb.chamar('POST', '/api/setup', {
      corpo: {
        name: 'Outra',
        username: `outra${amb.sufixo}`,
        email: `outra${amb.sufixo}@teste.local`,
        password: SENHA_TESTE,
        lgpdAccepted: true,
      },
    });
    expect(repetido.status).toBe(409);
    expect(repetido.corpo.codigo).toBe('ADMIN_JA_CRIADO');
  });

  it('setup com dados inválidos = 400 nomeando o campo; sem LGPD = 422', async () => {
    const amb = criarAmbiente();
    for (const corpo of [
      { name: 'A', username: 'com espaco', email: 'a@teste.local', password: SENHA_TESTE },
      { name: 'A', username: `a${amb.sufixo}`, email: 'nao-e-email', password: SENHA_TESTE },
      { name: 'A', username: `a${amb.sufixo}`, email: 'a@teste.local', password: '123' },
      { username: `a${amb.sufixo}`, email: 'a@teste.local', password: SENHA_TESTE },
    ]) {
      const r = await amb.chamar('POST', '/api/setup', { corpo });
      expect(r.status).toBe(400);
      expect(r.corpo.codigo).toBe('VALIDACAO');
    }
    const semLgpd = await amb.chamar('POST', '/api/setup', {
      corpo: {
        name: 'A',
        username: `a${amb.sufixo}`,
        email: 'a@teste.local',
        password: SENHA_TESTE,
        lgpdAccepted: false,
      },
    });
    expect(semLgpd.status).toBe(422);
    expect(semLgpd.corpo.codigo).toBe('LGPD_NAO_ACEITA');
  });

  it('canais de código sem provedor = os dois desligados, sem fingir envio', async () => {
    const amb = criarAmbiente();
    const r = await amb.chamar('GET', '/api/auth/canais-codigo');
    expect(r.status).toBe(200);
    expect(r.corpo.data).toMatchObject({ canaisCodigo: { email: false, whatsapp: false } });
  });

  it('health responde ok sem login', async () => {
    const amb = criarAmbiente();
    const r = await amb.chamar('GET', '/api/health');
    expect(r.status).toBe(200);
    expect(r.corpo.data).toMatchObject({ ok: true });
  });
});

describe('cadastro público de cliente', () => {
  it('sucesso: nasce cliente não verificado, sem sessão e sem fingir e-mail', async () => {
    const amb = criarAmbiente();
    await amb.criarAdmin();
    const r = await amb.chamar('POST', '/api/auth/register-client', {
      corpo: dadosCadastro(amb, { role: 'admin', canDelete: true }),
    });
    expect(r.status).toBe(201);
    expect(r.corpo.data).toMatchObject({
      needsEmailVerification: true,
      emailDeliveryConfigured: false,
      emailSent: false,
    });
    expect(r.corpo.data?.token).toBeUndefined();

    // Perfil forçado: pedir admin no corpo não vira admin.
    const linhas = await amb.consultar(
      'SELECT role, can_delete, email_verified_at, whatsapp, username, address, document FROM users WHERE email = ?',
      `maria${amb.sufixo}@teste.local`,
    );
    expect(linhas[0]).toMatchObject({ role: 'cliente', can_delete: 0, email_verified_at: null });
    expect(linhas[0].whatsapp).toBe('5581999990000'); // normalizado com DDI
    // Cadastro menor: usuário gerado do e-mail, sem endereço/CPF.
    expect(linhas[0].username).toBe(`maria${amb.sufixo}`);
    expect(linhas[0].address).toBeNull();
    expect(linhas[0].document).toBeNull();

    // Sem verificar, não entra.
    const login = await amb.login(`maria${amb.sufixo}@teste.local`);
    expect(login.status).toBe(403);
    expect(login.corpo.codigo).toBe('EMAIL_NAO_VERIFICADO');
  });

  it('regras do cadastro: LGPD, 18+, nascimento e WhatsApp obrigatórios', async () => {
    const amb = criarAmbiente();
    const casos: [Record<string, unknown>, number, string][] = [
      [{ lgpdAccepted: false }, 422, 'LGPD_NAO_ACEITA'],
      [{ birthDate: NASCIMENTO_MENOR }, 422, 'MENOR_DE_IDADE'],
      [{ birthDate: undefined }, 400, 'VALIDACAO'],
      [{ whatsapp: '123' }, 400, 'VALIDACAO'],
      [{ whatsapp: undefined }, 400, 'VALIDACAO'],
      [{ email: 'invalido' }, 400, 'VALIDACAO'],
      [{ password: '123' }, 400, 'VALIDACAO'],
    ];
    for (const [extras, status, codigo] of casos) {
      const corpo = dadosCadastro(amb, extras);
      if ('birthDate' in extras && extras.birthDate === undefined)
        delete (corpo as Record<string, unknown>).birthDate;
      if ('whatsapp' in extras && extras.whatsapp === undefined)
        delete (corpo as Record<string, unknown>).whatsapp;
      const r = await amb.chamar('POST', '/api/auth/register-client', { corpo });
      expect(r.status, JSON.stringify(extras)).toBe(status);
      expect(r.corpo.codigo).toBe(codigo);
    }
  });

  it('e-mail repetido = 409; mesmo prefixo de e-mail gera usuário com número, sem colidir', async () => {
    const amb = criarAmbiente();
    await amb.chamar('POST', '/api/auth/register-client', { corpo: dadosCadastro(amb) });
    const mesmoPrefixo = await amb.chamar('POST', '/api/auth/register-client', {
      corpo: dadosCadastro(amb, { email: `maria${amb.sufixo}@outro.local` }),
    });
    expect(mesmoPrefixo.status).toBe(201);
    const usuarios = await amb.consultar('SELECT username FROM users ORDER BY id');
    expect(usuarios.map((u) => u.username)).toEqual([
      `maria${amb.sufixo}`,
      `maria${amb.sufixo}2`,
    ]);
    const mesmoEmail = await amb.chamar('POST', '/api/auth/register-client', {
      corpo: dadosCadastro(amb, { email: `MARIA${amb.sufixo}@TESTE.LOCAL` }),
    });
    expect(mesmoEmail.status).toBe(409);
    expect(mesmoEmail.corpo.codigo).toBe('EMAIL_JA_CADASTRADO');
  });

  it('sem WhatsApp = 400 nomeando o campo whatsapp', async () => {
    const amb = criarAmbiente();
    const corpo = dadosCadastro(amb) as Record<string, unknown>;
    delete corpo.whatsapp;
    const r = await amb.chamar('POST', '/api/auth/register-client', { corpo });
    expect(r.status).toBe(400);
    expect(r.corpo.codigo).toBe('VALIDACAO');
    expect(JSON.stringify(r.corpo)).toContain('whatsapp');
    expect(JSON.stringify(r.corpo)).toContain('WhatsApp');
  });
});

describe('cadastro menor: usuário editável e conta antiga', () => {
  it('cliente troca o usuário gerado em Meu perfil; espaço e repetido são recusados', async () => {
    const { amb, cliente, outroCliente } = await ambienteComEquipe();
    const troca = await amb.chamar('PATCH', '/api/me', {
      token: cliente.token,
      corpo: { username: `novo${amb.sufixo}` },
    });
    expect(troca.status).toBe(200);
    expect(troca.corpo.data?.user?.username).toBe(`novo${amb.sufixo}`);
    expect((await amb.login(`novo${amb.sufixo}`)).status).toBe(200);

    const comEspaco = await amb.chamar('PATCH', '/api/me', {
      token: cliente.token,
      corpo: { username: 'novo nome' },
    });
    expect(comEspaco.status).toBe(400);
    expect(JSON.stringify(comEspaco.corpo)).toContain('username');

    const repetido = await amb.chamar('PATCH', '/api/me', {
      token: cliente.token,
      corpo: { username: outroCliente.username },
    });
    expect(repetido.status).toBe(409);
    expect(repetido.corpo.codigo).toBe('USUARIO_JA_EXISTE');
  });

  it('conta antiga com espaço no usuário continua entrando e salvando o perfil', async () => {
    const { amb, cliente } = await ambienteComEquipe();
    amb.db.executarScript(
      `UPDATE users SET username = 'maria silva' WHERE id = ${Number(cliente.user.id)}`,
    );
    expect((await amb.login('maria silva')).status).toBe(200);
    const salva = await amb.chamar('PATCH', '/api/me', {
      token: cliente.token,
      corpo: { username: 'maria silva', name: 'Maria Silva' },
    });
    expect(salva.status).toBe(200);
    expect(salva.corpo.data?.user?.username).toBe('maria silva');
  });
});

describe('verificação de e-mail, reenvio e recuperação de senha', () => {
  it('código certo verifica e já entra; código errado/inexistente = 400', async () => {
    const amb = criarAmbiente();
    await amb.criarAdmin();
    await amb.chamar('POST', '/api/auth/register-client', { corpo: dadosCadastro(amb) });
    const [linha] = await amb.consultar(
      'SELECT id FROM users WHERE email = ?',
      `maria${amb.sufixo}@teste.local`,
    );
    await amb.semearCodigo(Number(linha.id), 'verificar', '123456');

    const errado = await amb.chamar('POST', '/api/auth/verify-email', {
      corpo: { email: `maria${amb.sufixo}@teste.local`, code: '000000' },
    });
    expect(errado.status).toBe(400);
    expect(errado.corpo.codigo).toBe('EMAIL_CODIGO_INVALIDO');

    const inexistente = await amb.chamar('POST', '/api/auth/verify-email', {
      corpo: { email: `ninguem${amb.sufixo}@teste.local`, code: '123456' },
    });
    expect(inexistente.status).toBe(400);
    expect(inexistente.corpo.codigo).toBe('EMAIL_CODIGO_INVALIDO');

    const formato = await amb.chamar('POST', '/api/auth/verify-email', {
      corpo: { email: `maria${amb.sufixo}@teste.local`, code: 'abc' },
    });
    expect(formato.status).toBe(400);
    expect(formato.corpo.codigo).toBe('VALIDACAO');

    const certo = await amb.chamar('POST', '/api/auth/verify-email', {
      corpo: { email: `maria${amb.sufixo}@teste.local`, code: '123456' },
    });
    expect(certo.status).toBe(200);
    expect(certo.corpo.data?.token).toBeTruthy();
    expect(certo.corpo.data?.user).toMatchObject({ role: 'cliente', emailVerified: true });

    // Cadastro novo entra com e-mail e senha.
    const login = await amb.login(`maria${amb.sufixo}@teste.local`);
    expect(login.status).toBe(200);
  });

  it('reenvio e esqueci-senha são genéricos: existente e inexistente respondem igual', async () => {
    const amb = criarAmbiente();
    await amb.criarAdmin();
    for (const rota of ['/api/auth/resend-verification', '/api/auth/forgot-password']) {
      const existente = await amb.chamar('POST', rota, {
        corpo: { email: `admin${amb.sufixo}@teste.local` },
      });
      const inexistente = await amb.chamar('POST', rota, {
        corpo: { email: `ninguem${amb.sufixo}@teste.local` },
      });
      expect(existente.status).toBe(200);
      expect(inexistente.status).toBe(200);
      expect(inexistente.corpo.data).toEqual(existente.corpo.data);
      expect(existente.corpo.data).toMatchObject({ ok: true, emailDeliveryConfigured: false });

      const invalido = await amb.chamar('POST', rota, { corpo: { email: 'invalido' } });
      expect(invalido.status).toBe(400);
      expect(invalido.corpo.codigo).toBe('VALIDACAO');
    }
  });

  it('redefinir senha com código: entra com a nova, sessão antiga cai, sem sessão nova', async () => {
    const { amb, cliente } = await ambienteComEquipe();
    await amb.semearCodigo(Number(cliente.user.id), 'reset', '654321');

    const errado = await amb.chamar('POST', '/api/auth/reset-password', {
      corpo: { email: cliente.email, code: '000000', password: 'nova-senha-456' },
    });
    expect(errado.status).toBe(400);
    expect(errado.corpo.codigo).toBe('RESET_CODIGO_INVALIDO');

    const inexistente = await amb.chamar('POST', '/api/auth/reset-password', {
      corpo: {
        email: `ninguem${amb.sufixo}@teste.local`,
        code: '654321',
        password: 'nova-senha-456',
      },
    });
    expect(inexistente.status).toBe(400);
    expect(inexistente.corpo.codigo).toBe('RESET_CODIGO_INVALIDO');

    const certo = await amb.chamar('POST', '/api/auth/reset-password', {
      corpo: { email: cliente.email, code: '654321', password: 'nova-senha-456' },
    });
    expect(certo.status).toBe(200);
    expect(certo.corpo.data?.token).toBeUndefined();

    const meAntigo = await amb.chamar('GET', '/api/me', { token: cliente.token });
    expect(meAntigo.status).toBe(401);
    expect((await amb.login(cliente.username)).status).toBe(401);
    expect((await amb.login(cliente.username, 'nova-senha-456')).status).toBe(200);
  });
});

describe('login e troca de senha logado', () => {
  it('entra por usuário e por e-mail; senha errada e inexistente = mesmo 401', async () => {
    const { amb, cliente } = await ambienteComEquipe();
    expect((await amb.login(cliente.username)).status).toBe(200);
    expect((await amb.login(cliente.email)).status).toBe(200);
    expect((await amb.login(cliente.username.toUpperCase())).status).toBe(200);

    const errada = await amb.login(cliente.username, 'senha-errada');
    const inexistente = await amb.login(`ninguem${amb.sufixo}`);
    for (const r of [errada, inexistente]) {
      expect(r.status).toBe(401);
      expect(r.corpo.codigo).toBe('CREDENCIAIS_INVALIDAS');
    }
    const invalido = await amb.chamar('POST', '/api/auth/login', { corpo: { username: 'x' } });
    expect(invalido.status).toBe(400);
    expect(invalido.corpo.codigo).toBe('VALIDACAO');
  });

  it('trocar senha exige login e senha atual; devolve sessão nova e derruba a antiga', async () => {
    const { amb, cliente } = await ambienteComEquipe();
    const semLogin = await amb.chamar('POST', '/api/auth/change-password', {
      corpo: { currentPassword: SENHA_TESTE, newPassword: 'nova-senha-456' },
    });
    expect(semLogin.status).toBe(401);

    const atualErrada = await amb.chamar('POST', '/api/auth/change-password', {
      token: cliente.token,
      corpo: { currentPassword: 'errada', newPassword: 'nova-senha-456' },
    });
    expect(atualErrada.status).toBe(400);
    expect(atualErrada.corpo.codigo).toBe('SENHA_ATUAL_INVALIDA');

    const curta = await amb.chamar('POST', '/api/auth/change-password', {
      token: cliente.token,
      corpo: { currentPassword: SENHA_TESTE, newPassword: '123' },
    });
    expect(curta.status).toBe(400);

    const certo = await amb.chamar('POST', '/api/auth/change-password', {
      token: cliente.token,
      corpo: { currentPassword: SENHA_TESTE, newPassword: 'nova-senha-456' },
    });
    expect(certo.status).toBe(200);
    expect(certo.corpo.data?.token).toBeTruthy();
    expect(certo.corpo.data?.token).not.toBe(cliente.token);
    expect((await amb.chamar('GET', '/api/me', { token: cliente.token })).status).toBe(401);
    expect((await amb.chamar('GET', '/api/me', { token: certo.corpo.data?.token })).status).toBe(
      200,
    );
  });
});

describe('meu perfil (GET/PATCH /api/me)', () => {
  it('cada perfil vê só o próprio perfil, sem hash de senha/código', async () => {
    const { amb, admin, atendente, designer, cliente, outroCliente } = await ambienteComEquipe();
    for (const [sessao, role] of [
      [admin, 'admin'],
      [atendente, 'atendente'],
      [designer, 'designer'],
      [cliente, 'cliente'],
    ] as const) {
      const r = await amb.chamar('GET', '/api/me', { token: sessao.token });
      expect(r.status).toBe(200);
      expect(r.corpo.data?.user).toMatchObject({ role });
      expect(r.texto).not.toContain('passwordHash');
      expect(r.texto).not.toContain('CodeHash');
    }
    const doCliente = await amb.chamar('GET', '/api/me', { token: cliente.token });
    expect(doCliente.corpo.data?.user?.id).toBe(cliente.user.id);
    expect(doCliente.corpo.data?.user?.id).not.toBe(outroCliente.user.id);
    expect(doCliente.texto).not.toContain(outroCliente.email);
  });

  it('cliente edita nome/WhatsApp/endereço e isso não toca o outro cliente', async () => {
    const { amb, cliente, outroCliente } = await ambienteComEquipe();
    const r = await amb.chamar('PATCH', '/api/me', {
      token: cliente.token,
      corpo: { name: 'Cliente Editado', whatsapp: '(81) 98888-1111', address: 'Rua A, 10' },
    });
    expect(r.status).toBe(200);
    expect(r.corpo.data?.user).toMatchObject({
      name: 'Cliente Editado',
      whatsapp: '5581988881111',
      address: 'Rua A, 10',
    });
    const outro = await amb.chamar('GET', '/api/me', { token: outroCliente.token });
    expect(outro.corpo.data?.user?.name).not.toBe('Cliente Editado');
  });

  it('cliente não troca e-mail pelo PATCH; dado travado não muda; inválidos = 400', async () => {
    const amb = criarAmbiente();
    await amb.criarAdmin();
    await amb.chamar('POST', '/api/auth/register-client', {
      corpo: dadosCadastro(amb),
    });
    const [linha] = await amb.consultar(
      'SELECT id FROM users WHERE email = ?',
      `maria${amb.sufixo}@teste.local`,
    );
    await amb.semearCodigo(Number(linha.id), 'verificar');
    const verificada = await amb.chamar('POST', '/api/auth/verify-email', {
      corpo: { email: `maria${amb.sufixo}@teste.local`, code: '123456' },
    });
    const token = verificada.corpo.data?.token as string;

    const trocaEmail = await amb.chamar('PATCH', '/api/me', {
      token,
      corpo: { email: `nova${amb.sufixo}@teste.local` },
    });
    expect(trocaEmail.status).toBe(403);
    expect(trocaEmail.corpo.codigo).toBe('EMAIL_SOMENTE_ADMIN');

    const nascimento = await amb.chamar('PATCH', '/api/me', {
      token,
      corpo: { birthDate: '1991-01-01' },
    });
    expect(nascimento.status).toBe(403);
    expect(nascimento.corpo.codigo).toBe('CAMPO_TRAVADO');

    // Estado civil não vem mais do cadastro: define uma vez no perfil e trava.
    const defineEstadoCivil = await amb.chamar('PATCH', '/api/me', {
      token,
      corpo: { maritalStatus: 'solteira' },
    });
    expect(defineEstadoCivil.status).toBe(200);
    const estadoCivil = await amb.chamar('PATCH', '/api/me', {
      token,
      corpo: { maritalStatus: 'casada' },
    });
    expect(estadoCivil.status).toBe(403);
    expect(estadoCivil.corpo.codigo).toBe('CAMPO_TRAVADO');

    // Repetir o mesmo valor travado pode (a tela envia o formulário inteiro).
    const mesmoValor = await amb.chamar('PATCH', '/api/me', {
      token,
      corpo: { birthDate: NASCIMENTO_ADULTO, maritalStatus: 'solteira' },
    });
    expect(mesmoValor.status).toBe(200);

    for (const corpo of [
      { whatsapp: '123' },
      { addresses: [{ endereco: 'A' }, { endereco: 'B' }, { endereco: 'C' }] },
      { personType: 'outro' },
    ]) {
      const r = await amb.chamar('PATCH', '/api/me', { token, corpo });
      expect(r.status).toBe(400);
      expect(r.corpo.codigo).toBe('VALIDACAO');
    }
  });
});

describe('troca única de e-mail com código', () => {
  it('cliente que já tem e-mail não troca de novo = 403', async () => {
    const { amb, cliente } = await ambienteComEquipe();
    const r = await amb.chamar('POST', '/api/auth/me/email-change', {
      token: cliente.token,
      corpo: { email: `novo${amb.sufixo}@teste.local` },
    });
    expect(r.status).toBe(403);
    expect(r.corpo.codigo).toBe('EMAIL_SOMENTE_ADMIN');
  });

  it('cliente sem e-mail, sem provedor: 503 honesto e troca não é consumida', async () => {
    const { amb, admin, cliente } = await ambienteComEquipe();
    const remover = await amb.chamar('PATCH', `/api/users/${cliente.user.id}`, {
      token: admin.token,
      corpo: { email: null },
    });
    expect(remover.status).toBe(200);

    const duplicado = await amb.chamar('POST', '/api/auth/me/email-change', {
      token: cliente.token,
      corpo: { email: `admin${amb.sufixo}@teste.local` },
    });
    expect(duplicado.status).toBe(409);
    expect(duplicado.corpo.codigo).toBe('EMAIL_JA_CADASTRADO');

    const invalido = await amb.chamar('POST', '/api/auth/me/email-change', {
      token: cliente.token,
      corpo: { email: 'invalido' },
    });
    expect(invalido.status).toBe(400);

    const r = await amb.chamar('POST', '/api/auth/me/email-change', {
      token: cliente.token,
      corpo: { email: `novo${amb.sufixo}@teste.local` },
    });
    expect(r.status).toBe(503);
    expect(r.corpo.codigo).toBe('EMAIL_NAO_CONFIGURADO');
    const me = await amb.chamar('GET', '/api/me', { token: cliente.token });
    expect(me.corpo.data?.user).toMatchObject({ email: null, emailChangeAvailable: true });
  });

  it('confirmar com código troca e consome a única vez; sem pendência/código errado = 400', async () => {
    const { amb, admin, cliente } = await ambienteComEquipe();
    await amb.chamar('PATCH', `/api/users/${cliente.user.id}`, {
      token: admin.token,
      corpo: { email: null },
    });

    const semPendencia = await amb.chamar('POST', '/api/auth/me/email-change/confirm', {
      token: cliente.token,
      corpo: { code: '123456' },
    });
    expect(semPendencia.status).toBe(400);
    expect(semPendencia.corpo.codigo).toBe('EMAIL_CODIGO_INVALIDO');

    const novoEmail = `novo${amb.sufixo}@teste.local`;
    await amb.semearCodigo(Number(cliente.user.id), 'trocar-email', '123456', {
      emailPendente: novoEmail,
    });
    const errado = await amb.chamar('POST', '/api/auth/me/email-change/confirm', {
      token: cliente.token,
      corpo: { code: '000000' },
    });
    expect(errado.status).toBe(400);

    const certo = await amb.chamar('POST', '/api/auth/me/email-change/confirm', {
      token: cliente.token,
      corpo: { code: '123456' },
    });
    expect(certo.status).toBe(200);
    expect(certo.corpo.data?.user).toMatchObject({ email: novoEmail, emailVerified: true });

    const deNovo = await amb.chamar('POST', '/api/auth/me/email-change', {
      token: cliente.token,
      corpo: { email: `outro${amb.sufixo}@teste.local` },
    });
    expect(deNovo.status).toBe(403);
    expect(deNovo.corpo.codigo).toBe('EMAIL_SOMENTE_ADMIN');
  });
});

describe('aceite LGPD', () => {
  it('registra aceite com versão; sem login = 401', async () => {
    const { amb, cliente } = await ambienteComEquipe();
    const r = await amb.chamar('POST', '/api/me/lgpd-accept', {
      token: cliente.token,
      corpo: { version: '2026-12-13' },
    });
    expect(r.status).toBe(200);
    expect(r.corpo.data).toMatchObject({ version: '2026-12-13' });
    expect(r.corpo.data?.lgpdAcceptedAt).toBeTruthy();
    const semLogin = await amb.chamar('POST', '/api/me/lgpd-accept', { corpo: {} });
    expect(semLogin.status).toBe(401);
  });

  // Erro conhecido nº 1 (docs/TESTES.md §8), corrigido na Rodada 1 de
  // correções: corpo inválido é 400 VALIDACAO e o aceite NÃO é registrado.
  it('corpo inválido no aceite LGPD é 400 VALIDACAO e não registra', async () => {
    const { amb, cliente } = await ambienteComEquipe();
    const antes = await amb.chamar('GET', '/api/me', { token: cliente.token });
    const r = await amb.chamar('POST', '/api/me/lgpd-accept', {
      token: cliente.token,
      corpo: { version: 12345 },
    });
    expect(r.status).toBe(400);
    expect(r.corpo.codigo).toBe('VALIDACAO');
    const depois = await amb.chamar('GET', '/api/me', { token: cliente.token });
    expect(depois.corpo.data?.user?.lgpdAcceptedAt ?? null).toBe(
      antes.corpo.data?.user?.lgpdAcceptedAt ?? null,
    );
  });
});

describe('painel de perfis (GET/POST /api/users)', () => {
  it('só adm lista; atendente/designer/cliente = 403 e cliente não vê dado de outro', async () => {
    const { amb, admin, atendente, designer, cliente, outroCliente } = await ambienteComEquipe();
    const lista = await amb.chamar('GET', '/api/users', { token: admin.token });
    expect(lista.status).toBe(200);
    const users = lista.corpo.data?.users as unknown as Record<string, unknown>[];
    expect(users).toHaveLength(5);
    expect(users.find((u) => u.id === designer.user.id)).toMatchObject({
      grupo: 'funcionario',
      rotuloPerfil: 'Designer gráfico',
    });
    expect(users.find((u) => u.id === cliente.user.id)).toMatchObject({ grupo: 'cliente' });
    expect(lista.texto).not.toContain('passwordHash');

    for (const sessao of [atendente, designer, cliente]) {
      const r = await amb.chamar('GET', '/api/users', { token: sessao.token });
      expect(r.status).toBe(403);
      expect(r.corpo.codigo).toBe('SEM_PERMISSAO');
      expect(r.texto).not.toContain(outroCliente.email);
    }
  });

  it('adm cria cada perfil já verificado; cliente nunca nasce podendo excluir', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    for (const perfil of ['admin', 'atendente', 'designer', 'cliente'] as const) {
      const criado = await amb.criarPerfil(admin.token, perfil, { canDelete: true });
      expect(criado.user).toMatchObject({ role: perfil, emailVerified: true });
      if (perfil === 'cliente') expect(criado.user.canDelete).toBe(false);
      if (perfil === 'admin') expect(criado.user.canDelete).toBe(true);
    }
  });

  it('criar perfil: sem permissão = 403; duplicado = 409; inválido = 400/422', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    const corpo = {
      name: 'Novo',
      username: `novo${amb.sufixo}`,
      email: `novo${amb.sufixo}@teste.local`,
      password: SENHA_TESTE,
      role: 'cliente',
    };
    for (const sessao of [atendente, designer, cliente]) {
      const r = await amb.chamar('POST', '/api/users', { token: sessao.token, corpo });
      expect(r.status).toBe(403);
      expect(r.corpo.codigo).toBe('SEM_PERMISSAO');
    }
    const duplicado = await amb.chamar('POST', '/api/users', {
      token: admin.token,
      corpo: { ...corpo, username: cliente.username },
    });
    expect(duplicado.status).toBe(409);
    expect(duplicado.corpo.codigo).toBe('USUARIO_JA_EXISTE');

    for (const [extras, status] of [
      [{ role: 'gerente' }, 400],
      [{ username: 'com espaco' }, 400],
      [{ email: 'invalido' }, 400],
      [{ birthDate: NASCIMENTO_MENOR }, 422],
    ] as const) {
      const r = await amb.chamar('POST', '/api/users', {
        token: admin.token,
        corpo: { ...corpo, username: `x${amb.sufixo}${status}`, ...extras },
      });
      expect(r.status).toBe(status);
    }
  });
});

describe('editar perfil (PATCH /api/users/:id)', () => {
  it('adm edita qualquer campo, inclusive travado e confirmação manual de e-mail', async () => {
    const { amb, admin, cliente } = await ambienteComEquipe();
    const r = await amb.chamar('PATCH', `/api/users/${cliente.user.id}`, {
      token: admin.token,
      corpo: { name: 'Nome Corrigido', birthDate: '1992-02-02', emailVerified: true },
    });
    expect(r.status).toBe(200);
    const me = await amb.chamar('GET', '/api/me', { token: cliente.token });
    expect(me.corpo.data?.user).toMatchObject({
      name: 'Nome Corrigido',
      birthDate: '1992-02-02',
      emailVerified: true,
    });
  });

  it('só a adm altera e-mail: atendente/designer/cliente = 403 EMAIL_SOMENTE_ADMIN', async () => {
    const { amb, admin, atendente, designer, cliente, outroCliente } = await ambienteComEquipe();
    for (const equipe of [atendente, designer]) {
      const email = await amb.chamar('PATCH', `/api/users/${cliente.user.id}`, {
        token: equipe.token,
        corpo: { email: `editado${amb.sufixo}${equipe.username}@teste.local` },
      });
      expect(email.status).toBe(403);
      expect(email.corpo.codigo).toBe('EMAIL_SOMENTE_ADMIN');

      const nome = await amb.chamar('PATCH', `/api/users/${cliente.user.id}`, {
        token: equipe.token,
        corpo: { name: 'Não Pode' },
      });
      expect(nome.status).toBe(403);
      expect(nome.corpo.codigo).toBe('SEM_PERMISSAO');

      const daAdm = await amb.chamar('PATCH', `/api/users/${admin.user.id}`, {
        token: equipe.token,
        corpo: { email: `adm${amb.sufixo}@teste.local` },
      });
      expect(daAdm.status).toBe(403);
      expect(daAdm.corpo.codigo).toBe('EMAIL_SOMENTE_ADMIN');
      // Nem o próprio e-mail já cadastrado, por nenhuma rota.
      const proprio = await amb.chamar('POST', '/api/auth/me/email-change', {
        token: equipe.token,
        corpo: { email: `proprio${amb.sufixo}${equipe.username}@teste.local` },
      });
      expect(proprio.status).toBe(403);
      expect(proprio.corpo.codigo).toBe('EMAIL_SOMENTE_ADMIN');
    }
    // Adm trocando e-mail de outra pessoa sem provedor: 503 honesto,
    // e-mail atual continua valendo (nada muda sem código no novo).
    const trocaAdm = await amb.chamar('PATCH', `/api/users/${cliente.user.id}`, {
      token: admin.token,
      corpo: { email: `trocado${amb.sufixo}@teste.local` },
    });
    expect(trocaAdm.status).toBe(503);
    expect(trocaAdm.corpo.codigo).toBe('EMAIL_NAO_CONFIGURADO');
    const meCliente = await amb.chamar('GET', '/api/me', { token: cliente.token });
    expect(meCliente.corpo.data?.user).toMatchObject({ email: cliente.email });
    // Cliente tentando alterar o outro (e a si mesmo pelo painel) = 403.
    for (const alvo of [outroCliente.user.id, cliente.user.id]) {
      const r = await amb.chamar('PATCH', `/api/users/${alvo}`, {
        token: cliente.token,
        corpo: { name: 'Invadido' },
      });
      expect(r.status).toBe(403);
    }
    const outro = await amb.chamar('GET', '/api/me', { token: outroCliente.token });
    expect(outro.corpo.data?.user?.name).not.toBe('Invadido');
  });

  it('inexistente = 404; inválido = 400; e-mail de outro = 409', async () => {
    const { amb, admin, cliente, outroCliente } = await ambienteComEquipe();
    const inexistente = await amb.chamar('PATCH', '/api/users/999999', {
      token: admin.token,
      corpo: { name: 'X' },
    });
    expect(inexistente.status).toBe(404);
    expect(inexistente.corpo.codigo).toBe('PERFIL_NAO_ENCONTRADO');

    const invalido = await amb.chamar('PATCH', `/api/users/${cliente.user.id}`, {
      token: admin.token,
      corpo: { email: 'invalido' },
    });
    expect(invalido.status).toBe(400);
    expect(invalido.corpo.codigo).toBe('VALIDACAO');

    const duplicado = await amb.chamar('PATCH', `/api/users/${cliente.user.id}`, {
      token: admin.token,
      corpo: { email: outroCliente.email },
    });
    expect(duplicado.status).toBe(409);
    expect(duplicado.corpo.codigo).toBe('EMAIL_JA_CADASTRADO');
  });

  // Erro conhecido nº 2 (docs/TESTES.md §8), corrigido na Rodada 1 de
  // correções: a edição força canDelete=false para cliente, igual à
  // criação — inclusive ao rebaixar funcionário com a permissão ligada.
  it('adm não deixa cliente com canDelete=true na edição', async () => {
    const { amb, admin, cliente } = await ambienteComEquipe();
    await amb.chamar('PATCH', `/api/users/${cliente.user.id}`, {
      token: admin.token,
      corpo: { canDelete: true },
    });
    const lista = await amb.chamar('GET', '/api/users', { token: admin.token });
    const users = lista.corpo.data?.users as unknown as Record<string, unknown>[];
    expect(users.find((u) => u.id === cliente.user.id)?.canDelete).toBe(false);
  });

  it('rebaixar funcionário com canDelete para cliente desliga a permissão', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente', { canDelete: true });
    expect(atendente.user.canDelete).toBe(true);
    const r = await amb.chamar('PATCH', `/api/users/${atendente.user.id}`, {
      token: admin.token,
      corpo: { role: 'cliente', canDelete: true },
    });
    expect(r.status).toBe(200);
    const lista = await amb.chamar('GET', '/api/users', { token: admin.token });
    const users = lista.corpo.data?.users as unknown as Record<string, unknown>[];
    expect(users.find((u) => u.id === atendente.user.id)).toMatchObject({
      role: 'cliente',
      canDelete: false,
    });
  });

  // Passo 7: mudar role/canDelete incrementa sessionVersion — a sessão
  // aberta antes da mudança deixa de valer (401) e a pessoa entra de
  // novo já com o perfil novo.
  it('rebaixar perfil derruba a sessão antiga; novo login vem como cliente', async () => {
    const { amb, admin, atendente } = await ambienteComEquipe();
    const rebaixar = await amb.chamar('PATCH', `/api/users/${atendente.user.id}`, {
      token: admin.token,
      corpo: { role: 'cliente' },
    });
    expect(rebaixar.status).toBe(200);
    const meuPerfil = await amb.chamar('GET', '/api/me', { token: atendente.token });
    expect(meuPerfil.status).toBe(401);
    const relogin = await amb.login(atendente.username);
    expect(relogin.status).toBe(200);
    expect(relogin.corpo.data?.user).toMatchObject({ role: 'cliente', canDelete: false });
  });

  it('mudar só o canDelete também derruba a sessão antiga', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente', { canDelete: false });
    const liberar = await amb.chamar('PATCH', `/api/users/${atendente.user.id}`, {
      token: admin.token,
      corpo: { canDelete: true },
    });
    expect(liberar.status).toBe(200);
    expect((await amb.chamar('GET', '/api/me', { token: atendente.token })).status).toBe(401);
    const relogin = await amb.login(atendente.username);
    expect(relogin.corpo.data?.user).toMatchObject({ role: 'atendente', canDelete: true });
  });
});

describe('excluir perfil (DELETE /api/users/:id)', () => {
  it('adm exclui: login e token da pessoa param de valer', async () => {
    const { amb, admin, cliente } = await ambienteComEquipe();
    const r = await amb.chamar('DELETE', `/api/users/${cliente.user.id}`, { token: admin.token });
    expect(r.status).toBe(200);
    expect((await amb.chamar('GET', '/api/me', { token: cliente.token })).status).toBe(401);
    expect((await amb.login(cliente.username)).status).toBe(401);
  });

  it('sem permissão = 403; próprio perfil = 400; inexistente = 404', async () => {
    const { amb, admin, atendente, designer, cliente, outroCliente } = await ambienteComEquipe();
    for (const sessao of [atendente, designer, cliente]) {
      const r = await amb.chamar('DELETE', `/api/users/${outroCliente.user.id}`, {
        token: sessao.token,
      });
      expect(r.status).toBe(403);
      expect(r.corpo.codigo).toBe('SEM_PERMISSAO');
    }
    const proprio = await amb.chamar('DELETE', `/api/users/${admin.user.id}`, {
      token: admin.token,
    });
    expect(proprio.status).toBe(400);

    const inexistente = await amb.chamar('DELETE', '/api/users/999999', { token: admin.token });
    expect(inexistente.status).toBe(404);
    expect(inexistente.corpo.codigo).toBe('PERFIL_NAO_ENCONTRADO');
  });
});
