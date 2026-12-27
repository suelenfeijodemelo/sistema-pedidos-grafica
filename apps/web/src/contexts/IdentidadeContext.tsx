import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { IdentidadeInstalacao } from '@cardgraf/regras/identidade';
import { instalacaoService } from '../services/cardgrafService';
import {
  ICONE_INSTALACAO_URL,
  MANIFEST_INSTALACAO_URL,
  assinarIdentidade,
  definirIdentidadeAtual,
  identidadeAtual,
} from '../utils/identidade-atual';

interface ValorIdentidade {
  identidade: IdentidadeInstalacao;
  atualizarIdentidade: (identidade: Partial<IdentidadeInstalacao>) => void;
  recarregarIdentidade: () => Promise<void>;
}

const Contexto = createContext<ValorIdentidade>({
  identidade: identidadeAtual(),
  atualizarIdentidade: () => undefined,
  recarregarIdentidade: async () => undefined,
});

function aplicarDocumento(identidade: IdentidadeInstalacao) {
  document.title = `${identidade.businessName} — Pedidos e orçamentos`;
  const definirMeta = (seletor: string, conteudo: string) => {
    document.querySelector<HTMLMetaElement>(seletor)?.setAttribute('content', conteudo);
  };
  definirMeta(
    'meta[name="description"]',
    `Pedidos e orçamentos da ${identidade.businessName}.`,
  );
  definirMeta('meta[name="application-name"]', identidade.shortName);
  definirMeta('meta[name="apple-mobile-web-app-title"]', identidade.shortName);
  document
    .querySelector<HTMLLinkElement>('link[rel="icon"]')
    ?.setAttribute('href', ICONE_INSTALACAO_URL);
  document
    .querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')
    ?.setAttribute('href', ICONE_INSTALACAO_URL);
  document
    .querySelector<HTMLLinkElement>('link[rel="manifest"]')
    ?.setAttribute('href', MANIFEST_INSTALACAO_URL);
}

export function IdentidadeProvider({ children }: { children: ReactNode }) {
  const identidade = useSyncExternalStore(assinarIdentidade, identidadeAtual, identidadeAtual);
  const [, setVersao] = useState(0);

  const recarregarIdentidade = async () => {
    try {
      const resposta = await instalacaoService.publica();
      definirIdentidadeAtual(resposta.installation);
    } catch {
      // Sem resposta, mantém o padrão neutro/atual sem travar a tela.
    }
  };

  useEffect(() => {
    void recarregarIdentidade();
  }, []);

  useEffect(() => {
    aplicarDocumento(identidade);
  }, [identidade]);

  return (
    <Contexto.Provider
      value={{
        identidade,
        atualizarIdentidade: (nova) => {
          definirIdentidadeAtual(nova);
          setVersao((v) => v + 1);
        },
        recarregarIdentidade,
      }}
    >
      {children}
    </Contexto.Provider>
  );
}

export function useIdentidade(): ValorIdentidade {
  return useContext(Contexto);
}
