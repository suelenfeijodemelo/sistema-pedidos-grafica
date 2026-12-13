import { AppError } from '../http/errors';
import {
  mapearBrasilApi,
  mapearViaCep,
  normalizarCep,
  viaCepNaoEncontrado,
  type EnderecoCep,
} from '../domain/cep';

/**
 * Consulta de CEP feita NO SERVIDOR (o navegador só fala com a nossa API
 * autenticada): assim dá para validar, limitar requisições, aplicar
 * timeout e nunca vazar o erro cru do serviço externo para a tela.
 *
 * Fonte principal: ViaCEP. Se ele FALHAR (rede/timeout/HTTP de erro/JSON
 * malformado — ex.: instabilidade a partir do Worker em produção), tenta
 * a BrasilAPI como reserva. CEP inexistente NÃO cai para a reserva: o
 * ViaCEP responde 200 com { erro: true } e isso já é resposta definitiva.
 *
 * Erros (catálogo em http/errors.ts):
 * - CEP_INVALIDO (400): não são 8 dígitos (com ou sem hífen);
 * - CEP_NAO_ENCONTRADO (404): ViaCEP respondeu { erro: true };
 * - CEP_INDISPONIVEL (502): as duas fontes falharam.
 * Em nenhum caso devolvemos status, corpo ou mensagem da fonte externa.
 */
const TIMEOUT_PADRAO_MS = 5_000;

export class CepService {
  // `buscar` injetável para testar sem internet (mock de fetch).
  constructor(
    private buscar: typeof fetch = fetch,
    private timeoutMs: number = TIMEOUT_PADRAO_MS,
  ) {}

  /** Uma tentativa com timeout próprio; null = falhou (rede/HTTP/JSON). */
  private async buscarJson(url: string): Promise<unknown | null> {
    const controle = new AbortController();
    const relogio = setTimeout(() => controle.abort(), this.timeoutMs);
    try {
      const resposta = await this.buscar(url, {
        headers: { Accept: 'application/json' },
        signal: controle.signal,
      });
      if (!resposta.ok) return null;
      return await resposta.json();
    } catch {
      // Rede caiu, timeout (abort) ou JSON inválido: quem chama decide
      // tentar a reserva; nenhum detalhe do erro externo vaza.
      return null;
    } finally {
      clearTimeout(relogio);
    }
  }

  async consultar(cepBruto: string): Promise<EnderecoCep> {
    const digitos = normalizarCep(cepBruto);
    if (!digitos) throw new AppError('CEP_INVALIDO');

    const viaCep = await this.buscarJson(`https://viacep.com.br/ws/${digitos}/json/`);
    if (viaCep !== null) {
      // CEP inexistente é resposta definitiva: sem fallback.
      if (viaCepNaoEncontrado(viaCep)) throw new AppError('CEP_NAO_ENCONTRADO');
      const endereco = mapearViaCep(viaCep);
      if (endereco) return endereco;
      // Payload malformado conta como falha da fonte: tenta a reserva.
    }

    const brasilApi = await this.buscarJson(`https://brasilapi.com.br/api/cep/v2/${digitos}`);
    const endereco = brasilApi !== null ? mapearBrasilApi(brasilApi) : null;
    if (endereco) return endereco;
    throw new AppError('CEP_INDISPONIVEL');
  }
}
