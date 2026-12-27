import { useState } from 'react';
import type { Pedido } from '../types';
import {
  AVISO_COMPROVANTE_PIX,
  dataBR,
  descricaoItemPedido,
  linhasAcabamentosPedido,
  linhasCriacaoArte,
  linkWhatsApp,
  reais,
  textoPrazoEntrega,
  temPixComValor,
  textoEntrada,
  textoAPagarSegundaEntrada,
  textoFaltaPagar,
  textoImpressaoApos50,
  textoOrcamento,
} from '../utils/format';
import { useIdentidade } from '../contexts/IdentidadeContext';
import { ICONE_INSTALACAO_URL } from '../utils/identidade-atual';
import { cidadeUfIdentidade, linhasContatoIdentidade } from '@cardgraf/regras/identidade';
import { Botao, classeModal, classeModalFundo } from './ui';
import { FluxoPedido } from './FluxoPedido';
import { useToasts } from './Toasts';

/** Orçamento gerado: WhatsApp, PDF (imprimir), imagem e compartilhar. */
export function ModalOrcamento({ pedido, fechar }: { pedido: Pedido; fechar: () => void }) {
  const { identidade } = useIdentidade();
  const cidadeUf = cidadeUfIdentidade(identidade);
  const texto = textoOrcamento(pedido, identidade);
  const [aviso, setAviso] = useState('');
  const toasts = useToasts();

  async function copiar() {
    await navigator.clipboard
      .writeText(texto)
      .catch((erro) => toasts.erro(erro, 'Não foi possível copiar'));
    setAviso('Texto do orçamento copiado!');
  }

  /** Gera uma imagem do orçamento desenhando num canvas (sem biblioteca extra). */
  function baixarImagem() {
    const linhas = texto.replace(/\*/g, '').split('\n');
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 120 + linhas.length * 34;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#111111';
    ctx.fillRect(0, 0, canvas.width, 90);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px Arial';
    ctx.fillText(identidade.shortName.toUpperCase(), 150, 58);
    const logo = new Image();
    logo.src = ICONE_INSTALACAO_URL;
    try {
      ctx.drawImage(logo, 30, 8, 74, 74);
    } catch {
      // sem logo no canvas, o texto continua valendo
    }
    ctx.fillStyle = '#111111';
    ctx.font = '24px Arial';
    linhas.forEach((linha, i) => ctx.fillText(linha, 40, 140 + i * 34));
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `orcamento-${pedido.code}.png`;
    link.click();
    setAviso('Imagem do orçamento baixada!');
  }

  async function compartilhar() {
    if (navigator.share) {
      await navigator
        .share({ title: `Orçamento ${pedido.code} — ${identidade.shortName}`, text: texto })
        .catch(() => undefined); // cancelar o compartilhamento não é erro
    } else {
      await copiar();
    }
  }

  return (
    <div
      className={`${classeModalFundo} z-50 items-end bg-black/60 sm:items-center`}
      onClick={fechar}
    >
      <div
        className={`${classeModal('xl')} rounded-3xl bg-white p-4 text-neutral-900 sm:p-5`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          id="orcamento-imprimir"
          className="min-w-0 rounded-2xl border-2 border-neutral-900 p-4 break-words sm:p-5"
        >
          <div className="text-center">
            <img
              src={ICONE_INSTALACAO_URL}
              alt={`Logomarca ${identidade.shortName} — Gráfica Online`}
              className="mx-auto h-20 w-20 rounded-3xl object-cover sm:h-28 sm:w-28"
            />
            <div className="mt-2 text-2xl font-black">
{identidade.shortName}
            </div>
            <div className="text-sm font-semibold text-[#ff2e88]">Gráfica Online{cidadeUf ? ` • ${cidadeUf}` : ''}</div>
            {identidade.instagram && <div className="text-sm text-neutral-500">{identidade.instagram}</div>}
          </div>
          <hr className="my-4" />
          <p className="font-bold">ORÇAMENTO {pedido.code}</p>
          <p>
            Cliente: <strong>{pedido.clientName}</strong>
          </p>
          {pedido.document && <p>CPF/CNPJ: {pedido.document}</p>}
          {pedido.address && <p>Endereço: {pedido.address}</p>}
          {(pedido.cep || pedido.addressNumber || pedido.addressReference) && (
            <p>
              {[
                pedido.cep ? `CEP: ${pedido.cep}` : '',
                pedido.addressNumber ? `Número: ${pedido.addressNumber}` : '',
                pedido.addressReference ? `Referência: ${pedido.addressReference}` : '',
              ]
                .filter(Boolean)
                .join(' • ')}
            </p>
          )}
          <div className="mt-3 space-y-1">
            {pedido.items.map((i) => (
              <div key={i.id} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
                <span>{descricaoItemPedido(i)}</span>
                <strong>{reais(i.totalCents)}</strong>
              </div>
            ))}
          </div>
          <hr className="my-3" />
          <div className="flex flex-wrap justify-between gap-x-3">
            <span>Subtotal</span>
            <span>{reais(pedido.subtotalCents)}</span>
          </div>
          {(pedido.tierDiscountCents ?? 0) > 0 && (
            <div className="flex flex-wrap justify-between gap-x-3 font-semibold">
              <span>Desconto das faixas por quantidade</span>
              <span>-{reais(pedido.tierDiscountCents ?? 0)}</span>
            </div>
          )}
          {(pedido.globalDiscountCents ?? 0) > 0 && (
            <div className="flex flex-wrap justify-between gap-x-3 font-semibold">
              <span>Desconto geral por quantidade</span>
              <span>-{reais(pedido.globalDiscountCents ?? 0)}</span>
            </div>
          )}
          {pedido.discountCents > 0 &&
            !(pedido.tierDiscountCents ?? 0) &&
            !(pedido.globalDiscountCents ?? 0) && (
              <div className="flex flex-wrap justify-between gap-x-3 font-semibold">
                <span>Desconto por quantidade</span>
                <span>-{reais(pedido.discountCents)}</span>
              </div>
            )}
          {linhasAcabamentosPedido(pedido).map((linha, indice) => (
            <p key={`acabamento-${indice}-${linha}`}>{linha}</p>
          ))}
          {linhasCriacaoArte(pedido).map((linha, indice) => (
            <p key={`${indice}-${linha}`}>{linha}</p>
          ))}
          <div className="mt-2 flex flex-wrap justify-between gap-x-3 text-xl">
            <span className="font-black">TOTAL</span>
            <strong>{reais(pedido.totalCents)}</strong>
          </div>
          <p className="mt-1">
            {textoEntrada('1ª entrada (sinal)', {
              amountCents: pedido.entry1AmountCents,
              method: pedido.entry1Method,
              installments: pedido.entry1Installments,
              interestCents: pedido.entry1InterestCents,
              totalCents: pedido.entry1AmountCents + pedido.entry1InterestCents,
              installmentValueCents:
                pedido.entry1Installments > 0
                  ? Math.round(
                      (pedido.entry1AmountCents + pedido.entry1InterestCents) /
                        pedido.entry1Installments,
                    )
                  : 0,
            })}
          </p>
          {pedido.entry2AmountCents > 0 && (
            <p>
              {textoEntrada('2ª entrada (restante)', {
                amountCents: pedido.entry2AmountCents,
                method: pedido.entry2Method,
                installments: pedido.entry2Installments,
                interestCents: pedido.entry2InterestCents,
                totalCents: pedido.entry2AmountCents + pedido.entry2InterestCents,
                installmentValueCents:
                  pedido.entry2Installments > 0
                    ? Math.round(
                        (pedido.entry2AmountCents + pedido.entry2InterestCents) /
                          pedido.entry2Installments,
                      )
                    : 0,
              })}
            </p>
          )}
          {textoAPagarSegundaEntrada(pedido) && (
            <p className="break-words">{textoAPagarSegundaEntrada(pedido)}</p>
          )}
          {textoFaltaPagar(pedido) && (
            <p className="font-bold break-words">{textoFaltaPagar(pedido)}</p>
          )}
          <p className="break-words">
            {textoImpressaoApos50({
              entry1AmountCents: pedido.entry1AmountCents,
              totalCents: pedido.totalCents,
            })}
          </p>
          {temPixComValor([
            { amountCents: pedido.entry1AmountCents, method: pedido.entry1Method },
            { amountCents: pedido.entry2AmountCents, method: pedido.entry2Method },
          ]) && <p className="break-words">{AVISO_COMPROVANTE_PIX}</p>}
          {pedido.artOption === 'contratar' && (
            <p className="break-words">
              Criação de arte contratada: envio para aprovação em até 4 dias úteis (sábado e domingo
              não contam)
              {pedido.artApprovalDueDate ? ` — previsão: ${dataBR(pedido.artApprovalDueDate)}` : ''}
              . O designer entra em contato no WhatsApp em até 1 dia útil para receber os dados da
              arte
              {pedido.designerContactDueDate
                ? ` — previsão: ${dataBR(pedido.designerContactDueDate)}`
                : ''}
              .
            </p>
          )}
          {pedido.interestCents > 0 && (
            <p>Total com juros do cartão: {reais(pedido.amountDueCents)}</p>
          )}
          <p className="font-semibold break-words">{textoPrazoEntrega(pedido)}</p>
          <div className="mt-3">
            <FluxoPedido pedido={pedido} compacto simplificado />
          </div>
          <p>
            {pedido.deliveryType === 'retirada'
              ? `Retirada: ${pedido.pickupPointName || 'ponto a combinar'}`
              : 'Entrega no endereço do cliente'}
          </p>
          {linhasContatoIdentidade(identidade).length > 0 && (
            <p className="mt-3 text-center text-sm text-neutral-500">
              {linhasContatoIdentidade(identidade).join(' • ')}
            </p>
          )}
        </div>

        {aviso && (
          <p className="mt-3 rounded-xl bg-green-50 px-3 py-2 text-sm font-medium text-green-800">
            {aviso}
          </p>
        )}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <a
            href={linkWhatsApp(pedido.whatsapp, texto)}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl bg-[#1faa55] px-4 py-3 text-center font-bold text-white"
          >
            Enviar no WhatsApp do cliente
          </a>
          <Botao variante="preto" onClick={() => window.print()}>
            Baixar PDF
          </Botao>
          <Botao variante="claro" onClick={baixarImagem}>
            Baixar imagem
          </Botao>
          <Botao variante="claro" onClick={compartilhar}>
            Compartilhar
          </Botao>
          <Botao variante="claro" onClick={copiar}>
            Copiar texto
          </Botao>
          <Botao variante="claro" onClick={fechar}>
            Fechar
          </Botao>
        </div>
      </div>
    </div>
  );
}
