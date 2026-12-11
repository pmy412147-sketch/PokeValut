import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

import { storage } from "@/src/utils/storage";
import * as api from "@/src/api/client";
import { AUTH_TOKEN_KEY } from "@/src/api/client";

type User = {
  user_id: string;
  email: string;
  name?: string | null;
  picture?: string | null;
};

type Ctx = {
  user: User | null;
  loading: boolean;
  // Exchange a Google ID token (from native google-signin or web GIS) for our
  // own 7-day session token.
  loginWithIdToken: (idToken: string) => Promise<void>;
  loginWithApple: (identityToken: string, name?: string, email?: string) => Promise<void>;
  deleteAccount: () => Promise<void>;
  loginWithPassword: (email: string, password: string) => Promise<void>;
  registerWithPassword: (
    email: string,
    password: string,
    name?: string,
  ) => Promise<{ status: string; email: string }>;
  verifyEmail: (email: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<Ctx>({
  user: null,
  loading: true,
  loginWithIdToken: async () => {},
  loginWithApple: async () => {},
  deleteAccount: async () => {},
  loginWithPassword: async () => {},
  registerWithPassword: async () => ({ status: "", email: "" }),
  verifyEmail: async () => {},
  signOut: async () => {},
  refresh: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const u = await api.me();
      setUser(u as User);
    } catch {
      setUser(null);
      await storage.secureRemove(AUTH_TOKEN_KEY);
    }
  }, []);

  const loginWithIdToken = useCallback(async (idToken: string) => {
    const res = await api.googleLogin(idToken);
    await storage.secureSet(AUTH_TOKEN_KEY, res.session_token);
    setUser(res.user as User);
  }, []);

  const loginWithApple = useCallback(async (identityToken: string, name?: string, email?: string) => {
    const res = await api.appleLogin(identityToken, name, email);
    await storage.secureSet(AUTH_TOKEN_KEY, res.session_token);
    setUser(res.user as User);
  }, []);

  const deleteAccount = useCallback(async () => {
    await api.deleteAccount();
    await storage.secureRemove(AUTH_TOKEN_KEY);
    setUser(null);
  }, []);

  const loginWithPassword = useCallback(
    async (email: string, password: string) => {
      const res = await api.loginEmail(email, password);
      await storage.secureSet(AUTH_TOKEN_KEY, res.session_token);
      setUser(res.user as User);
    },
    [],
  );

  const registerWithPassword = useCallback(
    async (email: string, password: string, name?: string) => {
      // Registration no longer logs the user in — it sends a 6-digit
      // verification code to their email. The user completes sign-up on the
      // verify-email screen.
      const res = await api.registerEmail(email, password, name);
      return res;
    },
    [],
  );

  const verifyEmail = useCallback(async (email: string, code: string) => {
    const res = await api.verifyEmail(email, code);
    await storage.secureSet(AUTH_TOKEN_KEY, res.session_token);
    setUser(res.user as User);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {}
    await storage.secureRemove(AUTH_TOKEN_KEY);
    setUser(null);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const token = await storage.secureGet<string>(AUTH_TOKEN_KEY, "");
        if (token) await refresh();
      } finally {
        setLoading(false);
      }
    })();
  }, [refresh]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        loginWithIdToken,
        loginWithApple,
        deleteAccount,
        loginWithPassword,
        registerWithPassword,
        verifyEmail,
        signOut,
        refresh,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
