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

  const recarregar = useCallback(async () => {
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
      if (erro instanceof ApiError && erro.codigo === 'NAO_AUTENTICADO') return;
      toasts.erro(erro, 'Não foi possível carregar produtos e status');
    }
  }, [toasts]);

  useEffect(() => {
    void recarregar();
  }, [usuario?.id, recarregar]);

  return { produtos, personalizados, recarregar };
}
