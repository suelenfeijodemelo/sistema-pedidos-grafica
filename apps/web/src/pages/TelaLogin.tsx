import { useEffect, useState } from 'react';
import { Botao, Campo, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { ApiError, salvarSessao } from '../services/apiClient';
import { authService, type CanalCodigo } from '../services/cardgrafService';
import type { Usuario } from '../types';
import { maiorDeIdade, mascaraWhatsappBr, whatsappBrValido } from '../utils/format';
import { ModalLgpd } from '../components/Lgpd';
import { InputSenha } from '../components/CampoSenha';
import { useIdentidade } from '../contexts/IdentidadeContext';
import { ICONE_INSTALACAO_URL } from '../utils/identidade-atual';
import { cidadeUfIdentidade, type ModoCatalogoInstalacao } from '@cardgraf/regras/identidade';

type Modo = 'login' | 'setup' | 'cliente' | 'verificar' | 'esqueci' | 'redefinir';

const emailValido = (valor: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valor.trim());

/**
 * Login (usuário ou e-mail), primeiro acesso (admin), cadastro de
 * cliente com verificação de e-mail por código de 6 dígitos (vale
 * 30 minutos, reenvio com espera de 60s) e "esqueci minha senha".
 * Se o envio de e-mail ainda não estiver ativado, a tela diz com
 * todas as letras que o código NÃO vai chegar agora (não adianta
 * esperar/reenviar; reenvio fica desabilitado) e aponta o caminho:
 * administradora confirma manualmente em Perfis / fale conosco.
 */
export function TelaLogin({
  aoEntrar,
  aoVoltar,
  itensCarrinho = 0,
  logoUrl,
}: {
  aoEntrar: (u: Usuario) => void;
  aoVoltar?: () => void;
  itensCarrinho?: number;
  logoUrl?: string;
}) {
  const [modo, setModo] = useState<Modo>('login');
  const [precisaAdmin, setPrecisaAdmin] = useState(false);
  const { identidade, atualizarIdentidade } = useIdentidade();
  const cidadeUf = cidadeUfIdentidade(identidade);
  const [setupToken, setSetupToken] = useState('');
  const [catalogoSetup, setCatalogoSetup] = useState<ModoCatalogoInstalacao>('vazio');
  const [nomeGrafica, setNomeGrafica] = useState('');
  const [nomeCurtoGrafica, setNomeCurtoGrafica] = useState('');
  const [whatsappGrafica, setWhatsappGrafica] = useState('');
  const [instagramGrafica, setInstagramGrafica] = useState('');
  const [cidadeGrafica, setCidadeGrafica] = useState('');
  const [ufGrafica, setUfGrafica] = useState('');
  const [fusoGrafica, setFusoGrafica] = useState('America/Sao_Paulo');
  const [prefixoGrafica, setPrefixoGrafica] = useState('PED');
  const [nome, setNome] = useState('');
  const [usuario, setUsuario] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [codigo, setCodigo] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [nascimento, setNascimento] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [lgpdAceita, setLgpdAceita] = useState(false);
  const [mostrarLgpd, setMostrarLgpd] = useState(false);
  const [aviso, setAviso] = useState('');
  // null = ainda não sabemos; false = provedor de e-mail não configurado.
  const [envioConfigurado, setEnvioConfigurado] = useState<boolean | null>(null);
  // Canais de código ativos no servidor (e-mail e/ou WhatsApp via WAHA).
  const [canais, setCanais] = useState<{ email: boolean; whatsapp: boolean } | null>(null);
  const [canalCodigo, setCanalCodigo] = useState<CanalCodigo>('email');
  const rotuloCanal = canalCodigo === 'whatsapp' ? 'WhatsApp' : 'e-mail';
  const [cooldown, setCooldown] = useState(0);
  const toasts = useToasts();

  useEffect(() => {
    authService
      .canaisCodigo()
      .then((r) => {
        setCanais(r.canaisCodigo);
        // Sem e-mail ativo mas com WhatsApp: já começa no WhatsApp.
        if (!r.canaisCodigo.email && r.canaisCodigo.whatsapp) setCanalCodigo('whatsapp');
      })
      .catch(() => undefined);
    authService
      .statusSetup()
      .then((r) => {
        setPrecisaAdmin(r.needsAdmin);
        if (r.needsAdmin) setModo('setup');
      })
      .catch((erro) => toasts.erro(erro, 'Não foi possível verificar o primeiro acesso'));
  }, []);

  // Contagem visual p/ poder reenviar o código (60s).
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  function entrarComSessao(token: string, user: Usuario) {
    salvarSessao(token, user);
    aoEntrar(user);
  }

  function irParaVerificacao(
    emailConta: string,
    configurado: boolean | null,
    enviado: boolean,
    canal: CanalCodigo = canalCodigo,
  ) {
    setEmail(emailConta);
    setCanalCodigo(canal);
    setEnvioConfigurado(configurado);
    setCodigo('');
    setCooldown(configurado && enviado ? 60 : 0);
    const destino = canal === 'whatsapp' ? 'para o seu WhatsApp cadastrado' : `para ${emailConta}`;
    setAviso(
      configurado
        ? enviado
          ? `Enviamos um código de 6 dígitos ${destino}. Digite o código abaixo para confirmar sua conta e entrar. O código vale por 30 minutos.`
          : `Digite o código de 6 dígitos enviado ${destino} (vale por 30 minutos) ou peça um novo código abaixo.`
        : '',
    );
    setModo('verificar');
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setCarregando(true);
    try {
      if (modo === 'login') {
        setAviso('');
        try {
          const resposta = await authService.login({ username: usuario.trim(), password: senha });
          entrarComSessao(resposta.token, resposta.user);
        } catch (err) {
          if (err instanceof ApiError && err.codigo === 'EMAIL_NAO_VERIFICADO') {
            // Conta existe mas o e-mail não foi confirmado: abre a
            // tela de verificação/reenvio (e-mail editável se a pessoa
            // entrou com o usuário em vez do e-mail).
            irParaVerificacao(emailValido(usuario) ? usuario.trim() : email, null, false);
            setAviso(
              'Seu e-mail ainda não foi verificado. Digite o código de 6 dígitos do seu e-mail (vale por 30 minutos) ou peça um novo código abaixo.',
            );
            return;
          }
          throw err;
        }
        return;
      }

      if (modo === 'verificar') {
        if (!emailValido(email)) {
          toasts.erro(new Error('Informe o e-mail da conta para verificar.'), 'E-mail inválido');
          return;
        }
        if (!/^\d{6}$/.test(codigo.trim())) {
          toasts.erro(new Error('Digite o código de 6 dígitos.'), 'Código incompleto');
          return;
        }
        const resposta = await authService.verificarEmail({
          email: email.trim(),
          code: codigo.trim(),
        });
        toasts.sucesso(`E-mail verificado! Bem-vindo(a) à ${identidade.shortName}.`);
        entrarComSessao(resposta.token, resposta.user);
        return;
      }

      if (modo === 'esqueci') {
        if (!emailValido(email)) {
          toasts.erro(new Error('Informe um e-mail válido.'), 'E-mail inválido');
          return;
        }
        const resposta = await authService.esqueciSenha(email.trim(), canalCodigo);
        setCanais(resposta.canaisCodigo);
        setCanalCodigo(resposta.canalCodigo);
        setEnvioConfigurado(resposta.canaisCodigo[resposta.canalCodigo]);
        setCodigo('');
        setNovaSenha('');
        setConfirmarSenha('');
        setCooldown(resposta.canaisCodigo[resposta.canalCodigo] ? 60 : 0);
        // Mensagem genérica: não revela se o e-mail tem cadastro.
        setAviso(
          resposta.canaisCodigo[resposta.canalCodigo]
            ? `Se este e-mail estiver cadastrado, enviamos um código de 6 dígitos pelo ${resposta.canalCodigo === 'whatsapp' ? 'WhatsApp cadastrado' : 'e-mail'} (vale por 30 minutos). Digite o código e a nova senha abaixo.`
            : '',
        );
        setModo('redefinir');
        return;
      }

      if (modo === 'redefinir') {
        if (!/^\d{6}$/.test(codigo.trim())) {
          toasts.erro(new Error('Digite o código de 6 dígitos.'), 'Código incompleto');
          return;
        }
        if (novaSenha !== confirmarSenha) {
          toasts.erro(
            new Error('A nova senha e a confirmação não são iguais.'),
            'Senhas diferentes',
          );
          return;
        }
        await authService.redefinirSenha({
          email: email.trim(),
          code: codigo.trim(),
          password: novaSenha,
        });
        setSenha('');
        setNovaSenha('');
        setConfirmarSenha('');
        setCodigo('');
        setModo('login');
        setAviso('Senha alterada com sucesso! Agora entre com sua nova senha.');
        return;
      }

      // setup / cadastro de cliente (cliente não escolhe usuário:
      // ele é gerado do e-mail e a entrada é com e-mail e senha)
      if (modo === 'setup' && /\s/.test(usuario.trim())) {
        toasts.erro(
          new Error(
            'O usuário não pode ter espaços. Use letras, números, ponto ou underline, sem espaços (ex.: maria.silva).',
          ),
          'Usuário com espaço',
        );
        return;
      }
      if (!lgpdAceita) {
        setMostrarLgpd(true);
        return;
      }
      if (!emailValido(email)) {
        toasts.erro(
          new Error(
            'Informe um e-mail válido: ele será usado para verificar sua conta e recuperar a senha.',
          ),
          'E-mail inválido',
        );
        return;
      }
      if (modo === 'setup') {
        if (!setupToken.trim()) {
          toasts.erro(new Error('Informe o token temporário de instalação.'), 'Token obrigatório');
          return;
        }
        if (!nomeGrafica.trim()) {
          toasts.erro(new Error('Informe o nome da gráfica.'), 'Nome da gráfica obrigatório');
          return;
        }
        const resposta = await authService.setup({
          name: nome,
          username: usuario.trim(),
          email: email.trim(),
          password: senha,
          lgpdAccepted: lgpdAceita,
          setupToken: setupToken.trim(),
          catalogMode: catalogoSetup,
          identity: {
            businessName: nomeGrafica.trim(),
            shortName: nomeCurtoGrafica.trim() || nomeGrafica.trim(),
            whatsapp: whatsappGrafica.trim(),
            instagram: instagramGrafica.trim(),
            city: cidadeGrafica.trim(),
            state: ufGrafica.trim().toUpperCase(),
            timezone: fusoGrafica,
            orderPrefix: prefixoGrafica.trim().toUpperCase() || 'PED',
            senderName: nomeCurtoGrafica.trim() || nomeGrafica.trim(),
          },
        });
        if (resposta.installation) atualizarIdentidade(resposta.installation);
        if (resposta.needsEmailVerification) {
          irParaVerificacao(resposta.email, resposta.emailDeliveryConfigured, resposta.emailSent);
        } else {
          entrarComSessao(resposta.token, resposta.user);
        }
      } else {
        if (!whatsappBrValido(whatsapp)) {
          toasts.erro(
            new Error('Informe um WhatsApp válido com DDD, ex.: (81) 99999-9999.'),
            'WhatsApp inválido',
          );
          return;
        }
        if (!nascimento) {
          toasts.erro(
            new Error('Informe a data de nascimento: ela é obrigatória no cadastro.'),
            'Data de nascimento obrigatória',
          );
          return;
        }
        if (maiorDeIdade(nascimento) === false) {
          toasts.erro(
            new Error(
              `É preciso ter 18 anos ou mais para criar conta na ${identidade.shortName}. Confira a data de nascimento informada.`,
            ),
            'Menor de 18 anos',
          );
          return;
        }
        if (maiorDeIdade(nascimento) === null) {
          toasts.erro(new Error('Informe uma data de nascimento válida.'), 'Data inválida');
          return;
        }
        const resposta = await authService.registrarCliente({
          name: nome,
          email: email.trim(),
          password: senha,
          whatsapp,
          birthDate: nascimento,
          lgpdAccepted: lgpdAceita,
          canalCodigo,
        });
        if (resposta.canaisCodigo) setCanais(resposta.canaisCodigo);
        irParaVerificacao(
          resposta.email,
          resposta.canaisCodigo
            ? resposta.canaisCodigo[resposta.canalCodigo ?? 'email']
            : resposta.emailDeliveryConfigured,
          resposta.codigoEnviado ?? resposta.emailSent,
          resposta.canalCodigo ?? 'email',
        );
      }
    } catch (err) {
      toasts.erro(err);
    } finally {
      setCarregando(false);
    }
  }

  async function reenviarCodigo() {
    // Sem envio ativado, reenviar não adianta: botão já vem desabilitado.
    if (cooldown > 0 || carregando || envioConfigurado === false) return;
    if (!emailValido(email)) {
      toasts.erro(
        new Error('Informe o e-mail da conta para reenviar o código.'),
        'E-mail inválido',
      );
      return;
    }
    setCarregando(true);
    try {
      const resposta =
        modo === 'redefinir'
          ? await authService.esqueciSenha(email.trim(), canalCodigo)
          : await authService.reenviarVerificacao(email.trim(), canalCodigo);
      setCanais(resposta.canaisCodigo);
      setCanalCodigo(resposta.canalCodigo);
      setEnvioConfigurado(resposta.canaisCodigo[resposta.canalCodigo]);
      if (resposta.canaisCodigo[resposta.canalCodigo]) {
        setCooldown(60);
        const destino =
          resposta.canalCodigo === 'whatsapp'
            ? 'para o seu WhatsApp cadastrado'
            : `para ${email.trim()}`;
        setAviso(
          modo === 'redefinir'
            ? `Se este e-mail estiver cadastrado, enviamos um novo código de 6 dígitos ${destino} (vale por 30 minutos).`
            : `Enviamos um novo código de 6 dígitos ${destino} (vale por 30 minutos).`,
        );
      } else {
        setAviso('');
      }
    } catch (err) {
      toasts.erro(err);
    } finally {
      setCarregando(false);
    }
  }

  const titulo =
    modo === 'setup'
      ? 'Primeiro acesso: crie o perfil administrador'
      : modo === 'cliente'
        ? 'Criar minha conta de cliente'
        : modo === 'verificar'
          ? 'Verificar meu e-mail'
          : modo === 'esqueci'
            ? 'Esqueci minha senha'
            : modo === 'redefinir'
              ? 'Criar nova senha'
              : 'Entrar no sistema';

  const rotuloBotao = carregando
    ? 'Aguarde...'
    : modo === 'login'
      ? 'Entrar'
      : modo === 'verificar'
        ? 'Verificar e-mail e entrar'
        : modo === 'esqueci'
          ? `Enviar código por ${rotuloCanal}`
          : modo === 'redefinir'
            ? 'Salvar nova senha'
            : modo === 'setup'
              ? 'Criar perfil administrador'
              : 'Criar conta';

  const avisoSemEnvio =
    envioConfigurado === false && (modo === 'verificar' || modo === 'redefinir');

  return (
    <div className="mx-auto flex w-full max-w-md flex-col justify-center py-8 sm:max-w-lg lg:max-w-xl">
      {aoVoltar && (
        <button
          type="button"
          onClick={aoVoltar}
          className="mb-3 min-h-11 self-start font-bold cg-texto-primaria"
        >
          ← Voltar ao catálogo
        </button>
      )}
      <div className="rounded-3xl bg-[#111111] p-6 text-center text-white">
        <button
          type="button"
          onClick={aoVoltar}
          aria-label={`${identidade.shortName} — voltar à página inicial`}
          className="mx-auto mb-3 block rounded-3xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          <img
            src={logoUrl || ICONE_INSTALACAO_URL}
            alt={`Logomarca ${identidade.shortName}`}
            className="h-24 w-24 rounded-3xl object-cover"
          />
        </button>
        <div className="text-3xl font-black break-words">{identidade.shortName}</div>
        <p className="mt-1 text-sm opacity-80">
          Pedidos e orçamentos • Gráfica Online{cidadeUf ? ` ${cidadeUf}` : ''}
        </p>
      </div>

      <form
        onSubmit={enviar}
        className="cg-card mt-4 min-w-0 space-y-3 rounded-3xl p-5 shadow sm:p-6 lg:p-8"
      >
        {itensCarrinho > 0 && modo !== 'verificar' && (
          <p className="cg-painel rounded-2xl px-4 py-3 text-sm font-semibold" role="status">
            Seu carrinho com {itensCarrinho}{' '}
            {itensCarrinho === 1 ? 'item está guardado' : 'itens estão guardados'}: ao entrar ou
            criar sua conta, você continua o pedido de onde parou.
          </p>
        )}
        <h1 className="cg-titulo">{titulo}</h1>

        {aviso && (
          <p
            className="rounded-xl bg-green-50 px-3 py-2 text-sm font-medium break-words text-green-900"
            role="status"
          >
            {aviso}
          </p>
        )}
        {avisoSemEnvio && (
          <p
            className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium break-words text-amber-950"
            role="alert"
          >
            <strong>O código não vai chegar agora.</strong>{' '}
            {modo === 'verificar'
              ? 'Sua conta foi criada, mas o envio de código (e-mail/WhatsApp) ainda não foi ativado pela gráfica — nenhum código foi enviado e não adianta esperar nem pedir reenvio. Para liberar seu acesso, a administradora confirma sua conta manualmente em Perfis: fale conosco pelo botão de WhatsApp no rodapé abaixo.'
              : 'O envio de código (e-mail/WhatsApp) ainda não foi ativado pela gráfica, então não conseguimos enviar o código de recuperação — não adianta esperar nem pedir reenvio. Fale conosco pelo botão de WhatsApp no rodapé abaixo: a administradora ajuda você a entrar (em Perfis, ela confirma contas manualmente e pode redefinir sua senha).'}
          </p>
        )}

        {(modo === 'setup' || modo === 'cliente') && (
          <Campo rotulo="Seu nome">
            <input
              className={classeInput}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              required
              autoComplete="name"
            />
          </Campo>
        )}

        {(modo === 'login' || modo === 'setup') && (
          <div className="min-w-0">
            <Campo
              rotulo={
                modo === 'login' ? 'Usuário ou e-mail' : 'Usuário (para entrar, sem espaços)'
              }
            >
              <input
                className={classeInput}
                value={usuario}
                onChange={(e) => setUsuario(e.target.value)}
                required
                autoComplete="username"
                aria-describedby={modo === 'login' ? undefined : 'ajuda-usuario-cadastro'}
                placeholder={modo === 'login' ? undefined : 'ex.: maria.silva'}
              />
            </Campo>
            {modo !== 'login' && (
              <p id="ajuda-usuario-cadastro" className="cg-descricao mt-1">
                Sem espaços: use letras, números, ponto ou underline (ex.: maria.silva).
              </p>
            )}
          </div>
        )}

        {(modo === 'setup' ||
          modo === 'cliente' ||
          modo === 'verificar' ||
          modo === 'esqueci' ||
          modo === 'redefinir') && (
          <Campo
            rotulo={
              modo === 'verificar' || modo === 'redefinir'
                ? 'E-mail da conta'
                : 'E-mail (verificação e recuperação de senha)'
            }
          >
            <input
              type="email"
              className={classeInput}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              inputMode="email"
              placeholder="voce@exemplo.com"
            />
          </Campo>
        )}

        {(modo === 'login' || modo === 'setup' || modo === 'cliente') && (
          <Campo rotulo="Senha">
            <InputSenha
              value={senha}
              onChange={setSenha}
              required
              autoComplete={modo === 'login' ? 'current-password' : 'new-password'}
            />
          </Campo>
        )}

        {modo === 'cliente' && (
          <>
            <div className="min-w-0">
              <Campo rotulo="WhatsApp (obrigatório)">
                <input
                  className={classeInput}
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(mascaraWhatsappBr(e.target.value))}
                  placeholder="(81) 99999-9999" inputMode="tel"
                  autoComplete="tel"
                  required
                  aria-describedby="ajuda-whatsapp-cadastro"
                />
              </Campo>
              <p id="ajuda-whatsapp-cadastro" className="cg-descricao mt-1">
                É por ele que avisamos sobre o seu pedido: arte pronta, produção e entrega.
                Você entra com e-mail e senha; endereço e CPF/CNPJ só pedimos no pedido, se
                precisar.
              </p>
            </div>
            <div className="min-w-0">
              <Campo rotulo="Data de nascimento (obrigatória, só maiores de 18 anos)">
                <input
                  type="date"
                  className={classeInput}
                  value={nascimento}
                  required
                  max={new Date().toISOString().slice(0, 10)}
                  aria-describedby="ajuda-nascimento-cadastro"
                  onChange={(e) => setNascimento(e.target.value)}
                />
              </Campo>
              <p id="ajuda-nascimento-cadastro" className="cg-descricao mt-1">
                Obrigatória: a conta é só para maiores de 18 anos. A data trava depois do cadastro
                e só a administradora corrige.
              </p>
            </div>
          </>
        )}

        {(modo === 'verificar' || modo === 'redefinir') && (
          <Campo rotulo="Código de 6 dígitos">
            <input
              className={`${classeInput} text-center text-2xl font-black tracking-[0.4em]`}
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              aria-label="Código de verificação de 6 dígitos"
            />
          </Campo>
        )}

        {modo === 'redefinir' && (
          <>
            <Campo rotulo="Nova senha">
              <InputSenha
                value={novaSenha}
                onChange={setNovaSenha}
                required
                autoComplete="new-password"
              />
            </Campo>
            <Campo rotulo="Confirmar nova senha">
              <InputSenha
                value={confirmarSenha}
                onChange={setConfirmarSenha}
                required
                autoComplete="new-password"
              />
            </Campo>
          </>
        )}

        {(modo === 'cliente' || modo === 'esqueci' || modo === 'verificar' || modo === 'redefinir') &&
          canais &&
          (canais.email || canais.whatsapp) && (
            <Campo rotulo="Receber o código por">
              <select
                className={classeInput}
                value={canalCodigo}
                onChange={(e) => {
                  const canal = e.target.value as CanalCodigo;
                  setCanalCodigo(canal);
                  setEnvioConfigurado(canais[canal]);
                }}
              >
                <option value="email" disabled={!canais.email}>
                  E-mail{canais.email ? '' : ' (ainda não ativado)'}
                </option>
                <option value="whatsapp" disabled={!canais.whatsapp}>
                  WhatsApp{canais.whatsapp ? '' : ' (ainda não ativado)'}
                </option>
              </select>
            </Campo>
          )}


        {modo === 'setup' && (
          <fieldset className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3">
            <legend className="px-1 font-bold">Instalação da sua gráfica</legend>
            <p className="cg-descricao">
              Use o token temporário recebido na instalação. Ele vale uma vez e expira; não
              compartilhe esse token.
            </p>
            <Campo rotulo="Token temporário de instalação">
              <input
                className={classeInput}
                value={setupToken}
                onChange={(e) => setSetupToken(e.target.value)}
                required
                autoComplete="one-time-code"
              />
            </Campo>
            <Campo rotulo="Nome da gráfica">
              <input className={classeInput} value={nomeGrafica} onChange={(e) => setNomeGrafica(e.target.value)} required autoComplete="organization" />
            </Campo>
            <Campo rotulo="Nome curto">
              <input className={classeInput} value={nomeCurtoGrafica} onChange={(e) => setNomeCurtoGrafica(e.target.value)} placeholder="Como aparece no topo e nos e-mails" />
            </Campo>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="WhatsApp da gráfica (opcional)">
                <input className={classeInput} value={whatsappGrafica} onChange={(e) => setWhatsappGrafica(mascaraWhatsappBr(e.target.value))} placeholder="(81) 99999-9999" inputMode="tel" autoComplete="tel" />
              </Campo>
              <Campo rotulo="Instagram (opcional)">
                <input className={classeInput} value={instagramGrafica} onChange={(e) => setInstagramGrafica(e.target.value)} placeholder="@sua-grafica" />
              </Campo>
              <Campo rotulo="Cidade">
                <input className={classeInput} value={cidadeGrafica} onChange={(e) => setCidadeGrafica(e.target.value)} autoComplete="address-level2" />
              </Campo>
              <Campo rotulo="UF">
                <input className={classeInput} value={ufGrafica} onChange={(e) => setUfGrafica(e.target.value.toUpperCase().slice(0, 2))} maxLength={2} autoComplete="address-level1" />
              </Campo>
              <Campo rotulo="Fuso horário">
                <select className={classeInput} value={fusoGrafica} onChange={(e) => setFusoGrafica(e.target.value)}>
                  <option value="America/Sao_Paulo">America/Sao_Paulo</option>
                  <option value="America/Recife">America/Recife</option>
                  <option value="America/Fortaleza">America/Fortaleza</option>
                  <option value="America/Bahia">America/Bahia</option>
                  <option value="America/Belem">America/Belem</option>
                  <option value="America/Manaus">America/Manaus</option>
                  <option value="America/Cuiaba">America/Cuiaba</option>
                  <option value="America/Campo_Grande">America/Campo_Grande</option>
                  <option value="America/Porto_Velho">America/Porto_Velho</option>
                  <option value="America/Boa_Vista">America/Boa_Vista</option>
                  <option value="America/Rio_Branco">America/Rio_Branco</option>
                  <option value="America/Noronha">America/Noronha</option>
                </select>
              </Campo>
              <Campo rotulo="Prefixo dos pedidos novos">
                <input className={classeInput} value={prefixoGrafica} onChange={(e) => setPrefixoGrafica(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} maxLength={6} />
              </Campo>
            </div>
            <fieldset className="space-y-2">
              <legend className="font-bold">Catálogo inicial</legend>
              {([
                ['vazio', 'Começar vazio', 'Nenhum produto é criado. Você cadastra os seus.'],
                ['exemplo', 'Produtos de exemplo desativados', 'Exemplos nascem inativos e marcados; revise cada preço antes de ativar.'],
                ['importar', 'Importar depois', 'Nada é criado agora; depois do login, importe em Dados.'],
              ] as const).map(([valor, rotulo, ajuda]) => (
                <label key={valor} className="flex min-h-11 cursor-pointer items-start gap-2 rounded-xl border cg-borda p-3">
                  <input type="radio" name="catalogo-setup" className="mt-1 h-5 w-5 shrink-0" checked={catalogoSetup === valor} onChange={() => setCatalogoSetup(valor)} />
                  <span>
                    <strong className="block">{rotulo}</strong>
                    <span className="cg-descricao">{ajuda}</span>
                  </span>
                </label>
              ))}
              {catalogoSetup === 'exemplo' && (
                <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-950" role="alert">
                  Atenção: preço de exemplo nunca nasce ativo. Confira e ajuste antes de ativar
                  qualquer produto.
                </p>
              )}
            </fieldset>
          </fieldset>
        )}

        {(modo === 'setup' || modo === 'cliente') && (
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 shrink-0"
              checked={lgpdAceita}
              onChange={(e) => setLgpdAceita(e.target.checked)}
            />
            <span>
              Li e aceito os{' '}
              <button
                type="button"
                className="min-h-11 font-bold cg-texto-primaria underline"
                onClick={() => setMostrarLgpd(true)}
              >
                Termos de Uso e a Política de Privacidade (LGPD)
              </button>
              .
            </span>
          </label>
        )}

        <Botao type="submit" className="min-h-11 w-full" disabled={carregando}>
          {rotuloBotao}
        </Botao>

        {(modo === 'verificar' || modo === 'redefinir') && (
          <Botao
            type="button"
            variante="claro"
            className="min-h-11 w-full"
            disabled={carregando || cooldown > 0 || envioConfigurado === false}
            onClick={() => void reenviarCodigo()}
            aria-live="polite"
          >
            {envioConfigurado === false
              ? 'Reenvio indisponível: nenhum canal de código ativado'
              : cooldown > 0
                ? `Reenviar código em ${cooldown}s`
                : `Reenviar código por ${rotuloCanal}`}
          </Botao>
        )}

        <div className="flex flex-wrap justify-between gap-2 pt-1 text-sm">
          {modo === 'login' && (
            <>
              <button
                type="button"
                className="min-h-11 font-semibold cg-texto-primaria"
                onClick={() => {
                  setAviso('');
                  if (emailValido(usuario)) setEmail(usuario.trim());
                  setModo('esqueci');
                }}
              >
                Esqueci minha senha
              </button>
              <button
                type="button"
                className="min-h-11 font-semibold cg-texto-primaria"
                onClick={() => {
                  setAviso('');
                  setModo('cliente');
                }}
              >
                Sou cliente, criar conta
              </button>
            </>
          )}
          {modo !== 'login' &&
            (!precisaAdmin ||
              modo === 'verificar' ||
              modo === 'esqueci' ||
              modo === 'redefinir') && (
              <button
                type="button"
                className="min-h-11 font-semibold cg-texto-primaria"
                onClick={() => {
                  setAviso('');
                  setModo('login');
                }}
              >
                {modo === 'verificar' || modo === 'esqueci' || modo === 'redefinir'
                  ? '← Voltar para entrar'
                  : 'Já tenho conta'}
              </button>
            )}
          {modo === 'esqueci' && (
            <span className="cg-descricao self-center">
              Enviaremos um código para o seu e-mail (vale por 30 minutos).
            </span>
          )}
        </div>
      </form>

      {/* Sem botão de contato aqui: o único "Fale por WhatsApp" da tela
          fica no rodapé (App renderiza o Rodape abaixo do login). */}
      {mostrarLgpd && (
        <ModalLgpd
          aoAceitar={() => {
            setLgpdAceita(true);
            setMostrarLgpd(false);
          }}
        />
      )}
    </div>
  );
}
