import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../services/auth.service';
import { EmailService } from '../services/email.service';
import { WhatsappCodigoService } from '../services/whatsapp-codigo.service';
import type { UsersRepository, UsuarioRegistro } from '../repositories/users.repository';

/** Canais de código: e-mail (Brevo/Resend) e WhatsApp (WAHA). */
describe('WhatsappCodigoService (WAHA)', () => {
  it('sem configuração não finge envio', async () => {
    const servico = new WhatsappCodigoService();
    expect(servico.configurado).toBe(false);
    await expect(servico.enviarCodigoVerificacao('81999998888', 'Maria', '123456')).resolves.toEqual(
      { configurado: false, enviado: false },
    );
  });

  it('configurado chama /api/sendText com chatId @c.us e chave no header', async () => {
    const chamadas: { url: string; init: RequestInit }[] = [];
    const servico = new WhatsappCodigoService(
      { baseUrl: 'https://waha.exemplo.com/', apiKey: 'chave-de-teste', session: 'cardgraf' },
      async (url, init) => {
        chamadas.push({ url, init });
        return new Response('{}', { status: 201 });
      },
    );
    expect(servico.configurado).toBe(true);
    const resultado = await servico.enviarCodigoVerificacao('(81) 99999-8888', 'Maria Silva', '654321');
    expect(resultado).toEqual({ configurado: true, enviado: true });
    expect(chamadas[0].url).toBe('https://waha.exemplo.com/api/sendText');
    const corpo = JSON.parse(String(chamadas[0].init.body)) as Record<string, string>;
    expect(corpo.session).toBe('cardgraf');
    expect(corpo.chatId).toBe('5581999998888@c.us');
    expect(corpo.text).toContain('654321');
    expect((chamadas[0].init.headers as Record<string, string>)['X-Api-Key']).toBe('chave-de-teste');
  });

  it('falha do WAHA vira WHATSAPP_ENVIO_FALHOU sem vazar a chave', async () => {
    const servico = new WhatsappCodigoService(
      { baseUrl: 'https://waha.exemplo.com', apiKey: 'chave-de-teste' },
      async () => new Response('erro interno com segredo', { status: 500 }),
    );
    await expect(servico.enviarCodigoRecuperacao('81999998888', 'Maria', '123456')).rejects.toMatchObject({
      codigo: 'WHATSAPP_ENVIO_FALHOU',
    });
  });
});

describe('AuthService — escolha do canal de código', () => {
  function montar(whatsappConfigurado: boolean) {
    const lista: UsuarioRegistro[] = [];
    let proximoId = 1;
    const repo = {
      buscarPorId: vi.fn(async (id: number) => lista.find((u) => u.id === id)),
      buscarPorUsername: vi.fn(async (u: string) => lista.find((x) => x.username === u)),
      buscarPorEmail: vi.fn(async (e: string) => lista.find((x) => x.email === e)),
      existeAdmin: vi.fn(async () => false),
      listar: vi.fn(async () => lista),
      criar: vi.fn(async (dados: Record<string, unknown>) => {
        const registro = { id: proximoId++, ...dados } as unknown as UsuarioRegistro;
        lista.push(registro);
        return registro;
      }),
      atualizar: vi.fn(async (id: number, dados: Partial<UsuarioRegistro>) => {
        const registro = lista.find((u) => u.id === id);
        if (registro) Object.assign(registro, dados);
      }),
      excluir: vi.fn(async () => undefined),
      enderecosDosUsuarios: vi.fn(async () => []),
      enderecosDoUsuario: vi.fn(async () => []),
      substituirEnderecos: vi.fn(async () => []),
      registrarAuditoria: vi.fn(async () => undefined),
    } as unknown as UsersRepository;
    const textos: string[] = [];
    const whatsapp = whatsappConfigurado
      ? new WhatsappCodigoService(
          { baseUrl: 'https://waha.exemplo.com', apiKey: 'chave-de-teste' },
          async (_url, init) => {
            textos.push(JSON.parse(String(init.body)).text as string);
            return new Response('{}', { status: 201 });
          },
        )
      : new WhatsappCodigoService();
    const auth = new AuthService(
      repo,
      'segredo-so-de-teste-canais',
      async () => undefined,
      undefined,
      undefined,
      new EmailService(),
      whatsapp,
    );
    return { auth, lista, textos };
  }

  it('canaisCodigo mostra só o que está ativo', () => {
    expect(montar(false).auth.canaisCodigo()).toEqual({
      canaisCodigo: { email: false, whatsapp: false },
    });
    expect(montar(true).auth.canaisCodigo()).toEqual({
      canaisCodigo: { email: false, whatsapp: true },
    });
  });

  it('cadastro escolhendo WhatsApp recebe o código pelo WAHA e verifica', async () => {
    const { auth, textos } = montar(true);
    const resposta = await auth.registrarCliente({
      name: 'Maria Silva',
      username: 'maria',
      email: 'maria@exemplo.com',
      password: 'senha123',
      whatsapp: '(81) 99999-8888',
      birthDate: '1990-05-10',
      lgpdAccepted: true,
      canalCodigo: 'whatsapp',
    });
    expect(resposta.canalCodigo).toBe('whatsapp');
    expect(resposta.codigoEnviado).toBe(true);
    expect(resposta.emailSent).toBe(false);
    const codigo = textos[0].match(/\d{6}/)?.[0] ?? '';
    expect(codigo).toHaveLength(6);
    const sessao = await auth.verificarEmail({ email: 'maria@exemplo.com', code: codigo });
    expect(sessao.user.emailVerified).toBe(true);
  });

  it('sem nenhum canal ativo, cadastro fica pendente sem fingir envio', async () => {
    const { auth, textos } = montar(false);
    const resposta = await auth.registrarCliente({
      name: 'Joana',
      username: 'joana',
      email: 'joana@exemplo.com',
      password: 'senha123',
      whatsapp: '(81) 98888-7777',
      birthDate: '1992-03-15',
      lgpdAccepted: true,
      canalCodigo: 'whatsapp',
    });
    expect(resposta.codigoEnviado).toBe(false);
    expect(resposta.canaisCodigo).toEqual({ email: false, whatsapp: false });
    expect(textos).toEqual([]);
  });
});
