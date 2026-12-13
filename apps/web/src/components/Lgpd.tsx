import { Botao } from './ui';

/** Textos LGPD em pt-BR (versão 2026-12-13) + pop-up de aceite registrado. */
export const VERSAO_LGPD = '2026-12-13';

export function TextoTermos() {
  return (
    <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1 text-left text-sm text-neutral-700">
      <h3 className="font-bold text-neutral-900">Termos de Uso — CardGraf SG</h3>
      <p>
        Ao usar o Sistema de Pedidos da CardGraf SG (gráfica online, Recife/PE), você concorda com
        estes termos. O sistema serve para registrar pedidos de produtos gráficos personalizados,
        acompanhar a produção e gerar orçamentos.
      </p>
      <p>
        <strong>Pedidos e pagamento:</strong> o pedido nasce em “Arte em aprovação”. Clientes
        finalizam pagando 50% do total na primeira entrada (sinal); o restante é pago conforme
        combinado na segunda entrada. Pagamentos no cartão de crédito parcelado têm juros simulados
        de 2,99% ao mês, exibidos antes da confirmação. A criação de arte, quando contratada, custa
        R$ 40,00 e é somada ao total.
      </p>
      <p>
        <strong>Arte:</strong> você pode enviar o arquivo da sua arte ou contratar a criação. A
        produção só começa depois da aprovação do layout. Confira textos, telefones e cores antes de
        aprovar: após a aprovação, alterações podem gerar custo e novo prazo.
      </p>
      <p>
        <strong>Prazo e entrega:</strong> o prazo de produção é o informado em cada produto ou
        variação, contado em dias corridos após a aprovação da arte e do sinal. Você escolhe entrega
        no endereço ou retirada em um dos pontos cadastrados.
      </p>
      <h3 className="font-bold text-neutral-900">Política de Privacidade (LGPD)</h3>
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
        senha (senhas guardadas apenas como hash). Somente a equipe autorizada da CardGraf SG acessa
        os pedidos.
      </p>
      <p>
        <strong>Seus direitos:</strong> você pode pedir acesso, correção ou exclusão dos seus dados
        pessoais, e revogar este consentimento, pelo WhatsApp (81) 99658-7414. Pedidos já produzidos
        podem ser mantidos pelo prazo legal/fiscal aplicável.
      </p>
      <p className="text-xs text-neutral-500">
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
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
      role="alertdialog"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-xl">
        <h2 className="mb-3 text-lg font-black">Termos de Uso e Privacidade (LGPD)</h2>
        <TextoTermos />
        <Botao className="mt-4 w-full py-3" onClick={aoAceitar} disabled={aceitando}>
          {aceitando
            ? 'Registrando aceite...'
            : 'Li e aceito os Termos e a Política de Privacidade'}
        </Botao>
      </div>
    </div>
  );
}
