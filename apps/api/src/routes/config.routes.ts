import { temPermissao } from '../domain/permissions';
import { Hono } from 'hono';
import {
  aparenciaSchema,
  atualizarClienteSchema,
  clienteSchema,
  desfazerRestauracaoAparenciaSchema,
  atualizarPontoRetiradaSchema,
  imagemAparenciaSchema,
  pontoRetiradaSchema,
  recuperacaoPedidosSchema,
  restaurarPadraoAparenciaSchema,
} from '../dto/config.dto';
import { AppError } from '../http/errors';
import { destinoImagemValido, type DestinoImagemAparencia } from '../domain/imagem-aparencia';
import { ok } from '../http/responses';
import { idDaRota, validarCorpo } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

/** Personalização do dashboard/banners, pontos de retirada e clientes. */
export function rotasConfig() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();

  app.get('/appearance', async (c) => {
    // Aparência muda raramente: cache curto alivia o banco com muita gente.
    c.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return ok(c, { appearance: await servicosDe(c).config.aparencia() });
  });
  app.put('/appearance', async (c) =>
    ok(c, {
      appearance: await servicosDe(c).config.salvarAparencia(
        c.get('user'),
        await validarCorpo(c, aparenciaSchema),
      ),
    }),
  );

  // Restaurar padrão do Personalizar com cópia de segurança e desfazer
  // (Fase 1, Rodada 6): status/ações só da administradora, conferido no
  // service; a cópia nunca é exposta (status devolve só sim/não + data).
  app.get('/appearance/restore-backup', async (c) =>
    ok(c, await servicosDe(c).config.statusCopiaRestauracao(c.get('user'))),
  );
  app.post('/appearance/restore-default', async (c) =>
    ok(
      c,
      await servicosDe(c).config.restaurarPadraoAparencia(
        c.get('user'),
        (await validarCorpo(c, restaurarPadraoAparenciaSchema)).aparenciaAtual,
      ),
    ),
  );
  app.post('/appearance/restore-backup', async (c) => {
    await validarCorpo(c, desfazerRestauracaoAparenciaSchema);
    return ok(c, await servicosDe(c).config.desfazerRestauracaoAparencia(c.get('user')));
  });

  // Imagem do aparelho (logo/banner/vitrine-<slug>) no R2, com reserva
  // em base64 (manual §45): leitura pública da vitrine, escrita/remoção
  // só administradora (no service). URL pública não mudou.
  const destinoDaRota = (valor: string): DestinoImagemAparencia => {
    if (destinoImagemValido(valor)) return valor;
    throw new AppError('IMAGEM_NAO_ENCONTRADA');
  };
  app.get('/appearance/images/:destino', async (c) => {
    const imagem = await servicosDe(c).config.lerImagemAparencia(
      destinoDaRota(c.req.param('destino')),
      c.req.header('If-None-Match'),
    );
    if (!imagem) throw new AppError('IMAGEM_NAO_ENCONTRADA');
    // ETag conferido no service antes de baixar do R2: 304 barato.
    if ('naoModificada' in imagem) return c.body(null, 304);
    const etag = imagem.versao ? `"${imagem.versao}"` : '';
    // URL leva ?v=hash: com versão pode cachear forte; sem, cache curto.
    c.header(
      'Cache-Control',
      c.req.query('v')
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=300, stale-while-revalidate=86400',
    );
    c.header('Content-Type', imagem.contentType);
    c.header('X-Content-Type-Options', 'nosniff');
    if (etag) c.header('ETag', etag);
    return c.body(imagem.bytes as unknown as ArrayBuffer);
  });
  // Resposta { appearance, imageUrl }: `appearance` mantém a
  // compatibilidade com a tela atual e `imageUrl` é a URL pública da
  // imagem (essencial p/ vitrine-*, que não tem campo próprio).
  app.put('/appearance/images/:destino', async (c) =>
    ok(
      c,
      await servicosDe(c).config.salvarImagemAparencia(
        c.get('user'),
        destinoDaRota(c.req.param('destino')),
        (await validarCorpo(c, imagemAparenciaSchema)).dataUrl,
      ),
    ),
  );
  app.delete('/appearance/images/:destino', async (c) =>
    ok(
      c,
      await servicosDe(c).config.removerImagemAparencia(
        c.get('user'),
        destinoDaRota(c.req.param('destino')),
      ),
    ),
  );

  // Recuperação de pedidos (4.6): seção própria do Personalizar,
  // só administradora; chave separada da aparência no servidor.
  app.get('/recovery-settings', async (c) =>
    ok(c, { recovery: await servicosDe(c).recuperacao.obterConfiguracao(c.get('user')) }),
  );
  app.put('/recovery-settings', async (c) =>
    ok(c, {
      recovery: await servicosDe(c).recuperacao.salvarConfiguracao(
        c.get('user'),
        await validarCorpo(c, recuperacaoPedidosSchema),
      ),
    }),
  );

  app.get('/pickup-points', async (c) => {
    // Rota pública (visitante vê os balcões ativos no rodapé): sem login
    // não há user no contexto, e todos=1 só vale para a administradora.
    const usuarioPontos = c.get('user');
    const todos =
      c.req.query('todos') === '1' &&
      Boolean(usuarioPontos && temPermissao(usuarioPontos, 'site.pontos_retirada'));
    return ok(c, { pickupPoints: await servicosDe(c).config.listarPontosRetirada(!todos) });
  });
  app.post('/pickup-points', async (c) =>
    ok(
      c,
      {
        pickupPoint: await servicosDe(c).config.criarPontoRetirada(
          c.get('user'),
          await validarCorpo(c, pontoRetiradaSchema),
        ),
      },
      201,
    ),
  );
  app.patch('/pickup-points/:id', async (c) =>
    ok(c, {
      pickupPoint: await servicosDe(c).config.atualizarPontoRetirada(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, atualizarPontoRetiradaSchema),
      ),
    }),
  );
  app.delete('/pickup-points/:id', async (c) => {
    await servicosDe(c).config.excluirPontoRetirada(c.get('user'), idDaRota(c));
    return ok(c, { ok: true });
  });

  app.get('/customers', async (c) =>
    ok(c, {
      customers: await servicosDe(c).config.clientes(c.get('user'), {
        // ?selecionavel=1 = lista do "Cliente já cadastrado" ao registrar
        // pedido: sem ficha arquivada de conta excluída (manual §32).
        somenteSelecionaveis: c.req.query('selecionavel') === '1',
      }),
    }),
  );
  app.post('/customers/:id/reativar', async (c) =>
    ok(c, {
      customer: await servicosDe(c).config.reativarCliente(c.get('user'), idDaRota(c)),
    }),
  );
  app.get('/customers/:id', async (c) =>
    ok(c, { customer: await servicosDe(c).config.cliente(c.get('user'), idDaRota(c)) }),
  );
  app.post('/customers', async (c) =>
    ok(
      c,
      {
        customer: await servicosDe(c).config.criarCliente(
          c.get('user'),
          await validarCorpo(c, clienteSchema),
        ),
      },
      201,
    ),
  );
  app.patch('/customers/:id', async (c) =>
    ok(c, {
      customer: await servicosDe(c).config.atualizarCliente(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, atualizarClienteSchema),
      ),
    }),
  );
  return app;
}
