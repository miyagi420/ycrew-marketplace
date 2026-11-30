import type { Session } from '@supabase/supabase-js';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';

import { supabase } from './supabase';

export type AppRole = 'CREW' | 'OWNER' | 'AGENCY' | 'ADMIN';

interface AuthContextValue {
  session: Session | null;
  role: AppRole | null;
  loading: boolean;
  signUp: (
    email: string,
    password: string,
    role: AppRole,
    name: string,
    extra?: Record<string, unknown>,
  ) => Promise<{ error: string | null }>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const asRole = (r: unknown): AppRole | null =>
  r === 'CREW' || r === 'OWNER' || r === 'AGENCY' || r === 'ADMIN' ? r : null;

/**
 * The role comes from the server-managed `public.users` row, never from
 * `user_metadata` (which the user can edit with `auth.updateUser`) — S8.
 */
async function fetchRole(userId: string): Promise<AppRole | null> {
  const { data } = await supabase.from('users').select('role').eq('id', userId).maybeSingle();
  return asRole(data?.role);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const apply = async (next: Session | null) => {
      const nextRole = next?.user ? await fetchRole(next.user.id) : null;
      if (!active) return;
      setSession(next);
      setRole(nextRole);
      setLoading(false);
    };
    supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      // Defer: supabase-js warns against awaiting other calls inside this callback.
      setTimeout(() => apply(next), 0);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signUp: AuthContextValue['signUp'] = async (email, password, role, name, extra) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { role, name, ...(extra ?? {}) } },
    });
    return { error: error?.message ?? null };
  };

  const signIn: AuthContextValue['signIn'] = async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ session, role, loading, signUp, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
