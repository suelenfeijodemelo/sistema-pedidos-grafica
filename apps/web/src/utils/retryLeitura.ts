/**
 * Quem pode repetir sozinho no cliente HTTP (services/apiClient.ts).
 *
 * Leitura (GET) comum repete até 3× em erro de rede/429/503. Escrita
 * nunca repete (poderia duplicar pedido/pagamento). E o poll do
 * sininho também não (`semRetry`, Passo 10, Rodada A): repetir em
 * 429 só queima a cota gratuita — quem agenda a próxima tentativa é
 * o recuo do componente, respeitando o Retry-After.
 */
export function podeRepetirLeitura(metodo: string, semRetry?: boolean): boolean {
  return metodo.toUpperCase() === 'GET' && !semRetry;
}
