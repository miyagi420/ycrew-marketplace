import type { Session } from '@supabase/supabase-js';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';

import { supabase } from './supabase';

export type AppRole = 'CREW' | 'OWNER' | 'AGENCY' | 'ADMIN';

interface AuthContextValue {
  session: Session | null;
  role: AppRole | null;
  loading: boolean;
  /** `needsConfirmation` is true when the project requires email confirmation (no session yet). */
  signUp: (
    email: string,
    password: string,
    role: AppRole,
    name: string,
  ) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/** Work to do while the session is still valid, e.g. forgetting this device's push token. */
const signOutHooks = new Set<() => Promise<void>>();
export function addSignOutHook(fn: () => Promise<void>) {
  signOutHooks.add(fn);
}

/** Employer-side roles (hiring area). */
export const isEmployerRole = (r: AppRole | null | undefined) => r === 'OWNER' || r === 'AGENCY';

const asRole = (r: unknown): AppRole | null =>
  r === 'CREW' || r === 'OWNER' || r === 'AGENCY' || r === 'ADMIN' ? r : null;

/**
 * The role comes from the server-managed `public.users` row, never from
 * `user_metadata` (which the user can edit with `auth.updateUser`) — S8.
 */
async function fetchRole(userId: string): Promise<AppRole | null> {
  // The users row is written by a sign-up trigger; retry briefly in case a
  // brand-new session races it or the network blips.
  for (const delay of [0, 300, 900]) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const { data, error } = await supabase.from('users').select('role').eq('id', userId).maybeSingle();
    if (!error && data) return asRole(data.role);
  }
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let latest = 0;
    const apply = async (next: Session | null) => {
      const call = ++latest;
      const nextRole = next?.user ? await fetchRole(next.user.id) : null;
      // Ignore stale results if a newer auth event arrived meanwhile.
      if (!active || call !== latest) return;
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

  // Only role + name go into auth metadata (role is re-validated server-side).
  const signUp: AuthContextValue['signUp'] = async (email, password, role, name) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { role, name } },
    });
    return { error: error?.message ?? null, needsConfirmation: !error && !data.session };
  };

  const signIn: AuthContextValue['signIn'] = async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  };

  const signOut = async () => {
    for (const hook of signOutHooks) await hook().catch(() => {});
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
