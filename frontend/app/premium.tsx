import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import * as Haptics from "expo-haptics";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import * as api from "@/src/api/client";

export default function PremiumScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [status, setStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.getBillingStatus();
      setStatus(r);
    } catch (e) {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const subscribe = async () => {
    setBusy(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const r = await api.createCheckoutSession();
      if (Platform.OS === "web") {
        // On web open the Stripe hosted page in same window
        window.location.href = r.url;
      } else {
        await WebBrowser.openBrowserAsync(r.url);
        // Refresh after user returns
        setTimeout(load, 2000);
      }
    } catch (e: any) {
      Alert.alert(
        "Payment error",
        e?.message?.includes("not configured")
          ? "Premium not yet configured. Please set STRIPE_PREMIUM_PRICE_ID in backend .env."
          : e?.message || "Unknown error",
      );
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    Alert.alert(
      "Cancel Premium?",
      "You'll keep access until the end of the current period.",
      [
        { text: "Keep Premium", style: "cancel" },
        {
          text: "Cancel",
          style: "destructive",
          onPress: async () => {
            setBusy(true);
            try {
              await api.cancelPremium();
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Alert.alert("Cancelled", "Your subscription will end at the current period.");
              load();
            } catch (e: any) {
              Alert.alert("Error", e?.message || "Unknown error");
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.container} testID="premium-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} testID="premium-back">
            <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={[styles.title, { fontFamily: typography.displayFamily }]}>
            Premium
          </Text>
          <View style={{ width: 24 }} />
        </View>
      </SafeAreaView>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: spacing.xl, paddingBottom: 60 + insets.bottom }}>
          <View style={styles.hero}>
            <View style={styles.badge}>
              <Ionicons name="diamond" size={26} color={colors.onBrandPrimary} />
            </View>
            <Text style={[styles.heroTitle, { fontFamily: typography.displayFamily }]}>
              PokéVault Premium
            </Text>
            <Text style={styles.heroSub}>Serious collectors — level up your vault.</Text>
            {status?.is_premium ? (
              <View style={styles.activePill}>
                <Ionicons name="checkmark-circle" size={14} color={colors.success} />
                <Text style={styles.activeText}>Active</Text>
              </View>
            ) : (
              <View style={styles.pricePill}>
                <Text style={styles.priceAmount}>€{status?.price_eur?.toFixed(2) || "4.99"}</Text>
                <Text style={styles.pricePer}>/month</Text>
              </View>
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>What you get</Text>
            {(status?.features || []).map((f: string, i: number) => (
              <View key={i} style={styles.featureRow}>
                <View style={styles.featureDot}>
                  <Ionicons name="checkmark" size={14} color={colors.onBrandPrimary} />
                </View>
                <Text style={styles.featureText}>{f}</Text>
              </View>
            ))}
          </View>

          <View style={styles.protection}>
            <Ionicons name="shield-checkmark" size={16} color={colors.brand} />
            <Text style={styles.protectionText}>
              Free plan is generous: 30 scans/day + 1 export/day. Upgrade only if you need more.
            </Text>
          </View>

          {status?.is_premium ? (
            <TouchableOpacity
              onPress={cancel}
              disabled={busy}
              style={[styles.ctaSecondary]}
              testID="cancel-btn"
            >
              {busy ? (
                <ActivityIndicator color={colors.onSurface} />
              ) : (
                <Text style={styles.ctaSecondaryText}>Cancel subscription</Text>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={subscribe}
              disabled={busy}
              style={styles.cta}
              testID="subscribe-btn"
            >
              {busy ? (
                <ActivityIndicator color={colors.onBrandPrimary} />
              ) : (
                <>
                  <Ionicons name="diamond" size={16} color={colors.onBrandPrimary} />
                  <Text style={styles.ctaText}>
                    Subscribe · €{status?.price_eur?.toFixed(2) || "4.99"}/mo
                  </Text>
                </>
              )}
            </TouchableOpacity>
          )}

          <TouchableOpacity onPress={() => Linking.openURL("https://stripe.com")} style={styles.footerLink}>
            <Ionicons name="lock-closed" size={11} color={colors.muted} />
            <Text style={styles.footerText}>Payments securely processed by Stripe</Text>
          </TouchableOpacity>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  title: { color: colors.onSurface, fontSize: 22, fontWeight: "700" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  hero: {
    alignItems: "center",
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  badge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
    shadowColor: colors.brand,
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 8,
  },
  heroTitle: { color: colors.onSurface, fontSize: 26, fontWeight: "800" },
  heroSub: { color: colors.onSurfaceSecondary, fontSize: 13 },
  pricePill: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  priceAmount: { color: colors.brand, fontSize: 24, fontWeight: "800" },
  pricePer: { color: colors.onSurfaceSecondary, fontSize: 12 },
  activePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: "rgba(16,185,129,0.12)",
    borderWidth: 1,
    borderColor: colors.success,
    marginTop: spacing.sm,
  },
  activeText: { color: colors.success, fontWeight: "700", fontSize: 12 },
  card: {
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: spacing.lg,
  },
  cardTitle: {
    color: colors.onSurface,
    fontWeight: "800",
    fontSize: 14,
    marginBottom: spacing.md,
  },
  featureRow: {
    flexDirection: "row",
    gap: spacing.sm,
    alignItems: "flex-start",
    marginBottom: spacing.sm,
  },
  featureDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  featureText: {
    flex: 1,
    color: colors.onSurface,
    fontSize: 13,
    lineHeight: 18,
  },
  protection: {
    flexDirection: "row",
    gap: 6,
    padding: spacing.md,
    marginTop: spacing.md,
    borderRadius: radius.md,
    backgroundColor: "rgba(245,158,11,0.08)",
    borderWidth: 1,
    borderColor: "rgba(245,158,11,0.3)",
  },
  protectionText: { flex: 1, color: colors.onSurface, fontSize: 12, lineHeight: 17 },
  cta: {
    marginTop: spacing.xl,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  ctaText: { color: colors.onBrandPrimary, fontWeight: "800", fontSize: 15 },
  ctaSecondary: {
    marginTop: spacing.xl,
    paddingVertical: spacing.md,
    alignItems: "center",
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.error,
    backgroundColor: "transparent",
  },
  ctaSecondaryText: { color: colors.error, fontWeight: "700", fontSize: 14 },
  footerLink: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.lg,
  },
  footerText: { color: colors.muted, fontSize: 11 },
});
