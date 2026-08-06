import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import { useCurrency } from "@/src/context/CurrencyContext";
import * as api from "@/src/api/client";
import { formatPctSigned } from "@/src/utils/format";

const KIND_ICON: Record<string, any> = {
  ETB: "cube-outline",
  "Booster Box": "gift-outline",
  "Booster Pack": "layers-outline",
  Bundle: "briefcase-outline",
  "Promo Pack": "sparkles-outline",
};

export default function SealedScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { format } = useCurrency();
  const [tab, setTab] = useState<"catalog" | "mine">("catalog");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [kinds, setKinds] = useState<string[]>([]);
  const [kindFilter, setKindFilter] = useState<string | null>(null);
  const [mine, setMine] = useState<any>(null);

  const load = useCallback(async () => {
    try {
      const [c, m] = await Promise.all([
        api.getSealedCatalog(kindFilter || undefined),
        api.getSealedCollection().catch(() => null),
      ]);
      setCatalog(c.items || []);
      setKinds(c.kinds || []);
      setMine(m);
    } catch (e) {
      console.warn("sealed load", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [kindFilter]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const add = async (item: any) => {
    try {
      await api.addSealed({ sealed_id: item.id, quantity: 1 });
      Alert.alert("Added", `${item.name} added to your sealed collection.`);
      load();
    } catch (e: any) {
      Alert.alert("Failed", e?.message || "Unknown error");
    }
  };

  const remove = async (entry_id: string) => {
    try {
      await api.removeSealed(entry_id);
      load();
    } catch (e: any) {
      Alert.alert("Failed", e?.message || "Unknown error");
    }
  };

  return (
    <View style={styles.container} testID="sealed-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} testID="sealed-back">
            <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={[styles.title, { fontFamily: typography.displayFamily }]}>
            Sealed
          </Text>
          <View style={{ width: 24 }} />
        </View>

        <View style={styles.tabs}>
          {(["catalog", "mine"] as const).map((k) => (
            <TouchableOpacity
              key={k}
              onPress={() => setTab(k)}
              style={[styles.tab, tab === k && styles.tabActive]}
              testID={`sealed-tab-${k}`}
            >
              <Text style={[styles.tabText, tab === k && styles.tabTextActive]}>
                {k === "catalog" ? "Browse" : "My Sealed"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </SafeAreaView>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
        </View>
      ) : tab === "catalog" ? (
        <ScrollView
          contentContainerStyle={{ padding: spacing.xl, paddingBottom: 60 + insets.bottom }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
        >
          <View style={styles.chipsRow}>
            <Chip label="All" active={!kindFilter} onPress={() => setKindFilter(null)} />
            {kinds.map((k) => (
              <Chip key={k} label={k} active={kindFilter === k} onPress={() => setKindFilter(k)} />
            ))}
          </View>
          {catalog.map((item) => (
            <View key={item.id} style={styles.card} testID={`sealed-item-${item.id}`}>
              <View style={[styles.iconBubble, { backgroundColor: colors.brandTertiary }]}>
                <Ionicons name={KIND_ICON[item.kind] || "cube-outline"} size={22} color={colors.brand} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardName} numberOfLines={2}>{item.name}</Text>
                <Text style={styles.cardMeta}>{item.kind}</Text>
                <View style={styles.priceRow}>
                  <Text style={styles.msrp}>MSRP {format(item.msrp)}</Text>
                  <Text style={styles.market}>{format(item.market)}</Text>
                  <Text style={[styles.gain, item.gain_pct >= 0 ? styles.up : styles.down]}>
                    {formatPctSigned(item.gain_pct)}
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => add(item)} style={styles.addBtn} testID={`sealed-add-${item.id}`}>
                <Ionicons name="add" size={20} color={colors.onBrandPrimary} />
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.xl, paddingBottom: 60 + insets.bottom }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
        >
          {mine && mine.items.length > 0 ? (
            <>
              <View style={styles.summary}>
                <Text style={styles.summaryLabel}>Total value</Text>
                <Text style={styles.summaryValue}>{format(mine.total_value)}</Text>
                <View style={styles.summaryRow}>
                  <Text style={styles.summarySub}>
                    Cost {format(mine.total_cost)}
                  </Text>
                  <Text style={[styles.summaryGain, mine.gain >= 0 ? styles.up : styles.down]}>
                    {mine.gain >= 0 ? "+" : ""}
                    {format(mine.gain)} ({formatPctSigned(mine.gain_pct)})
                  </Text>
                </View>
              </View>
              {mine.items.map((it: any) => (
                <View key={it.entry_id} style={styles.card}>
                  <View style={[styles.iconBubble, { backgroundColor: colors.brandTertiary }]}>
                    <Ionicons
                      name={KIND_ICON[it.product.kind] || "cube-outline"}
                      size={22}
                      color={colors.brand}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardName} numberOfLines={2}>{it.product.name}</Text>
                    <Text style={styles.cardMeta}>
                      Qty {it.quantity} · Cost {format(it.cost)} · Value {format(it.value)}
                    </Text>
                    <Text style={[styles.gain, it.gain >= 0 ? styles.up : styles.down]}>
                      {it.gain >= 0 ? "+" : ""}
                      {format(it.gain)}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => remove(it.entry_id)} hitSlop={10}>
                    <Ionicons name="trash-outline" size={18} color={colors.muted} />
                  </TouchableOpacity>
                </View>
              ))}
            </>
          ) : (
            <View style={styles.empty}>
              <Ionicons name="cube-outline" size={48} color={colors.muted} />
              <Text style={styles.emptyTitle}>No sealed products yet</Text>
              <Text style={styles.emptySub}>Add booster boxes, ETBs and packs to track their value.</Text>
              <TouchableOpacity style={styles.browseBtn} onPress={() => setTab("catalog")}>
                <Text style={styles.browseBtnText}>Browse sealed products</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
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
    backgroundColor: colors.surface,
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
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.lg },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { color: colors.onSurfaceSecondary, fontSize: 12, fontWeight: "600" },
  chipTextActive: { color: colors.onBrandPrimary },

  card: {
    flexDirection: "row",
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
    alignItems: "center",
  },
  iconBubble: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  cardName: { color: colors.onSurface, fontWeight: "700", fontSize: 14 },
  cardMeta: { color: colors.onSurfaceSecondary, fontSize: 11, marginTop: 2 },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: 4,
  },
  msrp: { color: colors.muted, fontSize: 11, textDecorationLine: "line-through" },
  market: { color: colors.onSurface, fontSize: 13, fontWeight: "700" },
  gain: { fontSize: 12, fontWeight: "700" },
  up: { color: colors.success },
  down: { color: colors.error },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  summary: {
    padding: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  summaryLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: "uppercase",
    marginBottom: 4,
  },
  summaryValue: { color: colors.brand, fontSize: 32, fontWeight: "800" },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.sm },
  summarySub: { color: colors.onSurfaceSecondary, fontSize: 12 },
  summaryGain: { fontSize: 13, fontWeight: "700" },

  empty: { alignItems: "center", paddingVertical: 60, gap: spacing.sm },
  emptyTitle: { color: colors.onSurface, fontSize: 16, fontWeight: "700" },
  emptySub: { color: colors.onSurfaceSecondary, fontSize: 13, textAlign: "center", paddingHorizontal: spacing.xl },
  browseBtn: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    backgroundColor: colors.brand,
    borderRadius: radius.pill,
  },
  browseBtnText: { color: colors.onBrandPrimary, fontWeight: "700" },
});
