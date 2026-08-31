import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import * as WebBrowser from "expo-web-browser";
import * as Google from "expo-auth-session/providers/google";

import { storage } from "@/src/utils/storage";
import * as api from "@/src/api/client";
import { AUTH_TOKEN_KEY } from "@/src/api/client";

WebBrowser.maybeCompleteAuthSession();

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "";
const ANDROID_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || "";
const IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "";

type User = {
  user_id: string;
  email: string;
  name?: string | null;
  picture?: string | null;
};

type Ctx = {
  user: User | null;
  loading: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  // Web (GIS) path: exchange a Google ID token for our session.
  handleGoogleCredential: (idToken: string) => Promise<void>;
};

const AuthContext = createContext<Ctx>({
  user: null,
  loading: true,
  signIn: async () => {},
  signOut: async () => {},
  refresh: async () => {},
  handleGoogleCredential: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Google OAuth request (id_token flow). Works on web + native builds.
  const [, response, promptAsync] = Google.useIdTokenAuthRequest({
    clientId: WEB_CLIENT_ID,
    webClientId: WEB_CLIENT_ID,
    androidClientId: ANDROID_CLIENT_ID || undefined,
    iosClientId: IOS_CLIENT_ID || undefined,
    selectAccount: true,
  } as any);

  const refresh = useCallback(async () => {
    try {
      const u = await api.me();
      setUser(u as User);
    } catch {
      setUser(null);
      await storage.secureRemove(AUTH_TOKEN_KEY);
    }
  }, []);

  const finishLogin = useCallback(async (idToken: string) => {
    try {
      const res = await api.googleLogin(idToken);
      await storage.secureSet(AUTH_TOKEN_KEY, res.session_token);
      setUser(res.user as User);
    } catch (e) {
      console.warn("Google login failed", e);
      throw e;
    }
  }, []);

  // React to Google auth responses
  useEffect(() => {
    if (!response) return;
    if (response.type === "success") {
      const idToken =
        (response.params && response.params.id_token) ||
        (response.authentication && (response.authentication as any).idToken);
      if (idToken) finishLogin(idToken);
    }
  }, [response, finishLogin]);

  // Bootstrap: restore existing session token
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

  const signIn = useCallback(async () => {
    if (!WEB_CLIENT_ID) {
      console.warn("Google client ID not configured");
      return;
    }
    await promptAsync();
  }, [promptAsync]);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {}
    await storage.secureRemove(AUTH_TOKEN_KEY);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, signIn, signOut, refresh, handleGoogleCredential: finishLogin }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
