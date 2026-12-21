import { describe, expect, it } from 'vitest';
import { baseUsuarioDoEmail } from '../domain/usuario';
import { registrarClienteSchema } from '../dto/auth.dto';

/**
 * Cadastro menor (decisão da Suelen, 20/12/2026): 5 campos, usuário
 * gerado do e-mail, WhatsApp obrigatório, sem endereço/CPF no cadastro.
 */
describe('usuário gerado do e-mail', () => {
  it('parte antes do @, minúsculas, sem espaços nem símbolos', () => {
    expect(baseUsuarioDoEmail('Maria.Silva@exemplo.com')).toBe('maria.silva');
    expect(baseUsuarioDoEmail('josé+loja@exemplo.com')).toBe('jose.loja');
    expect(baseUsuarioDoEmail('  ANA 123@exemplo.com ')).toBe('ana.123');
    expect(baseUsuarioDoEmail('...@exemplo.com')).toBe('cliente');
  });
});

describe('DTO do cadastro menor', () => {
  const base = {
    name: 'Maria',
    email: 'maria@exemplo.com',
    password: 'senha123',
    whatsapp: '(81) 99999-0000',
    birthDate: '1990-05-10',
    lgpdAccepted: true,
  };
  it('aceita só os 5 campos e ignora usuário/endereço/CPF/estado civil enviados', () => {
    const r = registrarClienteSchema.safeParse({
      ...base,
      username: 'maria silva',
      address: 'Rua A, 10',
      document: '123.456.789-00',
      maritalStatus: 'casada',
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data).not.toHaveProperty('username');
      expect(r.data).not.toHaveProperty('address');
      expect(r.data).not.toHaveProperty('document');
      expect(r.data).not.toHaveProperty('maritalStatus');
    }
  });
  it('sem WhatsApp recusa nomeando o campo', () => {
    const { whatsapp: _w, ...semWhatsapp } = base;
    const r = registrarClienteSchema.safeParse(semWhatsapp);
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].path).toEqual(['whatsapp']);
      expect(r.error.issues[0].message).toContain('WhatsApp');
    }
  });
});
