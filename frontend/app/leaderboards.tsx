import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import { useCurrency } from "@/src/context/CurrencyContext";
import * as api from "@/src/api/client";
import { formatPctSigned } from "@/src/utils/format";
import { useT } from "@/src/i18n";

export default function LeaderboardsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useT();
  const { format } = useCurrency();
  const [tab, setTab] = useState<"value" | "gainers">("value");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<{ top_value: any[]; top_gainers: any[] } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.getLeaderboards();
      setData(r as any);
    } catch (e) {
      console.warn("leaderboards", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    setLoading(true);
    load();
  }, [load]));

  const list = tab === "value" ? data?.top_value : data?.top_gainers;
  const onRefresh = () => { setRefreshing(true); load(); };

  return (
    <View style={styles.container} testID="leaderboards-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} testID="lb-back">
            <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={[styles.title, { fontFamily: typography.displayFamily }]}>
            {t("lb_title")}
          </Text>
          <View style={{ width: 24 }} />
        </View>
        <View style={styles.tabs}>
          {(["value", "gainers"] as const).map((k) => (
            <TouchableOpacity
              key={k}
              onPress={() => setTab(k)}
              style={[styles.tab, tab === k && styles.tabActive]}
              testID={`lb-tab-${k}`}
            >
              <Text style={[styles.tabText, tab === k && styles.tabTextActive]}>
                {k === "value" ? t("lb_top_value") : t("lb_top_gainers")}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </SafeAreaView>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.xl, paddingBottom: 60 + insets.bottom }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
        >
          {(!list || list.length === 0) && (
            <View style={styles.empty}>
              <Ionicons name="trophy-outline" size={48} color={colors.muted} />
              <Text style={styles.emptyTitle}>{t("lb_empty")}</Text>
              <Text style={styles.emptySub}>{t("lb_empty_sub")}</Text>
            </View>
          )}
          {list?.map((row: any, i: number) => (
            <TouchableOpacity
              key={row.user_id}
              onPress={() => router.push(`/user/${row.user_id}`)}
              style={styles.row}
              testID={`lb-row-${i}`}
            >
              <View style={[styles.rank, i < 3 && styles[`rank${i + 1}` as any]]}>
                <Text style={styles.rankText}>#{i + 1}</Text>
              </View>
              {row.picture ? (
                <Image source={{ uri: row.picture }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Ionicons name="person" size={18} color={colors.onSurface} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>
                  {row.handle ? `@${row.handle}` : row.name}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {row.cards} {t("trades_cards")} · {format(row.value)}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                {tab === "value" ? (
                  <Text style={styles.metric}>{format(row.value)}</Text>
                ) : (
                  <Text style={[styles.metric, row.gain7d_pct >= 0 ? styles.up : styles.down]}>
                    {formatPctSigned(row.gain7d_pct)}
                  </Text>
                )}
              </View>
            </TouchableOpacity>
          ))}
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
  tabs: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  tab: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    alignItems: "center",
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  tabText: { color: colors.onSurfaceSecondary, fontWeight: "600", fontSize: 13 },
  tabTextActive: { color: colors.onBrandPrimary },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  row: {
    flexDirection: "row",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
    alignItems: "center",
  },
  rank: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceTertiary,
  },
  rank1: { backgroundColor: "#FFD700" },
  rank2: { backgroundColor: "#C0C0C0" },
  rank3: { backgroundColor: "#CD7F32" },
  rankText: { color: colors.onBrandPrimary, fontWeight: "800", fontSize: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceTertiary },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  name: { color: colors.onSurface, fontWeight: "700", fontSize: 14 },
  sub: { color: colors.onSurfaceSecondary, fontSize: 11, marginTop: 2 },
  metric: { color: colors.onSurface, fontSize: 14, fontWeight: "800" },
  up: { color: colors.success },
  down: { color: colors.error },
  empty: { alignItems: "center", paddingVertical: 60, gap: spacing.sm },
  emptyTitle: { color: colors.onSurface, fontSize: 16, fontWeight: "700" },
  emptySub: { color: colors.onSurfaceSecondary, fontSize: 13, textAlign: "center" },
});
