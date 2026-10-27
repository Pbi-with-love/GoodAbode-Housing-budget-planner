import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { AuthSession } from "../lib/auth";
import {
  clearStoredSession,
  loginAccount,
  readStoredSession,
  registerAccount,
  revokeSession,
  storeSession,
  type LoginDetails,
  type RegisterDetails,
} from "../services/authService";
import { AuthContext } from "./AuthContext";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() =>
    readStoredSession(),
  );

  const user = session?.user ?? null;

  const applySession = useCallback((next: AuthSession) => {
    storeSession(next);
    setSession(next);
  }, []);

  const login = useCallback(
    async (details: LoginDetails) => {
      applySession(await loginAccount(details));
    },
    [applySession],
  );

  const register = useCallback(
    async (details: RegisterDetails) => {
      applySession(await registerAccount(details));
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    await revokeSession(session);
    clearStoredSession();
    setSession(null);
  }, [session]);

  const value = useMemo(
    () => ({
      session,
      user,
      isAuthenticated: user !== null,
      login,
      register,
      logout,
    }),
    [session, user, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
