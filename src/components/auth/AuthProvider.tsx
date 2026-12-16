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
  avatar: string | null;
  loading: boolean;
  configured: boolean;
  refresh: () => Promise<AuthUser | null>;
  refreshAvatar: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  user: null,
  avatar: null,
  loading: true,
  configured: false,
  refresh: async () => null,
  refreshAvatar: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const configured = backendConfig() !== null;

  const refreshAvatar = useCallback(async () => {
    try {
      const res = await fetch("/api/profile/avatar");
      if (!res.ok) return;
      const data = (await res.json()) as { avatar?: string | null };
      setAvatar(data.avatar ?? null);
    } catch {
      /* avatar is optional */
    }
  }, []);

  const refresh = useCallback(async () => {
    const client = backend();
    if (!client) {
      setUser(null);
      setLoading(false);
      void refreshAvatar();
      return null;
    }
    try {
      const { data } = await client.auth.getSession();
      const session = data?.session ?? null;
      const next: AuthUser | null = session?.user
        ? { id: session.user.id, email: session.user.email, name: session.user.name }
        : null;
      setUser(next);
      void refreshAvatar();
      return next;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [refreshAvatar]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signOut = useCallback(async () => {
    const client = backend();
    if (client) await client.auth.signOut();
    setUser(null);
    setAvatar(null);
  }, []);

  const value = useMemo(
    () => ({ user, avatar, loading, configured, refresh, refreshAvatar, signOut }),
    [user, avatar, loading, configured, refresh, refreshAvatar, signOut],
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
