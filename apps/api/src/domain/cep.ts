/**
 * cep.ts — regras puras de CEP (sem rede, sem banco): normalizar, formatar
 * e traduzir a resposta do ViaCEP (principal) e da BrasilAPI (reserva,
 * quando o ViaCEP falha a partir do Worker) para o formato da nossa API.
 * Quem chama a rede é services/cep.service.ts; aqui só entra/sai dado,
 * então dá para testar tudo sem internet (ver __tests__/tema-cep-pagamento).
 */

/** Endereço devolvido por GET /api/cep/:cep (contrato com o frontend). */
export interface EnderecoCep {
  /** CEP formatado "00000-000". */
  cep: string;
  logradouro: string;
  bairro: string;
  cidade: string;
  uf: string;
  complemento: string;
}

/**
 * Normaliza um CEP digitado ("50000-000" ou "50000000", com espaços nas
 * pontas) para os 8 dígitos puros. Devolve null se não for um CEP válido
 * (outra quantidade de dígitos, letras, hífen fora do lugar etc.) — quem
 * chama decide o erro (CEP_INVALIDO na rota, recusa no DTO do pedido).
 */
export function normalizarCep(entrada: unknown): string | null {
  if (typeof entrada !== 'string') return null;
  const texto = entrada.trim();
  if (!/^\d{5}-?\d{3}$/.test(texto)) return null;
  return texto.replace('-', '');
}

/** Formata 8 dígitos como "00000-000". Entrada inválida volta como veio. */
export function formatarCep(cep: string): string {
  const digitos = normalizarCep(cep);
  if (!digitos) return cep;
  return `${digitos.slice(0, 5)}-${digitos.slice(5)}`;
}

const texto = (valor: unknown): string => (typeof valor === 'string' ? valor.trim() : '');

/** O ViaCEP responde 200 com { erro: true } quando o CEP não existe. */
export function viaCepNaoEncontrado(payload: unknown): boolean {
  if (typeof payload !== 'object' || payload === null) return false;
  const erro = (payload as { erro?: unknown }).erro;
  return erro === true || erro === 'true';
}

/**
 * Traduz o JSON do ViaCEP ({ cep, logradouro, bairro, localidade, uf,
 * complemento, ... }) para o nosso EnderecoCep — repare que "cidade" vem
 * do campo `localidade` deles. Devolve null quando o payload é o
 * { erro: true } de CEP inexistente ou quando vem malformado (sem CEP
 * válido/cidade/UF): o service separa 404 de 502 com viaCepNaoEncontrado.
 * Campos extras do ViaCEP (ibge, ddd etc.) são descartados de propósito.
 */
export function mapearViaCep(payload: unknown): EnderecoCep | null {
  if (typeof payload !== 'object' || payload === null || viaCepNaoEncontrado(payload)) {
    return null;
  }
  const bruto = payload as Record<string, unknown>;
  const cep = normalizarCep(bruto.cep);
  const cidade = texto(bruto.localidade);
  const uf = texto(bruto.uf).toUpperCase();
  if (!cep || !cidade || !/^[A-Z]{2}$/.test(uf)) return null;
  return {
    cep: formatarCep(cep),
    logradouro: texto(bruto.logradouro),
    bairro: texto(bruto.bairro),
    cidade,
    uf,
    complemento: texto(bruto.complemento),
  };
}

/**
 * Traduz o JSON da BrasilAPI v2 ({ cep, state, city, neighborhood,
 * street, ... }) para o nosso EnderecoCep — lá os nomes são em inglês
 * e não há complemento (vai ''). Devolve null se malformado (sem CEP
 * válido/cidade/UF), igual ao mapeador do ViaCEP.
 */
export function mapearBrasilApi(payload: unknown): EnderecoCep | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const bruto = payload as Record<string, unknown>;
  const cep = normalizarCep(bruto.cep);
  const cidade = texto(bruto.city);
  const uf = texto(bruto.state).toUpperCase();
  if (!cep || !cidade || !/^[A-Z]{2}$/.test(uf)) return null;
  return {
    cep: formatarCep(cep),
    logradouro: texto(bruto.street),
    bairro: texto(bruto.neighborhood),
    cidade,
    uf,
    complemento: '',
  };
}
