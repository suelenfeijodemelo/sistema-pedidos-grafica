import { useEffect, useState } from 'react';
import { Botao, classeInput } from './ui';
import { useToasts } from './Toasts';
import { ordersService } from '../services/cardgrafService';
import type { Pedido, ResponsaveisPedido as DadosResponsaveis, Usuario } from '../types';

const ROTULOS_ACAO: Record<string, string> = {
  criacao: 'Atribuído na criação',
  migracao: 'Migrado de quem lançou o pedido',
  atribuicao: 'Atribuído',
  assumiu: 'Assumiu',
  troca: 'Trocado',
  remocao: 'Removido',
};

function dataHora(iso: string): string {
  const data = new Date(iso);
  return Number.isNaN(data.getTime())
    ? iso
    : data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/**
 * Responsáveis por etapa (Rodada 7) — card interno, só da equipe.
 * Uma pessoa por etapa; qualquer funcionário pode assumir, atribuir,
 * trocar ou remover. Falta de responsável é aviso, nunca trava o
 * pedido. Histórico completo fica recolhido no fim do card.
 */
export function ResponsaveisPedido({
  pedido,
  usuario,
  recarregar,
}: {
  pedido: Pedido;
  usuario: Usuario;
  recarregar: () => void;
}) {
  const toasts = useToasts();
  const [dados, setDados] = useState<DadosResponsaveis | null>(null);
  const [salvando, setSalvando] = useState('');
  const [erroCarregar, setErroCarregar] = useState('');
  const cancelado = pedido.productionStatus === 'cancelado';

  useEffect(() => {
    let vivo = true;
    ordersService
      .listarResponsaveis(pedido.id)
      .then((r) => {
        if (vivo) {
          setDados(r.responsaveis);
          setErroCarregar('');
        }
      })
      .catch((erro) => {
        if (vivo) {
          setErroCarregar(
            erro instanceof Error ? erro.message : 'Não foi possível carregar os responsáveis.',
          );
        }
      });
    return () => {
      vivo = false;
    };
    // Recarrega quando o eixo muda p/ o destaque acompanhar a etapa.
  }, [pedido.id, pedido.productionStatus, pedido.paymentStatus]);

  async function salvar(etapa: string, responsibleUserId: number | null) {
    if (salvando) return;
    setSalvando(etapa);
    try {
      const resposta = await ordersService.atribuirResponsavel(
        pedido.id,
        etapa,
        responsibleUserId,
      );
      setDados(resposta.responsaveis);
      toasts.sucesso(
        responsibleUserId === null
          ? 'Responsável removido. A remoção ficou no histórico.'
          : responsibleUserId === usuario.id
            ? 'Você assumiu esta etapa.'
            : 'Responsável atualizado. A pessoa foi avisada no sininho.',
      );
      recarregar();
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível atualizar o responsável');
    } finally {
      setSalvando('');
    }
  }

  const assignments = dados?.assignments ?? pedido.stageAssignments ?? [];
  const employees = dados?.employees ?? [];
  const history = dados?.history ?? [];
  const faltando = assignments.filter((a) => a.needsResponsible);

  return (
    <section
      aria-label="Responsáveis por etapa"
      className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-black">Responsáveis</h3>
        <span className="cg-descricao">Só a equipe vê</span>
      </div>
      {cancelado ? (
        <p className="cg-descricao">
          Pedido cancelado: não tem responsável atual. O histórico abaixo continua guardado.
        </p>
      ) : faltando.length > 0 ? (
        <p
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-sm font-semibold text-amber-950"
        >
          Sem responsável válido em: {faltando.map((a) => a.label).join(' e ')}. O pedido não
          trava, mas alguém da equipe precisa assumir.
        </p>
      ) : (
        <p className="cg-descricao">
          Etapa atual e pagamento com responsável. Trocar não muda status, preço nem prazo.
        </p>
      )}
      {erroCarregar && (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {erroCarregar}
        </p>
      )}
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        {assignments.map((etapa) => {
          const invalido = !etapa.isValid && Boolean(etapa.responsibleName);
          const souEu = etapa.isValid && etapa.responsibleUserId === usuario.id;
          return (
            <div
              key={etapa.stage}
              className={`min-w-0 space-y-2 rounded-xl border p-2.5 ${
                etapa.isCurrentStage
                  ? 'border-amber-400 bg-amber-50'
                  : 'cg-borda'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-bold">{etapa.label}</p>
                {etapa.isCurrentStage && (
                  <span className="rounded-full bg-amber-200 px-2 py-0.5 text-xs font-black text-amber-950">
                    {etapa.stage === 'pagamento' ? 'Pagamento pendente' : 'Etapa atual'}
                  </span>
                )}
                {etapa.needsResponsible && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-black text-red-800">
                    Precisa de responsável
                  </span>
                )}
              </div>
              {invalido && (
                <p className="text-sm font-semibold text-red-800">
                  Era {etapa.responsibleName}
                  {etapa.responsibleRole ? ` (${etapa.responsibleRole})` : ''}, mas a conta não
                  está mais ativa na equipe. Escolha outra pessoa.
                </p>
              )}
              <label className="block text-sm font-semibold">
                <span className="sr-only">Responsável por {etapa.label}</span>
                <select
                  aria-label={`Responsável por ${etapa.label}`}
                  className={`${classeInput} min-h-11`}
                  value={etapa.isValid && etapa.responsibleUserId ? String(etapa.responsibleUserId) : ''}
                  disabled={cancelado || salvando !== ''}
                  onChange={(e) =>
                    void salvar(etapa.stage, e.target.value ? Number(e.target.value) : null)
                  }
                >
                  <option value="">Sem responsável</option>
                  {employees.map((funcionario) => (
                    <option key={funcionario.id} value={funcionario.id}>
                      {funcionario.name} — {funcionario.roleLabel}
                    </option>
                  ))}
                </select>
              </label>
              {!cancelado && !souEu && (
                <Botao
                  variante="claro"
                  className="min-h-11"
                  disabled={salvando !== ''}
                  onClick={() => void salvar(etapa.stage, usuario.id)}
                >
                  {salvando === etapa.stage ? 'Salvando...' : 'Assumir para mim'}
                </Botao>
              )}
              {souEu && <p className="text-sm font-bold text-green-800">Você é o responsável.</p>}
            </div>
          );
        })}
      </div>
      {history.length > 0 && (
        <details className="min-w-0">
          <summary className="flex min-h-11 cursor-pointer items-center font-bold">
            Histórico de responsáveis ({history.length})
          </summary>
          <ul className="space-y-2 pt-1 text-sm">
            {history.map((linha) => (
              <li key={linha.id} className="min-w-0 rounded-xl border cg-borda p-2.5">
                <p className="font-bold break-words">
                  {linha.label}: {ROTULOS_ACAO[linha.action] ?? linha.action}
                  {linha.isCurrent && !cancelado ? ' (atual)' : ''}
                </p>
                <p className="break-words">
                  {linha.previousName ? `De ${linha.previousName} para ` : ''}
                  {linha.responsibleName || 'sem responsável'}
                  {linha.responsibleRole ? ` (${linha.responsibleRole})` : ''} · por{' '}
                  {linha.assignedByName || 'sistema'} · {dataHora(linha.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
