import { useEffect, useState } from 'react';
import { Botao, Campo, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { salvarSessao } from '../services/apiClient';
import { authService } from '../services/cardgrafService';
import type { Usuario } from '../types';
import { ModalLgpd } from '../components/Lgpd';
import { LINK_FALE_CONOSCO } from '../utils/format';
import logoCardGraf from '../assets/logo-cardgraf.svg';

/** Login, primeiro acesso (cria admin) e cadastro de cliente. */
export function TelaLogin({
  aoEntrar,
  aoVoltar,
  itensCarrinho = 0,
  logoUrl,
}: {
  aoEntrar: (u: Usuario) => void;
  /** Volta à vitrine (boas-vindas/catálogo) sem entrar. */
  aoVoltar?: () => void;
  /** Itens guardados do visitante: avisa que o carrinho não se perde. */
  itensCarrinho?: number;
  logoUrl?: string;
}) {
  const [modo, setModo] = useState<'login' | 'setup' | 'cliente'>('login');
  const [precisaAdmin, setPrecisaAdmin] = useState(false);
  const [nome, setNome] = useState('');
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [lgpdAceita, setLgpdAceita] = useState(false);
  const [mostrarLgpd, setMostrarLgpd] = useState(false);
  const toasts = useToasts();

  useEffect(() => {
    authService
      .statusSetup()
      .then((r) => {
        setPrecisaAdmin(r.needsAdmin);
        if (r.needsAdmin) setModo('setup');
      })
      .catch((erro) => toasts.erro(erro, 'Não foi possível verificar o primeiro acesso'));
  }, []);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    if (modo !== 'login' && !lgpdAceita) {
      setMostrarLgpd(true);
      setCarregando(false);
      return;
    }
    try {
      const dados = {
        name: nome,
        username: usuario,
        password: senha,
        whatsapp,
        lgpdAccepted: lgpdAceita,
      };
      const resposta =
        modo === 'setup'
          ? await authService.setup(dados)
          : modo === 'cliente'
            ? await authService.registrarCliente(dados)
            : await authService.login(dados);
      salvarSessao(resposta.token, resposta.user);
      aoEntrar(resposta.user);
    } catch (err) {
      toasts.erro(err);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-8 sm:max-w-lg lg:max-w-xl">
      {aoVoltar && (
        <button
          type="button"
          onClick={aoVoltar}
          className="mb-3 self-start font-bold cg-texto-primaria"
        >
          ← Voltar ao catálogo
        </button>
      )}
      <div className="rounded-3xl bg-[#111111] p-6 text-center text-white">
        <button
          type="button"
          onClick={aoVoltar}
          aria-label="CardGraf SG — voltar à página inicial"
          className="mx-auto mb-3 block rounded-3xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          <img
            src={logoUrl || logoCardGraf}
            alt="Logomarca CardGraf SG"
            className="h-24 w-24 rounded-3xl object-cover"
          />
        </button>
        <div className="text-3xl font-black">
          CARD <span className="cg-texto-primaria">GRAF</span>{' '}
          <span className="text-[#ffc400]">SG</span>
        </div>
        <p className="mt-1 text-sm opacity-80">Pedidos e orçamentos • Gráfica Online Recife</p>
      </div>

      <form
        onSubmit={enviar}
        className="cg-card mt-4 min-w-0 space-y-3 rounded-3xl p-5 shadow sm:p-6 lg:p-8"
      >
        {itensCarrinho > 0 && (
          <p className="cg-painel rounded-2xl px-4 py-3 text-sm font-semibold" role="status">
            Seu carrinho com {itensCarrinho}{' '}
            {itensCarrinho === 1 ? 'item está guardado' : 'itens estão guardados'}: ao entrar ou
            criar sua conta, você continua o pedido de onde parou.
          </p>
        )}
        <h1 className="cg-titulo">
          {modo === 'setup'
            ? 'Primeiro acesso: crie o perfil administrador'
            : modo === 'cliente'
              ? 'Criar minha conta de cliente'
              : 'Entrar no sistema'}
        </h1>
        {modo !== 'login' && (
          <Campo rotulo="Seu nome">
            <input
              className={classeInput}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              required
            />
          </Campo>
        )}
        <Campo rotulo="Usuário">
          <input
            className={classeInput}
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            required
            autoComplete="username"
          />
        </Campo>
        <Campo rotulo="Senha">
          <input
            type="password"
            className={classeInput}
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            required
            autoComplete="current-password"
          />
        </Campo>
        {modo === 'cliente' && (
          <Campo rotulo="WhatsApp">
            <input
              className={classeInput}
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="(81) 90000-0000"
            />
          </Campo>
        )}
        {modo !== 'login' && (
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={lgpdAceita}
              onChange={(e) => setLgpdAceita(e.target.checked)}
            />
            <span>
              Li e aceito os{' '}
              <button
                type="button"
                className="font-bold cg-texto-primaria underline"
                onClick={() => setMostrarLgpd(true)}
              >
                Termos de Uso e a Política de Privacidade (LGPD)
              </button>
              .
            </span>
          </label>
        )}
        {erro && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{erro}</p>
        )}
        <Botao type="submit" className="w-full" disabled={carregando}>
          {carregando ? 'Aguarde...' : modo === 'login' ? 'Entrar' : 'Criar conta e entrar'}
        </Botao>
        <div className="flex flex-wrap justify-between gap-2 pt-1 text-sm">
          {modo !== 'login' && !precisaAdmin && (
            <button
              type="button"
              className="font-semibold cg-texto-primaria"
              onClick={() => setModo('login')}
            >
              Já tenho conta
            </button>
          )}
          {modo === 'login' && (
            <button
              type="button"
              className="font-semibold cg-texto-primaria"
              onClick={() => setModo('cliente')}
            >
              Sou cliente, criar conta
            </button>
          )}
        </div>
      </form>
      <a
        href={LINK_FALE_CONOSCO}
        target="_blank"
        rel="noreferrer"
        className="mt-4 rounded-full bg-[#1faa55] px-4 py-2.5 text-center font-bold text-white"
      >
        Fale conosco no WhatsApp
      </a>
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
