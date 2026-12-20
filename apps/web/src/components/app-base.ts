import type { Aparencia } from '../types';

/**
 * Tipos compartilhados da casca do app (Passo 12, Rodada 4): o estado
 * continua no App.tsx; topo, telas e modais recebem tudo por props.
 */
export type AbaCliente = 'catalogo' | 'pedir' | 'meus' | 'perfil';

/**
 * Pré-visualização "ver como cliente" da administradora: mesma tela que
 * visitante/cliente vê (tema, banner, boas-vindas, catálogo), sem sair
 * da conta adm e sem nenhuma ação de cliente acontecer de verdade.
 */
export interface PreviaCliente {
  aparencia: Aparencia;
  /** true quando veio do formulário de Personalizar ainda não salvo. */
  naoSalva: boolean;
  modo: 'visitante' | 'cliente';
  /** Aba adm para onde o botão "Voltar à visão adm" retorna. */
  voltarAba: string;
}
