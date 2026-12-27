import { useEffect, useState } from 'react';
import { Botao, Campo, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import { useIdentidade } from '../contexts/IdentidadeContext';
import { instalacaoService } from '../services/cardgrafService';
import type { IdentidadeInstalacao } from '../types';

type CampoIdentidade = Exclude<
  keyof IdentidadeInstalacao,
  'installationId' | 'systemVersion' | 'catalogMode' | 'setupCompletedAt'
>;

const FUSOS = [
  'America/Sao_Paulo',
  'America/Recife',
  'America/Fortaleza',
  'America/Bahia',
  'America/Belem',
  'America/Manaus',
  'America/Cuiaba',
  'America/Campo_Grande',
  'America/Porto_Velho',
  'America/Boa_Vista',
  'America/Rio_Branco',
  'America/Noronha',
];

/**
 * Identidade da instalação (5A): seção própria do Personalizar, fora
 * do rascunho visual. Só aparece com `site.identidade`; o servidor
 * confere a permissão de novo ao ler e ao salvar.
 */
export function IdentidadeInstalacaoForm() {
  const toasts = useToasts();
  const { identidade, atualizarIdentidade } = useIdentidade();
  const [form, setForm] = useState<IdentidadeInstalacao | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let ativo = true;
    instalacaoService
      .configuracao()
      .then((r) => {
        if (ativo) setForm(r.installation);
      })
      .catch((e) => {
        if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível carregar.');
      });
    return () => {
      ativo = false;
    };
  }, []);

  if (erro) {
    return (
      <section className="cg-card min-w-0 space-y-2 rounded-3xl p-4 shadow sm:p-5" aria-label="Identidade da instalação">
        <h3 className="cg-titulo">Identidade da instalação</h3>
        <p className="cg-descricao" role="alert">{erro}</p>
      </section>
    );
  }
  if (!form) {
    return (
      <section className="cg-card min-w-0 space-y-2 rounded-3xl p-4 shadow sm:p-5" aria-label="Identidade da instalação">
        <h3 className="cg-titulo">Identidade da instalação</h3>
        <p className="cg-descricao">Carregando identidade da instalação...</p>
      </section>
    );
  }

  const campo = (chave: CampoIdentidade) => ({
    value: form[chave],
    onChange: (
      e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
    ) => setForm({ ...form, [chave]: e.target.value }),
  });

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!form || salvando) return;
    // Lê todos os valores antes de desabilitar qualquer campo.
    const dados = { ...form };
    if (!dados.businessName.trim()) {
      toasts.erro(new Error('Informe o nome da gráfica.'), 'Nome da gráfica obrigatório');
      return;
    }
    setSalvando(true);
    try {
      const r = await instalacaoService.atualizar(dados);
      setForm(r.installation);
      atualizarIdentidade(r.installation);
      toasts.sucesso('Identidade da instalação salva! A tela já usa os novos dados.');
    } catch (erroSalvar) {
      toasts.erro(erroSalvar, 'Não foi possível salvar a identidade da instalação');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="cg-card min-w-0 space-y-3 rounded-3xl p-4 shadow sm:p-5" aria-label="Identidade da instalação">
      <div>
        <h3 className="cg-titulo">Identidade da instalação</h3>
        <p className="cg-descricao">
          Nome, contatos, cidade/fuso, prefixo dos pedidos novos e dados de termos, recibo e
          orçamento desta gráfica. Salvar aqui não apaga produtos, pedidos nem a personalização
          visual. Versão do sistema: {form.systemVersion || identidade.systemVersion}.
        </p>
      </div>
      <form onSubmit={salvar} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Campo rotulo="Nome da gráfica">
          <input className={classeInput} required maxLength={120} autoComplete="organization" {...campo('businessName')} />
        </Campo>
        <Campo rotulo="Nome curto (topo, e-mails e documentos)">
          <input className={classeInput} maxLength={60} {...campo('shortName')} />
        </Campo>
        <Campo rotulo="URL pública do sistema">
          <input className={classeInput} type="url" inputMode="url" placeholder="https://..." {...campo('publicUrl')} />
        </Campo>
        <Campo rotulo="WhatsApp da gráfica (com DDD)">
          <input className={classeInput} inputMode="tel" autoComplete="tel" placeholder="(81) 99999-9999" {...campo('whatsapp')} />
        </Campo>
        <Campo rotulo="Instagram">
          <input className={classeInput} placeholder="@sua-grafica" {...campo('instagram')} />
        </Campo>
        <Campo rotulo="Nome do remetente dos e-mails">
          <input className={classeInput} maxLength={120} {...campo('senderName')} />
        </Campo>
        <div className="min-w-0">
          <Campo rotulo="E-mail do remetente">
            <input className={classeInput} type="email" inputMode="email" placeholder="contato@exemplo.com" aria-describedby="ajuda-remetente-identidade" {...campo('senderEmail')} />
          </Campo>
          <p id="ajuda-remetente-identidade" className="cg-descricao mt-1">
            Trocar aqui não troca sozinho o remetente verificado do provedor de e-mail: o provedor
            precisa verificar/alinhar esse endereço antes de ele sair nos envios.
          </p>
        </div>
        <Campo rotulo="Cidade">
          <input className={classeInput} maxLength={80} autoComplete="address-level2" {...campo('city')} />
        </Campo>
        <Campo rotulo="UF">
          <input className={classeInput} maxLength={2} autoComplete="address-level1" placeholder="PE" {...campo('state')} />
        </Campo>
        <Campo rotulo="Fuso horário">
          <select className={classeInput} {...campo('timezone')}>
            {[...new Set([form.timezone, ...FUSOS])].map((fuso) => (
              <option key={fuso} value={fuso}>{fuso}</option>
            ))}
          </select>
        </Campo>
        <div className="min-w-0">
          <Campo rotulo="Prefixo dos pedidos novos">
            <input className={classeInput} maxLength={6} placeholder="PED" aria-describedby="ajuda-prefixo-identidade" {...campo('orderPrefix')} />
          </Campo>
          <p id="ajuda-prefixo-identidade" className="cg-descricao mt-1">
            Vale só para pedidos novos. Pedidos antigos mantêm o código que já têm.
          </p>
        </div>
        <Campo rotulo="Razão social (termos/recibo/orçamento)">
          <input className={classeInput} maxLength={160} {...campo('legalName')} />
        </Campo>
        <Campo rotulo="Documento da gráfica (CPF/CNPJ)">
          <input className={classeInput} maxLength={40} {...campo('document')} />
        </Campo>
        <div className="sm:col-span-2">
          <Campo rotulo="Endereço da gráfica">
            <input className={classeInput} maxLength={300} autoComplete="street-address" {...campo('address')} />
          </Campo>
        </div>
        <div className="sm:col-span-2">
          <Campo rotulo="Observações para os termos">
            <textarea className={classeInput} rows={3} maxLength={1000} {...campo('termsNotes')} />
          </Campo>
        </div>
        <div className="sm:col-span-2">
          <Botao type="submit" className="min-h-11 w-full sm:w-auto" disabled={salvando}>
            {salvando ? 'Salvando identidade...' : 'Salvar identidade da instalação'}
          </Botao>
        </div>
      </form>
    </section>
  );
}
