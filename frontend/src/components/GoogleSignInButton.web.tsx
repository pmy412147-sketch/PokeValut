import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { GoogleLogin } from "@react-oauth/google";

import { useAuth } from "@/src/context/AuthContext";
import { colors, spacing } from "@/src/theme";

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "";

// WEB sign-in via Google Identity Services. The <GoogleLogin> button returns a
// Google ID token in `credential`, which our backend (/api/auth/google) verifies.
export default function GoogleSignInButton() {
  const { handleGoogleCredential } = useAuth();
  const [err, setErr] = React.useState(false);

  // Without a configured client ID the GoogleOAuthProvider is not mounted,
  // so rendering <GoogleLogin> would crash. Degrade gracefully instead.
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
            handleGoogleCredential(resp.credential).catch(() => setErr(true));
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
});
