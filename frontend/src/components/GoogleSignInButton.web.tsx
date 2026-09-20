import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { GoogleLogin } from "@react-oauth/google";

import { colors, spacing } from "@/src/theme";
import { useAuth } from "@/src/context/AuthContext";
import { useT } from "@/src/i18n";

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "";

// WEB sign-in via Google Identity Services (own Web client → PokeVault
// branding). Returns a Google ID token in `credential`, verified by the
// backend at /api/auth/google.
export default function GoogleSignInButton() {
  const { loginWithIdToken } = useAuth();
  const { t } = useT();
  const [err, setErr] = React.useState(false);

  if (!WEB_CLIENT_ID) {
    return (
      <View style={styles.wrap} testID="google-signin-button">
        <View style={styles.disabledBtn}>
          <Text style={styles.disabledText}>Google sign-in not configured</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap} testID="google-signin-button">
      <GoogleLogin
        onSuccess={(resp: any) => {
          setErr(false);
          if (resp?.credential) {
            loginWithIdToken(resp.credential).catch(() => setErr(true));
          }
        }}
        onError={() => setErr(true)}
        theme="filled_black"
        size="large"
        shape="pill"
        text="continue_with"
        width="320"
        useOneTap={false}
      />
      {err ? <Text style={styles.err}>{t("login_failed")}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center", minHeight: 56 },
  disabledBtn: {
    backgroundColor: colors.surfaceSecondary,
    borderRadius: 16,
    height: 56,
    minWidth: 320,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  disabledText: {
    color: colors.onSurfaceSecondary,
    fontSize: 14,
    fontWeight: "600",
  },
  err: {
    marginTop: spacing.md,
    color: colors.onSurfaceSecondary,
    fontSize: 13,
    textAlign: "center",
  },
});
