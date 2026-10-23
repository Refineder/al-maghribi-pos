import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, type ReactNode } from "react";
import type { LoginInput, SessionUser } from "@cafe/shared";
import { api, ApiRequestError } from "@/lib/api";

interface AuthContextValue {
  user: SessionUser | null;
  isLoading: boolean;
  login: (input: LoginInput) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchMe(): Promise<SessionUser | null> {
  try {
    const res = await api.get<{ user: SessionUser }>("/api/auth/me");
    return res.user;
  } catch (e) {
    if (e instanceof ApiRequestError && e.status === 401) return null;
    throw e;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const me = useQuery<SessionUser | null>({
    queryKey: ["auth", "me"],
    queryFn: fetchMe,
    staleTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const login = async (input: LoginInput) => {
    const res = await api.post<{ user: SessionUser }>("/api/auth/login", input);
    queryClient.setQueryData(["auth", "me"], res.user);
  };

  const logout = async () => {
    try {
      await api.post("/api/auth/logout");
    } finally {
      queryClient.clear();
      queryClient.setQueryData(["auth", "me"], null);
    }
  };

  return (
    <AuthContext.Provider
      value={{ user: me.data ?? null, isLoading: me.isLoading, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
