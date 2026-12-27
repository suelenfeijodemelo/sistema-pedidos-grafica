import { useId, useState } from 'react';
import { classeInput } from './ui';

/**
 * Campo de senha com mostrar/ocultar (Fase 1, Rodada 1): só muda o
 * tipo do input no aparelho de quem está digitando — a senha continua
 * indo para o servidor como antes e nunca é exibida para outra pessoa.
 * Usado no login/cadastro, em Meu perfil, na troca obrigatória da
 * senha temporária e na criação/redefinição pela administradora.
 */
export function InputSenha({
  value,
  onChange,
  autoComplete,
  required = false,
  disabled = false,
  autoFocus = false,
  ariaDescribedBy,
  rotuloMostrarOcultar = 'senha',
}: {
  value: string;
  onChange: (valor: string) => void;
  autoComplete: string;
  required?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  ariaDescribedBy?: string;
  /** Nome do campo p/ o botão, ex.: "senha temporária". */
  rotuloMostrarOcultar?: string;
}) {
  const [visivel, setVisivel] = useState(false);
  const idAjuda = useId();
  return (
    <span className="relative block min-w-0">
      <input
        type={visivel ? 'text' : 'password'}
        className={`${classeInput} pr-24`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        disabled={disabled}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
        aria-describedby={[ariaDescribedBy, idAjuda].filter(Boolean).join(' ') || undefined}
      />
      <span id={idAjuda} className="sr-only">
        Campo de {rotuloMostrarOcultar}. Use o botão ao lado para mostrar ou ocultar o que foi
        digitado.
      </span>
      <button
        type="button"
        onClick={() => setVisivel((v) => !v)}
        disabled={disabled}
        aria-label={visivel ? `Ocultar ${rotuloMostrarOcultar}` : `Mostrar ${rotuloMostrarOcultar}`}
        aria-pressed={visivel}
        className="absolute top-1/2 right-2 min-h-11 -translate-y-1/2 rounded-lg px-2 text-sm font-bold cg-texto-primaria underline disabled:opacity-50"
      >
        {visivel ? 'Ocultar' : 'Mostrar'}
      </button>
    </span>
  );
}
