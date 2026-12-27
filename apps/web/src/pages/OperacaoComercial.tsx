import { useCallback, useEffect, useState } from 'react';
import { Botao, Campo, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { operacaoService } from '../services/cardgrafService';
import type { StatusOperacao } from '../types';
import { dataHoraBR } from '../utils/format';

const CHECKLIST: [string, string][] = [
  ['exportacaoBaixada', 'Exportação completa baixada e guardada fora do sistema'],
  ['arquivosConferidos', 'Arquivos e contagens conferidos'],
  ['canaisDesligados', 'E-mail/WhatsApp/webhooks desligados ou transferidos'],
  ['acessosRevogados', 'Acessos, chaves e suporte revogados'],
  ['cobrancaEncerrada', 'Cobrança externa encerrada ou combinada'],
];

/** Operação comercial/LGPD (5E), dentro de Plano e licença. */
export function OperacaoComercial() {
  const { erro: mostrarErro, sucesso } = useToasts();
  const [dados, setDados] = useState<StatusOperacao | null>(null);
  const [nome, setNome] = useState('');
  const [contato, setContato] = useState('');
  const [escopo, setEscopo] = useState('diagnostico');
  const [motivo, setMotivo] = useState('');
  const [horas, setHoras] = useState(4);
  const [consentimento, setConsentimento] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [diasSaida, setDiasSaida] = useState(30);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => setDados(await operacaoService.status()), []);
  useEffect(() => {
    carregar().catch(mostrarErro);
  }, [carregar, mostrarErro]);

  const agir = async (fn: () => Promise<unknown>, mensagem: string) => {
    setOcupado(true);
    try {
      await fn();
      await carregar();
      sucesso(mensagem);
    } catch (erro) {
      mostrarErro(erro);
    } finally {
      setOcupado(false);
    }
  };

  if (!dados) return <p className="cg-descricao">Carregando operação, suporte e saída…</p>;
  const t = dados.terms;
  const saida = dados.exit;

  return (
    <div className="space-y-4">
      <div className="cg-card rounded-2xl border cg-borda p-4 space-y-3">
        <h3 className="text-lg font-bold">Termos do piloto/plano e privacidade (minuta)</h3>
        <p role="status" className="rounded-xl border cg-borda p-3">
          {t.warning}
        </p>
        <p>{t.controller}</p>
        <p>
          <strong>Finalidades:</strong> {t.purposes.join('; ')}.
        </p>
        <p>
          <strong>Retenção:</strong> {t.retention}
        </p>
        <p>
          <strong>Subprocessadores:</strong>{' '}
          {t.subprocessors.map((s) => `${s.name} (${s.use})`).join('; ')}.
        </p>
        <p>
          <strong>Direitos:</strong> {t.rights}
        </p>
        <p>
          <strong>Suporte:</strong> {t.support}
        </p>
        <p>
          <strong>Cobrança:</strong> {t.billing}
        </p>
        <p>
          <strong>Saída:</strong> {t.exit}
        </p>
      </div>

      <div className="cg-card rounded-2xl border cg-borda p-4 space-y-3">
        <h3 className="text-lg font-bold">Suporte com consentimento temporário</h3>
        <p className="cg-descricao">
          Sem conta permanente: você autoriza nome, escopo, motivo e prazo curto. O código aparece
          uma vez; revogar fecha na hora.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Nome de quem dará suporte">
            <input
              className={classeInput}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              autoComplete="off"
            />
          </Campo>
          <Campo rotulo="Contato do suporte (opcional)">
            <input
              className={classeInput}
              value={contato}
              onChange={(e) => setContato(e.target.value)}
              autoComplete="off"
            />
          </Campo>
          <Campo rotulo="Escopo autorizado">
            <select
              className={classeInput}
              value={escopo}
              onChange={(e) => setEscopo(e.target.value)}
            >
              <option value="diagnostico">Diagnóstico (só olhar o problema)</option>
              <option value="configuracao">Configuração combinada</option>
              <option value="dados">Dados/exportação combinada</option>
            </select>
          </Campo>
          <Campo rotulo="Prazo em horas (1 a 72)">
            <input
              className={classeInput}
              type="number"
              min={1}
              max={72}
              value={horas}
              onChange={(e) => setHoras(Number(e.target.value))}
            />
          </Campo>
        </div>
        <Campo rotulo="Motivo do suporte">
          <textarea
            className={classeInput}
            rows={2}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </Campo>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            checked={consentimento}
            onChange={(e) => setConsentimento(e.target.checked)}
          />
          <span>Autorizo este suporte, neste escopo e prazo.</span>
        </label>
        <Botao
          disabled={ocupado || !consentimento || nome.trim().length < 2 || motivo.trim().length < 5}
          onClick={() =>
            agir(async () => {
              const r = await operacaoService.criarSuporte({
                supportName: nome.trim(),
                supportContact: contato.trim(),
                scope: escopo,
                reason: motivo.trim(),
                durationHours: horas,
                consentConfirmed: true,
              });
              setCodigo(r.code);
            }, 'Suporte autorizado. Guarde o código agora: ele só aparece uma vez.')
          }
        >
          Autorizar suporte temporário
        </Botao>
        {codigo && (
          <p role="status" className="rounded-xl border cg-borda p-3 break-all">
            Código de suporte (mostrado uma vez): <strong>{codigo}</strong>
          </p>
        )}
        <ul className="space-y-2">
          {dados.supportGrants.map((g) => (
            <li key={g.id} className="rounded-xl border cg-borda p-3">
              <strong>{g.supportName}</strong> · {g.scope} · {g.status} · até{' '}
              {dataHoraBR(g.expiresAt)}
              <br />
              <span className="cg-descricao">
                {g.reason} · usos: {g.useCount}
              </span>
              {g.status === 'ativo' && (
                <div className="mt-2">
                  <Botao
                    disabled={ocupado}
                    onClick={() =>
                      agir(() => operacaoService.revogarSuporte(g.id), 'Suporte revogado.')
                    }
                  >
                    Revogar agora
                  </Botao>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="cg-card rounded-2xl border cg-borda p-4 space-y-3">
        <h3 className="text-lg font-bold">Saída limpa e exportação completa</h3>
        <p className="cg-descricao">
          Abrir a saída não apaga nada. Você baixa produtos, pedidos e clientes, confere o checklist
          e só confirma apagamento depois do prazo.
        </p>
        {!saida || saida.status === 'encerrada' ? (
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <Campo rotulo="Prazo para baixar (dias)">
              <input
                className={classeInput}
                type="number"
                min={1}
                max={90}
                value={diasSaida}
                onChange={(e) => setDiasSaida(Number(e.target.value))}
              />
            </Campo>
            <Botao
              disabled={ocupado}
              onClick={() =>
                agir(
                  () => operacaoService.iniciarSaida({ reason: '', downloadDays: diasSaida }),
                  'Saída aberta. Nada foi apagado.',
                )
              }
            >
              Abrir saída
            </Botao>
          </div>
        ) : (
          <>
            <dl className="grid gap-2 sm:grid-cols-2">
              <div>
                <dt className="font-bold">Situação</dt>
                <dd>{saida.status}</dd>
              </div>
              <div>
                <dt className="font-bold">Baixar até</dt>
                <dd>{dataHoraBR(saida.downloadUntil)}</dd>
              </div>
              <div>
                <dt className="font-bold">Não apagar antes de</dt>
                <dd>{dataHoraBR(saida.deletionNotBefore)}</dd>
              </div>
              <div>
                <dt className="font-bold">Exportação</dt>
                <dd>
                  {saida.exportedAt
                    ? `${dataHoraBR(saida.exportedAt)} · ${JSON.stringify(saida.exportCounts)}`
                    : 'ainda não gerada'}
                </dd>
              </div>
            </dl>
            <Botao
              disabled={ocupado}
              onClick={() =>
                agir(async () => {
                  await operacaoService.exportarSaida();
                }, 'Exportação completa baixada.')
              }
            >
              Baixar exportação completa
            </Botao>
            <fieldset className="space-y-2">
              <legend className="font-bold">Checklist de encerramento</legend>
              {CHECKLIST.map(([chave, rotulo]) => (
                <label key={chave} className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={saida.checklist[chave] === true}
                    onChange={(e) =>
                      agir(
                        () =>
                          operacaoService.atualizarSaida({
                            checklist: { [chave]: e.target.checked },
                          }),
                        'Checklist atualizado.',
                      )
                    }
                  />
                  <span>{rotulo}</span>
                </label>
              ))}
            </fieldset>
            <Botao
              disabled={ocupado || !saida.checklistComplete || !saida.exportedAt}
              onClick={() =>
                agir(
                  () => operacaoService.atualizarSaida({ confirmDeletion: true }),
                  'Apagamento confirmado e registrado.',
                )
              }
            >
              Confirmar apagamento após o prazo
            </Botao>
            <p className="cg-descricao">
              Se o prazo ainda não venceu, o servidor recusa e nada é apagado.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
