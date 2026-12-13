#!/usr/bin/env node
/**
 * Cria a próxima migration versionada (estilo Flyway): V<N>__descricao.sql
 * Uso: npm run db:migration:nova -- adicionar_coluna_x
 * Regra de ouro: migration já aplicada NUNCA é editada — crie outra.
 */
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const descricao = (process.argv[2] ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
if (!descricao) {
  console.error('Uso: npm run db:migration:nova -- descricao_da_mudanca');
  process.exit(1);
}
const pasta = join(process.cwd(), 'apps/api/migrations');
const versoes = readdirSync(pasta)
  .map((nome) => /^V(\d+)__/.exec(nome)?.[1])
  .filter(Boolean)
  .map(Number);
const proxima = Math.max(0, ...versoes) + 1;
const arquivo = join(pasta, `V${proxima}__${descricao}.sql`);
writeFileSync(
  arquivo,
  `-- V${proxima} — ${descricao.replaceAll('_', ' ')}\n` +
    `-- Migration versionada e imutável: depois de aplicada, nunca edite este\n` +
    `-- arquivo; para corrigir algo, crie a próxima migration.\n\n`,
);
console.log(`Migration criada: apps/api/migrations/V${proxima}__${descricao}.sql`);
