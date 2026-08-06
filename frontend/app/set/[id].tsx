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
import * as api from "@/src/api/client";

export default function SetShoppingScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { format } = useCurrency();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const r = await api.getSetShoppingList(String(id));
      setData(r);
    } catch (e) {
      console.warn("shopping list", e);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  return (
    <View style={styles.container} testID="shopping-list-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} testID="sl-back">
            <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={[styles.title, { fontFamily: typography.displayFamily }]} numberOfLines={1}>
            {data?.set?.name || "Shopping list"}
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
              <Text style={styles.summaryLabel}>Missing</Text>
              <Text style={styles.summaryValue}>
                {data.missing_count} / {data.set?.total}
              </Text>
              <Text style={styles.summarySub}>
                Estimated to complete: {format(data.estimated_cost)}
              </Text>
            </View>
          )}
          {data?.missing?.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="checkmark-circle" size={48} color={colors.success} />
              <Text style={styles.emptyTitle}>Set complete!</Text>
              <Text style={styles.emptySub}>You already own every card in this set. 🎉</Text>
            </View>
          ) : (
            data?.missing?.map((c: any) => (
              <TouchableOpacity
                key={c.card_id}
                onPress={() => router.push(`/card/${c.card_id}`)}
                style={styles.row}
                testID={`sl-card-${c.card_id}`}
              >
                {c.image_low ? (
                  <Image source={{ uri: c.image_low }} style={styles.thumb} />
                ) : (
                  <View style={[styles.thumb, styles.thumbFallback]}>
                    <Ionicons name="card-outline" size={22} color={colors.muted} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>{c.name}</Text>
                  <Text style={styles.sub}>
                    #{c.number} · {c.rarity || "Common"}
                  </Text>
                  {c.cheapest_listing && (
                    <View style={styles.tag}>
                      <Ionicons name="storefront" size={10} color={colors.brand} />
                      <Text style={styles.tagText}>
                        In-app: {format(c.cheapest_listing.price)}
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
                      <Text style={styles.buyLink}>Buy →</Text>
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
    marginBottom: spacing.lg,
    alignItems: "center",
  },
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
