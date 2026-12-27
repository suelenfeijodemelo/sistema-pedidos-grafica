import { useState, type Dispatch, type SetStateAction } from 'react';
import { Botao, Campo, ModalConfirmacao, classeInput } from './ui';
import { useToasts } from './Toasts';
import type { Aparencia, RodapeConfig } from '../types';
import {
  desfazerRestauracaoRodapeNaPrevia,
  restaurarRodapeNaPrevia,
  type RodapePreviaAnterior,
} from '../utils/restauracao-personalizar';
import { rodapePadrao } from '../utils/tema';

/**
 * Editor do rodapé (só administradora, dentro de Personalizar): títulos,
 * links (rótulo + mostrar/esconder), textos, formas de pagamento
 * (adicionar/remover), Instagram e cores do rodapé.
 *
 * Mexe SÓ no formulário local (`form.rodape`): a prévia inerte do
 * rodapé (logo abaixo, em Personalizar) e o "Ver como cliente" mostram
 * na hora; grava mesmo só no "Salvar personalização" (PUT aparência).
 * Restaurar o padrão do rodapé pede confirmação e guarda o retrato da
 * prévia p/ desfazer local (Rodada 6). O botão de WhatsApp continua
 * sem exibir número — só o rótulo muda.
 */

const DESTINO_INSTITUCIONAL: Record<string, string> = {
  inicio: 'vai para o início',
  fale_conosco: 'abre o WhatsApp (sem mostrar o número)',
  politicas: 'abre as políticas de uso e privacidade',
  balcoes: 'abre os balcões / pontos de retirada',
};
const DESTINO_MINHA_CONTA: Record<string, string> = {
  meus_dados: 'vai para Meus dados / Meu perfil',
  pagamentos: 'vai para os pagamentos (meus pedidos)',
  meus_pedidos: 'vai para Meus pedidos',
  carrinho: 'vai para o carrinho de compras',
};

