import { useCallback, useEffect, useRef, useState } from 'react';
import { productsService, statusesService } from '../services/cardgrafService';
import type { Produto, StatusPersonalizado, Usuario } from '../types';
import { useToasts } from '../components/Toasts';
import { ApiError } from '../services/apiClient';

/**
 * Carrega produtos e status personalizados (base de quase todas as telas).
 * O catálogo é público (vitrine do visitante), então produtos carregam
 * mesmo sem login; status personalizados só com login. Ao entrar, tudo
 * recarrega (o catálogo logado traz o DTO completo).
 */
export function useProdutosEStatus(usuario: Usuario | null) {
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [personalizados, setPersonalizados] = useState<StatusPersonalizado[]>([]);
  const toasts = useToasts();
  const logadoRef = useRef(Boolean(usuario));
  logadoRef.current = Boolean(usuario);

  const precisaTrocarSenha = usuario?.mustChangePassword === true;
  const recarregar = useCallback(async () => {
    // Senha temporária (3B): o token só acessa /me e a troca de senha;
    // não buscar catálogo/status antes de trocar (só geraria 403).
    if (precisaTrocarSenha) return;
    try {
      const respostaProdutos = await productsService.listar();
      setProdutos(respostaProdutos.products);
      if (logadoRef.current) {
        const respostaStatus = await statusesService.listar();
        setPersonalizados(respostaStatus.statuses);
      }
    } catch (erro) {
      // Sessão expirada: o apiClient já limpou a sessão e o App leva
      // ao login; repetir o aviso aqui só empilhava erro na tela.
      if (
        erro instanceof ApiError &&
        (erro.codigo === 'NAO_AUTENTICADO' || erro.codigo === 'SENHA_TEMPORARIA_TROCA_OBRIGATORIA')
      )
        return;
      toasts.erro(erro, 'Não foi possível carregar produtos e status');
    }
  }, [toasts, precisaTrocarSenha]);

  useEffect(() => {
    void recarregar();
    // mustChangePassword na dependência: ao trocar a senha (mesmo id),
    // o catálogo carrega e libera o sistema sem precisar recarregar.
  }, [usuario?.id, precisaTrocarSenha, recarregar]);

  return { produtos, personalizados, recarregar };
}
