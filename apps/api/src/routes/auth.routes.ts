import { Hono } from 'hono';
import {
  aceitarLgpdSchema,
  atualizarMeuPerfilSchema,
  esqueciSenhaSchema,
  loginSchema,
  redefinirSenhaSchema,
  reenviarVerificacaoSchema,
  registrarClienteSchema,
  setupSchema,
  confirmarTrocaEmailSchema,
  trocarEmailSchema,
  trocarSenhaSchema,
  verificarEmailSchema,
} from '../dto/auth.dto';
import { ok } from '../http/responses';
import { validarCorpo } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

/** Controllers finos: validam DTO, chamam o service, devolvem o envelope. */
export function rotasAuth() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();
  app.get('/setup/status', async (c) =>
    ok(
      c,
      await servicosDe(c).instalacao.statusSetup(await servicosDe(c).auth.precisaAdmin()),
    ),
  );
  app.post('/setup', async (c) =>
    ok(c, await servicosDe(c).auth.setup(await validarCorpo(c, setupSchema)), 201),
  );
  app.get('/auth/canais-codigo', async (c) => ok(c, servicosDe(c).auth.canaisCodigo()));
  app.post('/auth/login', async (c) => {
    // IP só para o teto agregado de falhas (Rodada D): atrás da
    // Cloudflare vale o CF-Connecting-IP; local, o primeiro do
    // X-Forwarded-For. O service guarda só o hash, nunca o IP em claro.
    const ip =
      c.req.header('CF-Connecting-IP') ??
      c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() ??
      'local';
    return ok(c, await servicosDe(c).auth.login(await validarCorpo(c, loginSchema), { ip }));
  });
  app.post('/auth/register-client', async (c) =>
    ok(
      c,
      await servicosDe(c).auth.registrarCliente(await validarCorpo(c, registrarClienteSchema)),
      201,
    ),
  );
  // Verificação de e-mail e recuperação de senha (públicas, com rate
  // limit baixo por IP+e-mail — ver middleware/rate-limit.ts).
  app.post('/auth/verify-email', async (c) =>
    ok(c, await servicosDe(c).auth.verificarEmail(await validarCorpo(c, verificarEmailSchema))),
  );
  app.post('/auth/resend-verification', async (c) => {
    const dto = await validarCorpo(c, reenviarVerificacaoSchema);
    return ok(c, await servicosDe(c).auth.reenviarVerificacao(dto.email, dto.canalCodigo));
  });
  app.post('/auth/forgot-password', async (c) => {
    const dto = await validarCorpo(c, esqueciSenhaSchema);
    return ok(c, await servicosDe(c).auth.esqueciSenha(dto.email, dto.canalCodigo));
  });
  app.post('/auth/reset-password', async (c) =>
    ok(c, await servicosDe(c).auth.redefinirSenha(await validarCorpo(c, redefinirSenhaSchema))),
  );
  // Troca de senha logado (exige login; devolve sessão nova).
  app.post('/auth/change-password', async (c) =>
    ok(
      c,
      await servicosDe(c).auth.trocarSenha(c.get('user'), await validarCorpo(c, trocarSenhaSchema)),
    ),
  );
  app.get('/me', async (c) => ok(c, { user: await servicosDe(c).auth.meuPerfil(c.get('user')) }));
  app.patch('/me', async (c) =>
    ok(c, {
      user: await servicosDe(c).auth.atualizarMeuPerfil(
        c.get('user'),
        await validarCorpo(c, atualizarMeuPerfilSchema),
      ),
    }),
  );
  // Troca única de e-mail com reverificação (logado).
  app.post('/auth/me/email-change', async (c) => {
    const dto = await validarCorpo(c, trocarEmailSchema);
    return ok(c, await servicosDe(c).auth.solicitarTrocaEmail(c.get('user'), dto.email));
  });
  app.post('/auth/me/email-change/confirm', async (c) => {
    const dto = await validarCorpo(c, confirmarTrocaEmailSchema);
    return ok(c, {
      user: await servicosDe(c).auth.confirmarTrocaEmail(c.get('user'), dto.code),
    });
  });
  app.post('/me/lgpd-accept', async (c) => {
    // Corpo inválido é 400 VALIDACAO e NÃO registra aceite (erro
    // conhecido nº 1 do docs/TESTES.md §8): nada de engolir o erro de
    // validação com .catch como era antes.
    const dto = await validarCorpo(c, aceitarLgpdSchema);
    return ok(c, await servicosDe(c).auth.aceitarLgpd(c.get('user'), dto.version));
  });
  return app;
}
