import type { MiddlewareHandler } from 'hono';
import type { Servicos } from '../container';
import type { Bindings } from '../env';
import { AppError, unauthorized } from '../http/errors';
import { validarToken, type TokenPayload } from '../security/auth';

export type AppVariables = { user: TokenPayload; servicos: Servicos };
export type AppEnv = { Bindings: Bindings; Variables: AppVariables };

/**
 * Rotas públicas (sem login): SOMENTE leitura da vitrine + entrada no
 * sistema. O visitante vê boas-vindas/catálogo/fotos e a aparência, mas
 * concluir pedido (POST /api/orders) e todo o resto exige login.
 * A liberação é por método + caminho exato: liberar "GET /api/products"
 * não libera criar produto, baixar gabarito nem qualquer escrita.
 */
const ROTAS_PUBLICAS = new Set([
  'GET /api/health',
  'GET /api/installation',
  'GET /api/installation/icon.svg',
  'GET /api/installation/manifest.webmanifest',
  'GET /api/setup/status',
  // Quais canais de código estão ativos (e-mail/WhatsApp): só booleanos.
  'GET /api/auth/canais-codigo',
  'POST /api/setup',
  'POST /api/auth/login',
  'POST /api/auth/register-client',
  // Confirmação de e-mail e recuperação de senha (sem login, com código):
  'POST /api/auth/verify-email',
  'POST /api/auth/resend-verification',
  'POST /api/auth/forgot-password',
  'POST /api/auth/reset-password',
  // Conferir código temporário de suporte (5E): não cria conta nem devolve dado.
  'POST /api/operation/support-access/check',
  // Vitrine do visitante (somente leitura):
  'GET /api/appearance',
  'GET /api/appearance/images/logo',
  'GET /api/appearance/images/banner',
  'GET /api/products',
  // Balcões/pontos de retirada ATIVOS são vitrine (rodapé): nome/endereço
  // feitos para o cliente ver. A lista completa (todos=1, com inativos)
  // continua só da administradora, conferido na rota.
  'GET /api/pickup-points',
  // Leituras por chave de API (4C): sem login de pessoa, mas o
  // service exige X-Api-Key válida + escopo + limite por chave.
  'GET /api/integrations/data/products',
  'GET /api/integrations/data/orders',
  'GET /api/integrations/data/customers',
]);

/** Foto do produto/variação/acabamento é pública p/ o catálogo e o carrossel. */
const FOTO_PUBLICA =
  /^\/api\/products\/\d+\/photo$|^\/api\/products\/\d+\/variations\/[A-Za-z0-9_-]+\/photo$|^\/api\/finishes\/\d+\/photo$/;
/** Imagem da vitrine (banner/categoria) é pública, só leitura, slug estrito. */
const IMAGEM_VITRINE_PUBLICA = /^\/api\/appearance\/images\/vitrine-[a-z0-9-]{1,40}$/;
/**
 * Imagem do rascunho do editor (4A): a tag <img> não manda Authorization,
 * então a leitura é liberada por caminho, mas o service só entrega com o
 * token aleatório da URL de prévia (?preview=...). Sem token certo, 404.
 */
const IMAGEM_RASCUNHO_PREVIA =
  /^\/api\/appearance\/draft\/images\/(logo|banner|vitrine-[a-z0-9-]{1,40})$/;

export function ehRotaPublica(metodo: string, caminho: string): boolean {
  if (ROTAS_PUBLICAS.has(`${metodo} ${caminho}`)) return true;
  return (
    metodo === 'GET' &&
    (FOTO_PUBLICA.test(caminho) ||
      IMAGEM_VITRINE_PUBLICA.test(caminho) ||
      IMAGEM_RASCUNHO_PREVIA.test(caminho))
  );
}

/**
 * Únicas rotas autenticadas liberadas com senha temporária (V23):
 * ver o próprio perfil (a tela mostra quem entrou e o aviso) e
 * trocar a senha. Todo o resto responde 403
 * SENHA_TEMPORARIA_TROCA_OBRIGATORIA — não é 401, porque a sessão é
 * válida; falta só trocar a senha definida por outra pessoa.
 */
const ROTAS_SENHA_TEMPORARIA = new Set(['GET /api/me', 'POST /api/auth/change-password']);

export const autenticacao: MiddlewareHandler<AppEnv> = async (c, next) => {
  const caminho = new URL(c.req.url).pathname;
  const token = (c.req.header('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  // Token válido é reconhecido também nas rotas públicas (ex.: catálogo
  // logado devolve o DTO completo); token ausente/expirado numa rota
  // pública trata a pessoa como visitante, sem barrar a vitrine.
  let usuario = token ? await validarToken(token, c.env.JWT_SECRET) : null;
  if (usuario) {
    // Conferência no banco (1 busca pela PK): usuário excluído ou senha
    // trocada/redefinida (session_version mudou, claim `sv` do token)
    // revoga a sessão. Token antigo sem `sv` vale 0 = contas existentes,
    // ninguém é deslogado pela migração. Perfil/canDelete são relidos do
    // banco a cada requisição: rebaixar o perfil vale na hora, mesmo com
    // token antigo (docs/TESTES.md §8, erro nº 3 corrigido).
    try {
      usuario = await c.get('servicos').auth.sessaoAtual(usuario);
    } catch {
      // Falha ao conferir = token não reconhecido: rota pública segue
      // como visitante; rota protegida responde 401 abaixo.
      usuario = null;
    }
  }
  if (ehRotaPublica(c.req.method, caminho)) {
    // Rota pública com senha temporária: trata como visitante, sem
    // expor o DTO completo de quem ainda não trocou a senha (ex.:
    // catálogo volta ao DTO público, pontos só os ativos).
    if (usuario && !usuario.mustChangePassword) c.set('user', usuario);
    return next();
  }
  if (!usuario) throw unauthorized();
  if (usuario.mustChangePassword && !ROTAS_SENHA_TEMPORARIA.has(`${c.req.method} ${caminho}`)) {
    throw new AppError('SENHA_TEMPORARIA_TROCA_OBRIGATORIA');
  }
  c.set('user', usuario);
  return next();
};
