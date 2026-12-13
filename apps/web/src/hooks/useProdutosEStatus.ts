import { useCallback, useEffect, useState } from 'react';
import { productsService, statusesService } from '../services/cardgrafService';
import type { Produto, StatusPersonalizado, Usuario } from '../types';
import { useToasts } from '../components/Toasts';

/** Carrega produtos e status personalizados (base de quase todas as telas). */
export function useProdutosEStatus(usuario: Usuario | null) {
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [personalizados, setPersonalizados] = useState<StatusPersonalizado[]>([]);
  const toasts = useToasts();

  const recarregar = useCallback(async () => {
    try {
      const [respostaProdutos, respostaStatus] = await Promise.all([
        productsService.listar(),
        statusesService.listar(),
      ]);
      setProdutos(respostaProdutos.products);
      setPersonalizados(respostaStatus.statuses);
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível carregar produtos e status');
    }
  }, [toasts]);

  useEffect(() => {
    if (usuario) void recarregar();
  }, [usuario, recarregar]);

  return { produtos, personalizados, recarregar };
}
