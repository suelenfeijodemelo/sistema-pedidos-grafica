/**
 * recuperacao.ts — pedidos abandonados e recuperação de pagamento
 * (Fase 2, itens 4.5/4.6): regras puras compartilhadas, sem banco.
 *
 * Decisões da Suelen (25/12/2026, todas A): dias corridos desde a
 * criação ou da recuperação manual; confirmado abaixo de 50% continua
 * elegível; pagamento pendente em conferência pausa abandono e envio;
 * sinal confirmado de 50% ou mais sai de tudo; mensagem automática só
 * para pedido criado depois de o recurso ser ligado e só em horário
 * comercial da instalação (segunda a sábado, 8h–18h no fuso dela).
 */
import { fusoOuPadrao } from './datas';
import type { StatusProducao } from './status';

export const PRODUCOES_ABANDONO: readonly StatusProducao[] = [
  'orcamento_enviado',
  'pedido_em_verificacao',
  'arte_em_criacao',
  'arte_em_aprovacao',
  'arte_aprovada',
];

export const TEXTO_PADRAO_RECUPERACAO =
  'Olá, {nome}! Tudo bem? Percebemos que você iniciou um pedido na {grafica} e ainda não identificamos a confirmação do pagamento. Seu pedido continua disponível. Se precisar de ajuda para concluir sua compra, estamos à disposição!';

export const VARIAVEIS_RECUPERACAO = ['nome', 'codigo', 'valor', 'link', 'grafica'] as const;

const DIA_MS = 24 * 60 * 60 * 1000;

function instanteValido(valor?: string | null): number | null {
  if (!valor) return null;
  const ms = Date.parse(valor);
  return Number.isFinite(ms) ? ms : null;
}

/** Início do ciclo atual: criação ou última recuperação manual. */
export function inicioCicloRecuperacao(pedido: {
  createdAt: string;
  abandonedRecoveredAt?: string | null;
}): string {
  const criado = instanteValido(pedido.createdAt);
  const recuperado = instanteValido(pedido.abandonedRecoveredAt);
  if (criado !== null && recuperado !== null && recuperado > criado)
    return pedido.abandonedRecoveredAt!;
  return pedido.createdAt;
}

export interface PedidoRecuperacao {
  productionStatus: string;
  totalCents: number;
  confirmedCents: number;
  pendingCents: number;
  createdAt: string;
  abandonedRecoveredAt?: string | null;
}

/**
 * Base comum de abandono/mensagem: ainda nas etapas iniciais, sem
 * sinal confirmado e sem pagamento pendente em conferência.
 */
export function elegivelBaseRecuperacao(pedido: PedidoRecuperacao): boolean {
  return (
    (PRODUCOES_ABANDONO as readonly string[]).includes(pedido.productionStatus) &&
    pedido.totalCents > 0 &&
    Math.max(0, pedido.confirmedCents) * 2 < pedido.totalCents &&
    Math.max(0, pedido.pendingCents) === 0
  );
}

function idadeCicloMs(pedido: PedidoRecuperacao, agora: Date): number | null {
  const inicio = instanteValido(inicioCicloRecuperacao(pedido));
  return inicio === null ? null : agora.getTime() - inicio;
}

/** Abandonado: elegível e ciclo com MAIS de 5 dias corridos. */
export function pedidoAbandonado(pedido: PedidoRecuperacao, agora = new Date()): boolean {
  const idade = idadeCicloMs(pedido, agora);
  return elegivelBaseRecuperacao(pedido) && idade !== null && idade > 5 * DIA_MS;
}

/**
 * Mensagem automática: elegível, ciclo com pelo menos 1 dia corrido e
 * pedido criado depois do marco em que o recurso foi ligado.
 */
export function elegivelMensagemRecuperacao(
  pedido: PedidoRecuperacao,
  op: { agora?: Date; enabledSince?: string | null },
): boolean {
  const agora = op.agora ?? new Date();
  const idade = idadeCicloMs(pedido, agora);
  const criado = instanteValido(pedido.createdAt);
  const marco = instanteValido(op.enabledSince);
  return (
    elegivelBaseRecuperacao(pedido) &&
    idade !== null &&
    idade >= DIA_MS &&
    criado !== null &&
    marco !== null &&
    criado > marco
  );
}

interface PartesFuso {
  ano: number;
  mes: number;
  dia: number;
  hora: number;
  minuto: number;
  segundo: number;
  diaSemana: number;
}

function partesNoFuso(instante: Date, fuso?: string | null): PartesFuso {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: fusoOuPadrao(fuso),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instante);
  const valor = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value ?? 0);
  const ano = valor('year');
  const mes = valor('month');
  const dia = valor('day');
  return {
    ano,
    mes,
    dia,
    hora: valor('hour'),
    minuto: valor('minute'),
    segundo: valor('second'),
    diaSemana: new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay(),
  };
}

/** Segunda a sábado, 8h–18h no fuso da instalação (18h em ponto já fora). */
export function dentroHorarioRecuperacao(instante = new Date(), fuso?: string | null): boolean {
  const p = partesNoFuso(instante, fuso);
  return p.diaSemana >= 1 && p.diaSemana <= 6 && p.hora >= 8 && p.hora < 18;
}

function instanteDeParede(
  ano: number,
  mes: number,
  dia: number,
  hora: number,
  fuso?: string | null,
): Date {
  // O deslocamento é
  // derivado do Intl em vez de presumido: monta o instante como se a
  // parede fosse UTC, mede a diferença e corrige uma vez.
  const chute = Date.UTC(ano, mes - 1, dia, hora, 0, 0);
  const p = partesNoFuso(new Date(chute), fuso);
  const paredeComoUtc = Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo);
  return new Date(chute + (chute - paredeComoUtc));
}

/** Próximo início de janela (8h de seg–sáb no fuso da instalação). */
export function proximoHorarioRecuperacao(instante = new Date(), fuso?: string | null): Date {
  if (dentroHorarioRecuperacao(instante, fuso)) return instante;
  const p = partesNoFuso(instante, fuso);
  for (let somar = 0; somar <= 7; somar += 1) {
    const data = new Date(Date.UTC(p.ano, p.mes - 1, p.dia + somar));
    const diaSemana = data.getUTCDay();
    if (diaSemana === 0) continue;
    const candidato = instanteDeParede(
      data.getUTCFullYear(),
      data.getUTCMonth() + 1,
      data.getUTCDate(),
      8,
      fuso,
    );
    if (candidato.getTime() > instante.getTime()) return candidato;
  }
  return instante;
}

/** Troca {nome}/{codigo}/{valor}/{link}/{grafica}; desconhecida fica. */
export function renderizarTextoRecuperacao(
  texto: string,
  valores: { nome: string; codigo: string; valor: string; link: string; grafica?: string },
): string {
  return texto
    .replaceAll('{nome}', valores.nome)
    .replaceAll('{codigo}', valores.codigo)
    .replaceAll('{valor}', valores.valor)
    .replaceAll('{link}', valores.link)
    .replaceAll('{grafica}', valores.grafica ?? 'gráfica')
    .trim();
}
