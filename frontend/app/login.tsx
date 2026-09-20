import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Image,
  ScrollView,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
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

  React.useEffect(() => {
    if (user) router.replace("/(tabs)/home");
  }, [user, router]);

  return (
    <View style={styles.container} testID="login-screen">
      <Image source={{ uri: HERO_IMG }} style={styles.hero} />
      <LinearGradient
        colors={["rgba(12,12,12,0.1)", "rgba(12,12,12,0.85)", "#0C0C0C"]}
        style={StyleSheet.absoluteFill}
      />
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <View style={styles.brandRow}>
            <View style={styles.brandDot} />
            <Text style={styles.brandLabel}>PokeVault</Text>
          </View>

          <View style={styles.bottomGroup}>
            <View style={styles.copyBlock}>
              <Text style={[styles.headline, { fontFamily: typography.displayFamily }]}>
                {t("login_headline")}
              </Text>
              <Text style={styles.sub}>
                {t("login_sub")}
              </Text>
            </View>

            <GoogleSignInButton />

            <Text style={styles.terms}>
              {t("login_terms")}
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  hero: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "70%",
    resizeMode: "cover",
  },
  safe: { flex: 1, paddingHorizontal: spacing.xl },
  scroll: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "space-between",
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },
  bottomGroup: { marginTop: spacing.xxl },
  brandRow: {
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
  copyBlock: { marginBottom: spacing.lg },
  headline: {
    color: colors.onSurface,
    fontSize: 30,
    lineHeight: 36,
    marginBottom: spacing.md,
    fontWeight: "700",
  },
  sub: {
    color: colors.onSurfaceSecondary,
    fontSize: 15,
    lineHeight: 22,
    maxWidth: 340,
  },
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
  terms: {
    color: colors.muted,
    fontSize: 12,
    marginTop: spacing.md,
    textAlign: "center",
  },
});
