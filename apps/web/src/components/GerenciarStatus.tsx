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
    <div className="space-y-3 rounded-3xl bg-white p-5 shadow">
      <h3 className="font-bold">Criar ou editar status</h3>
      <p className="text-sm text-neutral-600">
        Todo status criado aparece nas opções de alteração de status de cada pedido, nos filtros e
        no resumo.
      </p>
      <form onSubmit={criar} className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1">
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
            className="h-11 w-16 cursor-pointer rounded-xl border border-neutral-300 bg-white p-1"
            value={cor}
            onChange={(e) => setCor(e.target.value)}
          />
        </Campo>
        <Botao type="submit">+ Criar</Botao>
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
              className="text-sm font-semibold text-[#ff2e88]"
              onClick={async () => {
                const novoNome = prompt('Novo nome do status:', s.name);
                if (!novoNome) return;
                await statusesService.atualizar(s.id, { name: novoNome });
                recarregar();
              }}
            >
              Editar
            </button>
            {usuario.role === 'admin' && (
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
          <p className="text-sm text-neutral-500">Nenhum status personalizado ainda.</p>
        )}
      </div>
      {usuario.role !== 'admin' && (
        <p className="text-xs text-neutral-500">Somente o administrador exclui status.</p>
      )}
    </div>
  );
}
