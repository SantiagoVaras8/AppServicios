import { useMemo, useState } from 'react';

import { useDbVersion } from '@/hooks/use-db-version';
import { ApiError, errorMessage } from '@/lib/backend';
import { useAuth } from '@/providers/auth-provider';

type QueryResult<T> = { data: T; error: null } | { data: null; error: ApiError };

function toApiError(e: unknown) {
  return e instanceof ApiError ? e : new ApiError(errorMessage(e), 'invalid');
}

/**
 * Lectura reactiva: se vuelve a calcular cuando cambia la base de datos.
 * 'use no memo': el React Compiler no ve que `version` es dependencia (la lectura
 * es externa a React) y reutilizaría resultados viejos.
 */
export function useQuery<T>(fn: (token: string | null) => T): QueryResult<T> {
  'use no memo';
  const { token } = useAuth();
  const version = useDbVersion();
  return useMemo(() => {
    void version;
    try {
      return { data: fn(token), error: null };
    } catch (e) {
      return { data: null, error: toApiError(e) };
    }
  }, [fn, token, version]);
}

/** Escritura con estado de carga y error. */
export function useAction<A extends unknown[], R>(fn: (token: string | null, ...args: A) => R | Promise<R>) {
  const { token } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function run(...args: A): Promise<R | undefined> {
    setPending(true);
    setError(null);
    try {
      return await fn(token, ...args);
    } catch (e) {
      setError(toApiError(e));
      return undefined;
    } finally {
      setPending(false);
    }
  }

  return { run, pending, error, clearError: () => setError(null) };
}
