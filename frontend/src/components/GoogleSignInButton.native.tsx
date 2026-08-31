import React from "react";
import {
  TouchableOpacity,
  Text,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { colors, spacing } from "@/src/theme";
import { useAuth } from "@/src/context/AuthContext";
import { useT } from "@/src/i18n";

// NATIVE sign-in via expo-auth-session (custom scheme redirect). Keeps the
// original branded button + behaviour.
export default function GoogleSignInButton() {
  const { signIn, loading } = useAuth();
  const { t } = useT();
  const [busy, setBusy] = React.useState(false);

  const onPress = async () => {
    setBusy(true);
    try {
      await signIn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <TouchableOpacity
      testID="google-signin-button"
      style={styles.googleBtn}
      onPress={onPress}
      disabled={busy || loading}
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
});
