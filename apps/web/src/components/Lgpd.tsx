import { Botao, classeModal, classeModalFundo } from './ui';
import { useIdentidade } from '../contexts/IdentidadeContext';
import { cidadeUfIdentidade, linhasContatoIdentidade } from '@cardgraf/regras/identidade';

/** Textos LGPD em pt-BR (versão 2026-12-13) + pop-up de aceite registrado. */
export const VERSAO_LGPD = '2026-12-13';

export function TextoTermos() {
  const { identidade } = useIdentidade();
  const cidadeUf = cidadeUfIdentidade(identidade);
  const contatos = linhasContatoIdentidade(identidade);
  const dadosLegais = [
    identidade.legalName ? `Razão social: ${identidade.legalName}.` : '',
    identidade.document ? `Documento: ${identidade.document}.` : '',
    identidade.address ? `Endereço: ${identidade.address}.` : '',
  ].filter(Boolean);
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 text-left cg-descricao">
      <h3 className="cg-titulo">Termos de Uso — {identidade.businessName}</h3>
      <p>
        Ao usar o Sistema de Pedidos da {identidade.businessName} (gráfica online
        {cidadeUf ? `, ${cidadeUf}` : ''}), você concorda com estes termos. O sistema serve para
        registrar pedidos de produtos gráficos personalizados, acompanhar a produção e gerar
        orçamentos.
      </p>
      {dadosLegais.length > 0 && <p>{dadosLegais.join(' ')}</p>}
      {identidade.termsNotes.trim() && <p>{identidade.termsNotes}</p>}
      <p>
        <strong>Pedidos e pagamento:</strong> o pedido nasce em “Arte em aprovação”. Clientes
        finalizam pagando 50% do total na primeira entrada (sinal); o restante é pago conforme
        combinado na segunda entrada. Pagamentos no cartão de crédito parcelado têm juros simulados
        de 2,99% ao mês, exibidos antes da confirmação. A criação de arte, quando contratada, tem o
        valor de cada produto (mostrado no catálogo, podendo ser grátis), cobrado uma vez por item
        do carrinho e somado ao total.
      </p>
      <p>
        <strong>Arte:</strong> você pode enviar o arquivo da sua arte ou contratar a criação. A
        produção só começa depois da aprovação do layout. Confira textos, telefones e cores antes de
        aprovar: após a aprovação, alterações podem gerar custo e novo prazo.
      </p>
      <p>
        <strong>Prazo e entrega:</strong> o prazo de produção é o informado em cada produto ou
        variação, contado em dias úteis (sábado, domingo e feriado não contam). O prazo de produção
        conta após a aprovação da arte e confirmação de pagamento. Você escolhe entrega no endereço
        ou retirada em um dos pontos cadastrados.
      </p>
      <h3 className="cg-titulo">Política de Privacidade (LGPD)</h3>
      <p>
        Em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), coletamos apenas
        os dados necessários para atender você: nome, WhatsApp, endereço, CPF/CNPJ (quando
        informado), dados do pedido e arquivos de arte enviados.
      </p>
      <p>
        <strong>Finalidade:</strong> registrar e produzir seu pedido, enviar orçamento e avisos de
        status (inclusive pelo WhatsApp), emitir documentos e cumprir obrigações legais. Não
        vendemos seus dados nem os compartilhamos com terceiros para publicidade.
      </p>
      <p>
        <strong>Armazenamento e segurança:</strong> os dados ficam em banco protegido por login e
        senha (senhas guardadas apenas como hash). Somente a equipe autorizada da{' '}
        {identidade.businessName} acessa os pedidos.
      </p>
      <p>
        <strong>Seus direitos:</strong> você pode pedir acesso, correção ou exclusão dos seus dados
        pessoais, e revogar este consentimento
        {identidade.whatsapp
          ? ', pelo botão “Fale conosco” no WhatsApp'
          : ', falando com a equipe da gráfica'}
        . Pedidos já produzidos podem ser mantidos pelo prazo legal/fiscal aplicável.
      </p>
      {contatos.length > 0 && <p>{contatos.join(' • ')}</p>}
      <p className="cg-descricao">
        Versão {VERSAO_LGPD}. O aceite fica registrado com data e versão no seu perfil.
      </p>
    </div>
  );
}

export function ModalLgpd({
  aoAceitar,
  aceitando,
}: {
  aoAceitar: () => void;
  aceitando?: boolean;
}) {
  return (
    <div className={`${classeModalFundo} z-[80] items-center bg-black/60`} role="alertdialog">
      <div
        className={`${classeModal('lg')} cg-modal-coluna cg-card rounded-3xl p-5 shadow-xl sm:p-6`}
      >
        <h2 className="mb-3 shrink-0 text-lg font-black">Termos de Uso e Privacidade (LGPD)</h2>
        <TextoTermos />
        <Botao className="mt-4 w-full shrink-0 py-3" onClick={aoAceitar} disabled={aceitando}>
          {aceitando
            ? 'Registrando aceite...'
            : 'Li e aceito os Termos e a Política de Privacidade'}
        </Botao>
      </div>
    </div>
  );
}
