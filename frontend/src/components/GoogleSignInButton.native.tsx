import React from "react";
import {
  TouchableOpacity,
  Text,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Constants, { ExecutionEnvironment } from "expo-constants";

import { colors, spacing } from "@/src/theme";
import { useAuth } from "@/src/context/AuthContext";
import { useT } from "@/src/i18n";

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "";
// The native google-signin module is not present in Expo Go — only in real builds.
const isExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

// Lazy-require so importing this file never crashes the app in Expo Go.
let GoogleSignin: any = null;
let statusCodes: any = null;
let configured = false;
function getGoogle() {
  if (!GoogleSignin) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy so Expo Go doesn't crash on import
    const mod = require("@react-native-google-signin/google-signin");
    GoogleSignin = mod.GoogleSignin;
    statusCodes = mod.statusCodes;
  }
  if (!configured) {
    // webClientId makes Google issue an ID token whose audience is our Web
    // client, which the backend (/api/auth/google) verifies.
    GoogleSignin.configure({
      webClientId: WEB_CLIENT_ID,
      scopes: ["openid", "profile", "email"],
    });
    configured = true;
  }
  return GoogleSignin;
}

// NATIVE sign-in via @react-native-google-signin/google-signin (own Google
// client → PokeVault branding). Works only in a real build, not Expo Go.
export default function GoogleSignInButton() {
  const { loginWithIdToken } = useAuth();
  const { t } = useT();
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState<string | null>(null);

  const onPress = async () => {
    setNote(null);
    if (isExpoGo) {
      setNote(t("login_needs_build"));
      return;
    }
    setBusy(true);
    try {
      const G = getGoogle();
      await G.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const res = await G.signIn();
      const idToken = res?.data?.idToken ?? res?.idToken ?? null;
      if (idToken) {
        await loginWithIdToken(idToken);
      } else {
        setNote(t("login_failed"));
      }
    } catch (e: any) {
      const cancelled =
        statusCodes &&
        (e?.code === statusCodes.SIGN_IN_CANCELLED ||
          e?.code === statusCodes.IN_PROGRESS);
      if (!cancelled) {
        console.warn("google signin error", e);
        setNote(t("login_failed"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <TouchableOpacity
        testID="google-signin-button"
        style={styles.googleBtn}
        onPress={onPress}
        disabled={busy}
        activeOpacity={0.9}
      >
        {busy ? (
          <ActivityIndicator color={colors.onBrandPrimary} />
        ) : (
          <>
            <Ionicons name="logo-google" size={20} color={colors.onBrandPrimary} />
            <Text style={styles.googleBtnText}>{t("login_google")}</Text>
          </>
        )}
      </TouchableOpacity>
      {note ? (
        <Text testID="google-signin-note" style={styles.note}>
          {note}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  googleBtn: {
    backgroundColor: colors.brand,
    borderRadius: 16,
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    shadowColor: colors.brand,
    shadowOpacity: 0.4,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 4 },
  },
  googleBtnText: {
    color: colors.onBrandPrimary,
    fontSize: 16,
    fontWeight: "700",
  },
  note: {
    marginTop: spacing.md,
    color: colors.onSurfaceSecondary,
    fontSize: 13,
    textAlign: "center",
  },
});
