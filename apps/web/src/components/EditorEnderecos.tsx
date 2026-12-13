import { Botao, Campo, classeInput } from './ui';
import type { EnderecoUsuario } from '../types';

/**
 * Editor de endereços do perfil (máximo de 2, um principal): usado no
 * "Meu perfil" e no painel de Perfis da administradora. Mexe só no
 * estado da tela — quem salva é o formulário de cada tela.
 */
export const MAX_ENDERECOS = 2;

export function enderecoVazio(principal: boolean): EnderecoUsuario {
  return { rotulo: '', endereco: '', cep: '', numero: '', referencia: '', principal };
}

/** Garante no máximo 2 e exatamente um principal (se houver endereço). */
export function normalizarEnderecos(enderecos: EnderecoUsuario[]): EnderecoUsuario[] {
  const lista = enderecos.slice(0, MAX_ENDERECOS).map((e) => ({
    ...(e.id != null ? { id: e.id } : {}),
    rotulo: e.rotulo ?? '',
    endereco: e.endereco ?? '',
    cep: e.cep ?? '',
    numero: e.numero ?? '',
    referencia: e.referencia ?? '',
    principal: !!e.principal,
  }));
  if (lista.length > 0 && !lista.some((e) => e.principal)) lista[0].principal = true;
  let jaTemPrincipal = false;
  for (const e of lista) {
    if (e.principal && jaTemPrincipal) e.principal = false;
    if (e.principal) jaTemPrincipal = true;
  }
  return lista;
}

export function EditorEnderecos({
  enderecos,
  aoMudar,
  rotuloDono = 'meu',
}: {
  enderecos: EnderecoUsuario[];
  aoMudar: (enderecos: EnderecoUsuario[]) => void;
  /** "meu" (Meu perfil) ou nome da pessoa (painel da administradora). */
  rotuloDono?: string;
}) {
  const atualizar = (indice: number, mudanca: Partial<EnderecoUsuario>) =>
    aoMudar(enderecos.map((e, i) => (i === indice ? { ...e, ...mudanca } : e)));

  const marcarPrincipal = (indice: number) =>
    aoMudar(enderecos.map((e, i) => ({ ...e, principal: i === indice })));

  const remover = (indice: number) => {
    const restantes = enderecos.filter((_, i) => i !== indice);
    aoMudar(normalizarEnderecos(restantes));
  };

  return (
    <fieldset className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3 sm:p-4">
      <legend className="px-1 font-bold">
        Endereços ({enderecos.length} de {MAX_ENDERECOS})
      </legend>
      <p className="cg-descricao">
        Você pode guardar até {MAX_ENDERECOS} endereços e escolher o principal. Endereço pode ser
        editado sempre.
      </p>
      {enderecos.length === 0 && <p className="cg-descricao">Nenhum endereço cadastrado ainda.</p>}
      {enderecos.map((endereco, indice) => (
        <div
          key={endereco.id ?? `novo-${indice}`}
          className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-bold">
              Endereço {indice + 1}
              {endereco.principal ? ' • principal' : ''}
            </p>
            <span className="ml-auto flex flex-wrap gap-2">
              {!endereco.principal && (
                <Botao
                  type="button"
                  variante="claro"
                  className="min-h-11"
                  onClick={() => marcarPrincipal(indice)}
                  aria-label={`Marcar endereço ${indice + 1} de ${rotuloDono} como principal`}
                >
                  Tornar principal
                </Botao>
              )}
              <Botao
                type="button"
                variante="claro"
                className="min-h-11 !text-red-600"
                onClick={() => remover(indice)}
                aria-label={`Remover endereço ${indice + 1} de ${rotuloDono}`}
              >
                Remover
              </Botao>
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Campo rotulo="Rótulo (ex.: Casa, Trabalho)">
              <input
                className={classeInput}
                value={endereco.rotulo}
                maxLength={60}
                onChange={(e) => atualizar(indice, { rotulo: e.target.value })}
                aria-label={`Rótulo do endereço ${indice + 1}`}
              />
            </Campo>
            <Campo rotulo="Endereço (rua, bairro, cidade/UF)">
              <input
                className={classeInput}
                value={endereco.endereco}
                maxLength={200}
                autoComplete="street-address"
                onChange={(e) => atualizar(indice, { endereco: e.target.value })}
                aria-label={`Endereço ${indice + 1} (rua, bairro, cidade)`}
              />
            </Campo>
            <Campo rotulo="CEP">
              <input
                className={classeInput}
                value={endereco.cep}
                maxLength={9}
                inputMode="numeric"
                autoComplete="postal-code"
                placeholder="00000-000"
                onChange={(e) => atualizar(indice, { cep: e.target.value })}
                aria-label={`CEP do endereço ${indice + 1}`}
              />
            </Campo>
            <Campo rotulo="Número">
              <input
                className={classeInput}
                value={endereco.numero}
                maxLength={20}
                onChange={(e) => atualizar(indice, { numero: e.target.value })}
                aria-label={`Número do endereço ${indice + 1}`}
              />
            </Campo>
            <Campo rotulo="Referência / complemento">
              <input
                className={classeInput}
                value={endereco.referencia}
                maxLength={120}
                onChange={(e) => atualizar(indice, { referencia: e.target.value })}
                aria-label={`Referência do endereço ${indice + 1}`}
              />
            </Campo>
            <label className="flex min-h-11 items-center gap-2 self-end text-sm font-medium">
              <input
                type="radio"
                name={`endereco-principal-${rotuloDono}`}
                className="h-5 w-5"
                checked={endereco.principal}
                onChange={() => marcarPrincipal(indice)}
              />
              Endereço principal
            </label>
          </div>
        </div>
      ))}
      {enderecos.length < MAX_ENDERECOS && (
        <Botao
          type="button"
          variante="claro"
          className="min-h-11"
          onClick={() => aoMudar([...enderecos, enderecoVazio(enderecos.length === 0)])}
        >
          Adicionar endereço
        </Botao>
      )}
    </fieldset>
  );
}
