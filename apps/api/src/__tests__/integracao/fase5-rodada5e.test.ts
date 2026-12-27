import { describe, expect, it } from 'vitest';
import { criarAmbiente, type RespostaTeste } from './ajuda';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

describe('Fase 5 Rodada 5E — operação, suporte consentido e saída', () => {
  it('termos são minuta com papéis/subprocessadores; só administradora gerencia', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    expect((await amb.chamar('GET', '/api/operation')).status).toBe(401);
    expect((await amb.chamar('GET', '/api/operation', { token: atendente.token })).status).toBe(
      403,
    );
    const status = dados(await amb.chamar('GET', '/api/operation', { token: admin.token }));
    expect(status.terms.draft).toBe(true);
    expect(status.terms.warning).toContain('revise com profissional');
    expect(status.terms.controller).toContain('controladora');
    expect(status.terms.controller).toContain('operador');
    expect(status.terms.subprocessors.map((s: Dados) => s.name)).toEqual([
      'Cloudflare',
      'Brevo',
      'WAHA',
    ]);
    expect(status.terms.billing).toContain('fora do sistema');
  });

  it('suporte temporário: código uma vez, confere, revogado/expirado não entra, sem conta permanente', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const criado = await amb.chamar('POST', '/api/operation/support-grants', {
      token: admin.token,
      corpo: {
        supportName: 'Suporte Exemplo',
        supportContact: 'suporte@exemplo.test',
        scope: 'diagnostico',
        reason: 'Investigar erro relatado pela gráfica',
        durationHours: 4,
        consentConfirmed: true,
      },
    });
    expect(criado.status).toBe(200);
    const code = dados(criado).code as string;
    expect(code).toMatch(/^sup_/);
    const guardado = await amb.consultar('SELECT code_hash FROM support_grants');
    expect(JSON.stringify(guardado)).not.toContain(code);

    const confere = await amb.chamar('POST', '/api/operation/support-access/check', {
      corpo: { code },
    });
    expect(confere.status).toBe(200);
    expect(dados(confere)).toMatchObject({
      authorized: true,
      scope: 'diagnostico',
      permanentAccount: false,
    });
    expect(confere.texto).not.toContain('Cliente');

    const id = dados(criado).grant.id as number;
    await amb.chamar('POST', `/api/operation/support-grants/${id}/revoke`, {
      token: admin.token,
      corpo: {},
    });
    const revogado = await amb.chamar('POST', '/api/operation/support-access/check', {
      corpo: { code },
    });
    expect(revogado.status).toBe(403);
    expect(revogado.corpo.codigo).toBe('SUPORTE_NAO_AUTORIZADO');

    const segundo = dados(
      await amb.chamar('POST', '/api/operation/support-grants', {
        token: admin.token,
        corpo: {
          supportName: 'Suporte Expirado',
          scope: 'configuracao',
          reason: 'Ajuste combinado com a gráfica',
          durationHours: 1,
          consentConfirmed: true,
        },
      }),
    );
    amb.db.executarScript(
      `UPDATE support_grants SET expires_at='2020-01-01T00:00:00.000Z' WHERE id=${segundo.grant.id}`,
    );
    const expirado = await amb.chamar('POST', '/api/operation/support-access/check', {
      corpo: { code: segundo.code },
    });
    expect(expirado.status).toBe(403);
    const auditoria = await amb.consultar('SELECT action FROM operation_audit_log ORDER BY id');
    expect(auditoria.map((a) => a.action)).toContain('suporte_revogado');
  });

  it('saída exporta completo com contagens, checklist e não apaga antes do prazo', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const produto = dados(
      await amb.chamar('POST', '/api/products', {
        token: admin.token,
        corpo: {
          name: 'Produto Saída',
          category: 'Teste',
          basePriceCents: 1000,
          productionDays: 1,
        },
      }),
    ).product as Dados;
    const pedido = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: {
        clientName: 'Cliente Saída',
        whatsapp: '(81) 96666-5005',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    expect(pedido.status).toBe(201);

    const semAbrir = await amb.chamar('POST', '/api/operation/exit/export', {
      token: admin.token,
      corpo: {},
    });
    expect(semAbrir.status).toBe(409);
    expect(semAbrir.corpo.codigo).toBe('SAIDA_NAO_ABERTA');

    const aberta = dados(
      await amb.chamar('POST', '/api/operation/exit/start', {
        token: admin.token,
        corpo: { reason: 'Encerramento combinado', downloadDays: 30 },
      }),
    );
    expect(aberta.exit.status).toBe('aberta');
    expect(Date.parse(aberta.exit.deletionNotBefore)).toBeGreaterThan(Date.now());

    const exportacao = await amb.chamar('POST', '/api/operation/exit/export', {
      token: admin.token,
      corpo: {},
    });
    expect(exportacao.status).toBe(200);
    const arquivo = JSON.parse(exportacao.texto) as Dados;
    expect(arquivo.counts.products).toBeGreaterThanOrEqual(1);
    expect(arquivo.counts.orders).toBe(1);
    expect(arquivo.counts.customers).toBe(1);
    expect(exportacao.texto).toContain('Produto Saída');
    expect(exportacao.texto).toContain('Cliente Saída');

    const status = dados(await amb.chamar('GET', '/api/operation', { token: admin.token }));
    expect(status.exit.exportCounts).toEqual(arquivo.counts);
    expect(status.exit.exportSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(status)).not.toContain('Cliente Saída');

    const checklist = {
      exportacaoBaixada: true,
      arquivosConferidos: true,
      canaisDesligados: true,
      acessosRevogados: true,
      cobrancaEncerrada: true,
    };
    await amb.chamar('POST', '/api/operation/exit/update', {
      token: admin.token,
      corpo: { checklist },
    });
    const antesDoPrazo = await amb.chamar('POST', '/api/operation/exit/update', {
      token: admin.token,
      corpo: { confirmDeletion: true },
    });
    expect(antesDoPrazo.status).toBe(409);
    expect(antesDoPrazo.corpo.codigo).toBe('SAIDA_PRAZO_NAO_VENCEU');
    expect((await amb.consultar('SELECT id FROM products')).length).toBe(arquivo.counts.products);
    expect((await amb.consultar('SELECT id FROM orders')).length).toBe(1);

    amb.db.executarScript(
      "UPDATE exit_requests SET download_until='2020-01-01T00:00:00.000Z', deletion_not_before='2020-01-01T00:00:00.000Z'",
    );
    const confirmado = dados(
      await amb.chamar('POST', '/api/operation/exit/update', {
        token: admin.token,
        corpo: { confirmDeletion: true },
      }),
    );
    expect(confirmado.exit.status).toBe('encerrada');
    expect(confirmado.exit.deletionConfirmedAt).toBeTruthy();
    // Confirmar registra a decisão; apagar recurso é operação separada.
    expect((await amb.consultar('SELECT id FROM products')).length).toBe(arquivo.counts.products);
  });
});
