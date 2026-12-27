/**
 * Rodapé editável pela administradora (textos, links, formas de
 * pagamento, avisos e cores). Vive como JSON dentro da aparência
 * (settings), igual à vitrine: sem tabela nova, defaults na leitura e
 * normalização defensiva para JSON antigo/corrompido nunca quebrar a
 * tela. Os destinos dos links são fixos (rotas reais do sistema); a
 * administradora edita rótulo e visibilidade — nada de link morto.
 */
import {
  cidadeUfIdentidade,
  normalizarIdentidade,
  type IdentidadeInstalacao,
} from '@cardgraf/regras/identidade';

export type DestinoLinkInstitucional = 'inicio' | 'fale_conosco' | 'politicas' | 'balcoes';
export type DestinoLinkMinhaConta = 'meus_dados' | 'pagamentos' | 'meus_pedidos' | 'carrinho';

export interface LinkRodape<D extends string = string> {
  destino: D;
  rotulo: string;
  visivel: boolean;
}

export interface RodapeConfig {
  tituloInstitucional: string;
  linksInstitucional: LinkRodape<DestinoLinkInstitucional>[];
  tituloMinhaConta: string;
  linksMinhaConta: LinkRodape<DestinoLinkMinhaConta>[];
  tituloFale: string;
  textoFale: string;
  endereco: string;
  horario: string;
  rotuloWhatsapp: string;
  instagram: string;
  mostrarInstagram: boolean;
  tituloPagamento: string;
  formasPagamento: string[];
  tituloEntrega: string;
  textoEntrega: string;
  textoPrazoEntrega: string;
  rotuloBalcoes: string;
  nomeMarca: string;
  avisoPrazo: string;
  avisoImpressao: string;
  /** Aceita o marcador {ano}, trocado pelo ano atual na tela. */
  textoDireitos: string;
  corFundo: string;
  corTexto: string;
  corTitulo: string;
  corLink: string;
}

export const AVISO_PRAZO_PRODUCAO =
  'O prazo de produção conta após a aprovação da arte e confirmação de pagamento.';
export const AVISO_IMPRESSAO_50 =
  'O pedido só é colocado para impressão após o pagamento de no mínimo 50% do valor total.';

export const LIMITES_RODAPE = {
  tituloCaracteres: 60,
  rotuloCaracteres: 80,
  textoCaracteres: 300,
  formasPagamento: 10,
  formaCaracteres: 40,
} as const;

export function rodapePadrao(identidade?: Partial<IdentidadeInstalacao>): RodapeConfig {
  const grafica = normalizarIdentidade(identidade);
  const cidadeUf = cidadeUfIdentidade(grafica);
  return {
    tituloInstitucional: 'Institucional',
    linksInstitucional: [
      { destino: 'inicio', rotulo: 'Início', visivel: true },
      { destino: 'fale_conosco', rotulo: 'Fale conosco', visivel: true },
      { destino: 'politicas', rotulo: 'Políticas de uso e privacidade', visivel: true },
      { destino: 'balcoes', rotulo: 'Balcões / pontos de retirada', visivel: true },
    ],
    tituloMinhaConta: 'Minha conta',
    linksMinhaConta: [
      { destino: 'meus_dados', rotulo: 'Meus dados', visivel: true },
      { destino: 'pagamentos', rotulo: 'Pagamentos', visivel: true },
      { destino: 'meus_pedidos', rotulo: 'Meus pedidos', visivel: true },
      { destino: 'carrinho', rotulo: 'Carrinho', visivel: true },
    ],
    tituloFale: 'Fale com a gente',
    textoFale: `Gráfica online${cidadeUf ? ` • ${cidadeUf}` : ''}`,
    endereco: grafica.address,
    horario: '',
    rotuloWhatsapp: 'Fale por WhatsApp',
    instagram: grafica.instagram,
    mostrarInstagram: Boolean(grafica.instagram),
    tituloPagamento: 'Pagamento',
    formasPagamento: [
      'Pix',
      'Dinheiro',
      'Cartão de crédito',
      'Cartão de débito',
      'Transferência',
      'Boleto',
    ],
    tituloEntrega: 'Entrega',
    textoEntrega:
      'Entrega no endereço informado no pedido ou retirada em um balcão/ponto de retirada.',
    textoPrazoEntrega: AVISO_PRAZO_PRODUCAO,
    rotuloBalcoes: 'Ver balcões / pontos de retirada',
    nomeMarca: grafica.shortName.toUpperCase(),
    avisoPrazo: AVISO_PRAZO_PRODUCAO,
    avisoImpressao: AVISO_IMPRESSAO_50,
    textoDireitos: `© {ano} ${grafica.shortName}`,
    corFundo: '#111111',
    corTexto: '#ffffff',
    corTitulo: '#ffffff',
    corLink: '#ffffff',
  };
}

const texto = (valor: unknown, padrao: string, teto: number): string =>
  typeof valor === 'string' ? valor.trim().slice(0, teto) : padrao;
const cor = (valor: unknown, padrao: string): string =>
  typeof valor === 'string' && /^#[0-9a-fA-F]{6}$/.test(valor) ? valor : padrao;

