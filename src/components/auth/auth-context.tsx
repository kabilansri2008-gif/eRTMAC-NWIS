"use client";

import * as React from "react";
import { api } from "@/components/shared/api";
import { useApp, type SessionUser } from "@/lib/store";

interface AuthContextValue {
  user: SessionUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<SessionUser>;
  register: (name: string, email: string, password: string, role: string, organization?: string) => Promise<SessionUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const setUser = useApp((s) => s.setUser);
  const [user, setLocalUser] = React.useState<SessionUser | null>(null);
  const [loading, setLoading] = React.useState(true);

  const refresh = React.useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get<{ user: SessionUser }>("/api/auth/me");
      setLocalUser(res.user);
      setUser(res.user);
    } catch {
      setLocalUser(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [setUser]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = React.useCallback(
    async (email: string, password: string) => {
      const res = await api.post<{ user: SessionUser }>("/api/auth/login", { email, password });
      setLocalUser(res.user);
      setUser(res.user);
      return res.user;
    },
    [setUser],
  );

  const register = React.useCallback(
    async (name: string, email: string, password: string, role: string, organization?: string) => {
      const res = await api.post<{ user: SessionUser }>("/api/auth/register", { name, email, password, role, organization });
      setLocalUser(res.user);
      setUser(res.user);
      return res.user;
    },
    [setUser],
  );

  const logout = React.useCallback(async () => {
    try {
      await api.post("/api/auth/logout");
    } finally {
      setLocalUser(null);
      setUser(null);
    }
  }, [setUser]);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
