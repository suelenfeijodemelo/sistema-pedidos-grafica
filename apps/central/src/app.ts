import { Hono } from 'hono';
import {
  PREFIXO_TOKEN_HEARTBEAT,
  validarPayloadHeartbeat,
  type PayloadHeartbeat,
} from '../../../packages/regras/src/heartbeat';
import {
  PREFIXO_TOKEN_LICENCA,
  validarPayloadLicenca,
  type PayloadLicenca,
} from '../../../packages/regras/src/licenca';

/**
 * Painel central (Fase 5, Rodada 5D) — app SEPARADO, só metadados.
 *
 * Limites por desenho (não por promessa):
 * - único binding de dados é CENTRAL_DB, o D1 do próprio central;
 * - não existe binding, credencial ou código para ler D1/R2 de
 *   instalação, nem login automático na gráfica;
 * - heartbeat aceita só a lista fechada de metadados assinada;
 * - emitir licença aqui é preparar/registrar: a assinatura continua
 *   na ferramenta local da 5C, a chave privada nunca entra no central.
 * Esta rodada NÃO publica o central nem cria recurso real.
 */
export interface CentralBindings {
  CENTRAL_DB: D1Database;
  CENTRAL_OWNER_EMAIL?: string;
  /** Hash PBKDF2 gerado fora do repo; nunca a senha em texto. */
  CENTRAL_OWNER_PASSWORD_HASH?: string;
  /** Segredo de sessão (wrangler secret), mínimo 32 caracteres. */
  CENTRAL_SESSION_SECRET?: string;
  /** Base32 TOTP opcional no código, exigido no roteiro de estreia. */
  CENTRAL_TOTP_SECRET?: string;
  /** Chave PÚBLICA de licenças p/ conferir token registrado. */
  LICENSE_PUBLIC_KEY?: string;
}
type Env = { Bindings: CentralBindings; Variables: { actor: string } };

