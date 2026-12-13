import { z } from 'zod';
import type { TokenPayload } from '../security/auth';

/** DTOs de entrada (validados com Zod na borda da API). */
const credenciais = {
  name: z.string().trim().min(1, 'Informe o nome.'),
  username: z
    .string()
    .trim()
    .min(1, 'Informe o usuário.')
    .transform((v) => v.toLowerCase()),
  password: z.string().min(6, 'Senha com pelo menos 6 caracteres.'),
};
export const setupSchema = z.object(credenciais);
export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(1),
});
export const registrarClienteSchema = z.object({
  ...credenciais,
  whatsapp: z.string().trim().max(30).optional(),
});
export type SetupDto = z.infer<typeof setupSchema>;
export type LoginDto = z.infer<typeof loginSchema>;
export type RegistrarClienteDto = z.infer<typeof registrarClienteSchema>;

/** DTO de saída do usuário logado — nunca expõe hash de senha. */
export interface UsuarioDto {
  id: number;
  name: string;
  role: TokenPayload['role'];
  canDelete: boolean;
}
export function usuarioDto(u: {
  id: number;
  name: string;
  role: string;
  canDelete: number | boolean;
}): UsuarioDto {
  return {
    id: u.id,
    name: u.name,
    role: u.role as TokenPayload['role'],
    canDelete: u.canDelete === true || u.canDelete === 1,
  };
}
