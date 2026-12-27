import { Hono } from 'hono';
import {
  atualizarPedidoSchema,
  atribuirResponsavelSchema,
  criarPedidoSchema,
  entregarPedidoSchema,
  estornarPagamentoSchema,
  excluirPedidosLoteSchema,
  novaVersaoReciboSchema,
  optOutRecuperacaoSchema,
  registrarPagamentoSchema,
  listarPedidosQuerySchema,
  TIPOS_ARQUIVO_PEDIDO,
  type TipoArquivoPedido,
} from '../dto/orders.dto';
import { ValidationError } from '../http/errors';
import { ok } from '../http/responses';
import { idDaRota, validarCorpo, validarQuery } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

export function rotasOrders() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();

  app.get('/orders', async (c) => {
    const { pedidos, meta, abandonadosTotal } = await servicosDe(c).orders.listar(
      c.get('user'),
      validarQuery(c, listarPedidosQuerySchema),
    );
    return ok(c, { orders: pedidos, abandonadosTotal }, 200, meta);
  });
  app.post('/orders', async (c) => {
    const dto = await validarCorpo(c, criarPedidoSchema);
    // Passo 9: a chave de idempotência pode vir no corpo ou no
    // cabeçalho Idempotency-Key (padrão de APIs); o corpo vence.
    const chaveCabecalho = c.req.header('Idempotency-Key')?.trim();
    return ok(
      c,
      {
        order: await servicosDe(c).orders.criar(c.get('user'), {
          ...dto,
          idempotencyKey: dto.idempotencyKey ?? (chaveCabecalho || undefined),
        }),
      },
      201,
    );
  });
  // Exclusão em massa da seleção da lista (antes de /orders/:id).
  app.post('/orders/bulk-delete', async (c) =>
    ok(c, {
      resultado: await servicosDe(c).orders.excluirEmLote(
        c.get('user'),
        await validarCorpo(c, excluirPedidosLoteSchema),
      ),
    }),
  );
  app.get('/orders/:id', async (c) =>
    ok(c, { order: await servicosDe(c).orders.obter(c.get('user'), idDaRota(c)) }),
  );
  app.patch('/orders/:id', async (c) =>
    ok(c, {
      order: await servicosDe(c).orders.atualizar(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, atualizarPedidoSchema),
      ),
    }),
  );
  app.delete('/orders/:id', async (c) => {
    await servicosDe(c).orders.excluir(c.get('user'), idDaRota(c));
    return ok(c, { ok: true });
  });

  // Ação de domínio: aprovar a arte (só com layout anexado) -> em produção.
  app.post('/orders/:id/approve', async (c) =>
    ok(c, { order: await servicosDe(c).orders.aprovarArte(c.get('user'), idDaRota(c)) }),
  );

  app.post('/orders/:id/files', async (c) => {
    const formulario = await c.req.formData().catch(() => null);
    const kind = String(formulario?.get('kind') ?? '') as TipoArquivoPedido;
    if (!TIPOS_ARQUIVO_PEDIDO.includes(kind))
      throw new ValidationError(undefined, undefined, 'TIPO_ARQUIVO_INVALIDO');
    const arquivoBruto = formulario?.get('arquivo');
    if (!arquivoBruto || typeof arquivoBruto === 'string')
      throw new ValidationError(undefined, undefined, 'ARQUIVO_AUSENTE');
    const file = await servicosDe(c).orders.anexarArquivo(
      c.get('user'),
      idDaRota(c),
      kind,
      arquivoBruto,
    );
    return ok(c, { file }, 201);
  });
  app.get('/orders/:id/files/:fileId/download', async (c) => {
    const objeto = await servicosDe(c).orders.baixarArquivo(
      c.get('user'),
      idDaRota(c),
      idDaRota(c, 'fileId'),
    );
    return new Response(objeto.body, {
      headers: {
        'Content-Type': objeto.contentType,
        'Content-Disposition': `attachment; filename="${objeto.fileName}"`,
      },
    });
  });
  app.delete('/orders/:id/files/:fileId', async (c) => {
    await servicosDe(c).orders.excluirArquivo(c.get('user'), idDaRota(c), idDaRota(c, 'fileId'));
    return ok(c, { ok: true });
  });

  // Pagamentos (Passo 8, Rodada 2): histórico, registrar (cliente
  // informa pendente; equipe confirma), confirmar e estornar.
  // Responsáveis por etapa (Rodada 7): só equipe; o servidor confere
  // perfil, etapa e funcionário válido. Cliente/visitante não acessa.
  app.get('/orders/:id/stage-assignments', async (c) =>
    ok(c, {
      responsaveis: await servicosDe(c).orders.listarResponsaveis(c.get('user'), idDaRota(c)),
    }),
  );
  app.put('/orders/:id/stage-assignments/:stage', async (c) =>
    ok(
      c,
      await servicosDe(c).orders.atribuirResponsavel(
        c.get('user'),
        idDaRota(c),
        c.req.param('stage'),
        await validarCorpo(c, atribuirResponsavelSchema),
      ),
    ),
  );

  app.get('/orders/:id/payments', async (c) =>
    ok(c, await servicosDe(c).orders.listarPagamentos(c.get('user'), idDaRota(c))),
  );
  app.post('/orders/:id/payments', async (c) =>
    ok(
      c,
      await servicosDe(c).orders.registrarPagamento(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, registrarPagamentoSchema),
      ),
      201,
    ),
  );
  app.post('/orders/:id/payments/:paymentId/confirm', async (c) =>
    ok(
      c,
      await servicosDe(c).orders.confirmarPagamento(
        c.get('user'),
        idDaRota(c),
        idDaRota(c, 'paymentId'),
      ),
    ),
  );
  app.post('/orders/:id/payments/:paymentId/reverse', async (c) =>
    ok(
      c,
      await servicosDe(c).orders.estornarPagamento(
        c.get('user'),
        idDaRota(c),
        idDaRota(c, 'paymentId'),
        await validarCorpo(c, estornarPagamentoSchema),
      ),
    ),
  );
  // Abandonados/recuperação (4.5/4.6): recuperar só administradora;
  // opt-out é da equipe. Permissões conferidas no service.
  app.post('/orders/:id/recover-abandoned', async (c) =>
    ok(c, { order: await servicosDe(c).orders.recuperarAbandonado(c.get('user'), idDaRota(c)) }),
  );
  app.patch('/orders/:id/recovery-opt-out', async (c) =>
    ok(c, {
      order: await servicosDe(c).orders.optOutRecuperacao(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, optOutRecuperacaoSchema),
      ),
    }),
  );
  app.post('/orders/:id/art-service', async (c) =>
    ok(c, { order: await servicosDe(c).orders.contratarArte(c.get('user'), idDaRota(c)) }),
  );
  // Entrega com recibo assinado (Rodada 3B): entregar, ver vigente+
  // histórico, baixar PDF (vigente ou ?version=), reenviar e-mail e
  // corrigir gerando nova versão. Permissões conferidas no service.
  app.post('/orders/:id/deliver', async (c) =>
    ok(
      c,
      await servicosDe(c).orders.entregar(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, entregarPedidoSchema),
      ),
    ),
  );
  app.get('/orders/:id/receipt', async (c) =>
    ok(c, await servicosDe(c).orders.obterRecibo(c.get('user'), idDaRota(c))),
  );
  app.get('/orders/:id/receipt/download', async (c) => {
    const versaoBruta = c.req.query('version');
    let version: number | undefined;
    if (versaoBruta !== undefined && versaoBruta !== '') {
      version = Number(versaoBruta);
      if (!Number.isInteger(version) || version < 1) {
        throw new ValidationError(
          'Versão do recibo inválida. Informe um número inteiro a partir de 1.',
        );
      }
    }
    const arquivo = await servicosDe(c).orders.baixarRecibo(c.get('user'), idDaRota(c), version);
    return new Response(arquivo.bytes as BodyInit, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${arquivo.fileName}"`,
        'Content-Length': String(arquivo.sizeBytes),
        ETag: `"${arquivo.pdfHash}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });
  app.post('/orders/:id/receipt/resend-email', async (c) =>
    ok(c, await servicosDe(c).orders.reenviarEmailRecibo(c.get('user'), idDaRota(c))),
  );
  app.post('/orders/:id/receipt/versions', async (c) =>
    ok(
      c,
      await servicosDe(c).orders.novaVersaoRecibo(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, novaVersaoReciboSchema),
      ),
    ),
  );
  app.get('/storage/status', (c) => ok(c, { disponivel: servicosDe(c).armazenamentoDisponivel }));
  app.get('/clients', async (c) =>
    ok(c, { clients: await servicosDe(c).config.clientes(c.get('user')) }),
  );
  app.get('/summary', async (c) => ok(c, await servicosDe(c).orders.resumo(c.get('user'))));
  return app;
}