const agora = () => new Date().toISOString();
const encoder = new TextEncoder();
const b64urlBytes = (bytes: Uint8Array) => {
  let binario = '';
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};
const bytesB64url = (texto: string) => {
  const base64 = texto.replaceAll('-', '+').replaceAll('_', '/');
  const binario = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
};
const igualSeguro = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
async function sha256Hex(texto: string) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(texto));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function hmacHex(segredo: string, texto: string) {
  const chave = await crypto.subtle.importKey(
    'raw',
    encoder.encode(segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const assinatura = await crypto.subtle.sign('HMAC', chave, encoder.encode(texto));
  return [...new Uint8Array(assinatura)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Formato: pbkdf2-sha256$iteracoes$saltB64url$hashB64url */
export async function gerarHashSenhaCentral(senha: string, iteracoes = 210_000) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const chave = await crypto.subtle.importKey('raw', encoder.encode(senha), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iteracoes },
    chave,
    256,
  );
  return `pbkdf2-sha256$${iteracoes}$${b64urlBytes(salt)}$${b64urlBytes(new Uint8Array(bits))}`;
}
export async function conferirSenhaCentral(senha: string, hashGuardado?: string) {
  const partes = (hashGuardado ?? '').split('$');
  if (partes.length !== 4 || partes[0] !== 'pbkdf2-sha256') return false;
  const iteracoes = Number(partes[1]);
  if (!Number.isInteger(iteracoes) || iteracoes < 100_000 || iteracoes > 1_000_000) return false;
  try {
    const salt = bytesB64url(partes[2]);
    const chave = await crypto.subtle.importKey('raw', encoder.encode(senha), 'PBKDF2', false, [
      'deriveBits',
    ]);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iteracoes },
      chave,
      256,
    );
    return igualSeguro(b64urlBytes(new Uint8Array(bits)), partes[3]);
  } catch {
    return false;
  }
}
function base32Bytes(texto: string) {
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let valor = 0;
  const saida: number[] = [];
  for (const c of texto.toUpperCase().replace(/[\s=-]/g, '')) {
    const indice = alfabeto.indexOf(c);
    if (indice < 0) return null;
    valor = (valor << 5) | indice;
    bits += 5;
    if (bits >= 8) {
      saida.push((valor >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Uint8Array.from(saida);
}
export async function conferirTotpCentral(
  segredoBase32: string,
  codigo: string,
  instante = Date.now(),
) {
  const segredo = base32Bytes(segredoBase32);
  if (!segredo || !/^\d{6}$/.test(codigo)) return false;
  const chave = await crypto.subtle.importKey(
    'raw',
    segredo as BufferSource,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  for (const deslocamento of [-1, 0, 1]) {
    const contador = Math.floor(instante / 30_000) + deslocamento;
    const mensagem = new Uint8Array(8);
    new DataView(mensagem.buffer).setBigUint64(0, BigInt(contador));
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', chave, mensagem as BufferSource));
    const offset = mac[mac.length - 1] & 15;
    const numero =
      (((mac[offset] & 127) << 24) |
        ((mac[offset + 1] & 255) << 16) |
        ((mac[offset + 2] & 255) << 8) |
        (mac[offset + 3] & 255)) %
      1_000_000;
    if (igualSeguro(String(numero).padStart(6, '0'), codigo)) return true;
  }
  return false;
}

async function importarChavePublica(bruta?: string) {
  const valor = bruta?.trim();
  if (!valor) return null;
  try {
    if (valor.startsWith('{')) {
      const jwk = JSON.parse(valor) as JsonWebKey;
      if (jwk.kty !== 'OKP' || jwk.crv !== 'Ed25519' || !jwk.x) return null;
      return await crypto.subtle.importKey('jwk', jwk, { name: 'Ed25519' }, false, ['verify']);
    }
    const bytes = bytesB64url(valor);
    if (bytes.length !== 32) return null;
    return await crypto.subtle.importKey('raw', bytes as BufferSource, { name: 'Ed25519' }, false, [
      'verify',
    ]);
  } catch {
    return null;
  }
}
function decodificarToken(token: string, prefixo: string) {
  const partes = token.trim().split('.');
  if (partes.length !== 3 || partes[0] !== prefixo) return null;
  try {
    return {
      payloadBruto: JSON.parse(new TextDecoder().decode(bytesB64url(partes[1]))) as unknown,
      payloadB64: partes[1],
      assinatura: bytesB64url(partes[2]),
    };
  } catch {
    return null;
  }
}
async function assinaturaEd25519Valida(
  chavePublica: string | undefined,
  prefixo: string,
  payloadB64: string,
  assinatura: Uint8Array,
) {
  const chave = await importarChavePublica(chavePublica);
  if (!chave || assinatura.length !== 64) return false;
  try {
    return await crypto.subtle.verify(
      { name: 'Ed25519' },
      chave,
      assinatura as BufferSource,
      encoder.encode(`${prefixo}.${payloadB64}`),
    );
  } catch {
    return false;
  }
}

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const dataOuNula = (v: unknown) =>
  typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null;
const erro = (codigo: string, mensagem: string, status = 400) => ({ codigo, mensagem, status });

async function auditar(
  db: D1Database,
  actor: string,
  action: string,
  installationId: string | null,
  details: Record<string, unknown> = {},
) {
  await db
    .prepare(
      'INSERT INTO central_audit_log (actor, action, installation_id, details_json, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .bind(actor, action, installationId, JSON.stringify(details), agora())
    .run();
}

const PAGINA = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Painel central — metadados</title>
<style>body{font-family:system-ui;margin:0;background:#111;color:#f5f5f5}main{max-width:980px;margin:auto;padding:24px}
.card{background:#1c1c1c;border:1px solid #333;border-radius:14px;padding:18px;margin:16px 0}input,button,select{font:inherit;padding:11px;border-radius:9px}
input,select{background:#111;color:#fff;border:1px solid #555}button{background:#ff2e88;color:#fff;border:0;min-height:44px}
table{width:100%;border-collapse:collapse}td,th{padding:9px;border-bottom:1px solid #333;text-align:left}.muted{color:#bbb}</style></head>
<body><main><h1>Painel central</h1><p class="muted">Só metadados das instalações. Sem clientes, pedidos, produtos, valores ou arquivos das gráficas.</p>
<section class="card" id="login"><h2>Entrar</h2><form id="formLogin">
<label>E-mail <input name="email" type="email" required autocomplete="username"></label>
<label>Senha <input name="password" type="password" required autocomplete="current-password"></label>
<label>Código do autenticador <input name="totp" inputmode="numeric" autocomplete="one-time-code"></label>
<button>Entrar</button><p id="msg" role="status"></p></form></section>
<section class="card" id="painel" hidden><h2>Instalações</h2><div id="lista"></div>
<button id="sair">Sair</button></section></main>
<script>
const $=s=>document.querySelector(s);
async function carregar(){const r=await fetch('/api/installations');if(!r.ok)return false;
const d=await r.json();$('#login').hidden=true;$('#painel').hidden=false;
const linhas=d.data.installations.map(i=>'<tr><td>'+i.businessName+'</td><td>'+i.plan+'</td><td>'+(i.licenseExpiresAt||'—')+'</td><td>'+(i.systemVersion||'—')+'</td><td>'+i.health+'</td><td>'+(i.lastBackupAt||'—')+'</td><td>'+i.status+'</td></tr>').join('');
$('#lista').innerHTML='<table><thead><tr><th>Gráfica</th><th>Plano</th><th>Vencimento</th><th>Versão</th><th>Saúde</th><th>Último backup</th><th>Status</th></tr></thead><tbody>'+linhas+'</tbody></table>';return true}
$('#formLogin').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target);
const r=await fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(f))});
if(r.ok)carregar();else $('#msg').textContent='Não foi possível entrar. Confira os dados.'});
$('#sair').addEventListener('click',async()=>{await fetch('/api/auth/logout',{method:'POST'});location.reload()});
carregar();
</script></body></html>`;

export function criarAppCentral() {
  const app = new Hono<Env>();
  app.use('*', async (c, next) => {
    await next();
    c.header('x-content-type-options', 'nosniff');
    c.header('cache-control', 'no-store');
    c.header('referrer-policy', 'no-referrer');
    c.header(
      'content-security-policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
    );
  });
  app.get('/', (c) => c.html(PAGINA));
  app.get('/api/health', (c) => c.json({ data: { ok: true, app: 'central', metadataOnly: true } }));

  const sessaoValida = async (c: {
    env: CentralBindings;
    req: { header(n: string): string | undefined };
  }) => {
    const segredo = c.env.CENTRAL_SESSION_SECRET ?? '';
    if (segredo.length < 32) return null;
    const cookie = c.req.header('cookie') ?? '';
    const token = cookie.match(/(?:^|;\s*)central_session=([^;]+)/)?.[1];
    if (!token) return null;
    const [payloadB64, assinatura] = token.split('.');
    if (!payloadB64 || !assinatura) return null;
    const esperada = await hmacHex(segredo, payloadB64);
    if (!igualSeguro(assinatura, esperada)) return null;
    try {
      const payload = JSON.parse(new TextDecoder().decode(bytesB64url(payloadB64))) as {
        sub?: string;
        exp?: number;
      };
      if (!payload.sub || !payload.exp || payload.exp < Date.now()) return null;
      if (payload.sub !== (c.env.CENTRAL_OWNER_EMAIL ?? '').toLowerCase()) return null;
      return payload.sub;
    } catch {
      return null;
    }
  };
  app.use('/api/*', async (c, next) => {
    if (['/api/health', '/api/auth/login', '/api/heartbeat'].includes(c.req.path)) return next();
    const actor = await sessaoValida(c);
    if (!actor) return c.json({ codigo: 'NAO_AUTENTICADO', mensagem: 'Faça login.' }, 401);
    c.set('actor', actor);
    if (c.req.method !== 'GET') {
      const origem = c.req.header('origin');
      if (origem && new URL(origem).host !== new URL(c.req.url).host) {
        return c.json({ codigo: 'ORIGEM_INVALIDA', mensagem: 'Origem recusada.' }, 403);
      }
    }
    return next();
  });

  app.post('/api/auth/login', async (c) => {
    const corpo = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const email = texto(corpo.email, 160).toLowerCase();
    const senha = typeof corpo.password === 'string' ? corpo.password : '';
    const dono = (c.env.CENTRAL_OWNER_EMAIL ?? '').toLowerCase();
    const configurado = Boolean(
      dono &&
      c.env.CENTRAL_OWNER_PASSWORD_HASH &&
      (c.env.CENTRAL_SESSION_SECRET ?? '').length >= 32,
    );
    if (!configurado) {
      return c.json(
        { codigo: 'CENTRAL_NAO_CONFIGURADO', mensagem: 'Central ainda não configurado.' },
        503,
      );
    }
    const chaveTentativa = await sha256Hex(email || 'sem-email');
    const tentativa = await c.env.CENTRAL_DB.prepare(
      'SELECT failures, blocked_until FROM central_login_attempts WHERE attempt_key = ?',
    )
      .bind(chaveTentativa)
      .first<{ failures: number; blocked_until: string | null }>();
    if (tentativa?.blocked_until && Date.parse(tentativa.blocked_until) > Date.now()) {
      return c.json({ codigo: 'LOGIN_AGUARDE', mensagem: 'Aguarde antes de tentar de novo.' }, 429);
    }
    const senhaOk =
      email === dono && (await conferirSenhaCentral(senha, c.env.CENTRAL_OWNER_PASSWORD_HASH));
    const totpOk = c.env.CENTRAL_TOTP_SECRET
      ? await conferirTotpCentral(c.env.CENTRAL_TOTP_SECRET, texto(corpo.totp, 6))
      : true;
    if (!senhaOk || !totpOk) {
      const falhas = (tentativa?.failures ?? 0) + 1;
      const bloqueio =
        falhas >= 5
          ? new Date(Date.now() + Math.min(30, 2 ** (falhas - 5)) * 60_000).toISOString()
          : null;
      await c.env.CENTRAL_DB.prepare(
        `INSERT INTO central_login_attempts (attempt_key, failures, last_failure_at, blocked_until)
         VALUES (?, ?, ?, ?) ON CONFLICT(attempt_key) DO UPDATE SET failures=excluded.failures,
         last_failure_at=excluded.last_failure_at, blocked_until=excluded.blocked_until`,
      )
        .bind(chaveTentativa, falhas, agora(), bloqueio)
        .run();
      await auditar(c.env.CENTRAL_DB, email || 'desconhecido', 'login_recusado', null);
      return c.json({ codigo: 'CREDENCIAIS_INVALIDAS', mensagem: 'Dados inválidos.' }, 401);
    }
    await c.env.CENTRAL_DB.prepare('DELETE FROM central_login_attempts WHERE attempt_key = ?')
      .bind(chaveTentativa)
      .run();
    const payloadB64 = b64urlBytes(
      encoder.encode(JSON.stringify({ sub: dono, exp: Date.now() + 8 * 3_600_000 })),
    );
    const assinatura = await hmacHex(c.env.CENTRAL_SESSION_SECRET!, payloadB64);
    await auditar(c.env.CENTRAL_DB, dono, 'login', null, {
      totp: Boolean(c.env.CENTRAL_TOTP_SECRET),
    });
    c.header(
      'set-cookie',
      `central_session=${payloadB64}.${assinatura}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`,
    );
    return c.json({ data: { email: dono } });
  });
  app.post('/api/auth/logout', async (c) => {
    await auditar(c.env.CENTRAL_DB, c.get('actor'), 'logout', null);
    c.header(
      'set-cookie',
      'central_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0',
    );
    return c.json({ data: { ok: true } });
  });
  app.get('/api/auth/me', (c) => c.json({ data: { email: c.get('actor') } }));

  const mapearInstalacao = (r: Record<string, unknown>) => ({
    installationId: r.installation_id,
    businessName: r.business_name,
    commercialContact: r.commercial_contact,
    publicUrl: r.public_url,
    plan: r.plan,
    licenseExpiresAt: r.license_expires_at,
    systemVersion: r.system_version,
    schemaVersion: r.schema_version,
    health: r.health,
    databaseBytesApprox: r.database_bytes_approx,
    filesBytesApprox: r.files_bytes_approx,
    lastBackupAt: r.last_backup_at,
    lastHeartbeatAt: r.last_heartbeat_at,
    status: r.status,
    endedAt: r.ended_at,
    exitDownloadUntil: r.exit_download_until ?? null,
    exitDeletionNotBefore: r.exit_deletion_not_before ?? null,
    exitExportCounts: JSON.parse(String(r.exit_export_counts_json || '{}')),
    exitExportSha256: r.exit_export_sha256 || null,
    exitChecklistConfirmed: r.exit_checklist_confirmed === 1,
    deletionConfirmedAt: r.deletion_confirmed_at ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  });
  app.get('/api/installations', async (c) => {
    const { results } = await c.env.CENTRAL_DB.prepare(
      'SELECT * FROM central_installations ORDER BY business_name, installation_id LIMIT 200',
    ).all<Record<string, unknown>>();
    return c.json({ data: { installations: results.map(mapearInstalacao) } });
  });
  app.post('/api/installations', async (c) => {
    const corpo = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const installationId = texto(corpo.installationId, 80);
    const businessName = texto(corpo.businessName, 120);
    const plan = texto(corpo.plan, 20) || 'gratuito';
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(installationId) || !businessName) {
      const e = erro('VALIDACAO', 'Informe installationId e businessName válidos.');
      return c.json(e, 400);
    }
    if (!['teste', 'gratuito', 'pago', 'legado'].includes(plan)) {
      return c.json(erro('VALIDACAO', 'Plano inválido.'), 400);
    }
    const publicUrl = texto(corpo.publicUrl, 300);
    if (publicUrl && !/^https:\/\//.test(publicUrl)) {
      return c.json(erro('VALIDACAO', 'publicUrl precisa ser HTTPS.'), 400);
    }
    const instante = agora();
    try {
      await c.env.CENTRAL_DB.prepare(
        `INSERT INTO central_installations
         (installation_id,business_name,commercial_contact,public_url,plan,license_expires_at,
          heartbeat_public_key,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`,
      )
        .bind(
          installationId,
          businessName,
          texto(corpo.commercialContact, 200),
          publicUrl,
          plan,
          dataOuNula(corpo.licenseExpiresAt),
          texto(corpo.heartbeatPublicKey, 1000),
          instante,
          instante,
        )
        .run();
    } catch {
      return c.json(erro('INSTALACAO_DUPLICADA', 'Instalação já cadastrada.', 409), 409);
    }
    await auditar(c.env.CENTRAL_DB, c.get('actor'), 'instalacao_criada', installationId, { plan });
    return c.json({ data: { installationId } }, 201);
  });
  app.patch('/api/installations/:id', async (c) => {
    const id = c.req.param('id');
    const corpo = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const atual = await c.env.CENTRAL_DB.prepare(
      'SELECT * FROM central_installations WHERE installation_id = ?',
    )
      .bind(id)
      .first<Record<string, unknown>>();
    if (!atual) return c.json(erro('NAO_ENCONTRADO', 'Instalação não encontrada.', 404), 404);
    const plan = corpo.plan === undefined ? String(atual.plan) : texto(corpo.plan, 20);
    if (!['teste', 'gratuito', 'pago', 'legado'].includes(plan)) {
      return c.json(erro('VALIDACAO', 'Plano inválido.'), 400);
    }
    await c.env.CENTRAL_DB.prepare(
      `UPDATE central_installations SET business_name=?, commercial_contact=?, public_url=?,
       plan=?, license_expires_at=?, heartbeat_public_key=?, updated_at=? WHERE installation_id=?`,
    )
      .bind(
        texto(corpo.businessName, 120) || atual.business_name,
        corpo.commercialContact === undefined
          ? atual.commercial_contact
          : texto(corpo.commercialContact, 200),
        corpo.publicUrl === undefined ? atual.public_url : texto(corpo.publicUrl, 300),
        plan,
        corpo.licenseExpiresAt === undefined
          ? atual.license_expires_at
          : dataOuNula(corpo.licenseExpiresAt),
        corpo.heartbeatPublicKey === undefined
          ? atual.heartbeat_public_key
          : texto(corpo.heartbeatPublicKey, 1000),
        agora(),
        id,
      )
      .run();
    await auditar(c.env.CENTRAL_DB, c.get('actor'), 'instalacao_atualizada', id, { plan });
    return c.json({ data: { installationId: id } });
  });
  app.post('/api/installations/:id/end', async (c) => {
    const id = c.req.param('id');
    const corpo = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    // 5E: central recebe só metadados da saída. Conteúdo exportado,
    // cliente, pedido, produto ou arquivo aqui é recusado.
    const permitidos = new Set([
      'downloadUntil',
      'deletionNotBefore',
      'exportCounts',
      'exportSha256',
      'checklistConfirmed',
      'confirmDeletion',
    ]);
    if (Object.keys(corpo).some((k) => !permitidos.has(k))) {
      return c.json(erro('VALIDACAO', 'Central só aceita metadados da saída, sem conteúdo.'), 400);
    }
    const downloadUntil = dataOuNula(corpo.downloadUntil);
    const deletionNotBefore = dataOuNula(corpo.deletionNotBefore);
    const countsBruto = corpo.exportCounts;
    const counts: Record<string, number> = {};
    if (countsBruto !== undefined) {
      if (!countsBruto || typeof countsBruto !== 'object' || Array.isArray(countsBruto)) {
        return c.json(erro('VALIDACAO', 'exportCounts precisa ser objeto de contagens.'), 400);
      }
      for (const [chave, valor] of Object.entries(countsBruto as Record<string, unknown>)) {
        if (
          !['products', 'orders', 'customers'].includes(chave) ||
          !Number.isInteger(valor) ||
          Number(valor) < 0
        ) {
          return c.json(
            erro('VALIDACAO', 'exportCounts só aceita products/orders/customers inteiros.'),
            400,
          );
        }
        counts[chave] = Number(valor);
      }
    }
    const exportSha256 = texto(corpo.exportSha256, 64);
    if (exportSha256 && !/^[a-f0-9]{64}$/.test(exportSha256)) {
      return c.json(erro('VALIDACAO', 'exportSha256 inválido.'), 400);
    }
    const checklistConfirmed = corpo.checklistConfirmed === true;
    const confirmDeletion = corpo.confirmDeletion === true;
    if (confirmDeletion) {
      if (!deletionNotBefore || Date.parse(deletionNotBefore) > Date.now()) {
        return c.json(
          erro(
            'SAIDA_PRAZO_NAO_VENCEU',
            'Prazo de download ainda não venceu; não apagar antes dele.',
            409,
          ),
          409,
        );
      }
      if (!checklistConfirmed || !exportSha256) {
        return c.json(
          erro(
            'SAIDA_CHECKLIST_INCOMPLETO',
            'Exportação e checklist precisam estar confirmados.',
            409,
          ),
          409,
        );
      }
    }
    const ativa = await c.env.CENTRAL_DB.prepare(
      "SELECT installation_id FROM central_installations WHERE installation_id=? AND status='active'",
    )
      .bind(id)
      .first();
    if (!ativa) {
      return c.json(erro('NAO_ENCONTRADO', 'Instalação ativa não encontrada.', 404), 404);
    }
    await c.env.CENTRAL_DB.prepare(
      `UPDATE central_installations SET status='ended', ended_at=?, updated_at=?,
       exit_download_until=?, exit_deletion_not_before=?, exit_export_counts_json=?,
       exit_export_sha256=?, exit_checklist_confirmed=?, deletion_confirmed_at=?
       WHERE installation_id=? AND status='active'`,
    )
      .bind(
        agora(),
        agora(),
        downloadUntil,
        deletionNotBefore,
        JSON.stringify(counts),
        exportSha256,
        checklistConfirmed ? 1 : 0,
        confirmDeletion ? agora() : null,
        id,
      )
      .run();
    await auditar(c.env.CENTRAL_DB, c.get('actor'), 'instalacao_encerrada', id, {
      downloadUntil,
      deletionNotBefore,
      counts,
      exportSha256,
      checklistConfirmed,
      confirmDeletion,
    });
    return c.json({
      data: { installationId: id, status: 'ended', deletionConfirmed: confirmDeletion },
    });
  });

  app.post('/api/heartbeat', async (c) => {
    const corpo = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    if (Object.keys(corpo).length !== 1 || typeof corpo.token !== 'string') {
      return c.json(erro('HEARTBEAT_INVALIDO', 'Heartbeat inválido.'), 400);
    }
    const decodificado = decodificarToken(corpo.token, PREFIXO_TOKEN_HEARTBEAT);
    const payload: PayloadHeartbeat | null = decodificado
      ? validarPayloadHeartbeat(decodificado.payloadBruto)
      : null;
    if (!decodificado || !payload) {
      return c.json(erro('HEARTBEAT_INVALIDO', 'Heartbeat fora da lista fechada.'), 400);
    }
    const idade = Date.now() - Date.parse(payload.sentAt);
    if (idade < -5 * 60_000 || idade > 15 * 60_000) {
      return c.json(erro('HEARTBEAT_EXPIRADO', 'Heartbeat fora da janela aceita.', 400), 400);
    }
    const instalacao = await c.env.CENTRAL_DB.prepare(
      'SELECT heartbeat_public_key, status FROM central_installations WHERE installation_id = ?',
    )
      .bind(payload.installationId)
      .first<{ heartbeat_public_key: string; status: string }>();
    if (!instalacao || instalacao.status !== 'active') {
      return c.json(erro('HEARTBEAT_RECUSADO', 'Instalação desconhecida ou encerrada.', 401), 401);
    }
    const valida = await assinaturaEd25519Valida(
      instalacao.heartbeat_public_key,
      PREFIXO_TOKEN_HEARTBEAT,
      decodificado.payloadB64,
      decodificado.assinatura,
    );
    if (!valida) return c.json(erro('HEARTBEAT_ASSINATURA', 'Assinatura inválida.', 401), 401);
    try {
      await c.env.CENTRAL_DB.batch([
        c.env.CENTRAL_DB.prepare(
          `INSERT INTO central_heartbeats
           (installation_id,nonce,sent_at,received_at,system_version,schema_version,health,plan,
            license_expires_at,database_bytes_approx,files_bytes_approx,last_backup_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        ).bind(
          payload.installationId,
          payload.nonce,
          payload.sentAt,
          agora(),
          payload.systemVersion,
          payload.schemaVersion,
          payload.health,
          payload.plan,
          payload.licenseExpiresAt,
          payload.databaseBytesApprox,
          payload.filesBytesApprox,
          payload.lastBackupAt,
        ),
        c.env.CENTRAL_DB.prepare(
          `UPDATE central_installations SET plan=?, license_expires_at=?, system_version=?,
           schema_version=?, health=?, database_bytes_approx=?, files_bytes_approx=?,
           last_backup_at=?, last_heartbeat_at=?, updated_at=? WHERE installation_id=?`,
        ).bind(
          payload.plan,
          payload.licenseExpiresAt,
          payload.systemVersion,
          payload.schemaVersion,
          payload.health,
          payload.databaseBytesApprox,
          payload.filesBytesApprox,
          payload.lastBackupAt,
          agora(),
          agora(),
          payload.installationId,
        ),
      ]);
    } catch {
      return c.json(erro('HEARTBEAT_REPLAY', 'Heartbeat repetido recusado.', 409), 409);
    }
    return c.json({ data: { accepted: true } });
  });

  app.post('/api/installations/:id/licenses/prepare', async (c) => {
    const id = c.req.param('id');
    const corpo = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const plan = texto(corpo.plan, 20);
    const dias = Number(corpo.days ?? (plan === 'teste' ? 90 : 365));
    if (
      !['teste', 'gratuito', 'pago'].includes(plan) ||
      !Number.isInteger(dias) ||
      dias < 1 ||
      dias > 3660
    ) {
      return c.json(erro('VALIDACAO', 'Informe plano e dias válidos.'), 400);
    }
    const existe = await c.env.CENTRAL_DB.prepare(
      'SELECT installation_id FROM central_installations WHERE installation_id = ?',
    )
      .bind(id)
      .first();
    if (!existe) return c.json(erro('NAO_ENCONTRADO', 'Instalação não encontrada.', 404), 404);
    await auditar(c.env.CENTRAL_DB, c.get('actor'), 'licenca_preparada', id, { plan, days: dias });
    return c.json({
      data: {
        installationId: id,
        plan,
        days: dias,
        instructions:
          'Assine fora do central com scripts/emitir-licenca.mjs e a chave privada guardada offline; depois registre o token aqui. A chave privada nunca entra no central.',
        command:
          'node scripts/emitir-licenca.mjs emitir --privada <arquivo-fora-do-repo> ' +
          `--instalacao ${id} --plano ${plan} --dias ${dias}`,
      },
    });
  });
  app.post('/api/installations/:id/licenses/register', async (c) => {
    const id = c.req.param('id');
    const corpo = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const token = typeof corpo.token === 'string' ? corpo.token.trim() : '';
    const decodificado = decodificarToken(token, PREFIXO_TOKEN_LICENCA);
    const payload: PayloadLicenca | null = decodificado
      ? validarPayloadLicenca(decodificado.payloadBruto)
      : null;
    if (!decodificado || !payload || payload.installationId !== id) {
      return c.json(erro('LICENCA_INVALIDA', 'Licença inválida para esta instalação.'), 400);
    }
    const verificada = await assinaturaEd25519Valida(
      c.env.LICENSE_PUBLIC_KEY,
      PREFIXO_TOKEN_LICENCA,
      decodificado.payloadB64,
      decodificado.assinatura,
    );
    if (c.env.LICENSE_PUBLIC_KEY && !verificada) {
      return c.json(erro('LICENCA_ASSINATURA', 'Assinatura da licença inválida.', 400), 400);
    }
    try {
      await c.env.CENTRAL_DB.batch([
        c.env.CENTRAL_DB.prepare(
          `INSERT INTO central_licenses_issued
           (installation_id,license_id,plan,starts_at,expires_at,grace_days,token_sha256,
            signature_verified,issued_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        ).bind(
          id,
          payload.licenseId,
          payload.plan,
          payload.startsAt,
          payload.expiresAt,
          payload.graceDays,
          await sha256Hex(token),
          verificada ? 1 : 0,
          c.get('actor'),
          agora(),
        ),
        c.env.CENTRAL_DB.prepare(
          'UPDATE central_installations SET plan=?, license_expires_at=?, updated_at=? WHERE installation_id=?',
        ).bind(payload.plan, payload.expiresAt, agora(), id),
      ]);
    } catch {
      return c.json(erro('LICENCA_DUPLICADA', 'Licença já registrada.', 409), 409);
    }
    await auditar(c.env.CENTRAL_DB, c.get('actor'), 'licenca_registrada', id, {
      licenseId: payload.licenseId,
      plan: payload.plan,
      signatureVerified: verificada,
    });
    return c.json({
      data: {
        licenseId: payload.licenseId,
        plan: payload.plan,
        expiresAt: payload.expiresAt,
        signatureVerified: verificada,
      },
    });
  });
  app.post('/api/installations/:id/payments', async (c) => {
    const id = c.req.param('id');
    const corpo = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const amountCents = Number(corpo.amountCents);
    const paidAt = dataOuNula(corpo.paidAt);
    if (!Number.isInteger(amountCents) || amountCents < 0 || !paidAt) {
      return c.json(erro('VALIDACAO', 'Informe amountCents e paidAt válidos.'), 400);
    }
    const existe = await c.env.CENTRAL_DB.prepare(
      'SELECT installation_id FROM central_installations WHERE installation_id = ?',
    )
      .bind(id)
      .first();
    if (!existe) return c.json(erro('NAO_ENCONTRADO', 'Instalação não encontrada.', 404), 404);
    await c.env.CENTRAL_DB.prepare(
      `INSERT INTO central_payments
       (installation_id,amount_cents,method,reference,paid_at,note,recorded_by,created_at)
       VALUES (?,?,?,?,?,?,?,?)`,
    )
      .bind(
        id,
        amountCents,
        texto(corpo.method, 60),
        texto(corpo.reference, 120),
        paidAt,
        texto(corpo.note, 500),
        c.get('actor'),
        agora(),
      )
      .run();
    await auditar(c.env.CENTRAL_DB, c.get('actor'), 'pagamento_registrado', id, { amountCents });
    return c.json({ data: { recorded: true } }, 201);
  });
  app.post('/api/installations/:id/support-notes', async (c) => {
    const id = c.req.param('id');
    const corpo = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const note = texto(corpo.note, 1000);
    if (!note) return c.json(erro('VALIDACAO', 'Informe a anotação.'), 400);
    const existe = await c.env.CENTRAL_DB.prepare(
      'SELECT installation_id FROM central_installations WHERE installation_id = ?',
    )
      .bind(id)
      .first();
    if (!existe) return c.json(erro('NAO_ENCONTRADO', 'Instalação não encontrada.', 404), 404);
    await c.env.CENTRAL_DB.prepare(
      'INSERT INTO central_support_notes (installation_id,note,recorded_by,created_at) VALUES (?,?,?,?)',
    )
      .bind(id, note, c.get('actor'), agora())
      .run();
    await auditar(c.env.CENTRAL_DB, c.get('actor'), 'suporte_anotado', id);
    return c.json({ data: { recorded: true } }, 201);
  });
  app.get('/api/audit', async (c) => {
    const { results } = await c.env.CENTRAL_DB.prepare(
      'SELECT id, actor, action, installation_id, details_json, created_at FROM central_audit_log ORDER BY id DESC LIMIT 200',
    ).all<Record<string, unknown>>();
    return c.json({
      data: {
        audit: results.map((r) => ({
          id: r.id,
          actor: r.actor,
          action: r.action,
          installationId: r.installation_id,
          details: JSON.parse(String(r.details_json || '{}')) as unknown,
          createdAt: r.created_at,
        })),
      },
    });
  });
  app.all('/api/*', (c) =>
    c.json({ codigo: 'NAO_ENCONTRADO', mensagem: 'Rota não encontrada.' }, 404),
  );
  return app;
}

export default criarAppCentral();
