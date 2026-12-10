import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useDbVersion } from '@/hooks/use-db-version';
import * as auth from '@/lib/backend/auth';
import { db } from '@/lib/backend/db';
import { startSimulator, stopSimulator } from '@/lib/backend/simulator';
import { secureStorage } from '@/lib/secure-storage';
import type { CurrentUser } from '@/lib/types';

const TOKEN_KEY = 'oys.session';

type AuthContextValue = {
  status: 'loading' | 'ready';
  token: string | null;
  user: CurrentUser | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: auth.RegisterInput) => Promise<void>;
  signOut: () => Promise<void>;
  resetDemo: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  // El usuario se lee de un store externo: el React Compiler no puede ver esa dependencia.
  'use no memo';
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [token, setToken] = useState<string | null>(null);
  const version = useDbVersion();

  // El usuario se recalcula con cada cambio en la base (perfil, sesión revocada, etc.).
  const user = useMemo(() => {
    void version;
    return auth.getCurrentUser(token);
  }, [token, version]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await db.load();
      const saved = await secureStorage.get(TOKEN_KEY);
      if (saved) {
        try {
          await auth.restoreSession(saved);
          if (!cancelled) setToken(saved);
        } catch {
          await secureStorage.remove(TOKEN_KEY);
        }
      }
      if (!cancelled) setStatus('ready');
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    return startSimulator(userId);
  }, [userId]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      token,
      user,
      async signIn(email, password) {
        const result = await auth.login(email, password);
        await secureStorage.set(TOKEN_KEY, result.token);
        setToken(result.token);
      },
      async signUp(input) {
        const result = await auth.register(input);
        await secureStorage.set(TOKEN_KEY, result.token);
        setToken(result.token);
      },
      async signOut() {
        stopSimulator();
        auth.logout(token);
        await secureStorage.remove(TOKEN_KEY);
        setToken(null);
      },
      async resetDemo() {
        stopSimulator();
        auth.logout(token);
        await secureStorage.remove(TOKEN_KEY);
        await db.reset();
        setToken(null);
      },
    }),
    [status, token, user],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth() {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}

/** Para pantallas privadas: garantiza usuario logueado. */
export function useSession() {
  const { token, user, ...rest } = useAuth();
  if (!user || !token) throw new Error('Pantalla privada sin sesión');
  return { token, user, ...rest };
}
