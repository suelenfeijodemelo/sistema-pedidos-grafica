import type { Dispatch, SetStateAction } from 'react';
import { Rodape, type AcoesRodape } from './Rodape';
import { FaixaTopo } from './Vitrine';
import { TelaLogin } from '../pages/TelaLogin';
import type { Aparencia, Usuario } from '../types';
import type { AbaCliente } from './app-base';
import { variaveisTema } from '../utils/tema';

interface Props {
  aparencia: Aparencia | null;
  acoesRodapeLogin: AcoesRodape;
  carrinhoSalvo: number[];
  setUsuario: Dispatch<SetStateAction<Usuario | null>>;
  setTelaVisitante: Dispatch<SetStateAction<'boas-vindas' | 'login'>>;
  setAba: Dispatch<SetStateAction<string>>;
  setAbaCliente: Dispatch<SetStateAction<AbaCliente>>;
}

/**
 * Casca da tela de entrar do visitante (Passo 12, Rodada 4): faixa,
 * login/cadastro e rodapé — é o rodapé que traz o único "Fale por
 * WhatsApp" da tela. JSX movido na íntegra do App.tsx.
 */
export function CascaLogin({
  aparencia,
  acoesRodapeLogin,
  carrinhoSalvo,
  setUsuario,
  setTelaVisitante,
  setAba,
  setAbaCliente,
}: Props) {
  return (
    <div className="cg-container flex min-h-screen flex-col" style={variaveisTema(aparencia)}>
      <div className="-mx-[clamp(0.75rem,2.5vw,2.5rem)]">
        <FaixaTopo aparencia={aparencia} />
      </div>
      <div className="flex flex-1 flex-col justify-center">
        <TelaLogin
          aoEntrar={(u) => {
            setUsuario(u);
            setTelaVisitante('boas-vindas');
            if (u.role !== 'cliente') setAba('inicio');
            // Carrinho do visitante restaurado: cliente cai no finalizar.
            if (u.role === 'cliente' && carrinhoSalvo.length > 0) setAbaCliente('pedir');
          }}
          aoVoltar={() => setTelaVisitante('boas-vindas')}
          itensCarrinho={carrinhoSalvo.length}
          logoUrl={aparencia?.logoUrl}
        />
      </div>
      <Rodape aparencia={aparencia} acoes={acoesRodapeLogin} />
    </div>
  );
}