export function EditorRodape({
  form,
  setForm,
}: {
  form: Aparencia;
  setForm: Dispatch<SetStateAction<Aparencia | null>>;
}) {
  const toasts = useToasts();
  const [novaForma, setNovaForma] = useState('');
  const [modalRodape, setModalRodape] = useState<'restaurar' | 'desfazer' | null>(null);
  const [rodapeAnterior, setRodapeAnterior] = useState<RodapePreviaAnterior | null>(null);
  const r = form.rodape;

  const mudar = (mudanca: Partial<RodapeConfig>) =>
    setForm((atual) => (atual ? { ...atual, rodape: { ...atual.rodape, ...mudanca } } : atual));

  const campoTexto = (
    rotulo: string,
    chave: keyof RodapeConfig,
    opcoes?: { maxLength?: number; placeholder?: string; ajuda?: string },
  ) => (
    <div className="min-w-0">
      <Campo rotulo={rotulo}>
        <input
          className={classeInput}
          value={String(r[chave] ?? '')}
          maxLength={opcoes?.maxLength ?? 200}
          placeholder={opcoes?.placeholder}
          onChange={(e) => mudar({ [chave]: e.target.value } as Partial<RodapeConfig>)}
        />
      </Campo>
      {opcoes?.ajuda && <p className="cg-descricao mt-1">{opcoes.ajuda}</p>}
    </div>
  );

  const campoCor = (rotulo: string, chave: 'corFundo' | 'corTexto' | 'corTitulo' | 'corLink') => (
    <Campo rotulo={rotulo}>
      <span className="flex items-center gap-2">
        <input
          type="color"
          className="cg-card cg-borda h-11 w-14 shrink-0 cursor-pointer rounded-xl border p-1"
          value={r[chave]}
          aria-label={rotulo}
          onChange={(e) => mudar({ [chave]: e.target.value })}
        />
        <input
          className={classeInput}
          value={r[chave]}
          aria-label={`${rotulo} (código da cor)`}
          onChange={(e) => mudar({ [chave]: e.target.value })}
        />
      </span>
    </Campo>
  );

  const editorLinks = (
    titulo: string,
    chave: 'linksInstitucional' | 'linksMinhaConta',
    destinos: Record<string, string>,
  ) => (
    <fieldset className="min-w-0 space-y-2 rounded-2xl border cg-borda p-3">
      <legend className="px-1 font-bold">{titulo}</legend>
      <p className="cg-descricao">
        Mude o texto de cada link ou desmarque “Mostrar” para esconder. O destino de cada um não
        muda.
      </p>
      {r[chave].map((link, indice) => (
        <div key={link.destino} className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-48">
            <Campo rotulo={`Link (${destinos[link.destino] ?? link.destino})`}>
              <input
                className={classeInput}
                value={link.rotulo}
                maxLength={80}
                onChange={(e) =>
                  mudar({
                    [chave]: r[chave].map((l, i) =>
                      i === indice ? { ...l, rotulo: e.target.value } : l,
                    ),
                  } as Partial<RodapeConfig>)
                }
              />
            </Campo>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={link.visivel}
              onChange={(e) =>
                mudar({
                  [chave]: r[chave].map((l, i) =>
                    i === indice ? { ...l, visivel: e.target.checked } : l,
                  ),
                } as Partial<RodapeConfig>)
              }
            />
            Mostrar
          </label>
        </div>
      ))}
    </fieldset>
  );

  function adicionarForma() {
    const forma = novaForma.trim();
    if (!forma) return;
    if (r.formasPagamento.some((f) => f.toLowerCase() === forma.toLowerCase())) {
      toasts.erro(new Error(`“${forma}” já está na lista de formas de pagamento.`), 'Já existe');
      return;
    }
    if (r.formasPagamento.length >= 12) {
      toasts.erro(new Error('Máximo de 12 formas de pagamento no rodapé.'), 'Limite atingido');
      return;
    }
    mudar({ formasPagamento: [...r.formasPagamento, forma] });
    setNovaForma('');
  }

  function confirmarRestaurarRodape() {
    const resultado = restaurarRodapeNaPrevia(form, rodapePadrao());
    setRodapeAnterior(resultado.anterior);
    setForm(resultado.form);
    setModalRodape(null);
    toasts.sucesso(
      'Rodapé padrão restaurado na prévia. Salve a personalização para aplicar de verdade.',
    );
  }

  function confirmarDesfazerRodape() {
    if (!rodapeAnterior) return;
    setForm(desfazerRestauracaoRodapeNaPrevia(form, rodapeAnterior));
    setRodapeAnterior(null);
    setModalRodape(null);
    toasts.sucesso('Rodapé anterior voltou na prévia. Salve a personalização para aplicar.');
  }

  return (
    <section aria-label="Editor do rodapé" className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="cg-titulo">Rodapé</h4>
        {rodapeAnterior && (
          <Botao
            type="button"
            variante="claro"
            className="ml-auto min-h-11"
            onClick={() => setModalRodape('desfazer')}
          >
            Desfazer restauração do rodapé
          </Botao>
        )}
        <Botao
          type="button"
          variante="claro"
          className={`${rodapeAnterior ? '' : 'ml-auto'} min-h-11`}
          onClick={() => setModalRodape('restaurar')}
        >
          Restaurar padrão do rodapé
        </Botao>
      </div>
      <p className="cg-descricao">
        Tudo do rodapé é editável aqui e aparece na prévia abaixo (e no “Ver como cliente”) antes de
        salvar. Deixe um texto vazio para ele sumir do rodapé. O botão de WhatsApp nunca exibe o
        número — só o texto dele muda.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {campoTexto('Título da 1ª coluna', 'tituloInstitucional', { maxLength: 80 })}
        {campoTexto('Título da 2ª coluna', 'tituloMinhaConta', { maxLength: 80 })}
        {campoTexto('Título da coluna de contato', 'tituloFale', { maxLength: 80 })}
        {campoTexto('Título da coluna de pagamento', 'tituloPagamento', { maxLength: 80 })}
        {campoTexto('Título da coluna de entrega', 'tituloEntrega', { maxLength: 80 })}
        {campoTexto('Nome da marca (linha final)', 'nomeMarca', { maxLength: 60 })}
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {editorLinks('Links da 1ª coluna', 'linksInstitucional', DESTINO_INSTITUCIONAL)}
        {editorLinks('Links da 2ª coluna', 'linksMinhaConta', DESTINO_MINHA_CONTA)}
      </div>

      <h5 className="font-black">Contato</h5>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {campoTexto('Texto de contato', 'textoFale', {
          placeholder: 'Ex.: Gráfica online • Cidade/UF',
        })}
        {campoTexto('Endereço (opcional)', 'endereco', {
          placeholder: 'Ex.: Rua …, Bairro, Cidade/UF',
          ajuda: 'Vazio = nenhum endereço é mostrado (nada é inventado).',
        })}
        {campoTexto('Horário de atendimento (opcional)', 'horario', {
          maxLength: 120,
          placeholder: 'Ex.: Seg a sex, 9h às 18h',
        })}
        {campoTexto('Texto do botão de WhatsApp', 'rotuloWhatsapp', { maxLength: 80 })}
        {campoTexto('Instagram', 'instagram', {
          maxLength: 60,
          placeholder: '@sua-grafica',
          ajuda: 'O link é montado a partir do @.',
        })}
        <label className="flex min-h-11 items-center gap-2 self-end text-sm font-medium">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={r.mostrarInstagram}
            onChange={(e) => mudar({ mostrarInstagram: e.target.checked })}
          />
          Mostrar Instagram no rodapé
        </label>
      </div>

      <h5 className="font-black">Pagamento e entrega</h5>
      <fieldset className="min-w-0 space-y-2 rounded-2xl border cg-borda p-3">
        <legend className="px-1 font-bold">Formas de pagamento mostradas</legend>
        {r.formasPagamento.length === 0 && (
          <p className="cg-descricao">Nenhuma forma de pagamento no rodapé.</p>
        )}
        {r.formasPagamento.map((forma, indice) => (
          <div key={`${forma}-${indice}`} className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-48">
              <Campo rotulo={`Forma de pagamento ${indice + 1}`}>
                <input
                  className={classeInput}
                  value={forma}
                  maxLength={40}
                  onChange={(e) =>
                    mudar({
                      formasPagamento: r.formasPagamento.map((f, i) =>
                        i === indice ? e.target.value : f,
                      ),
                    })
                  }
                />
              </Campo>
            </div>
            <Botao
              type="button"
              variante="claro"
              className="min-h-11 !text-red-600"
              aria-label={`Remover ${forma} das formas de pagamento`}
              onClick={() =>
                mudar({ formasPagamento: r.formasPagamento.filter((_, i) => i !== indice) })
              }
            >
              Remover
            </Botao>
          </div>
        ))}
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-48">
            <Campo rotulo="Nova forma de pagamento">
              <input
                className={classeInput}
                value={novaForma}
                maxLength={40}
                placeholder="Ex.: Pix"
                onChange={(e) => setNovaForma(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    adicionarForma();
                  }
                }}
              />
            </Campo>
          </div>
          <Botao type="button" variante="claro" className="min-h-11" onClick={adicionarForma}>
            Adicionar forma
          </Botao>
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        {campoTexto('Texto de entrega', 'textoEntrega', { maxLength: 300 })}
        {campoTexto('Texto do prazo de entrega', 'textoPrazoEntrega', { maxLength: 300 })}
        {campoTexto('Texto do link de balcões', 'rotuloBalcoes', { maxLength: 80 })}
      </div>

      <h5 className="font-black">Linha final e cores</h5>
      <div className="grid gap-3 sm:grid-cols-2">
        {campoTexto('Aviso de prazo', 'avisoPrazo', { maxLength: 300 })}
        {campoTexto('Aviso de impressão (50%)', 'avisoImpressao', { maxLength: 300 })}
        {campoTexto('Texto de direitos', 'textoDireitos', {
          maxLength: 120,
          ajuda: 'Use {ano} para o ano atual entrar sozinho.',
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {campoCor('Cor de fundo do rodapé', 'corFundo')}
        {campoCor('Cor do texto do rodapé', 'corTexto')}
        {campoCor('Cor dos títulos do rodapé', 'corTitulo')}
        {campoCor('Cor dos links do rodapé', 'corLink')}
      </div>
      {modalRodape === 'restaurar' && (
        <ModalConfirmacao
          titulo="Restaurar padrão do rodapé?"
          rotuloConfirmar="Restaurar rodapé"
          aoCancelar={() => setModalRodape(null)}
          aoConfirmar={confirmarRestaurarRodape}
        >
          <p className="cg-descricao">
            Títulos, links, textos, contato, formas de pagamento, linha final e cores do rodapé
            voltam ao padrão <strong>somente na prévia</strong>.
          </p>
          <p className="cg-descricao">
            Nada é gravado agora: só vale depois de tocar em “Salvar personalização”. Antes disso,
            você pode usar “Desfazer restauração do rodapé” para voltar ao que está nesta tela.
          </p>
        </ModalConfirmacao>
      )}
      {modalRodape === 'desfazer' && (
        <ModalConfirmacao
          titulo="Desfazer restauração do rodapé?"
          rotuloConfirmar="Desfazer restauração"
          aoCancelar={() => setModalRodape(null)}
          aoConfirmar={confirmarDesfazerRodape}
        >
          <p className="cg-descricao">
            O rodapé que estava na prévia antes da restauração volta, substituindo o rodapé padrão e
            qualquer edição feita nele depois.
          </p>
          <p className="cg-descricao">
            Isso também é só na prévia: grave com “Salvar personalização” para aplicar.
          </p>
        </ModalConfirmacao>
      )}
    </section>
  );
}
