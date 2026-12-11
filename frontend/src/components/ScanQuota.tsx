import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Modal, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { storage } from "@/src/utils/storage";
import { useT } from "@/src/i18n";
import { useSubscription } from "@/src/lib/revenuecat";

type Quota = { isPremium: boolean; remaining: number | null; limit: number | null };

// Nudge only when crossing one of these thresholds, and at most once per 24h.
const NUDGE_AT = [10, 5, 3, 1];
const NUDGE_KEY = "scan_nudge_state";
const DAY_MS = 24 * 60 * 60 * 1000;

export function useScanQuota() {
  const [quota, setQuota] = useState<Quota | null>(null);
  const refresh = useCallback(async () => {
    try {
      const q = await api.getQuota();
      const next = { isPremium: q.is_premium, remaining: q.scans.remaining, limit: q.scans.limit };
      setQuota(next);
      return next;
    } catch {
      return null;
    }
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);
  return { quota, refresh };
}

/** Decide whether to show the soft upgrade sheet after a scan. */
export async function shouldNudge(remaining: number | null): Promise<boolean> {
  if (remaining == null || remaining <= 0) return false;
  const threshold = NUDGE_AT.find((n) => remaining <= n && remaining > (NUDGE_AT[NUDGE_AT.indexOf(n) + 1] ?? 0));
  if (threshold == null) return false;
  const raw = (await storage.getItem(NUDGE_KEY, "")) as string;
  let state = { threshold: 0, ts: 0 };
  try {
    if (raw) state = JSON.parse(raw);
  } catch {}
  if (state.threshold === threshold) return false;
  if (Date.now() - state.ts < DAY_MS && remaining > 1) return false;
  await storage.setItem(NUDGE_KEY, JSON.stringify({ threshold, ts: Date.now() }));
  return true;
}

export function QuotaChip({ quota }: { quota: Quota | null }) {
  const { t } = useT();
  const router = useRouter();
  const { isSubscribed } = useSubscription();
  if (!quota && !isSubscribed) return null;
  if (isSubscribed) {
    return (
      <View style={[styles.chip, styles.chipPremium]} testID="scan-quota-chip">
        <Ionicons name="diamond" size={12} color={colors.onBrandPrimary} />
        <Text style={[styles.chipText, { color: colors.onBrandPrimary }]}>{t("quota_unlimited")}</Text>
      </View>
    );
  }
  const rem = quota?.remaining ?? 0;
  const tone = rem <= 3 ? colors.error : rem <= 10 ? colors.brand : colors.onSurface;
  return (
    <TouchableOpacity
      testID="scan-quota-chip"
      style={[styles.chip, { borderColor: tone }]}
      onPress={() => router.push("/premium")}
      activeOpacity={0.8}
    >
      <Ionicons name="scan" size={12} color={tone} />
      <Text style={[styles.chipText, { color: tone }]}>
        {rem}/{quota?.limit} {t("quota_left")}
      </Text>
    </TouchableOpacity>
  );
}

export function UpgradeSheet({
  visible,
  remaining,
  onClose,
}: {
  visible: boolean;
  remaining: number | null;
  onClose: () => void;
}) {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const out = (remaining ?? 0) <= 0;
  const perks = [
    { icon: "infinite" as const, text: t("upsell_perk_scans") },
    { icon: "cube-outline" as const, text: t("upsell_perk_box") },
    { icon: "notifications-outline" as const, text: t("upsell_perk_alerts") },
    { icon: "download-outline" as const, text: t("upsell_perk_export") },
  ];
  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]} testID="upgrade-sheet">
          <View style={styles.handle} />
          <View style={styles.countWrap}>
            <Text style={styles.countNum} testID="upgrade-sheet-remaining">{Math.max(0, remaining ?? 0)}</Text>
            <Text style={styles.countLabel}>{t("upsell_scans_left")}</Text>
          </View>
          <Text style={styles.title}>{out ? t("upsell_title_out") : t("upsell_title")}</Text>
          <Text style={styles.sub}>{t("upsell_sub")}</Text>
          <View style={styles.perks}>
            {perks.map((p) => (
              <View key={p.text} style={styles.perkRow}>
                <Ionicons name={p.icon} size={18} color={colors.brand} />
                <Text style={styles.perkText}>{p.text}</Text>
              </View>
            ))}
          </View>
          <TouchableOpacity
            testID="upgrade-sheet-cta"
            style={styles.cta}
            onPress={() => {
              onClose();
              router.push("/premium");
            }}
          >
            <Ionicons name="diamond" size={16} color={colors.onBrandPrimary} />
            <Text style={styles.ctaText}>{t("upsell_cta")}</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="upgrade-sheet-later" style={styles.later} onPress={onClose}>
            <Text style={styles.laterText}>{t("upsell_later")}</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 6,
    height: 28,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    backgroundColor: "rgba(23,23,23,0.75)",
  },
  chipPremium: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { fontSize: 12, fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surfaceSecondary,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceTertiary,
    marginBottom: spacing.lg,
  },
  countWrap: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
  countNum: { color: colors.brand, fontSize: 44, fontWeight: "800" },
  countLabel: { color: colors.onSurfaceSecondary, fontSize: 15, fontWeight: "600" },
  title: { color: colors.onSurface, fontSize: 20, fontWeight: "800", marginTop: spacing.sm },
  sub: { color: colors.onSurfaceSecondary, fontSize: 14, marginTop: spacing.xs, lineHeight: 20 },
  perks: { marginTop: spacing.lg, gap: spacing.md },
  perkRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  perkText: { color: colors.onSurface, fontSize: 15, flex: 1 },
  cta: {
    marginTop: spacing.xl,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  ctaText: { color: colors.onBrandPrimary, fontSize: 16, fontWeight: "800" },
  later: { height: 48, alignItems: "center", justifyContent: "center", marginTop: spacing.xs },
  laterText: { color: colors.onSurfaceSecondary, fontSize: 15, fontWeight: "600" },
});
