import { describe, expect, it, vi } from 'vitest';
import { APARENCIA_PADRAO, aparenciaSchema } from '../dto/config.dto';
import { ehRotaPublica } from '../middleware/auth';
import type { ConfigRepository } from '../repositories/config.repository';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { TokenPayload } from '../security/auth';
import { ConfigService } from '../services/config.service';

/**
 * Rodapé: endereço/horário/texto de entrega editáveis pela adm na
 * aparência (JSON em settings, sem migration) + balcões ativos públicos
 * para o visitante ver no rodapé.
 */
const admin: TokenPayload = { sub: 1, name: 'Suelen', role: 'admin', canDelete: true, exp: 0 };
const atendente: TokenPayload = {
  sub: 2,
  name: 'Atendente',
  role: 'atendente',
  canDelete: false,
  exp: 0,
};

function configEmMemoria() {
  const dados = new Map<string, string>();
  const config = {
    lerConfig: vi.fn(async (chave: string) => dados.get(chave) ?? null),
    gravarConfig: vi.fn(async (chave: string, valor: string) => {
      dados.set(chave, valor);
    }),
  } as unknown as ConfigRepository;
  return { dados, service: new ConfigService(config, {} as OrdersRepository) };
}

describe('textos do rodapé na aparência', () => {
  it('padrão é vazio: nenhum endereço/horário inventado', () => {
    expect(APARENCIA_PADRAO.rodapeEndereco).toBe('');
    expect(APARENCIA_PADRAO.rodapeHorario).toBe('');
    expect(APARENCIA_PADRAO.rodapeTextoEntrega).toBe('');
  });

  it('DTO aceita os campos com trim e impõe os tetos', () => {
    const ok = aparenciaSchema.safeParse({
      rodapeEndereco: '  Rua Exemplo, Recife/PE  ',
      rodapeHorario: 'Seg a sex, 9h às 18h',
      rodapeTextoEntrega: 'Entrega na RMR',
    });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.rodapeEndereco).toBe('Rua Exemplo, Recife/PE');
    expect(aparenciaSchema.safeParse({ rodapeEndereco: 'x'.repeat(201) }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ rodapeHorario: 'x'.repeat(121) }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ rodapeTextoEntrega: 'x'.repeat(201) }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ rodapeEndereco: 123 }).success).toBe(false);
  });

  it('aparência antiga salva ganha os padrões; PUT parcial não apaga o rodapé', async () => {
    const { service, dados } = configEmMemoria();
    dados.set('aparencia_fase2', JSON.stringify({ corPrimaria: '#123456' }));
    const antiga = await service.aparencia();
    expect(antiga.rodapeEndereco).toBe('');
    expect(antiga.rodapeHorario).toBe('');

    await service.salvarAparencia(admin, {
      rodapeEndereco: 'Pina, Recife/PE',
      rodapeHorario: 'Seg a sex, 9h às 18h',
    });
    const depois = await service.salvarAparencia(admin, { aviso: 'Promoção!' });
    expect(depois.rodapeEndereco).toBe('Pina, Recife/PE');
    expect(depois.rodapeHorario).toBe('Seg a sex, 9h às 18h');
    expect(depois.rodapeTextoEntrega).toBe(depois.rodape.textoEntrega);
  });

  it('só a administradora edita os textos do rodapé', async () => {
    const { service } = configEmMemoria();
    await expect(
      service.salvarAparencia(atendente, { rodapeEndereco: 'Qualquer lugar' }),
    ).rejects.toMatchObject({ codigo: 'SEM_PERMISSAO' });
  });
});

describe('balcões/pontos de retirada no rodapé', () => {
  it('leitura dos pontos ativos é pública; escrita continua protegida', () => {
    expect(ehRotaPublica('GET', '/api/pickup-points')).toBe(true);
    expect(ehRotaPublica('POST', '/api/pickup-points')).toBe(false);
    expect(ehRotaPublica('PATCH', '/api/pickup-points/1')).toBe(false);
    expect(ehRotaPublica('DELETE', '/api/pickup-points/1')).toBe(false);
  });
});
