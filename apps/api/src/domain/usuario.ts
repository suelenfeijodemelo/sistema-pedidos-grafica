/**
 * Usuário gerado no cadastro menor (decisão da Suelen, 20/12/2026):
 * a cliente não inventa um usuário — ele nasce da parte do e-mail
 * antes do @, limpa de espaços e caracteres inválidos, e pode ser
 * trocado depois em Meu perfil. Quem entra, entra com e-mail e senha.
 */
export function baseUsuarioDoEmail(email: string): string {
  const antesDoArroba = email.trim().toLowerCase().split('@')[0] ?? '';
  const limpo = antesDoArroba
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // tira acentos: josé -> jose
    .replace(/[^a-z0-9._-]+/g, '.') // espaço e símbolos viram ponto
    .replace(/\.{2,}/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 30)
    .replace(/[._-]+$/g, '');
  return limpo || 'cliente';
}
