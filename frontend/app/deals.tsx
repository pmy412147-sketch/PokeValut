import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  RefreshControl,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { useCurrency } from "@/src/context/CurrencyContext";
import { formatPct } from "@/src/utils/format";
import { LoadingState, EmptyState } from "@/src/components/states";
import { useT } from "@/src/i18n";

export default function Deals() {
  const router = useRouter();
  const { t } = useT();
  const { format } = useCurrency();
  const [items, setItems] = useState<any[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.getDeals(30);
      setItems(r.deals || []);
    } catch {
      setItems([]);
    }
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={styles.container} testID="deals-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} testID="back-btn">
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{t("deals_title")}</Text>
            <Text style={styles.subtitle}>{t("deals_subtitle")}</Text>
          </View>
        </View>
      </SafeAreaView>
      {items === null ? (
        <LoadingState label={t("deals_loading")} />
      ) : items.length === 0 ? (
        <EmptyState
          icon="pricetags-outline"
          title={t("deals_empty")}
          subtitle={t("deals_empty_sub")}
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.card_id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
              tintColor={colors.brand}
            />
          }
          contentContainerStyle={{ padding: spacing.xl, gap: spacing.md }}
          renderItem={({ item }) => (
            <TouchableOpacity
              testID={`deal-${item.card_id}`}
              style={styles.row}
              onPress={() =>
                router.push({ pathname: "/card/[id]", params: { id: item.card_id } })
              }
            >
              {item.image ? (
                <Image source={{ uri: item.image }} style={styles.img} />
              ) : (
                <View style={[styles.img, { backgroundColor: colors.surfaceTertiary }]} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.set} numberOfLines={1}>
                  {item.set_name}
                </Text>
                <View style={styles.priceRow}>
                  <Text style={styles.current}>{format(item.current)}</Text>
                  <Text style={styles.trend}>{t("deals_trend")} {format(item.trend)}</Text>
                </View>
              </View>
              <View style={styles.discountPill}>
                <Ionicons name="trending-down" size={12} color={colors.success} />
                <Text style={styles.discountText}>{formatPct(item.diff_pct)}</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceSecondary,
  },
  title: { color: colors.onSurface, fontSize: 22, fontWeight: "700" },
  subtitle: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  img: {
    width: 48,
    height: 68,
    borderRadius: 6,
    resizeMode: "cover",
    backgroundColor: colors.surfaceTertiary,
  },
  name: { color: colors.onSurface, fontSize: 15, fontWeight: "600" },
  set: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  priceRow: { flexDirection: "row", gap: spacing.sm, alignItems: "baseline", marginTop: 4 },
  current: { color: colors.brand, fontWeight: "700", fontSize: 14 },
  trend: { color: colors.muted, fontSize: 12, textDecorationLine: "line-through" },
  discountPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: "rgba(16,185,129,0.15)",
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  discountText: { color: colors.success, fontWeight: "700", fontSize: 12 },
});
