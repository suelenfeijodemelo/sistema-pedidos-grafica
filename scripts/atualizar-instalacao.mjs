#!/usr/bin/env node
/**
 * Plano de atualização/backup/rollback por instalação (5B) — SIMULAÇÃO.
 * Não executa backup, migration nem publicação.
 * Uso: node scripts/atualizar-instalacao.mjs --slug exemplo --de 1.0.0 --para 1.0.0
 */
import { planoAtualizacao } from './pilotos-lib.mjs';

const args = process.argv.slice(2);
const valor = (nome) => {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : undefined;
};
if (args.includes('--executar') || args.includes('--apply')) {
  console.error('Recusado: atualizacao real e manual assistida, etapa por etapa (docs/PILOTOS.md).');
  process.exit(2);
}
try {
  console.log(
    JSON.stringify(
      planoAtualizacao({
        slug: valor('--slug'),
        fromVersion: valor('--de'),
        toVersion: valor('--para'),
        additiveMigration: !args.includes('--migration-nao-aditiva'),
      }),
      null,
      2,
    ),
  );
} catch (erro) {
  console.error(erro.message);
  process.exit(2);
}
