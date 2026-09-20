import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";

import { storage } from "@/src/utils/storage";
import * as api from "@/src/api/client";
import { AUTH_TOKEN_KEY } from "@/src/api/client";

WebBrowser.maybeCompleteAuthSession();

// Emergent-managed Google auth. No API keys / OAuth client IDs required.
const AUTH_BASE = "https://auth.emergentagent.com/?redirect=";

function extractSessionId(url?: string | null): string | null {
  if (!url) return null;
  // Emergent returns session_id in the hash fragment (or query).
  const m = url.match(/[?#&]session_id=([^&#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const processed = useRef<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    try {
      const u = await api.me();
      setUser(u as User);
    } catch {
      setUser(null);
      await storage.secureRemove(AUTH_TOKEN_KEY);
    }
  }, []);

  // Exchange a one-time session_id for our 7-day session_token (guarded once).
  const processSessionId = useCallback(async (sid: string) => {
    if (!sid || processed.current.has(sid)) return;
    processed.current.add(sid);
    const res = await api.exchangeSession(sid);
    await storage.secureSet(AUTH_TOKEN_KEY, res.session_token);
    setUser(res.user as User);
  }, []);

  // Bootstrap: on web handle a session_id in the URL first, else restore token.
  useEffect(() => {
    (async () => {
      try {
        if (Platform.OS === "web" && typeof window !== "undefined") {
          const sid = extractSessionId(window.location.href);
          if (sid) {
            try {
              await processSessionId(sid);
            } catch (e) {
              console.warn("session exchange failed", e);
            } finally {
              try {
                const u = new URL(window.location.href);
                u.hash = "";
                u.searchParams.delete("session_id");
                window.history.replaceState(
                  window.history.state,
                  "",
                  u.pathname + u.search,
                );
              } catch {}
            }
            return;
          }
        } else if (Platform.OS !== "web") {
          const initial = await Linking.getInitialURL();
          const sid = extractSessionId(initial);
          if (sid) {
            try {
              await processSessionId(sid);
            } catch (e) {
              console.warn("session exchange failed", e);
            }
            return;
          }
        }

        const token = await storage.secureGet<string>(AUTH_TOKEN_KEY, "");
        if (token) await refresh();
      } finally {
        setLoading(false);
      }
    })();
  }, [processSessionId, refresh]);

  // Native: catch hot deep links returning with a session_id.
  useEffect(() => {
    if (Platform.OS === "web") return;
    const sub = Linking.addEventListener("url", ({ url }) => {
      const sid = extractSessionId(url);
      if (sid) processSessionId(sid).catch((e) => console.warn(e));
    });
    return () => sub.remove();
  }, [processSessionId]);

  const signIn = useCallback(async () => {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      const redirect = window.location.origin + "/";
      window.location.href = AUTH_BASE + encodeURIComponent(redirect);
      return;
    }

    const redirectUrl = Linking.createURL("");
    // On Android the auth session often returns `dismiss` with no URL even on
    // success, so also capture the deep link via a listener + getInitialURL.
    let captured: string | null = null;
    const sub = Linking.addEventListener("url", ({ url }) => {
      if (url) captured = url;
    });
    try {
      const authUrl = AUTH_BASE + encodeURIComponent(redirectUrl);
      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);
      let returnUrl: string | null =
        (result as any)?.type === "success" ? (result as any).url : null;
      if (!returnUrl) returnUrl = captured;
      if (!returnUrl) returnUrl = await Linking.getInitialURL();
      const sid = extractSessionId(returnUrl);
      if (sid) await processSessionId(sid);
    } finally {
      sub.remove();
    }
  }, [processSessionId]);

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
