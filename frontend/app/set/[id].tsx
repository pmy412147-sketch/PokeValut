import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Linking,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import { useCurrency } from "@/src/context/CurrencyContext";
import { OwnedBadge } from "@/src/components/OwnedBadge";
import * as api from "@/src/api/client";
import { useT } from "@/src/i18n";

export default function SetShoppingScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { format } = useCurrency();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [mode, setMode] = useState<"missing" | "owned" | "all">("missing");

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const r = await api.getSetShoppingList(String(id), mode);
      setData(r);
    } catch (e) {
      console.warn("shopping list", e);
    } finally {
      setLoading(false);
    }
  }, [id, mode]);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  return (
    <View style={styles.container} testID="shopping-list-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} testID="sl-back">
            <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={[styles.title, { fontFamily: typography.displayFamily }]} numberOfLines={1}>
            {data?.set?.name || t("ssl_title")}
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
          {data && (
            <View style={styles.summary}>
              <Text style={styles.summaryLabel}>{mode === "missing" ? t("ssl_missing") : mode === "owned" ? t("ssl_owned") : t("ssl_total")}</Text>
              <Text style={styles.summaryValue}>
                {mode === "owned"
                  ? `${data.owned_count} / ${data.set?.total}`
                  : mode === "all"
                  ? `${data.set?.total}`
                  : `${data.missing_count} / ${data.set?.total}`}
              </Text>
              <Text style={styles.summarySub}>
                {mode === "missing"
                  ? `${t("ssl_est_complete")}: ${format(data.estimated_cost)}`
                  : mode === "owned"
                  ? `${data.owned_count} ${t("trades_cards")} ${t("ssl_in_collection")}`
                  : `${data.owned_count} ${t("ssl_owned_l")} · ${data.missing_count} ${t("ssl_missing_l")}`}
              </Text>
            </View>
          )}

          <View style={styles.chipsRow}>
            {(["missing", "owned", "all"] as const).map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => {
                  setMode(m);
                  setLoading(true);
                }}
                style={[styles.chip, mode === m && styles.chipActive]}
                testID={`sl-mode-${m}`}
              >
                <Text style={[styles.chipText, mode === m && styles.chipTextActive]}>
                  {m === "missing" ? t("ssl_missing") : m === "owned" ? t("ssl_owned") : t("filter_all")}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {data?.missing?.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons
                name={mode === "missing" ? "checkmark-circle" : "list-outline"}
                size={48}
                color={mode === "missing" ? colors.success : colors.muted}
              />
              <Text style={styles.emptyTitle}>
                {mode === "missing" ? t("ssl_complete") : mode === "owned" ? t("ssl_none_owned") : t("ssl_empty")}
              </Text>
              <Text style={styles.emptySub}>
                {mode === "missing"
                  ? t("ssl_complete_sub")
                  : t("ssl_empty_sub")}
              </Text>
            </View>
          ) : (
            data?.missing?.map((c: any) => (
              <TouchableOpacity
                key={c.card_id}
                onPress={() => router.push(`/card/${c.card_id}`)}
                style={styles.row}
                testID={`sl-card-${c.card_id}`}
              >
                <View>
                  {c.image_low ? (
                    <Image source={{ uri: c.image_low }} style={styles.thumb} />
                  ) : (
                    <View style={[styles.thumb, styles.thumbFallback]}>
                      <Ionicons name="card-outline" size={22} color={colors.muted} />
                    </View>
                  )}
                  <OwnedBadge owned={c.owned} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>{c.name}</Text>
                  <Text style={styles.sub}>
                    #{c.number} · {c.rarity || "Common"}
                  </Text>
                  {c.cheapest_listing && (
                    <View style={styles.tag}>
                      <Ionicons name="storefront" size={10} color={colors.brand} />
                      <Text style={styles.tagText}>
                        {t("ssl_in_app")}: {format(c.cheapest_listing.price)}
                      </Text>
                    </View>
                  )}
                </View>
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <Text style={styles.price}>{c.price ? format(c.price) : "—"}</Text>
                  {c.buy_links?.cardmarket && (
                    <TouchableOpacity
                      onPress={() => Linking.openURL(c.buy_links.cardmarket)}
                      hitSlop={6}
                    >
                      <Text style={styles.buyLink}>{t("ssl_buy")}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </TouchableOpacity>
            ))
          )}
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
    paddingBottom: spacing.sm,
  },
  title: { color: colors.onSurface, fontSize: 20, fontWeight: "700", flex: 1, textAlign: "center", marginHorizontal: spacing.md },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  summary: {
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
    alignItems: "center",
  },
  chipsRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  chip: {
    flex: 1,
    alignItems: "center",
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.brand,
    borderColor: colors.brand,
  },
  chipText: { color: colors.onSurfaceSecondary, fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: colors.onBrandPrimary },
  summaryLabel: { color: colors.onSurfaceSecondary, fontSize: 11, letterSpacing: 1, textTransform: "uppercase" },
  summaryValue: { color: colors.brand, fontSize: 32, fontWeight: "800", marginVertical: 4 },
  summarySub: { color: colors.onSurfaceSecondary, fontSize: 12 },
  row: {
    flexDirection: "row",
    gap: spacing.md,
    padding: spacing.sm,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
    alignItems: "center",
  },
  thumb: { width: 46, height: 64, borderRadius: 4, backgroundColor: colors.surfaceTertiary },
  thumbFallback: { alignItems: "center", justifyContent: "center" },
  name: { color: colors.onSurface, fontWeight: "700", fontSize: 14 },
  sub: { color: colors.onSurfaceSecondary, fontSize: 11, marginTop: 2 },
  tag: {
    flexDirection: "row",
    gap: 4,
    alignItems: "center",
    marginTop: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: "flex-start",
    backgroundColor: "rgba(245,158,11,0.15)",
  },
  tagText: { color: colors.brand, fontSize: 10, fontWeight: "700" },
  price: { color: colors.onSurface, fontWeight: "800", fontSize: 14 },
  buyLink: { color: colors.brand, fontWeight: "700", fontSize: 12 },
  empty: { alignItems: "center", paddingVertical: 60, gap: spacing.sm },
  emptyTitle: { color: colors.onSurface, fontSize: 18, fontWeight: "700" },
  emptySub: { color: colors.onSurfaceSecondary, fontSize: 13, textAlign: "center" },
});
