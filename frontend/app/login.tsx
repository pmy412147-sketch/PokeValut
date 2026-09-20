import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Image,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { colors, spacing } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import { useAuth } from "@/src/context/AuthContext";
import { useT } from "@/src/i18n";
import GoogleSignInButton from "@/src/components/GoogleSignInButton";

const HERO_IMG =
  "https://images.pexels.com/photos/37743087/pexels-photo-37743087.png?auto=compress&cs=tinysrgb&dpr=2&h=1200&w=800";

export default function Login() {
  const { user } = useAuth();
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  React.useEffect(() => {
    if (user) router.replace("/(tabs)/home");
  }, [user, router]);

  return (
    <View style={styles.container} testID="login-screen">
      <Image source={{ uri: HERO_IMG }} style={styles.hero} resizeMode="cover" />
      <LinearGradient
        colors={["rgba(12,12,12,0.05)", "rgba(12,12,12,0.85)", "#0C0C0C"]}
        style={StyleSheet.absoluteFill}
      />

      {/* Brand pinned to the top */}
      <View style={[styles.brandRow, { top: insets.top + spacing.md }]}>
        <View style={styles.brandDot} />
        <Text style={styles.brandLabel}>PokeVault</Text>
      </View>

      {/* Everything anchored to the bottom so the button is ALWAYS visible,
          no scrolling, on any screen size. */}
      <View
        style={[
          styles.footer,
          { paddingBottom: insets.bottom + spacing.lg, paddingTop: insets.top + 60 },
        ]}
      >
        <View style={styles.copyBlock}>
          <Text style={[styles.headline, { fontFamily: typography.displayFamily }]}>
            {t("login_headline")}
          </Text>
          <Text style={styles.sub}>{t("login_sub")}</Text>
        </View>

        <GoogleSignInButton />

        <Text style={styles.terms}>{t("login_terms")}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  hero: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "100%",
  },
  brandRow: {
    position: "absolute",
    left: spacing.xl,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  brandDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.brand,
  },
  brandLabel: {
    color: colors.onSurface,
    fontSize: 14,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    fontWeight: "600",
  },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.xl,
    justifyContent: "flex-end",
  },
  copyBlock: { marginBottom: spacing.lg },
  headline: {
    color: colors.onSurface,
    fontSize: 24,
    lineHeight: 30,
    marginBottom: spacing.sm,
    fontWeight: "700",
  },
  sub: {
    color: colors.onSurfaceSecondary,
    fontSize: 14,
    lineHeight: 20,
    maxWidth: 340,
  },
  terms: {
    color: colors.muted,
    fontSize: 12,
    marginTop: spacing.md,
    textAlign: "center",
  },
});
