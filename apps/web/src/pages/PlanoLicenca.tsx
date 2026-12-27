import { useCallback, useEffect, useState } from 'react';
import { Botao, Campo, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { dadosService, licencaService } from '../services/cardgrafService';
import type { StatusLicenca } from '../types';
import { dataHoraBR } from '../utils/format';
import { OperacaoComercial } from './OperacaoComercial';

const estadoRotulo: Record<string,string> = {
  sem_licenca_legado: 'Instalação atual sem licença — nada trancado',
  sem_licenca_gratuito: 'Sem licença — plano gratuito',
  ainda_nao_comecou: 'Licença ainda não começou',
  ativa: 'Licença ativa', vencendo: 'Licença vencendo', carencia: 'Em carência de 30 dias',
  vencida: 'Vencida — só recurso novo pago pausado', invalida: 'Licença guardada inválida',
};
const limite = (v: number|null, unidade='') => v === null ? 'sem limite definido' : `${v.toLocaleString('pt-BR')}${unidade}`;
const bytes = (v: number|null) => v === null ? 'sem limite definido' : v >= 1024**3 ? `${(v/1024**3).toLocaleString('pt-BR',{maximumFractionDigits:1})} GB` : `${Math.ceil(v/1024**2)} MB`;

/** Plano e licença (5C), só administradora: importar token assinado,
 * ver vencimento/carência/recursos/uso e exportar sem depender de plano. */
export function AbaPlanoLicenca() {
  const { erro: mostrarErro, sucesso: mostrarSucesso } = useToasts();
  const [dados, setDados] = useState<StatusLicenca|null>(null);
  const [token, setToken] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const carregar = useCallback(async () => setDados(await licencaService.status()), []);
  useEffect(() => { carregar().catch(mostrarErro); }, [carregar, mostrarErro]);
  const importar = async () => {
    setOcupado(true);
    try {
      setDados(await licencaService.importar(token.trim()));
      setToken('');
      mostrarSucesso('Licença importada e conferida localmente.');
    } catch (erro) { mostrarErro(erro); } finally { setOcupado(false); }
  };
  if (!dados) return <p className="cg-descricao">Carregando plano e licença…</p>;
  const l = dados.license;
  return (
    <section className="space-y-4" aria-label="Plano e licença">
      <div className="cg-card rounded-2xl border cg-borda p-4 space-y-3">
        <h2 className="text-xl font-bold">Plano e licença</h2>
        <p className="cg-descricao">A licença é conferida nesta instalação, sem depender de servidor central. Vencer não tranca a gráfica: há 30 dias de carência e, depois, só recurso novo do plano pago pausa. Login, leitura, pedidos existentes e exportação continuam.</p>
        <dl className="grid gap-2 sm:grid-cols-2">
          <div><dt className="font-bold">Situação</dt><dd>{estadoRotulo[l.state] ?? l.state}</dd></div>
          <div><dt className="font-bold">Plano efetivo</dt><dd>{l.effectivePlanLabel}</dd></div>
          <div><dt className="font-bold">Vencimento</dt><dd>{l.expiresAt ? dataHoraBR(l.expiresAt) : 'sem licença importada'}</dd></div>
          <div><dt className="font-bold">Carência até</dt><dd>{l.graceEndsAt ? dataHoraBR(l.graceEndsAt) : '—'}</dd></div>
          <div><dt className="font-bold">Suporte</dt><dd>{l.support}</dd></div>
          <div><dt className="font-bold">Recursos liberados</dt><dd>{l.effectiveFeatures.length ? l.effectiveFeatures.join(', ') : 'essenciais do gratuito'}</dd></div>
        </dl>
        {l.warnings.map((aviso) => <p key={aviso} role="status" className="rounded-xl border cg-borda p-3">{aviso}</p>)}
        <p className="cg-descricao break-all">ID desta instalação (para emitir a licença certa): <strong>{l.installationId}</strong></p>
        {!l.publicKeyConfigured && <p role="status" className="rounded-xl border cg-borda p-3">A chave pública de licenças ainda não foi configurada neste ambiente. Importar fica pausado, sem trancar a instalação.</p>}
      </div>

      <div className="cg-card rounded-2xl border cg-borda p-4 space-y-3">
        <h3 className="text-lg font-bold">Uso aproximado ({dados.usage.period})</h3>
        <ul className="grid gap-2 sm:grid-cols-2">
          <li>Equipe: {dados.usage.teamUsers} de {limite(l.effectiveLimits.teamUsers)}</li>
          <li>Pedidos no mês: {dados.usage.ordersThisMonth} de {limite(l.effectiveLimits.ordersPerMonth)} (referência; pedido não é bloqueado)</li>
          <li>Armazenamento conhecido: {bytes(dados.usage.storageBytesApprox)} de {bytes(l.effectiveLimits.storageBytes)}</li>
          <li>Integrações ativas: {dados.usage.integrations} de {limite(l.effectiveLimits.integrations)}</li>
        </ul>
        <Botao onClick={() => dadosService.exportarProdutos('csv').catch(mostrarErro)}>Exportar produtos agora</Botao>
        <p className="cg-descricao">{l.renewal.instructions}</p>
      </div>

      <div className="cg-card rounded-2xl border cg-borda p-4 space-y-3">
        <h3 className="text-lg font-bold">Importar licença assinada</h3>
        <Campo rotulo="Token da licença">
          <textarea className={classeInput} rows={4} value={token} onChange={(e)=>setToken(e.target.value)} autoComplete="off" placeholder="lic1.…" />
        </Campo>
        <Botao disabled={ocupado || !token.trim()} onClick={importar}>Importar e conferir</Botao>
        <p className="cg-descricao">Nunca cole chave privada aqui. Esta tela só aceita o token assinado emitido para o ID acima.</p>
      </div>

      <div className="cg-card rounded-2xl border cg-borda p-4 space-y-3">
        <h3 className="text-lg font-bold">Planos</h3>
        <div className="grid gap-3 md:grid-cols-2">
          {dados.plans.map((plano) => (
            <article key={plano.plano} className="rounded-xl border cg-borda p-3">
              <h4 className="font-bold">{plano.rotulo}</h4>
              <p className="cg-descricao">{plano.descricao}</p>
              <p>Equipe: {limite(plano.limites.teamUsers)} · Pedidos/mês: {limite(plano.limites.ordersPerMonth)} · Armazenamento: {bytes(plano.limites.storageBytes)} · Integrações: {limite(plano.limites.integrations)}</p>
              <p>Suporte: {plano.suporte}</p>
            </article>
          ))}
        </div>
      </div>
      <OperacaoComercial />
    </section>
  );
}
