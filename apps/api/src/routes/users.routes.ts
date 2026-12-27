import { Hono } from 'hono';
import {
  atualizarUsuarioSchema,
  criarUsuarioSchema,
  redefinirSenhaUsuarioSchema,
} from '../dto/users.dto';
import { atualizarPerfilAcessoSchema, criarPerfilAcessoSchema } from '../dto/access-profiles.dto';
import { ok } from '../http/responses';
import { idDaRota, validarCorpo } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

export function rotasUsers() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();
  app.get('/users', async (c) => ok(c, { users: await servicosDe(c).users.listar(c.get('user')) }));
  app.post('/users', async (c) =>
    ok(
      c,
      {
        user: await servicosDe(c).users.criar(
          c.get('user'),
          await validarCorpo(c, criarUsuarioSchema),
        ),
      },
      201,
    ),
  );
  app.patch('/users/:id', async (c) => {
    await servicosDe(c).users.atualizar(
      c.get('user'),
      idDaRota(c),
      await validarCorpo(c, atualizarUsuarioSchema),
    );
    return ok(c, { ok: true });
  });
  // Redefinir senha de outra pessoa: ação separada e sensível
  // (identidade + motivo + temporária), nunca pela edição geral.
  app.post('/users/:id/reset-password', async (c) =>
    ok(
      c,
      await servicosDe(c).users.redefinirSenha(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, redefinirSenhaUsuarioSchema),
      ),
    ),
  );
  app.delete('/users/:id', async (c) => {
    await servicosDe(c).users.excluir(c.get('user'), idDaRota(c));
    return ok(c, { ok: true });
  });
  app.get('/access-profiles', async (c) =>
    ok(c, { profiles: await servicosDe(c).accessProfiles.listar(c.get('user')) }),
  );
  app.get('/access-profiles/audit', async (c) =>
    ok(c, { audit: await servicosDe(c).accessProfiles.historico(c.get('user')) }),
  );
  app.post('/access-profiles', async (c) =>
    ok(
      c,
      {
        profile: await servicosDe(c).accessProfiles.criar(
          c.get('user'),
          await validarCorpo(c, criarPerfilAcessoSchema),
        ),
      },
      201,
    ),
  );
  app.patch('/access-profiles/:id', async (c) =>
    ok(c, {
      profile: await servicosDe(c).accessProfiles.atualizar(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, atualizarPerfilAcessoSchema),
      ),
    }),
  );
  return app;
}
