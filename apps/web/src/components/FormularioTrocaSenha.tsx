import { useRef, useState } from 'react';
import { Botao, Campo } from './ui';
import { InputSenha } from './CampoSenha';
import { useToasts } from './Toasts';
import { salvarSessao } from '../services/apiClient';
import { authService } from '../services/cardgrafService';
import type { Usuario } from '../types';

/**
 * Troca da própria senha (senha atual + nova + confirmação), usada em
 * Meu perfil e na tela obrigatória da senha temporária (Rodada 3B) —
 * mesma validação nos dois lugares, sem duplicar regra:
 * - nova senha diferente da atual/temporária;
 * - confirmação igual à nova;
 * - sucesso salva a nova sessão devolvida pelo servidor.
 * A senha nunca vai para toast, URL ou armazenamento além da sessão.
 */
export function FormularioTrocaSenha({
  rotuloSenhaAtual = 'Senha atual',
  rotuloBotao = 'Alterar senha',
  textoSucesso = 'Senha alterada com sucesso!',
  empilhado = false,
  aoSucesso,
}: {
  rotuloSenhaAtual?: string;
  rotuloBotao?: string;
  textoSucesso?: string;
  /** Um campo por linha (tela obrigatória, cartão estreito). */
  empilhado?: boolean;
  aoSucesso: (usuario: Usuario, token: string) => void;
}) {
  const toasts = useToasts();
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [erro, setErro] = useState('');
  const [trocando, setTrocando] = useState(false);
  const enviandoRef = useRef(false);

  async function trocar(e: React.FormEvent) {
    e.preventDefault();
    if (enviandoRef.current) return;
    setErro('');
    if (!senhaAtual || !novaSenha || !confirmarSenha) {
      setErro('Preencha a senha atual, a nova senha e a confirmação.');
      return;
    }
    if (novaSenha === senhaAtual) {
      setErro(
        rotuloSenhaAtual.toLowerCase().includes('temporária')
          ? 'A nova senha precisa ser diferente da senha temporária.'
          : 'A nova senha precisa ser diferente da senha atual.',
      );
      return;
    }
    if (novaSenha !== confirmarSenha) {
      setErro('A nova senha e a confirmação não são iguais. Confira e tente de novo.');
      return;
    }
    enviandoRef.current = true;
    setTrocando(true);
    try {
      const resposta = await authService.alterarSenha({
        currentPassword: senhaAtual,
        newPassword: novaSenha,
      });
      salvarSessao(resposta.token, resposta.user);
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmarSenha('');
      toasts.sucesso(textoSucesso);
      aoSucesso(resposta.user, resposta.token);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível alterar a senha.');
      toasts.erro(err, 'Não foi possível alterar a senha');
    } finally {
      enviandoRef.current = false;
      setTrocando(false);
    }
  }

  return (
    <form onSubmit={trocar} className="space-y-3" aria-label="Trocar senha">
      <div className={empilhado ? 'grid gap-3' : 'grid gap-3 sm:grid-cols-3'}>
        <Campo rotulo={rotuloSenhaAtual}>
          <InputSenha
            value={senhaAtual}
            onChange={setSenhaAtual}
            required
            autoComplete="current-password"
            rotuloMostrarOcultar={rotuloSenhaAtual.toLowerCase()}
          />
        </Campo>
        <Campo rotulo="Nova senha">
          <InputSenha
            value={novaSenha}
            onChange={setNovaSenha}
            required
            autoComplete="new-password"
            rotuloMostrarOcultar="nova senha"
          />
        </Campo>
        <Campo rotulo="Confirmar nova senha">
          <InputSenha
            value={confirmarSenha}
            onChange={setConfirmarSenha}
            required
            autoComplete="new-password"
            rotuloMostrarOcultar="confirmação da nova senha"
          />
        </Campo>
      </div>
      {erro && (
        <p
          className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium break-words text-red-800"
          role="alert"
        >
          {erro}
        </p>
      )}
      <Botao type="submit" className="min-h-11 w-full sm:w-auto" disabled={trocando}>
        {trocando ? 'Trocando...' : rotuloBotao}
      </Botao>
    </form>
  );
}
