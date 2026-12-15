"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { backend, backendConfig } from "@/lib/backend";

export type AuthUser = { id: string; email?: string; name?: string };

type AuthState = {
  user: AuthUser | null;
  loading: boolean;
  configured: boolean;
  refresh: () => Promise<AuthUser | null>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  user: null,
  loading: true,
  configured: false,
  refresh: async () => null,
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const configured = backendConfig() !== null;

  const refresh = useCallback(async () => {
    const client = backend();
    if (!client) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const { data } = await client.auth.getSession();
      const session = data?.session ?? null;
      const next: AuthUser | null = session?.user
        ? { id: session.user.id, email: session.user.email, name: session.user.name }
        : null;
      setUser(next);
      return next;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signOut = useCallback(async () => {
    const client = backend();
    if (client) await client.auth.signOut();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, configured, refresh, signOut }),
    [user, loading, configured, refresh, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuthUser() {
  return useContext(AuthContext);
}

export function initialsFor(user: AuthUser | null) {
  const source = user?.name?.trim() || user?.email?.trim() || "";
  if (!source) return "K";
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
