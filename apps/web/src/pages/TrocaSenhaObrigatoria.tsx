import { Botao } from '../components/ui';
import { FormularioTrocaSenha } from '../components/FormularioTrocaSenha';
import { SeloTrocaSenhaPendente } from '../components/ui';
import type { Usuario } from '../types';

/**
 * Tela única de quem entrou com senha temporária (Rodada 3B): antes
 * de qualquer tela do sistema, a pessoa troca a senha. Só há esta
 * troca e o botão de sair — nenhum menu, catálogo ou pedido aqui.
 */
export function TrocaSenhaObrigatoria({
  usuario,
  aoConcluir,
  aoSair,
}: {
  usuario: Usuario;
  aoConcluir: (usuario: Usuario, token: string) => void;
  aoSair: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-3 py-8 sm:px-4">
      <section
        className="cg-card min-w-0 space-y-4 rounded-3xl p-5 shadow sm:p-6"
        aria-label="Troca obrigatória de senha"
      >
        <div className="space-y-2">
          <SeloTrocaSenhaPendente />
          <h1 className="cg-titulo">Troque sua senha para continuar</h1>
          <p className="cg-descricao break-words">
            Olá, {usuario.name}
            {usuario.username ? ` (@${usuario.username})` : ''}. Você entrou com uma senha
            temporária. Por segurança, crie agora uma senha nova, só sua: o sistema só libera depois
            dessa troca.
          </p>
          <p className="cg-descricao">
            Digite a senha temporária que você recebeu, escolha uma senha nova diferente dela e
            confirme. Use “Mostrar” em cada campo se quiser conferir o que digitou.
          </p>
        </div>

        <FormularioTrocaSenha
          rotuloSenhaAtual="Senha temporária atual"
          rotuloBotao="Trocar senha e entrar"
          textoSucesso="Senha trocada! Bem-vindo(a) ao sistema."
          empilhado
          aoSucesso={aoConcluir}
        />

        <div className="border-t cg-borda pt-3">
          <Botao
            type="button"
            variante="claro"
            className="min-h-11 w-full sm:w-auto"
            onClick={aoSair}
          >
            Sair sem trocar agora
          </Botao>
          <p className="cg-descricao mt-2">
            Se sair, na próxima vez que entrar com a senha temporária esta troca será pedida de
            novo.
          </p>
        </div>
      </section>
    </main>
  );
}
