import { AppError } from '../http/errors';
import { mapearViaCep, normalizarCep, viaCepNaoEncontrado, type EnderecoCep } from '../domain/cep';

/**
 * Consulta de CEP no ViaCEP, feita NO SERVIDOR (o navegador só fala com a
 * nossa API autenticada): assim dá para validar, limitar requisições,
 * aplicar timeout e nunca vazar o erro cru do serviço externo para a tela.
 *
 * Erros (catálogo em http/errors.ts):
 * - CEP_INVALIDO (400): não são 8 dígitos (com ou sem hífen);
 * - CEP_NAO_ENCONTRADO (404): ViaCEP respondeu { erro: true };
 * - CEP_INDISPONIVEL (502): rede/timeout/HTTP de erro/JSON malformado.
 * Em nenhum caso devolvemos status, corpo ou mensagem do ViaCEP.
 */
const TIMEOUT_PADRAO_MS = 5_000;

export class CepService {
  // `buscar` injetável para testar sem internet (mock de fetch).
  constructor(
    private buscar: typeof fetch = fetch,
    private timeoutMs: number = TIMEOUT_PADRAO_MS,
  ) {}

  async consultar(cepBruto: string): Promise<EnderecoCep> {
    const digitos = normalizarCep(cepBruto);
    if (!digitos) throw new AppError('CEP_INVALIDO');

    // Timeout próprio: sem isso, um ViaCEP travado seguraria a requisição
    // (e a tela) até o limite da plataforma.
    const controle = new AbortController();
    const relogio = setTimeout(() => controle.abort(), this.timeoutMs);
    let payload: unknown;
    try {
      const resposta = await this.buscar(`https://viacep.com.br/ws/${digitos}/json/`, {
        headers: { Accept: 'application/json' },
        signal: controle.signal,
      });
      if (!resposta.ok) throw new AppError('CEP_INDISPONIVEL');
      payload = await resposta.json();
    } catch (erro) {
      if (erro instanceof AppError) throw erro;
      // Rede caiu, timeout (abort) ou JSON inválido: mensagem nossa,
      // sem detalhes do erro externo.
      throw new AppError('CEP_INDISPONIVEL');
    } finally {
      clearTimeout(relogio);
    }

    if (viaCepNaoEncontrado(payload)) throw new AppError('CEP_NAO_ENCONTRADO');
    const endereco = mapearViaCep(payload);
    if (!endereco) throw new AppError('CEP_INDISPONIVEL');
    return endereco;
  }
}
