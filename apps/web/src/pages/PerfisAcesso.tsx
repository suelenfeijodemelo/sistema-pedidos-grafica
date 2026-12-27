import { useCallback, useEffect, useMemo, useState } from 'react';
import { PERMISSOES, ehPermissaoSensivel, type PermissaoChave } from '@cardgraf/regras/permissoes';
import { Botao, Campo, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { accessProfilesService, usersService } from '../services/cardgrafService';
import type { AuditoriaPermissao, Perfil, PerfilAcesso, Usuario } from '../types';
import { dataHoraBR } from '../utils/format';
import { ROTULOS_METODO_IDENTIDADE } from '../components/RedefinirSenhaModal';
import { temPermissao } from '../utils/permissoes';

interface Props {
  usuario?: Usuario | null;
  usuarios: Perfil[];
  aoRecarregarUsuarios: () => Promise<void> | void;
}

/** Rótulos dos eventos de senha no histórico (Rodada 3B), sem senha. */
const ROTULOS_EVENTO_SENHA: Record<string, string> = {
  senha_redefinida: 'redefiniu a senha',
  redefinir_senha: 'redefiniu a senha',
  senha_temporaria_definida: 'definiu uma senha temporária',
  senha_temporaria_criada: 'criou a conta com senha temporária',
  conta_criada_senha_temporaria: 'criou a conta com senha temporária',
  senha_alterada: 'alterou a própria senha',
  troca_senha_obrigatoria_concluida: 'trocou a senha temporária',
  senha_temporaria_trocada: 'trocou a senha temporária',
};

function ehEventoSenha(item: AuditoriaPermissao): boolean {
  return (
    item.action.toLowerCase().includes('senha') ||
    Boolean(item.identityMethod) ||
    Boolean(item.reason)
  );
}

/** Método/motivo podem vir no item ou dentro de antes/depois. */
function campoAuditoria(item: AuditoriaPermissao, campo: 'identityMethod' | 'reason'): string {
  const direto = item[campo];
  if (typeof direto === 'string' && direto.trim()) return direto;
  for (const retrato of [item.after, item.before]) {
    if (retrato && typeof retrato === 'object') {
      const valor = (retrato as Record<string, unknown>)[campo];
      if (typeof valor === 'string' && valor.trim()) return valor;
    }
  }
  return '';
}

function rotuloMetodoIdentidade(metodo: string): string {
  return (
    ROTULOS_METODO_IDENTIDADE[metodo as keyof typeof ROTULOS_METODO_IDENTIDADE] ??
    metodo.replaceAll('_', ' ')
  );
}

/** Perfis personalizados da equipe (Fase 3, Rodada 3A). */
export function PerfisAcesso({ usuario, usuarios, aoRecarregarUsuarios }: Props) {
  const toasts = useToasts();
  const [perfis, setPerfis] = useState<PerfilAcesso[]>([]);
  const [historico, setHistorico] = useState<AuditoriaPermissao[]>([]);
  const [nomeNovo, setNomeNovo] = useState('');
  const [descricaoNova, setDescricaoNova] = useState('');
  const [clonarDe, setClonarDe] = useState('');
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [ativo, setAtivo] = useState(true);
  const [permissoes, setPermissoes] = useState<Set<PermissaoChave>>(new Set());
  const [pessoas, setPessoas] = useState<Set<number>>(new Set());
  const [salvando, setSalvando] = useState(false);
  const podeGerenciar = temPermissao(usuario, 'pessoas.gerenciar_permissoes');

  const recarregar = useCallback(async () => {
    const [respostaPerfis, respostaHistorico] = await Promise.all([
      accessProfilesService.listar(),
      accessProfilesService.historico(),
    ]);
    setPerfis(respostaPerfis.profiles);
    setHistorico(respostaHistorico.audit);
  }, []);

  useEffect(() => {
    recarregar().catch((erro) =>
      toasts.erro(erro, 'Não foi possível carregar os perfis de acesso'),
    );
  }, [recarregar, toasts]);

  const areas = useMemo(() => {
    const mapa = new Map<string, (typeof PERMISSOES)[number][]>();
    for (const permissao of PERMISSOES) {
      mapa.set(permissao.area, [...(mapa.get(permissao.area) ?? []), permissao]);
    }
    return [...mapa.entries()];
  }, []);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (!nomeNovo.trim()) return;
    setSalvando(true);
    try {
      await accessProfilesService.criar({
        name: nomeNovo.trim(),
        description: descricaoNova.trim(),
        ...(clonarDe ? { cloneFromId: Number(clonarDe) } : {}),
      });
      setNomeNovo('');
      setDescricaoNova('');
      setClonarDe('');
      toasts.sucesso('Perfil personalizado criado!');
      await recarregar();
    } catch (erro) {
      toasts.erro(erro, 'Erro ao criar perfil personalizado');
    } finally {
      setSalvando(false);
    }
  }

  function abrirEdicao(perfil: PerfilAcesso) {
    if (editandoId === perfil.id) {
      setEditandoId(null);
      return;
    }
    setEditandoId(perfil.id);
    setNome(perfil.name);
    setDescricao(perfil.description);
    setAtivo(perfil.active);
    setPermissoes(new Set(perfil.permissions));
    setPessoas(
      new Set(
        usuarios
          .filter((pessoa) => pessoa.role !== 'cliente' && pessoa.accessProfileId === perfil.id)
          .map((pessoa) => pessoa.id),
      ),
    );
  }

  async function salvar(perfil: PerfilAcesso) {
    const removidas = perfil.permissions.filter((chave) => !permissoes.has(chave));
    const pessoasAntes = new Set(
      usuarios.filter((pessoa) => pessoa.accessProfileId === perfil.id).map((pessoa) => pessoa.id),
    );
    const mudouPessoas =
      pessoas.size !== pessoasAntes.size || [...pessoas].some((id) => !pessoasAntes.has(id));
    if (
      (removidas.length > 0 || (perfil.active && !ativo) || mudouPessoas) &&
      perfil.userCount > 0
    ) {
      const rotulos = PERMISSOES.filter((item) => removidas.includes(item.chave)).map(
        (item) => item.rotulo,
      );
      const aviso = [
        `Este perfil é usado por ${perfil.userCount} pessoa(s).`,
        rotulos.length ? `Acesso que será retirado: ${rotulos.join(', ')}.` : '',
        perfil.active && !ativo
          ? 'O perfil será desativado e a equipe dele perderá os acessos.'
          : '',
        mudouPessoas ? 'A lista de pessoas deste perfil também será alterada.' : '',
        'A mudança vale na hora, mesmo para quem já está logado. Continuar?',
      ]
        .filter(Boolean)
        .join('\n');
      if (!confirm(aviso)) return;
    }
    setSalvando(true);
    try {
      await accessProfilesService.atualizar(perfil.id, {
        ...(perfil.systemKey ? {} : { name: nome.trim(), active: ativo }),
        description: descricao.trim(),
        permissions: [...permissoes],
      });
      // Atribuir pessoas: só quem entrou/saiu deste perfil.
      for (const pessoa of usuarios) {
        if (pessoa.role === 'cliente' || pessoa.isPrimaryAdmin) continue;
        const estava = pessoa.accessProfileId === perfil.id;
        const ficara = pessoas.has(pessoa.id);
        if (estava === ficara) continue;
        const perfilPadrao = perfis.find((item) => item.systemKey === pessoa.role);
        await usersService.atualizarUsuario(pessoa.id, {
          accessProfileId: ficara ? perfil.id : (perfilPadrao?.id ?? null),
        });
      }
      setEditandoId(null);
      toasts.sucesso(`Perfil ${nome} atualizado!`);
      await Promise.all([recarregar(), aoRecarregarUsuarios()]);
    } catch (erro) {
      toasts.erro(erro, 'Erro ao salvar perfil de acesso');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section aria-label="Perfis de acesso" className="space-y-3">
      <div>
        <h3 className="cg-titulo">Perfis de acesso da equipe</h3>
        <p className="cg-descricao">
          Atendente e designer começam iguais, mas podem ficar diferentes. Cliente e visitante são
          fixos. Permissões sensíveis — gerenciar permissões, redefinir senha e alterar e-mail — só
          funcionam para administradora.
        </p>
      </div>

      {podeGerenciar && (
        <form onSubmit={criar} className="cg-card min-w-0 space-y-3 rounded-3xl p-4 shadow sm:p-5">
          <h4 className="font-bold">Criar perfil personalizado</h4>
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo rotulo="Nome do perfil">
              <input
                className={classeInput}
                value={nomeNovo}
                onChange={(e) => setNomeNovo(e.target.value)}
                placeholder="Ex.: Produção, Caixa, Só arte"
                required
              />
            </Campo>
            <Campo rotulo="Descrição">
              <input
                className={classeInput}
                value={descricaoNova}
                onChange={(e) => setDescricaoNova(e.target.value)}
                placeholder="Para que serve este perfil"
              />
            </Campo>
            <Campo rotulo="Clonar permissões de">
              <select
                className={classeInput}
                value={clonarDe}
                onChange={(e) => setClonarDe(e.target.value)}
              >
                <option value="">Começar sem permissões</option>
                {perfis
                  .filter((perfil) => perfil.systemKey !== 'cliente')
                  .map((perfil) => (
                    <option key={perfil.id} value={perfil.id}>
                      {perfil.name}
                    </option>
                  ))}
              </select>
            </Campo>
          </div>
          <Botao type="submit" className="min-h-11" disabled={salvando}>
            Criar perfil personalizado
          </Botao>
        </form>
      )}

      {perfis.map((perfil) => (
        <article key={perfil.id} className="cg-card min-w-0 rounded-3xl p-4 shadow sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="font-bold break-words">
                {perfil.name}{' '}
                <span className="cg-descricao font-normal">
                  ({perfil.systemKey ? 'perfil do sistema' : 'personalizado'} • {perfil.userCount}{' '}
                  pessoa(s) • {perfil.active ? 'ativo' : 'inativo'})
                </span>
              </p>
              <p className="cg-descricao break-words">
                {perfil.description || 'Sem descrição.'} {perfil.permissions.length} permissão(ões)
                ligada(s).
              </p>
            </div>
            {podeGerenciar && perfil.systemKey !== 'cliente' && (
              <Botao
                variante="claro"
                className="min-h-11"
                aria-expanded={editandoId === perfil.id}
                onClick={() => abrirEdicao(perfil)}
              >
                {editandoId === perfil.id ? 'Fechar' : 'Editar permissões'}
              </Botao>
            )}
          </div>

          {editandoId === perfil.id && (
            <div className="mt-3 space-y-4 border-t cg-borda pt-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo rotulo="Nome">
                  <input
                    className={classeInput}
                    value={nome}
                    disabled={Boolean(perfil.systemKey)}
                    onChange={(e) => setNome(e.target.value)}
                  />
                </Campo>
                <Campo rotulo="Descrição">
                  <input
                    className={classeInput}
                    value={descricao}
                    onChange={(e) => setDescricao(e.target.value)}
                  />
                </Campo>
              </div>
              {!perfil.systemKey && (
                <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    className="h-5 w-5"
                    checked={ativo}
                    onChange={(e) => setAtivo(e.target.checked)}
                  />
                  Perfil ativo
                </label>
              )}

              {areas.map(([area, itens]) => (
                <fieldset key={area} className="space-y-2">
                  <legend className="font-bold">{area}</legend>
                  <div className="grid gap-2 lg:grid-cols-2">
                    {itens.map((item) => {
                      const sensivel = ehPermissaoSensivel(item.chave);
                      const bloqueada =
                        sensivel &&
                        (perfil.systemKey === 'atendente' || perfil.systemKey === 'designer');
                      return (
                        <label
                          key={item.chave}
                          className="flex min-h-11 items-start gap-3 rounded-2xl border cg-borda p-3"
                        >
                          <input
                            type="checkbox"
                            className="mt-1 h-5 w-5 shrink-0"
                            checked={permissoes.has(item.chave)}
                            disabled={bloqueada}
                            aria-label={item.rotulo}
                            onChange={(e) =>
                              setPermissoes((atual) => {
                                const proximo = new Set(atual);
                                if (e.target.checked) proximo.add(item.chave);
                                else proximo.delete(item.chave);
                                return proximo;
                              })
                            }
                          />
                          <span>
                            <span className="block font-medium">{item.rotulo}</span>
                            <span className="cg-descricao block">{item.descricao}</span>
                            {sensivel && (
                              <span className="cg-descricao block font-medium">
                                Sensível: só funciona para administradora.
                              </span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))}

              <fieldset className="space-y-2">
                <legend className="font-bold">Pessoas neste perfil</legend>
                <p className="cg-descricao">
                  Só equipe. A administradora principal fica protegida e não muda de perfil.
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {usuarios
                    .filter((pessoa) => pessoa.role !== 'cliente')
                    .map((pessoa) => (
                      <label
                        key={pessoa.id}
                        className="flex min-h-11 items-center gap-3 rounded-2xl border cg-borda p-3"
                      >
                        <input
                          type="checkbox"
                          className="h-5 w-5"
                          checked={pessoas.has(pessoa.id)}
                          disabled={Boolean(pessoa.isPrimaryAdmin)}
                          onChange={(e) =>
                            setPessoas((atual) => {
                              const proximo = new Set(atual);
                              if (e.target.checked) proximo.add(pessoa.id);
                              else proximo.delete(pessoa.id);
                              return proximo;
                            })
                          }
                        />
                        <span>
                          {pessoa.name}
                          {pessoa.isPrimaryAdmin ? ' (administradora principal)' : ''}
                          <span className="cg-descricao block">
                            Atual: {pessoa.accessProfileName ?? pessoa.role}
                          </span>
                        </span>
                      </label>
                    ))}
                </div>
              </fieldset>

              <div className="flex flex-wrap gap-2">
                <Botao className="min-h-11" disabled={salvando} onClick={() => void salvar(perfil)}>
                  {salvando ? 'Salvando...' : 'Salvar perfil de acesso'}
                </Botao>
                <Botao variante="claro" className="min-h-11" onClick={() => setEditandoId(null)}>
                  Cancelar
                </Botao>
              </div>
            </div>
          )}
        </article>
      ))}

      <article className="cg-card min-w-0 rounded-3xl p-4 shadow sm:p-5">
        <h4 className="font-bold">Histórico de alterações de acesso e de senha</h4>
        {historico.length === 0 ? (
          <p className="cg-descricao">Nenhuma alteração registrada ainda.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {historico.slice(0, 30).map((item) => {
              const eventoSenha = ehEventoSenha(item);
              const metodo = campoAuditoria(item, 'identityMethod');
              const motivo = campoAuditoria(item, 'reason');
              const acao = ROTULOS_EVENTO_SENHA[item.action] ?? item.action.replaceAll('_', ' ');
              return (
                <li key={item.id} className="border-b cg-borda pb-2 last:border-0">
                  <p className="break-words">
                    <strong>{item.actorName}</strong> — {acao}
                    {eventoSenha ? ' de ' : ': '}
                    <strong>{item.targetName}</strong>
                  </p>
                  {eventoSenha && (metodo || motivo) && (
                    <p className="cg-descricao break-words">
                      {metodo ? `Identidade conferida: ${rotuloMetodoIdentidade(metodo)}` : ''}
                      {metodo && motivo ? ' • ' : ''}
                      {motivo ? `Motivo: ${motivo}` : ''}
                    </p>
                  )}
                  <p className="cg-descricao">{dataHoraBR(item.createdAt)}</p>
                </li>
              );
            })}
          </ul>
        )}
      </article>
    </section>
  );
}
