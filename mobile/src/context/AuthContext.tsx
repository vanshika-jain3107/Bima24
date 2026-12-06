import React, { createContext, useContext, useEffect, useState } from "react";
import { Session, User } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { supabase } from "../lib/supabase";
import { setAuthSessionCache } from "../lib/api";
import { log } from "../lib/logger";

const PROXY_SESSION_KEY = "bima24_proxy_session";

interface AuthContextType {
  session: Session | null;
  user: User | null;
  loading: boolean;
  setManualSession: (tokens: { access_token: string; refresh_token: string }, user: User) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  loading: true,
  setManualSession: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadSession = async () => {
      try {
        // 1. Check proxy session first (always fresh from our /api/auth/login or /api/auth/refresh)
        const savedProxy = await SecureStore.getItemAsync(PROXY_SESSION_KEY);
        if (savedProxy) {
          const parsed = JSON.parse(savedProxy) as Session;
          if (parsed?.access_token) {
            setAuthSessionCache(parsed);
            setSession(parsed);
            setLoading(false);
            return;
          }
        }

        // 2. Fallback to supabase-js session only if not expired
        const { data: { session: sbSession } } = await supabase.auth.getSession();
        if (sbSession) {
          const isExpired =
            typeof sbSession.expires_at === "number" &&
            sbSession.expires_at * 1000 < Date.now() - 30000;
          if (!isExpired) {
            setAuthSessionCache(sbSession);
            setSession(sbSession);
          } else {
            await supabase.auth.signOut({ scope: "local" }).catch(() => {});
          }
        }
      } catch (err) {
        log.error("Failed to load session", err);
      } finally {
        setLoading(false);
      }
    };

    loadSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "SIGNED_OUT") {
        setAuthSessionCache(null);
        setSession(null);
        SecureStore.deleteItemAsync(PROXY_SESSION_KEY).catch(() => {});
        setLoading(false);
        return;
      }
      if (nextSession) {
        setAuthSessionCache(nextSession);
        setSession(nextSession);
      }
      setLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const setManualSession = async (
    tokens: { access_token: string; refresh_token: string },
    user: User
  ) => {
    const manualSession: Session = {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      token_type: "bearer",
      expires_in: 3600,
      user,
    };
    setAuthSessionCache(manualSession);
    setSession(manualSession);
    await SecureStore.setItemAsync(PROXY_SESSION_KEY, JSON.stringify(manualSession)).catch(() => {});
  };

  const signOut = async () => {
    setAuthSessionCache(null);
    await SecureStore.deleteItemAsync(PROXY_SESSION_KEY).catch(() => {});
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    setSession(null);
  };

  return React.createElement(
    AuthContext.Provider,
    {
      value: {
        session,
        user: session?.user ?? null,
        loading,
        setManualSession,
        signOut,
      },
    },
    children
  );
}

export function useAuth(): AuthContextType {
  return useContext(AuthContext);
}
