import { useRef, useState } from 'react';
import { Botao, Campo, ModalFormulario, SeloTrocaSenhaPendente, classeInput } from './ui';
import { InputSenha } from './CampoSenha';
import { useToasts } from './Toasts';
import { usersService, type ResultadoRedefinirSenha } from '../services/cardgrafService';
import type { MetodoIdentidadeRedefinicao, Perfil } from '../types';

export const ROTULOS_METODO_IDENTIDADE: Record<MetodoIdentidadeRedefinicao, string> = {
  presencial: 'Presencial (a pessoa estava na loja)',
  whatsapp_cadastrado: 'WhatsApp cadastrado da pessoa',
  email_verificado: 'E-mail verificado da pessoa',
  documento: 'Documento conferido',
  outro: 'Outro meio conferido',
};

const ROTULOS_PAPEL: Record<string, string> = {
  admin: 'Administradora',
  atendente: 'Atendente',
  designer: 'Designer gráfico',
  cliente: 'Cliente',
};

/** Texto honesto de cada aviso: nunca promete envio que não houve. */
function textoAviso(canal: string, status: string): string {
  const rotuloCanal =
    canal === 'internal' ? 'Aviso interno' : canal === 'email' ? 'E-mail' : 'WhatsApp cadastrado';
  const detalhe: Record<string, string> = {
    enviado: 'enviado',
    registrado: 'registrado no sistema',
    nao_configurado: 'não enviado — canal ainda não configurado',
    sem_email_verificado: 'não enviado — a pessoa não tem e-mail verificado',
    sem_whatsapp: 'não enviado — a pessoa não tem WhatsApp cadastrado',
    falhou: 'tentou enviar e falhou',
  };
  return `${rotuloCanal}: ${detalhe[status] ?? status.replaceAll('_', ' ')}.`;
}

/**
 * Redefinir a senha de outra pessoa (Rodada 3B, só administradora com
 * pessoas.redefinir_senha): identidade conferida + motivo + senha
 * temporária definida pela administradora. A temporária nunca vai
 * para toast, URL ou armazenamento; ao concluir, os campos de senha
 * são limpos e o resultado mostra o aviso de cada canal como veio.
 */
