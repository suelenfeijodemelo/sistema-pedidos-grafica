#!/usr/bin/env node
/**
 * Ferramenta LOCAL de emissão de licença (Fase 5, Rodada 5C).
 *
 * A chave privada NUNCA entra na instalação, no repositório nem no
 * chat. Esta rodada NÃO gera a chave real da dona: o comando de gerar
 * só roda quando ela decidir, fora do repositório, com arquivo 0600.
 *
 * Gerar (futuro, decisão dela):
 *   node scripts/emitir-licenca.mjs gerar-chaves --privada ~/seguro/licenca-privada.jwk --publica ~/seguro/licenca-publica.jwk
 * Emitir:
 *   node scripts/emitir-licenca.mjs emitir --privada ~/seguro/licenca-privada.jwk \
 *     --instalacao <installationId> --plano pago --dias 365
 * A pública (JWK ou x base64url) vai em LICENSE_PUBLIC_KEY do ambiente.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const b64url = (bytes) => Buffer.from(bytes).toString('base64url');
export const canonicalJson = (valor) => {
  if (Array.isArray(valor)) return `[${valor.map(canonicalJson).join(',')}]`;
  if (valor && typeof valor === 'object') {
    return `{${Object.keys(valor).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(valor[k])}`).join(',')}}`;
  }
  return JSON.stringify(valor);
};

export async function assinarLicenca(payload, chavePrivadaJwk) {
  const chave = await crypto.subtle.importKey(
    'jwk',
    chavePrivadaJwk,
    { name: 'Ed25519' },
    false,
    ['sign'],
  );
  const payloadB64 = b64url(new TextEncoder().encode(canonicalJson(payload)));
  const assinatura = await crypto.subtle.sign(
    { name: 'Ed25519' },
    chave,
    new TextEncoder().encode(`lic1.${payloadB64}`),
  );
  return `lic1.${payloadB64}.${b64url(new Uint8Array(assinatura))}`;
}

export function montarPayload(opcoes) {
  const agora = opcoes.agora ?? new Date();
  const dias = opcoes.dias ?? (opcoes.plano === 'teste' ? 90 : 365);
  const inicio = opcoes.inicio ? new Date(opcoes.inicio) : agora;
  const fim = opcoes.fim ? new Date(opcoes.fim) : new Date(inicio.getTime() + dias * 86_400_000);
  const pago = opcoes.plano !== 'gratuito';
  return {
    v: 1,
    licenseId: opcoes.licenseId ?? crypto.randomUUID(),
    installationId: opcoes.instalacao,
    plan: opcoes.plano,
    features: opcoes.features ?? (pago ? ['integracoes', 'suporte_prioritario'] : []),
    limits: opcoes.limits ?? {},
    issuedAt: new Date(Math.min(agora.getTime(), inicio.getTime())).toISOString(),
    startsAt: inicio.toISOString(),
    expiresAt: fim.toISOString(),
    graceDays: 30,
  };
}

function args(argv) {
  const saida = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) saida[argv[i].slice(2)] = argv[i + 1]?.startsWith('--') ? '1' : argv[++i];
  }
  return saida;
}
function recusarDentroRepo(caminho) {
  const absoluto = path.resolve(caminho);
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  if (absoluto === repo || absoluto.startsWith(repo + path.sep)) {
    throw new Error('Recusado: chave de licença não pode ficar dentro do repositório.');
  }
  return absoluto;
}
async function main() {
  const [comando, ...resto] = process.argv.slice(2);
  const op = args(resto);
  if (comando === 'gerar-chaves') {
    if (!op.privada || !op.publica) throw new Error('Informe --privada e --publica fora do repositório.');
    const privada = recusarDentroRepo(op.privada);
    const publica = recusarDentroRepo(op.publica);
    if (existsSync(privada) || existsSync(publica)) throw new Error('Recusado: arquivo já existe; não sobrescrevo chave.');
    const par = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    const jwkPrivada = await crypto.subtle.exportKey('jwk', par.privateKey);
    const jwkPublica = await crypto.subtle.exportKey('jwk', par.publicKey);
    mkdirSync(path.dirname(privada), { recursive: true, mode: 0o700 });
    mkdirSync(path.dirname(publica), { recursive: true, mode: 0o700 });
    writeFileSync(privada, JSON.stringify(jwkPrivada), { mode: 0o600, flag: 'wx' });
    writeFileSync(publica, JSON.stringify(jwkPublica), { mode: 0o644, flag: 'wx' });
    console.log('Chaves criadas fora do repositório. Guarde a privada offline; configure só a pública em LICENSE_PUBLIC_KEY.');
    console.log(`Pública (x): ${jwkPublica.x}`);
    return;
  }
  if (comando === 'emitir') {
    if (!op.privada || !op.instalacao || !['teste', 'gratuito', 'pago'].includes(op.plano)) {
      throw new Error('Uso: emitir --privada <arquivo> --instalacao <id> --plano teste|gratuito|pago [--dias N]');
    }
    const privada = recusarDentroRepo(op.privada);
    const jwk = JSON.parse(readFileSync(privada, 'utf8'));
    const payload = montarPayload({
      instalacao: op.instalacao,
      plano: op.plano,
      dias: op.dias ? Number(op.dias) : undefined,
      inicio: op.inicio,
      fim: op.fim,
    });
    console.log(await assinarLicenca(payload, jwk));
    return;
  }
  console.log('Comandos: gerar-chaves | emitir. Veja o cabeçalho deste arquivo. Nenhuma chave real é gerada sem comando explícito.');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((erro) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exit(1);
  });
}
