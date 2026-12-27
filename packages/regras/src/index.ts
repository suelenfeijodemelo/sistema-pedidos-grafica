/**
 * @cardgraf/regras — regras puras compartilhadas entre a tela
 * (apps/web) e o servidor (apps/api), criadas no Passo 12, Rodada 1
 * (20/12/2026). Antes cada regra vivia espelhada nos dois lados
 * (apps/api/src/domain × apps/web/src/utils/format.ts) e mudar uma
 * exigia lembrar de mudar a outra; agora a fonte é uma só.
 *
 * Só entra aqui regra pura: sem banco, sem rede, sem tela e sem
 * dependência. Dinheiro continua em centavos e o cálculo oficial
 * continua sendo o do servidor — a tela usa as mesmas funções só
 * para a prévia mostrar o mesmo número.
 */
export * from './aparencia-editor';
export * from './datas';
export * from './identidade';
export * from './pagamento';
export * from './permissoes';
export * from './pricing';
export * from './recibo';
export * from './recuperacao';
export * from './status';
export * from './licenca';
export * from './heartbeat';