export function RedefinirSenhaModal({
  pessoa,
  aoFechar,
  aoConcluir,
}: {
  pessoa: Perfil;
  aoFechar: () => void;
  aoConcluir: (resultado: ResultadoRedefinirSenha) => void;
}) {
  const toasts = useToasts();
  const [metodo, setMetodo] = useState<'' | MetodoIdentidadeRedefinicao>('');
  const [identidadeConfirmada, setIdentidadeConfirmada] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [temporaria, setTemporaria] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoRedefinirSenha | null>(null);
  const enviandoRef = useRef(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enviandoRef.current || resultado) return;
    setErro('');
    if (!metodo) {
      setErro('Escolha como você conferiu a identidade da pessoa.');
      return;
    }
    if (!identidadeConfirmada) {
      setErro('Confirme que você conferiu a identidade antes de redefinir a senha.');
      return;
    }
    if (!motivo.trim()) {
      setErro('Informe o motivo da redefinição (fica no histórico).');
      return;
    }
    if (!temporaria || !confirmacao) {
      setErro('Defina a senha temporária e confirme a mesma senha.');
      return;
    }
    if (temporaria !== confirmacao) {
      setErro('A senha temporária e a confirmação não são iguais.');
      return;
    }
    enviandoRef.current = true;
    setEnviando(true);
    try {
      const resposta = await usersService.resetPassword(pessoa.id, {
        identityConfirmed: true,
        identityMethod: metodo,
        reason: motivo.trim(),
        temporaryPassword: temporaria,
      });
      // Senha temporária sai da tela na hora; o resultado não a mostra.
      setTemporaria('');
      setConfirmacao('');
      setResultado(resposta);
      aoConcluir(resposta);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível redefinir a senha.');
      toasts.erro(err, 'Não foi possível redefinir a senha');
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  }

  return (
    <ModalFormulario
      titulo={`Redefinir senha de ${pessoa.name}`}
      descricao="A senha nova é temporária: a pessoa troca no próximo acesso, antes de usar o sistema."
      tamanho="lg"
      processando={enviando}
      aoFechar={aoFechar}
    >
      <div className="mb-4 space-y-1.5 rounded-2xl border cg-borda p-3 text-sm">
        <p className="font-bold break-words">{pessoa.name}</p>
        <p className="cg-descricao break-words">
          Usuário: @{pessoa.username} • Papel: {ROTULOS_PAPEL[pessoa.role] ?? pessoa.role}
          {pessoa.accessProfileName ? ` • acesso: ${pessoa.accessProfileName}` : ''}
        </p>
        <p className="cg-descricao break-words">
          E-mail:{' '}
          {pessoa.email
            ? `${pessoa.email} (${pessoa.emailVerified ? 'verificado ✓' : 'não verificado'})`
            : 'não cadastrado'}
        </p>
        {pessoa.mustChangePassword && (
          <p>
            <SeloTrocaSenhaPendente />{' '}
            <span className="cg-descricao">
              Já existe uma troca pendente; redefinir troca a temporária de novo.
            </span>
          </p>
        )}
      </div>

      {resultado ? (
        <div className="space-y-3" role="status">
          <p className="rounded-xl bg-green-50 px-3 py-2 font-semibold break-words text-green-900">
            Senha de {resultado.user.name} redefinida. As sessões antigas foram revogadas e a troca
            da senha temporária será obrigatória no próximo acesso.
          </p>
          <div>
            <p className="font-bold">Avisos sobre a redefinição</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
              <li>{textoAviso('internal', resultado.notices.internal)}</li>
              <li>{textoAviso('email', resultado.notices.email)}</li>
              <li>{textoAviso('whatsapp', resultado.notices.whatsapp)}</li>
            </ul>
            <p className="cg-descricao mt-2">
              Os avisos não levam a senha temporária. Informe a senha temporária diretamente à
              pessoa, pelo meio em que você conferiu a identidade.
            </p>
          </div>
          <Botao type="button" className="min-h-11 w-full sm:w-auto" onClick={aoFechar}>
            Fechar
          </Botao>
        </div>
      ) : (
        <form onSubmit={enviar} className="space-y-3" aria-label="Redefinir senha">
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo="Como a identidade foi conferida">
              <select
                className={classeInput}
                value={metodo}
                required
                data-autofocus
                onChange={(e) => setMetodo(e.target.value as '' | MetodoIdentidadeRedefinicao)}
              >
                <option value="">Escolha o meio de conferência</option>
                {Object.entries(ROTULOS_METODO_IDENTIDADE).map(([valor, rotulo]) => (
                  <option key={valor} value={valor}>
                    {rotulo}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo rotulo="Motivo da redefinição">
              <input
                className={classeInput}
                value={motivo}
                required
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ex.: esqueceu a senha e pediu na loja"
                autoComplete="off"
              />
            </Campo>
            <Campo rotulo="Senha temporária">
              <InputSenha
                value={temporaria}
                onChange={setTemporaria}
                required
                autoComplete="new-password"
                rotuloMostrarOcultar="senha temporária"
              />
            </Campo>
            <Campo rotulo="Confirmar senha temporária">
              <InputSenha
                value={confirmacao}
                onChange={setConfirmacao}
                required
                autoComplete="new-password"
                rotuloMostrarOcultar="confirmação da senha temporária"
              />
            </Campo>
          </div>

          <label className="flex min-h-11 items-start gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0"
              checked={identidadeConfirmada}
              onChange={(e) => setIdentidadeConfirmada(e.target.checked)}
            />
            <span>
              Conferi a identidade de {pessoa.name} pelo meio escolhido acima e sou a administradora
              responsável por esta redefinição.
            </span>
          </label>

          <p
            className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium break-words text-amber-950"
            role="note"
          >
            Atenção: ao redefinir, as sessões atuais de {pessoa.name} são revogadas (a pessoa sai de
            onde estiver logada) e, no próximo acesso com a senha temporária, a troca por uma senha
            nova é obrigatória antes de usar o sistema. Fica registrado no histórico quem redefiniu,
            o método de identidade e o motivo — sem a senha.
          </p>

          {erro && (
            <p
              className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium break-words text-red-800"
              role="alert"
            >
              {erro}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Botao
              type="button"
              variante="claro"
              className="min-h-11"
              disabled={enviando}
              onClick={aoFechar}
            >
              Cancelar
            </Botao>
            <Botao type="submit" className="min-h-11" disabled={enviando}>
              {enviando ? 'Redefinindo...' : 'Redefinir senha'}
            </Botao>
          </div>
        </form>
      )}
    </ModalFormulario>
  );
}
