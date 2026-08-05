import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Platform } from "react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

import { storage } from "@/src/utils/storage";
import * as api from "@/src/api/client";
import { AUTH_TOKEN_KEY } from "@/src/api/client";

WebBrowser.maybeCompleteAuthSession();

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
};

const AuthContext = createContext<Ctx>({
  user: null,
  loading: true,
  signIn: async () => {},
  signOut: async () => {},
  refresh: async () => {},
});

const processedSessionIds = new Set<string>();

function extractSessionId(url: string | null): string | null {
  if (!url) return null;
  const m = url.match(/[?#&]session_id=([^&#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const consumeSessionId = useCallback(async (session_id: string) => {
    if (processedSessionIds.has(session_id)) return;
    processedSessionIds.add(session_id);
    try {
      const res = await api.exchangeSession(session_id);
      await storage.secureSet(AUTH_TOKEN_KEY, res.session_token);
      setUser(res.user);
    } catch (e) {
      console.warn("Session exchange failed", e);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const u = await api.me();
      setUser(u);
    } catch {
      setUser(null);
      await storage.secureRemove(AUTH_TOKEN_KEY);
    }
  }, []);

  // Bootstrap
  useEffect(() => {
    (async () => {
      try {
        // 1. cold-start deep link
        const initial = await Linking.getInitialURL();
        const sid = extractSessionId(initial);
        if (sid) {
          await consumeSessionId(sid);
        } else {
          // 2. existing token
          const token = await storage.secureGet<string>(AUTH_TOKEN_KEY, "");
          if (token) {
            await refresh();
          }
        }
      } finally {
        setLoading(false);
      }
    })();

    const sub = Linking.addEventListener("url", ({ url }) => {
      const sid = extractSessionId(url);
      if (sid) {
        consumeSessionId(sid);
      }
    });
    return () => sub.remove();
  }, [consumeSessionId, refresh]);

  const signIn = useCallback(async () => {
    const redirectUrl =
      Platform.OS === "web"
        ? typeof window !== "undefined"
          ? window.location.origin + "/"
          : ""
        : Linking.createURL("");
    const authUrl = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;

    if (Platform.OS === "web") {
      if (typeof window !== "undefined") window.location.href = authUrl;
      return;
    }

    const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);
    let url: string | null = null;
    if (result.type === "success" && (result as any).url) {
      url = (result as any).url;
    }
    let sid = extractSessionId(url);
    if (!sid) {
      // Android often returns 'dismiss' – fall back to getInitialURL
      const alt = await Linking.getInitialURL();
      sid = extractSessionId(alt);
    }
    if (sid) {
      await consumeSessionId(sid);
    }
  }, [consumeSessionId]);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {}
    await storage.secureRemove(AUTH_TOKEN_KEY);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signOut, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