function normalizarLinks<D extends string>(
  bruto: unknown,
  padrao: LinkRodape<D>[],
): LinkRodape<D>[] {
  if (!Array.isArray(bruto)) return padrao.map((l) => ({ ...l }));
  const porDestino = new Map<string, Record<string, unknown>>();
  for (const item of bruto) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const destino = (item as Record<string, unknown>).destino;
      if (typeof destino === 'string') porDestino.set(destino, item as Record<string, unknown>);
    }
  }
  // Destinos são fixos e na ordem padrão: destino desconhecido é
  // ignorado e destino ausente volta com o padrão (link nunca some
  // por JSON incompleto; esconder é visivel=false, decisão da adm).
  return padrao.map((item) => {
    const salvo = porDestino.get(item.destino);
    if (!salvo) return { ...item };
    return {
      destino: item.destino,
      rotulo: texto(salvo.rotulo, item.rotulo, LIMITES_RODAPE.rotuloCaracteres) || item.rotulo,
      visivel: salvo.visivel !== false,
    };
  });
}

/**
 * Normaliza o rodapé salvo (ou ausente, no JSON antigo): completa com o
 * padrão, respeita textos vazios que a adm apagou de propósito nos
 * campos livres e corta nos tetos. `legado` traz os campos antigos da
 * aparência (rodapeEndereco/Horario/TextoEntrega/corRodape), que
 * preenchem o rodapé quando ele ainda não existe.
 */
export function normalizarRodape(
  bruto: unknown,
  legado?: {
    rodapeEndereco?: unknown;
    rodapeHorario?: unknown;
    rodapeTextoEntrega?: unknown;
    corRodape?: unknown;
  },
  identidade?: Partial<IdentidadeInstalacao>,
): RodapeConfig {
  const padrao = rodapePadrao(identidade);
  const r = (bruto && typeof bruto === 'object' && !Array.isArray(bruto) ? bruto : {}) as Record<
    string,
    unknown
  >;
  const temRodape = bruto != null && typeof bruto === 'object' && !Array.isArray(bruto);

  const formas: string[] = [];
  if (Array.isArray(r.formasPagamento)) {
    const vistas = new Set<string>();
    for (const forma of r.formasPagamento) {
      const nome = texto(forma, '', LIMITES_RODAPE.formaCaracteres);
      const chave = nome.toLowerCase();
      if (!nome || vistas.has(chave)) continue;
      vistas.add(chave);
      formas.push(nome);
      if (formas.length >= LIMITES_RODAPE.formasPagamento) break;
    }
  }

  return {
    tituloInstitucional: texto(r.tituloInstitucional, padrao.tituloInstitucional, 60),
    linksInstitucional: normalizarLinks(r.linksInstitucional, padrao.linksInstitucional),
    tituloMinhaConta: texto(r.tituloMinhaConta, padrao.tituloMinhaConta, 60),
    linksMinhaConta: normalizarLinks(r.linksMinhaConta, padrao.linksMinhaConta),
    tituloFale: texto(r.tituloFale, padrao.tituloFale, 60),
    textoFale: texto(r.textoFale, padrao.textoFale, 200),
    endereco: temRodape ? texto(r.endereco, '', 200) : texto(legado?.rodapeEndereco, '', 200),
    horario: temRodape ? texto(r.horario, '', 120) : texto(legado?.rodapeHorario, '', 120),
    rotuloWhatsapp: texto(r.rotuloWhatsapp, padrao.rotuloWhatsapp, 60) || padrao.rotuloWhatsapp,
    instagram: texto(r.instagram, padrao.instagram, 60),
    mostrarInstagram: r.mostrarInstagram !== false,
    tituloPagamento: texto(r.tituloPagamento, padrao.tituloPagamento, 60),
    formasPagamento: Array.isArray(r.formasPagamento) ? formas : [...padrao.formasPagamento],
    tituloEntrega: texto(r.tituloEntrega, padrao.tituloEntrega, 60),
    textoEntrega: temRodape
      ? texto(r.textoEntrega, padrao.textoEntrega, 300)
      : texto(legado?.rodapeTextoEntrega, '', 300) || padrao.textoEntrega,
    textoPrazoEntrega: texto(r.textoPrazoEntrega, padrao.textoPrazoEntrega, 300),
    rotuloBalcoes: texto(r.rotuloBalcoes, padrao.rotuloBalcoes, 80),
    nomeMarca: texto(r.nomeMarca, padrao.nomeMarca, 60) || padrao.nomeMarca,
    avisoPrazo: texto(r.avisoPrazo, padrao.avisoPrazo, 300),
    avisoImpressao: texto(r.avisoImpressao, padrao.avisoImpressao, 300),
    textoDireitos: texto(r.textoDireitos, padrao.textoDireitos, 120),
    corFundo: cor(r.corFundo, cor(legado?.corRodape, padrao.corFundo)),
    corTexto: cor(r.corTexto, padrao.corTexto),
    corTitulo: cor(r.corTitulo, padrao.corTitulo),
    corLink: cor(r.corLink, padrao.corLink),
  };
}
