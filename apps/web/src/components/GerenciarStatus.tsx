import { temPermissao } from '../utils/permissoes';
import { useState } from 'react';
import { statusesService } from '../services/cardgrafService';
import type { StatusPersonalizado, Usuario } from '../types';
import { Botao, Campo, classeInput } from './ui';
import { useToasts } from './Toasts';

/** Criar/editar status personalizados (excluir: somente admin). */
export function GerenciarStatus({
  usuario,
  personalizados,
  recarregar,
}: {
  usuario: Usuario;
  personalizados: StatusPersonalizado[];
  recarregar: () => void;
}) {
  const [nome, setNome] = useState('');
  const [cor, setCor] = useState('#7c3aed');
  const [erro, setErro] = useState('');
  const toasts = useToasts();

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    try {
      await statusesService.criar({ name: nome, color: cor });
      setNome('');
      recarregar();
    } catch (err) {
      toasts.erro(err, 'Erro ao criar status');
    }
  }

  return (
    <div className="cg-card min-w-0 space-y-3 rounded-3xl p-4 shadow sm:p-5">
      <h3 className="cg-titulo">Criar ou editar status</h3>
      <p className="cg-descricao">
        Todo status criado aparece nas opções de alteração de status de cada pedido, nos filtros e
        no resumo.
      </p>
      <form onSubmit={criar} className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-48">
          <Campo rotulo="Novo status">
            <input
              className={classeInput}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Orçamento aprovado"
              required
            />
          </Campo>
        </div>
        <Campo rotulo="Cor">
          <input
            type="color"
            className="h-11 w-16 cursor-pointer rounded-xl cg-card border cg-borda p-1"
            value={cor}
            onChange={(e) => setCor(e.target.value)}
          />
        </Campo>
        <Botao type="submit" disabled={!temPermissao(usuario, 'status.criar_editar')}>+ Criar</Botao>
      </form>
      {erro && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{erro}</p>
      )}
      <div className="space-y-2">
        {personalizados.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-2">
            <span
              className="rounded-full px-3 py-1 text-sm font-bold text-white"
              style={{ background: s.color }}
            >
              {s.name}
            </span>
            <button
              className="text-sm font-semibold cg-texto-primaria"
              onClick={async () => {
                const novoNome = prompt('Novo nome do status:', s.name);
                if (!novoNome) return;
                await statusesService.atualizar(s.id, { name: novoNome });
                recarregar();
              }}
            >
              Editar
            </button>
            {temPermissao(usuario, 'status.excluir') && (
              <button
                className="text-sm font-semibold text-red-600"
                onClick={async () => {
                  if (
                    !confirm(
                      `Excluir o status "${s.name}"? Os pedidos nele voltam para "Orçamento enviado".`,
                    )
                  )
                    return;
                  await statusesService.excluir(s.id);
                  recarregar();
                }}
              >
                Excluir
              </button>
            )}
          </div>
        ))}
        {personalizados.length === 0 && (
          <p className="cg-descricao">Nenhum status personalizado ainda.</p>
        )}
      </div>
      {!temPermissao(usuario, 'status.excluir') && (
        <p className="cg-descricao">Você não tem permissão para excluir status.</p>
      )}
    </div>
  );
}
