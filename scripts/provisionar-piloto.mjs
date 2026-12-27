#!/usr/bin/env node
/**
 * Provisionamento assistido de piloto (5B) — SIMULAÇÃO/pré-voo.
 * Não cria recurso real, não chama a Cloudflare e recusa segredo.
 * Uso: node scripts/provisionar-piloto.mjs --slug exemplo --nome "Gráfica Exemplo"
 *      node scripts/provisionar-piloto.mjs --slug exemplo --nome "X" --inventario inventario.json
 * Inventário: {"workers":[],"d1":[],"r2":[]} com nomes ou {name, ownerSlug}.
 */
import { readFileSync } from 'node:fs';
import { planoProvisionamento } from './pilotos-lib.mjs';

const args = process.argv.slice(2);
const valor = (nome) => {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : undefined;
};
if (args.includes('--executar') || args.includes('--apply')) {
  console.error('Recusado: a Rodada 5B é manual assistido/simulacao. Nenhum recurso real e criado por este script.');
  process.exit(2);
}
try {
  const inventario = valor('--inventario')
    ? JSON.parse(readFileSync(valor('--inventario'), 'utf8'))
    : {};
  const plano = planoProvisionamento({
    slug: valor('--slug'),
    identity: {
      businessName: valor('--nome'),
      shortName: valor('--nome-curto'),
      city: valor('--cidade'),
      state: valor('--uf'),
      timezone: valor('--fuso'),
      orderPrefix: valor('--prefixo'),
      catalogMode: valor('--catalogo'),
    },
    inventory: inventario,
  });
  console.log(JSON.stringify(plano, null, 2));
} catch (erro) {
  console.error(erro.message);
  process.exit(2);
}
