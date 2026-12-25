/**
 * Geometria do painel do menu no celular (reteste da Suelen em
 * 22/12/2026, print das 21:11): a correção anterior pôs o Sair com
 * `position: sticky` no fim da lista rolável e limitou o painel a
 * `100dvh - 7rem`, mas o painel abre ABAIXO de um topo alto (perfil,
 * busca e categorias), bem mais que 7rem. Resultado: o fim do painel
 * — e o Sair "fixo" dentro dele — nascia fora da tela.
 *
 * A conta certa usa a posição real do fim do topo: o painel começa
 * logo abaixo dele e a altura máxima é o que sobra até o fim da
 * viewport (menos uma margem), para o rodapé do painel — onde fica
 * o Sair, fora da área que rola — estar sempre dentro da tela,
 * mesmo com a lista de itens mais alta que a viewport.
 */
export interface PainelMenuMobile {
  /** Distância do topo da viewport até o começo do painel (px). */
  topo: number;
  /** Altura máxima do painel (px); topo + altura cabe na viewport. */
  alturaMaxima: number;
}

export function calcularPainelMenuMobile(
  fimDoTopo: number,
  alturaViewport: number,
  margem = 12,
  respiro = 8,
): PainelMenuMobile {
  // Começa logo abaixo do topo; se o topo já ocupa quase a tela
  // inteira (ex.: celular deitado), o painel sobrepõe a partir da
  // margem em vez de nascer fora da vista.
  const topoDesejado = fimDoTopo + respiro;
  const topoMaximo = Math.max(margem, alturaViewport - margem - 160);
  const topo = Math.min(Math.max(topoDesejado, margem), topoMaximo);
  const alturaMaxima = Math.max(0, alturaViewport - topo - margem);
  return { topo, alturaMaxima };
}
