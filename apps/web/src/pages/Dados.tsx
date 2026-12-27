import { useCallback, useEffect, useState } from 'react';
import { Botao, Campo, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { dadosService } from '../services/cardgrafService';
import type {
  PreviaImportacaoProdutos,
  RegistroTransferenciaDados,
  Usuario,
} from '../types';
import { temPermissao } from '../utils/permissoes';

/**
 * Tela Dados (Fase 4, Rodada 4B): exportar produtos (CSV/JSON),
 * pedidos e clientes (CSV com período/colunas) e importar produtos
 * com prévia antes de gravar. CSV sai para o Excel brasileiro
 * (UTF-8 com BOM e ponto e vírgula). Pedidos/clientes contêm dados
 * pessoais: aviso LGPD na tela, download protegido e registro de
 * quem exportou — o conteúdo não fica guardado no sistema.
 */

const COLUNAS_PEDIDOS: [string, string][] = [
  ['codigo', 'Código'],
  ['criado_em', 'Criado em'],
  ['cliente', 'Cliente'],
  ['email', 'E-mail'],
  ['whatsapp', 'WhatsApp'],
  ['documento', 'Documento'],
  ['endereco', 'Endereço'],
  ['status_producao', 'Status de produção'],
  ['status_pagamento', 'Status de pagamento'],
  ['total_centavos', 'Total (centavos)'],
  ['falta_pagar_centavos', 'Falta pagar (centavos)'],
  ['forma_pagamento', 'Forma de pagamento'],
  ['entrega_tipo', 'Entrega/retirada'],
  ['prazo', 'Prazo'],
  ['atendente', 'Atendente'],
  ['observacoes', 'Observações'],
];
const COLUNAS_CLIENTES: [string, string][] = [
  ['nome', 'Nome'],
  ['email', 'E-mail'],
  ['whatsapp', 'WhatsApp'],
  ['documento', 'Documento'],
  ['endereco', 'Endereço'],
  ['nascimento', 'Nascimento'],
  ['tipo_pessoa', 'Tipo de pessoa'],
  ['arquivado', 'Arquivado'],
  ['criado_em', 'Criado em'],
];

function SeletorColunas(props: {
  titulo: string;
  opcoes: [string, string][];
  selecionadas: string[];
  aoMudar: (colunas: string[]) => void;
}) {
  const alternar = (coluna: string, marcada: boolean) =>
    props.aoMudar(
      marcada
        ? [...props.selecionadas, coluna]
        : props.selecionadas.filter((c) => c !== coluna),
    );
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 font-bold">{props.titulo}</legend>
      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {props.opcoes.map(([coluna, rotulo]) => (
          <label key={coluna} className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0"
              checked={props.selecionadas.includes(coluna)}
              onChange={(e) => alternar(coluna, e.target.checked)}
            />
            <span>{rotulo}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function AbaDados(props: { usuario: Usuario; recarregar: () => Promise<void> }) {
  const { erro: mostrarErro, sucesso: mostrarSucesso } = useToasts();
  const podeExportar = temPermissao(props.usuario, 'dados.exportar');
  const podeImportar = temPermissao(props.usuario, 'dados.importar');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [colunasPedidos, setColunasPedidos] = useState<string[]>(
    COLUNAS_PEDIDOS.map(([c]) => c),
  );
  const [colunasClientes, setColunasClientes] = useState<string[]>(
    COLUNAS_CLIENTES.map(([c]) => c),
  );
  const [arquivo, setArquivo] = useState<{ nome: string; formato: 'csv' | 'json'; conteudo: string } | null>(null);
  const [previa, setPrevia] = useState<PreviaImportacaoProdutos | null>(null);
  const [confirmarPrecos, setConfirmarPrecos] = useState(false);
  const [historico, setHistorico] = useState<RegistroTransferenciaDados[]>([]);
  const [ocupado, setOcupado] = useState(false);

  const carregarHistorico = useCallback(async () => {
    try {
      setHistorico((await dadosService.historico()).history);
    } catch {
      // Histórico é apoio: erro aqui não trava exportar/importar.
    }
  }, []);
  useEffect(() => {
    void carregarHistorico();
  }, [carregarHistorico]);

  const executar = async (acao: () => Promise<void>, sucesso?: string) => {
    setOcupado(true);
    try {
      await acao();
      if (sucesso) mostrarSucesso(sucesso);
      await carregarHistorico();
    } catch (erro) {
      mostrarErro(erro);
    } finally {
      setOcupado(false);
    }
  };

  const escolherArquivo = async (file: File | undefined) => {
    setPrevia(null);
    setConfirmarPrecos(false);
    if (!file) {
      setArquivo(null);
      return;
    }
    const formato = file.name.toLowerCase().endsWith('.json') ? 'json' : 'csv';
    if (file.size > 900_000) {
      mostrarErro(new Error('O arquivo passa de 900 KB. Divida em arquivos menores.'));
      return;
    }
    setArquivo({ nome: file.name, formato, conteudo: await file.text() });
  };

  const fazerPrevia = () =>
    arquivo &&
    executar(async () => {
      const resposta = await dadosService.previaImportacaoProdutos({
        format: arquivo.formato,
        fileName: arquivo.nome,
        content: arquivo.conteudo,
      });
      setPrevia(resposta.preview);
    }, 'Prévia pronta: confira o que entra, atualiza e é recusado.');

  const confirmar = () =>
    arquivo &&
    previa &&
    executar(async () => {
      const resposta = await dadosService.confirmarImportacaoProdutos({
        format: arquivo.formato,
        fileName: arquivo.nome,
        content: arquivo.conteudo,
        previewHash: previa.previewHash,
        confirmPriceChanges: confirmarPrecos,
      });
      setPrevia(null);
      setArquivo(null);
      await props.recarregar();
      mostrarSucesso(
        `Importação concluída: ${resposta.result.criados} criado(s) inativo(s) e ${resposta.result.atualizados} atualizado(s).`,
      );
    });

  return (
    <section className="space-y-4" aria-label="Dados: exportação e importação">
      <div className="cg-card rounded-2xl border cg-borda p-4">
        <h2 className="text-xl font-bold">Dados</h2>
        <p className="cg-descricao">
          Exporte produtos, pedidos e clientes e importe produtos com prévia. O CSV abre no
          Excel brasileiro (UTF-8 com BOM e ponto e vírgula); valores vão em centavos.
        </p>
        <p className="mt-2 rounded-xl border cg-borda p-3" role="note">
          <strong>Aviso LGPD:</strong> pedidos e clientes contêm dados pessoais (nome, contato,
          documento e endereço). Depois do download, o arquivo é responsabilidade de quem
          baixou: guarde em local seguro e não compartilhe sem necessidade. O sistema registra
          quem exportou e quando, mas não guarda o conteúdo do arquivo.
        </p>
      </div>

      {podeExportar && (
        <div className="cg-card space-y-4 rounded-2xl border cg-borda p-4">
          <h3 className="text-lg font-bold">Exportar</h3>
          <div className="flex flex-wrap gap-2">
            <Botao
              disabled={ocupado}
              onClick={() =>
                void executar(
                  () => dadosService.exportarProdutos('csv'),
                  'Produtos exportados em CSV.',
                )
              }
            >
              Produtos CSV
            </Botao>
            <Botao
              disabled={ocupado}
              onClick={() =>
                void executar(
                  () => dadosService.exportarProdutos('json'),
                  'Produtos exportados em JSON.',
                )
              }
            >
              Produtos JSON
            </Botao>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Campo rotulo="De (data inicial)">
              <input
                type="date"
                className={classeInput}
                value={de}
                onChange={(e) => setDe(e.target.value)}
              />
            </Campo>
            <Campo rotulo="Até (data final)">
              <input
                type="date"
                className={classeInput}
                value={ate}
                onChange={(e) => setAte(e.target.value)}
              />
            </Campo>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <SeletorColunas
                titulo="Colunas dos pedidos"
                opcoes={COLUNAS_PEDIDOS}
                selecionadas={colunasPedidos}
                aoMudar={setColunasPedidos}
              />
              <Botao
                disabled={ocupado || !colunasPedidos.length}
                onClick={() =>
                  void executar(
                    () =>
                      dadosService.exportarPedidos({
                        from: de || undefined,
                        to: ate || undefined,
                        columns: colunasPedidos,
                      }),
                    'Pedidos exportados em CSV.',
                  )
                }
              >
                Exportar pedidos CSV
              </Botao>
            </div>
            <div className="space-y-2">
              <SeletorColunas
                titulo="Colunas dos clientes"
                opcoes={COLUNAS_CLIENTES}
                selecionadas={colunasClientes}
                aoMudar={setColunasClientes}
              />
              <Botao
                disabled={ocupado || !colunasClientes.length}
                onClick={() =>
                  void executar(
                    () =>
                      dadosService.exportarClientes({
                        from: de || undefined,
                        to: ate || undefined,
                        columns: colunasClientes,
                      }),
                    'Clientes exportados em CSV.',
                  )
                }
              >
                Exportar clientes CSV
              </Botao>
            </div>
          </div>
        </div>
      )}

      {podeImportar && (
        <div className="cg-card space-y-3 rounded-2xl border cg-borda p-4">
          <h3 className="text-lg font-bold">Importar produtos</h3>
          <p className="cg-descricao">
            Arquivo CSV ou JSON no formato da exportação de produtos (máx. 500 produtos).
            Primeiro faça a prévia: nada é gravado antes da confirmação. Produto novo nasce{' '}
            <strong>inativo</strong> para você revisar; foto e gabarito não são importados.
          </p>
          <Campo rotulo="Arquivo de produtos (.csv ou .json)">
            <input
              type="file"
              accept=".csv,.json,text/csv,application/json"
              className={`${classeInput} file:mr-3 file:min-h-11`}
              onChange={(e) => void escolherArquivo(e.target.files?.[0])}
            />
          </Campo>
          {arquivo && (
            <p>
              Arquivo escolhido: <strong>{arquivo.nome}</strong> ({arquivo.formato.toUpperCase()})
            </p>
          )}
          <Botao disabled={ocupado || !arquivo} onClick={() => void fazerPrevia()}>
            Fazer prévia da importação
          </Botao>

          {previa && (
            <div className="space-y-3" aria-live="polite">
              <p>
                <strong>{previa.total}</strong> produto(s): {previa.criar} novo(s) inativo(s),{' '}
                {previa.atualizar} atualização(ões), {previa.recusar} recusado(s)
                {previa.mudamPreco
                  ? `, ${previa.mudamPreco} com troca de preço em produto existente`
                  : ''}
                .
              </p>
              <div className="max-h-96 overflow-auto rounded-xl border cg-borda">
                <table className="w-full min-w-[34rem] text-left">
                  <thead>
                    <tr>
                      <th className="p-2">Linha</th>
                      <th className="p-2">Produto</th>
                      <th className="p-2">Resultado</th>
                      <th className="p-2">Motivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previa.itens.map((item) => (
                      <tr key={`${item.linha}-${item.nome}`} className="border-t cg-borda">
                        <td className="p-2">{item.linha}</td>
                        <td className="p-2">
                          {item.nome}
                          {item.mudaPreco ? ' (troca preço)' : ''}
                        </td>
                        <td className="p-2">
                          {item.acao === 'criar'
                            ? 'Criar inativo'
                            : item.acao === 'atualizar'
                              ? 'Atualizar'
                              : 'Recusar'}
                        </td>
                        <td className="p-2">{item.motivos.join(' ') || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {previa.mudamPreco > 0 && (
                <label className="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0"
                    checked={confirmarPrecos}
                    onChange={(e) => setConfirmarPrecos(e.target.checked)}
                  />
                  <span>
                    Confirmo sobrescrever o preço de {previa.mudamPreco} produto(s) existente(s).
                  </span>
                </label>
              )}
              <Botao
                disabled={
                  ocupado ||
                  previa.recusar > 0 ||
                  (previa.mudamPreco > 0 && !confirmarPrecos)
                }
                onClick={() => void confirmar()}
              >
                Confirmar importação
              </Botao>
              {previa.recusar > 0 && (
                <p>Corrija as linhas recusadas e faça a prévia de novo: nada é importado com recusa.</p>
              )}
            </div>
          )}
        </div>
      )}

      <div className="cg-card space-y-2 rounded-2xl border cg-borda p-4">
        <h3 className="text-lg font-bold">Histórico recente</h3>
        {historico.length === 0 ? (
          <p className="cg-descricao">Nenhuma exportação ou importação registrada ainda.</p>
        ) : (
          <ul className="space-y-2">
            {historico.map((registro) => (
              <li key={registro.id} className="rounded-xl border cg-borda p-3">
                <strong>
                  {registro.direction === 'exportacao' ? 'Exportação' : 'Importação'} de{' '}
                  {registro.entity}
                </strong>{' '}
                ({registro.format.toUpperCase()}) por {registro.actorName || 'equipe'} em{' '}
                {new Date(registro.createdAt).toLocaleString('pt-BR')} — {registro.rowCount}{' '}
                linha(s)
                {registro.direction === 'importacao'
                  ? `, ${registro.createdCount} criado(s), ${registro.updatedCount} atualizado(s)`
                  : ''}
                {registro.fileName ? ` · ${registro.fileName}` : ''}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
