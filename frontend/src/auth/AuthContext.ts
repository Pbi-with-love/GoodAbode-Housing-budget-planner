import { createContext, useContext } from "react";
import type { AuthSession, AuthUser } from "../lib/auth";
import type { LoginDetails, RegisterDetails } from "../services/authService";

export type AuthContextValue = {
  session: AuthSession | null;
  user: AuthUser | null;
  isAuthenticated: boolean;
  login: (details: LoginDetails) => Promise<void>;
  register: (details: RegisterDetails) => Promise<AuthSession | void>;
  logout: () => Promise<void>;
  updateProfile: (name: string) => Promise<void>;
};

// A safe default so components such as Navigation still render (as signed out)
// when no provider is mounted, e.g. in isolated unit tests.
export const AuthContext = createContext<AuthContextValue>({
  session: null,
  user: null,
  isAuthenticated: false,
  login: async () => {
    throw new Error("AuthProvider is missing.");
  },
  register: async () => {
    throw new Error("AuthProvider is missing.");
  },
  logout: async () => {},
  updateProfile: async () => {
    throw new Error("AuthProvider is missing.");
  },
});

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
