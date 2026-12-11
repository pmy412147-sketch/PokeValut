import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import type { PurchasesPackage } from "react-native-purchases";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import { useT } from "@/src/i18n";
import { useSubscription, isTestStore } from "@/src/lib/revenuecat";
import { usePurchaseIdentityError } from "@/src/lib/RevenueCatIdentity";

const BACKEND = process.env.EXPO_PUBLIC_BACKEND_URL;

export default function PremiumScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useT();
  const {
    offerings,
    customerInfo,
    isSubscribed,
    identityReady,
    isLoading,
    purchase,
    restore,
    isPurchasing,
    isRestoring,
  } = useSubscription();
  const identityError = usePurchaseIdentityError();
  const packages = useMemo(() => offerings?.current?.availablePackages ?? [], [offerings]);
  const [selected, setSelected] = useState<PurchasesPackage | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!selected && packages.length) {
      setSelected(packages.find((p) => p.identifier === "$rc_annual") || packages[0]);
    }
  }, [packages, selected]);

  const doPurchase = async () => {
    if (!selected) return;
    setConfirmOpen(false);
    setMessage(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await purchase(selected);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setMessage({ ok: true, text: t("pr_welcome") });
    } catch (e: any) {
      if (e?.userCancelled) return;
      setMessage({ ok: false, text: e?.message || t("bs_unknown_err") });
    }
  };

  const onSubscribe = () => (isTestStore ? setConfirmOpen(true) : doPurchase());

  const onRestore = async () => {
    setMessage(null);
    try {
      const info = await restore();
      const active = info?.entitlements?.active?.pro !== undefined;
      setMessage({ ok: active, text: active ? t("pr_restored") : t("pr_nothing_to_restore") });
    } catch (e: any) {
      setMessage({ ok: false, text: e?.message || t("bs_unknown_err") });
    }
  };

  const perks = [
    t("upsell_perk_scans"),
    t("upsell_perk_box"),
    t("upsell_perk_alerts"),
    t("upsell_perk_export"),
  ];
  const monthly = packages.find((p) => p.identifier === "$rc_monthly");

  return (
    <View style={styles.container} testID="premium-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} testID="premium-back">
            <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={[styles.title, { fontFamily: typography.displayFamily }]}>
            {t("pr_title")}
          </Text>
          <View style={{ width: 24 }} />
        </View>
      </SafeAreaView>

      {isLoading ? (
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
              Pocket Premium
            </Text>
            <Text style={styles.heroSub}>{t("pr_hero_sub")}</Text>
            {isSubscribed && (
              <View style={styles.activePill} testID="premium-active">
                <Ionicons name="checkmark-circle" size={14} color={colors.success} />
                <Text style={styles.activeText}>{t("pr_active")}</Text>
              </View>
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t("pr_what_you_get")}</Text>
            {perks.map((f) => (
              <View key={f} style={styles.featureRow}>
                <View style={styles.featureDot}>
                  <Ionicons name="checkmark" size={14} color={colors.onBrandPrimary} />
                </View>
                <Text style={styles.featureText}>{f}</Text>
              </View>
            ))}
          </View>

          {isSubscribed ? (
            customerInfo?.managementURL ? (
              <TouchableOpacity
                testID="manage-subscription-btn"
                style={styles.ctaSecondary}
                onPress={() => Linking.openURL(customerInfo.managementURL as string)}
              >
                <Text style={styles.ctaSecondaryText}>{t("pr_manage")}</Text>
              </TouchableOpacity>
            ) : null
          ) : packages.length === 0 ? (
            <Text style={styles.unavailable} testID="premium-unavailable">
              {t("pr_unavailable")}
            </Text>
          ) : (
            <>
              <View style={styles.plans}>
                {packages.map((p) => {
                  const active = selected?.identifier === p.identifier;
                  const annual = p.identifier === "$rc_annual";
                  const save =
                    annual && monthly
                      ? Math.round((1 - p.product.price / (monthly.product.price * 12)) * 100)
                      : 0;
                  return (
                    <TouchableOpacity
                      key={p.identifier}
                      testID={`plan-${p.identifier.replace("$rc_", "")}`}
                      style={[styles.plan, active && styles.planActive]}
                      onPress={() => setSelected(p)}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.planName}>{annual ? t("pr_plan_annual") : t("pr_plan_monthly")}</Text>
                        <Text style={styles.planPrice}>{p.product.priceString}</Text>
                      </View>
                      {save > 0 && (
                        <View style={styles.saveBadge}>
                          <Text style={styles.saveText}>-{save}%</Text>
                        </View>
                      )}
                      <Ionicons
                        name={active ? "radio-button-on" : "radio-button-off"}
                        size={22}
                        color={active ? colors.brand : colors.onSurfaceSecondary}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TouchableOpacity
                onPress={onSubscribe}
                disabled={isPurchasing || !identityReady || !selected}
                style={[styles.cta, (!identityReady || !selected) && { opacity: 0.5 }]}
                testID="subscribe-btn"
              >
                {isPurchasing ? (
                  <ActivityIndicator color={colors.onBrandPrimary} />
                ) : (
                  <>
                    <Ionicons name="diamond" size={16} color={colors.onBrandPrimary} />
                    <Text style={styles.ctaText}>
                      {t("pr_subscribe")} · {selected?.product.priceString}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
              {isTestStore && <Text style={styles.footerText}>{t("pr_simulated")}</Text>}
              <Text style={styles.legalText}>{t("pr_legal")}</Text>
            </>
          )}

          {identityError ? (
            <Text style={styles.errorMsg} testID="premium-identity-error">{identityError}</Text>
          ) : null}
          {message ? (
            <Text style={message.ok ? styles.okMsg : styles.errorMsg} testID="premium-message">
              {message.text}
            </Text>
          ) : null}

          <TouchableOpacity
            onPress={onRestore}
            disabled={isRestoring}
            style={styles.footerLink}
            testID="restore-purchases-btn"
          >
            {isRestoring ? (
              <ActivityIndicator color={colors.onSurface} />
            ) : (
              <Text style={styles.restoreText}>{t("pr_restore")}</Text>
            )}
          </TouchableOpacity>
          <View style={styles.legalRow}>
            <TouchableOpacity testID="premium-terms" onPress={() => Linking.openURL(`${BACKEND}/api/terms`)}>
              <Text style={styles.legalLink}>{t("pr_terms")}</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="premium-privacy" onPress={() => Linking.openURL(`${BACKEND}/api/privacy`)}>
              <Text style={styles.legalLink}>{t("pr_privacy")}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}

      <Modal transparent visible={confirmOpen} animationType="fade" onRequestClose={() => setConfirmOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setConfirmOpen(false)}>
          <Pressable style={styles.modalCard} testID="purchase-confirm-modal">
            <Text style={styles.cardTitle}>{t("pr_confirm_title")}</Text>
            <Text style={styles.featureText}>
              {selected?.product.priceString} · {t("pr_simulated")}
            </Text>
            <View style={{ flexDirection: "row", gap: spacing.md, marginTop: spacing.lg }}>
              <TouchableOpacity
                testID="purchase-confirm-cancel"
                style={[styles.ctaSecondary, { flex: 1, marginTop: 0 }]}
                onPress={() => setConfirmOpen(false)}
              >
                <Text style={styles.ctaSecondaryText}>{t("cancel")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="purchase-confirm-ok"
                style={[styles.cta, { flex: 1, marginTop: 0 }]}
                onPress={doPurchase}
              >
                <Text style={styles.ctaText}>{t("pr_confirm_buy")}</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  plans: { gap: spacing.md, marginTop: spacing.lg },
  plan: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 64,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  planActive: { borderColor: colors.brand },
  planName: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  planPrice: { color: colors.onSurfaceSecondary, fontSize: 14, marginTop: 2 },
  saveBadge: { backgroundColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  saveText: { color: colors.onBrandPrimary, fontSize: 12, fontWeight: "800" },
  unavailable: { color: colors.onSurfaceSecondary, textAlign: "center", marginTop: spacing.xl, lineHeight: 20 },
  errorMsg: { color: colors.error, textAlign: "center", marginTop: spacing.md },
  okMsg: { color: colors.success, textAlign: "center", marginTop: spacing.md, fontWeight: "700" },
  restoreText: { color: colors.onSurface, fontWeight: "600", fontSize: 14, textDecorationLine: "underline" },
  legalText: { color: colors.onSurfaceSecondary, fontSize: 11, textAlign: "center", marginTop: spacing.md, lineHeight: 16 },
  legalRow: { flexDirection: "row", justifyContent: "center", gap: spacing.xl, marginTop: spacing.sm },
  legalLink: { color: colors.onSurfaceSecondary, fontSize: 12, textDecorationLine: "underline", paddingVertical: spacing.sm },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  modalCard: { width: "100%", maxWidth: 360, backgroundColor: colors.surfaceSecondary, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: colors.border },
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
    minHeight: 44,
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.lg,
  },
  footerText: { color: colors.muted, fontSize: 11 },
});
