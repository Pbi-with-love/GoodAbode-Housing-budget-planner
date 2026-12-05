import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { AuthSession } from "../lib/auth";
import {
  clearStoredSession,
  loginAccount,
  readStoredSession,
  registerAccount,
  revokeSession,
  storeSession,
  updateAccountName,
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
    async (details: RegisterDetails): Promise<AuthSession> => {
      const next = await registerAccount(details);
      applySession(next);
      return next;
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    await revokeSession(session);
    clearStoredSession();
    setSession(null);
  }, [session]);

  const updateProfile = useCallback(
    async (name: string) => {
      if (!session) {
        throw new Error("You must be logged in to update your profile.");
      }
      const user = await updateAccountName(session, name);
      applySession({ ...session, user });
    },
    [session, applySession],
  );

  const value = useMemo(
    () => ({
      session,
      user,
      isAuthenticated: user !== null,
      login,
      register,
      logout,
      updateProfile,
    }),
    [session, user, login, register, logout, updateProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
