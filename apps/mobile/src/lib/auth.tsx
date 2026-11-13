import type { Session } from '@supabase/supabase-js';
import type { MeResponse } from '@pawpilot/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiError } from './api';
import { supabase } from './supabase';
import { unregisterPush } from './notifications';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  session: Session | null;
  me: MeResponse | null;
  meError: string | null;
  refreshMe: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<Status>(supabase ? 'loading' : 'signedOut');
  const [me, setMe] = useState<MeResponse | null>(null);
  const [meError, setMeError] = useState<string | null>(null);

  const refreshMe = useCallback(async () => {
    try {
      setMe(await api<MeResponse>('/me'));
      setMeError(null);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'UNAUTHENTICATED') {
        await supabase?.auth.signOut({ scope: 'local' });
        return;
      }
      setMeError(e instanceof ApiError ? e.message : 'We couldn’t load your account.');
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setStatus(data.session ? 'signedIn' : 'signedOut');
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setStatus(s ? 'signedIn' : 'signedOut');
      if (!s) setMe(null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (status === 'signedIn') void refreshMe();
  }, [status, refreshMe]);

  const signOut = useCallback(async () => {
    await unregisterPush().catch(() => {});
    await supabase?.auth.signOut({ scope: 'local' });
    setMe(null);
  }, []);

  const value = useMemo(
    () => ({ status, session, me, meError, refreshMe, signOut }),
    [status, session, me, meError, refreshMe, signOut],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
