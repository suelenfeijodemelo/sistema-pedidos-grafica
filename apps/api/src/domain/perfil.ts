/**
 * Regras puras do perfil do usuário (cadastro e "Meu perfil"):
 * - maioridade: só cadastra/altera nascimento quem tem 18 anos ou mais;
 * - nascimento e tipo de pessoa: o cliente define UMA vez e depois
 *   trava (só a administradora corrige, no painel de perfis);
 * - estado civil não é mais coletado/exibido (Fase 1, Rodada 4):
 *   valor antigo fica preservado no banco, sem uso na tela/API;
 * - endereços: até 2 cadastrados, editáveis sempre, um principal;
 * - e-mail: troca única pelo próprio usuário, com reverificação por
 *   código (ver AuthService); depois disso, só a administradora.
 */

export const IDADE_MINIMA = 18;
export const MAX_ENDERECOS = 2;

/** Idade completa na data de referência; null se a data é inválida. */
export function idadeEm(nascimentoISO: string, referencia = new Date()): number | null {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(nascimentoISO ?? '');
  if (!partes) return null;
  const ano = Number(partes[1]);
  const mes = Number(partes[2]);
  const dia = Number(partes[3]);
  const nascimento = new Date(Date.UTC(ano, mes - 1, dia));
  // Rejeita data inexistente (ex.: 2026-02-31 vira março no Date).
  if (
    nascimento.getUTCFullYear() !== ano ||
    nascimento.getUTCMonth() !== mes - 1 ||
    nascimento.getUTCDate() !== dia
  ) {
    return null;
  }
  let idade = referencia.getUTCFullYear() - ano;
  const mesRef = referencia.getUTCMonth() + 1;
  const diaRef = referencia.getUTCDate();
  if (mesRef < mes || (mesRef === mes && diaRef < dia)) idade -= 1;
  return idade;
}

/** true somente com data válida e idade >= 18 (nem futura, nem absurda). */
export function maiorDeIdade(nascimentoISO: string, referencia = new Date()): boolean {
  const idade = idadeEm(nascimentoISO, referencia);
  return idade !== null && idade >= IDADE_MINIMA && idade <= 130;
}

export type CampoTravavel = 'birthDate' | 'personType';

/**
 * O campo travável pode ser definido pelo próprio usuário? Só na
 * primeira vez (ainda não travado). Repetir o MESMO valor sempre pode
 * (a tela envia o formulário inteiro); mudar depois de travado, não.
 */
export function podeDefinirCampoTravavel(op: {
  travadoEm: string | null | undefined;
  valorAtual: string | null | undefined;
  valorNovo: string | null | undefined;
}): boolean {
  if (!op.travadoEm) return true;
  return (op.valorNovo ?? null) === (op.valorAtual ?? null);
}

export interface EnderecoUsuario {
  id?: number;
  rotulo: string;
  endereco: string;
  cep: string;
  numero: string;
  referencia: string;
  principal: boolean;
}

/**
 * Normaliza a lista de endereços (máx. 2): corta textos, descarta
 * endereço totalmente vazio e garante exatamente um principal quando
 * há endereço (o marcado, ou o primeiro). Devolve null se passar do
 * limite — quem chama traduz para o erro com código.
 */
export function normalizarEnderecos(
  lista: Partial<EnderecoUsuario>[] | undefined,
): EnderecoUsuario[] | null {
  if (!lista) return [];
  if (lista.length > MAX_ENDERECOS) return null;
  const limpos = lista
    .map((e) => ({
      ...(e.id ? { id: e.id } : {}),
      rotulo: (e.rotulo ?? '').trim().slice(0, 40),
      endereco: (e.endereco ?? '').trim().slice(0, 300),
      cep: (e.cep ?? '').trim().slice(0, 9),
      numero: (e.numero ?? '').trim().slice(0, 20),
      referencia: (e.referencia ?? '').trim().slice(0, 120),
      principal: e.principal === true,
    }))
    .filter((e) => e.endereco || e.cep || e.rotulo);
  if (limpos.length === 0) return [];
  const indicePrincipal = limpos.findIndex((e) => e.principal);
  return limpos.map((e, i) => ({
    ...e,
    principal: i === (indicePrincipal >= 0 ? indicePrincipal : 0),
  }));
}

/** Texto do endereço principal (espelho em users.address p/ o pedido). */
export function enderecoPrincipalTexto(enderecos: EnderecoUsuario[]): string | null {
  const principal = enderecos.find((e) => e.principal) ?? enderecos[0];
  if (!principal) return null;
  const partes = [
    principal.endereco,
    principal.numero ? `nº ${principal.numero}` : '',
    principal.cep ? `CEP ${principal.cep}` : '',
    principal.referencia ? `Ref.: ${principal.referencia}` : '',
  ].filter(Boolean);
  return partes.join(', ') || null;
}

/** Registro de user_addresses -> DTO (sem user_id/timestamps internos). */
export function enderecoDto(e: {
  id: number;
  label: string;
  address: string;
  cep: string;
  number: string;
  reference: string;
  isPrimary: number;
}): EnderecoUsuario {
  return {
    id: e.id,
    rotulo: e.label,
    endereco: e.address,
    cep: e.cep,
    numero: e.number,
    referencia: e.reference,
    principal: e.isPrimary === 1,
  };
}
