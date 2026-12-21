import { describe, expect, it } from 'vitest';
import { criarAmbiente, SENHA_TESTE, type AmbienteTeste, type RespostaTeste } from './ajuda';

/**
 * Integração — Fase 1, Rodada 2 (plano de evolução aprovado em
 * 20/12/2026): impedir clientes duplicados. WhatsApp compara
 * normalizado (máscara/espaços/+55), e-mail sem caixa; a equipe recebe
 * a referência do cadastro existente p/ usá-lo, sem mesclar ninguém.
 * Cadastro público NÃO é bloqueado só por WhatsApp compartilhado.
 */

// Resposta JSON dinâmica da API, conferida campo a campo nos expects.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;
const detalhes = (r: RespostaTeste): Dados => (r.corpo.detalhes ?? {}) as Dados;

async function criarProduto(amb: AmbienteTeste, tokenAdmin: string) {
  const r = await amb.chamar('POST', '/api/products', {
    token: tokenAdmin,
    corpo: { name: 'Cartão Rodada 2', category: 'Papelaria', basePriceCents: 10000 },
  });
  if (r.status !== 201) throw new Error(`criar produto falhou: ${r.status} ${r.texto}`);
  return dados(r).product as Dados;
}

describe('Fase 1 Rodada 2 — clientes duplicados', () => {
  it('mesmo WhatsApp em formatos diferentes não cria segunda ficha', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();

    const primeira = await amb.chamar('POST', '/api/customers', {
      token: admin.token,
      corpo: { name: 'Maria Balcão', whatsapp: '(81) 99999-1234' },
    });
    expect(primeira.status).toBe(201);
    const ficha = dados(primeira).customer as Dados;

    for (const formato of ['81999991234', '+55 81 99999-1234', '5581999991234']) {
      const duplicada = await amb.chamar('POST', '/api/customers', {
        token: admin.token,
        corpo: { name: 'Outra Pessoa', whatsapp: formato },
      });
      expect(duplicada.status).toBe(409);
      expect(duplicada.corpo.codigo).toBe('CLIENTE_DUPLICADO');
      expect(duplicada.corpo.mensagem).toContain('WhatsApp');
      expect(detalhes(duplicada)).toMatchObject({
        campo: 'whatsapp',
        clienteExistente: { id: ficha.id, customerId: ficha.id, name: 'Maria Balcão' },
      });
    }
    expect(await amb.consultar('SELECT id FROM customers')).toHaveLength(1);

    // Cadastro realmente novo continua funcionando.
    const nova = await amb.chamar('POST', '/api/customers', {
      token: admin.token,
      corpo: { name: 'João Novo', whatsapp: '(81) 98888-4321' },
    });
    expect(nova.status).toBe(201);
    expect(await amb.consultar('SELECT id FROM customers')).toHaveLength(2);

    // Cliente/visitante não recebem referência de cadastro alheio.
    const visitante = await amb.chamar('POST', '/api/customers', {
      corpo: { name: 'X', whatsapp: '(81) 99999-1234' },
    });
    expect(visitante.status).toBe(401);
    expect(visitante.corpo.detalhes).toBeUndefined();
  });

  it('pedido da equipe com WhatsApp de outra ficha recusa; usar o existente conclui', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const produto = await criarProduto(amb, admin.token);
    const ficha = dados(
      await amb.chamar('POST', '/api/customers', {
        token: admin.token,
        corpo: { name: 'Maria Balcão', whatsapp: '(81) 99999-1234' },
      }),
    ).customer as Dados;

    const corpoPedido = {
      items: [{ productId: produto.id, quantity: 1 }],
      paidOption: 'pago_50',
      artOption: 'enviar',
    };
    const duplicado = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: { ...corpoPedido, clientName: 'Filha da Maria', whatsapp: '+5581999991234' },
    });
    expect(duplicado.status).toBe(409);
    expect(duplicado.corpo.codigo).toBe('CLIENTE_DUPLICADO');
    expect(detalhes(duplicado).clienteExistente).toMatchObject({ id: ficha.id });
    // Nada gravado: nem pedido, nem ficha nova.
    expect(await amb.consultar('SELECT id FROM orders')).toHaveLength(0);
    expect(await amb.consultar('SELECT id FROM customers')).toHaveLength(1);

    // "Usar cadastro existente": mesmo pedido com o customerId devolvido.
    const usandoExistente = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: { ...corpoPedido, customerId: ficha.id, whatsapp: '+5581999991234' },
    });
    expect(usandoExistente.status).toBe(201);
    expect(dados(usandoExistente).order.customerId).toBe(ficha.id);
    expect(await amb.consultar('SELECT id FROM customers')).toHaveLength(1);

    // Mesma pessoa digitada de novo (nome igual, outro formato) reaproveita.
    const mesmaPessoa = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: { ...corpoPedido, clientName: ' maria balcão ', whatsapp: '81999991234' },
    });
    expect(mesmaPessoa.status).toBe(201);
    expect(dados(mesmaPessoa).order.customerId).toBe(ficha.id);
    expect(await amb.consultar('SELECT id FROM customers')).toHaveLength(1);
  });

  it('editar ficha: manter o próprio WhatsApp pode; mudar p/ o de outra, não', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const a = dados(
      await amb.chamar('POST', '/api/customers', {
        token: admin.token,
        corpo: { name: 'Cliente A', whatsapp: '(81) 99999-1111' },
      }),
    ).customer as Dados;
    const b = dados(
      await amb.chamar('POST', '/api/customers', {
        token: admin.token,
        corpo: { name: 'Cliente B', whatsapp: '(81) 98888-2222' },
      }),
    ).customer as Dados;

    const mesmo = await amb.chamar('PATCH', `/api/customers/${a.id}`, {
      token: admin.token,
      corpo: { whatsapp: '+55 81 99999-1111', address: 'Rua A' },
    });
    expect(mesmo.status).toBe(200);

    const paraOutro = await amb.chamar('PATCH', `/api/customers/${a.id}`, {
      token: admin.token,
      corpo: { whatsapp: '81988882222' },
    });
    expect(paraOutro.status).toBe(409);
    expect(paraOutro.corpo.codigo).toBe('CLIENTE_DUPLICADO');
    expect(detalhes(paraOutro).clienteExistente).toMatchObject({ id: b.id, name: 'Cliente B' });
    const linhas = await amb.consultar('SELECT whatsapp FROM customers WHERE id = ?', a.id);
    expect(linhas[0].whatsapp).not.toBe('81988882222');
  });

  it('e-mail igual com caixa diferente não duplica conta (adm e público)', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const outro = await amb.criarPerfil(admin.token, 'cliente');

    // Adm criando perfil com e-mail existente em maiúsculas.
    const duplicado = await amb.chamar('POST', '/api/users', {
      token: admin.token,
      corpo: {
        name: 'Cópia',
        username: `copia${amb.sufixo}`,
        email: cliente.email.toUpperCase(),
        password: SENHA_TESTE,
        role: 'cliente',
        whatsapp: '(81) 97777-3333',
      },
    });
    expect(duplicado.status).toBe(409);
    expect(duplicado.corpo.codigo).toBe('EMAIL_JA_CADASTRADO');
    expect(detalhes(duplicado)).toMatchObject({
      campo: 'email',
      clienteExistente: { userId: Number(cliente.user.id), email: cliente.email },
    });

    // Adm editando p/ o e-mail de outro (caixa diferente) também recusa.
    const edicao = await amb.chamar('PATCH', `/api/users/${outro.user.id}`, {
      token: admin.token,
      corpo: { email: cliente.email.toUpperCase() },
    });
    expect(edicao.status).toBe(409);
    expect(edicao.corpo.codigo).toBe('EMAIL_JA_CADASTRADO');

    // Salvar o próprio e-mail em outra caixa não é troca nem duplicidade.
    const proprio = await amb.chamar('PATCH', `/api/users/${cliente.user.id}`, {
      token: admin.token,
      corpo: { email: cliente.email.toUpperCase(), name: 'Cliente Renomeado' },
    });
    expect(proprio.status).toBe(200);

    // Público: mesmo e-mail em maiúsculas continua recusado, sem detalhes.
    const publico = await amb.chamar('POST', '/api/auth/register-client', {
      corpo: {
        name: 'Cópia Pública',
        email: cliente.email.toUpperCase(),
        password: SENHA_TESTE,
        whatsapp: '(81) 96666-4444',
        birthDate: '1990-01-01',
        lgpdAccepted: true,
      },
    });
    expect(publico.status).toBe(409);
    expect(publico.corpo.codigo).toBe('EMAIL_JA_CADASTRADO');
    expect(publico.corpo.detalhes).toBeUndefined();
  });

  it('conta pública com WhatsApp compartilhado não é bloqueada só por isso', async () => {
    const amb = criarAmbiente();
    const base = {
      password: SENHA_TESTE,
      whatsapp: '(81) 99999-5555',
      birthDate: '1990-01-01',
      lgpdAccepted: true,
    };
    const primeira = await amb.chamar('POST', '/api/auth/register-client', {
      corpo: { ...base, name: 'Mãe Compartilha', email: `mae${amb.sufixo}@teste.local` },
    });
    expect(primeira.status).toBe(201);
    const segunda = await amb.chamar('POST', '/api/auth/register-client', {
      corpo: { ...base, name: 'Filha Compartilha', email: `filha${amb.sufixo}@teste.local` },
    });
    expect(segunda.status).toBe(201);
    // Duas contas e duas fichas: número compartilhado é decisão da dona.
    expect(await amb.consultar('SELECT id FROM users WHERE role = ?', 'cliente')).toHaveLength(2);
    expect(await amb.consultar('SELECT id FROM customers')).toHaveLength(2);
  });
});
