import { describe, expect, it } from 'vitest';
import { criarAmbiente, SENHA_TESTE, type RespostaTeste } from './ajuda';

/**
 * Integração — Fase 1, Rodada 4 (aprovada em 21/12/2026): cadastro
 * público segue com 5 campos e estado civil sai da coleta/exibição.
 * Cliente antigo que ainda envia maritalStatus não quebra o fluxo:
 * o servidor aceita e ignora, sem gravar valor novo e sem apagar o
 * histórico já guardado no banco (sem migration).
 */

// Resposta JSON dinâmica da API, conferida campo a campo nos expects.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

describe('Fase 1 Rodada 4 — cadastro sem estado civil', () => {
  it('cadastro público ignora estado civil enviado e conta antiga preserva o histórico', async () => {
    const amb = criarAmbiente();
    await amb.criarAdmin();
    const email = `maria${amb.sufixo}@teste.local`;
    const cadastro = await amb.chamar('POST', '/api/auth/register-client', {
      corpo: {
        name: 'Maria Cliente',
        email,
        password: SENHA_TESTE,
        whatsapp: '(81) 99999-4004',
        birthDate: '1990-05-10',
        lgpdAccepted: true,
        // Campo que a tela nova não pede mais: não pode ser coletado.
        maritalStatus: 'casada',
      },
    });
    expect(cadastro.status).toBe(201);

    const [usuario] = await amb.consultar(
      'SELECT id, marital_status FROM users WHERE email = ?',
      email,
    );
    expect(usuario.marital_status).toBeNull();
    const [ficha] = await amb.consultar(
      'SELECT marital_status FROM customers WHERE user_id = ?',
      Number(usuario.id),
    );
    expect(ficha.marital_status).toBeNull();

    await amb.semearCodigo(Number(usuario.id), 'verificar');
    const verificada = await amb.chamar('POST', '/api/auth/verify-email', {
      corpo: { email, code: '123456' },
    });
    expect(verificada.status).toBe(200);
    expect(verificada.texto).not.toContain('maritalStatus');
    const token = dados(verificada).token as string;

    // Conta antiga com valor histórico: continua entrando, o valor
    // fica no banco, mas não aparece nem muda por envio novo.
    amb.db.executarScript(
      `UPDATE users SET marital_status = 'solteira' WHERE id = ${Number(usuario.id)}`,
    );
    amb.db.executarScript(
      `UPDATE customers SET marital_status = 'solteira' WHERE user_id = ${Number(usuario.id)}`,
    );
    const login = await amb.login(email);
    expect(login.status).toBe(200);
    expect(login.texto).not.toContain('maritalStatus');
    expect(login.texto).not.toContain('solteira');

    const edicao = await amb.chamar('PATCH', '/api/me', {
      token,
      corpo: { name: 'Maria Atualizada', maritalStatus: 'casada' },
    });
    expect(edicao.status).toBe(200);
    expect(dados(edicao).user.name).toBe('Maria Atualizada');
    expect(edicao.texto).not.toContain('maritalStatus');

    const [depois] = await amb.consultar(
      'SELECT marital_status FROM users WHERE id = ?',
      Number(usuario.id),
    );
    expect(depois.marital_status).toBe('solteira');
    const [fichaDepois] = await amb.consultar(
      'SELECT marital_status FROM customers WHERE user_id = ?',
      Number(usuario.id),
    );
    expect(fichaDepois.marital_status).toBe('solteira');
  });

  it('painel da adm e ficha da equipe ignoram estado civil novo e não exibem o antigo', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();

    const criado = await amb.chamar('POST', '/api/users', {
      token: admin.token,
      corpo: {
        name: 'Cliente Painel',
        username: `painel${amb.sufixo}`,
        email: `painel${amb.sufixo}@teste.local`,
        password: SENHA_TESTE,
        role: 'cliente',
        whatsapp: '(81) 99999-4005',
        maritalStatus: 'casada',
      },
    });
    expect(criado.status).toBe(201);
    expect(criado.texto).not.toContain('maritalStatus');
    const userId = dados(criado).user.id as number;
    const [semColeta] = await amb.consultar(
      'SELECT marital_status FROM users WHERE id = ?',
      userId,
    );
    expect(semColeta.marital_status).toBeNull();

    amb.db.executarScript(`UPDATE users SET marital_status = 'viuva' WHERE id = ${userId}`);
    const edicao = await amb.chamar('PATCH', `/api/users/${userId}`, {
      token: admin.token,
      corpo: { maritalStatus: 'casada' },
    });
    expect(edicao.status).toBe(200);
    const [preservado] = await amb.consultar(
      'SELECT marital_status FROM users WHERE id = ?',
      userId,
    );
    expect(preservado.marital_status).toBe('viuva');

    const perfis = await amb.chamar('GET', '/api/users', { token: admin.token });
    expect(perfis.status).toBe(200);
    expect(perfis.texto).not.toContain('maritalStatus');
    expect(perfis.texto).not.toContain('viuva');

    const fichaCriada = await amb.chamar('POST', '/api/customers', {
      token: admin.token,
      corpo: {
        name: 'Cliente Balcão Rodada 4',
        whatsapp: '(81) 99999-4006',
        maritalStatus: 'casada',
      },
    });
    expect(fichaCriada.status).toBe(201);
    expect(fichaCriada.texto).not.toContain('maritalStatus');
    const customerId = dados(fichaCriada).customer.id as number;
    const [fichaSemColeta] = await amb.consultar(
      'SELECT marital_status FROM customers WHERE id = ?',
      customerId,
    );
    expect(fichaSemColeta.marital_status).toBeNull();

    amb.db.executarScript(
      `UPDATE customers SET marital_status = 'solteira' WHERE id = ${customerId}`,
    );
    const fichaEditada = await amb.chamar('PATCH', `/api/customers/${customerId}`, {
      token: admin.token,
      corpo: { maritalStatus: 'casada' },
    });
    expect(fichaEditada.status).toBe(200);
    expect(fichaEditada.texto).not.toContain('maritalStatus');
    const [fichaPreservada] = await amb.consultar(
      'SELECT marital_status FROM customers WHERE id = ?',
      customerId,
    );
    expect(fichaPreservada.marital_status).toBe('solteira');

    const lista = await amb.chamar('GET', '/api/customers', { token: admin.token });
    expect(lista.status).toBe(200);
    expect(lista.texto).not.toContain('maritalStatus');
    expect(lista.texto).not.toContain('solteira');
    const detalhe = await amb.chamar('GET', `/api/customers/${customerId}`, {
      token: admin.token,
    });
    expect(detalhe.status).toBe(200);
    expect(detalhe.texto).not.toContain('maritalStatus');
    expect(detalhe.texto).not.toContain('solteira');
  });
});
