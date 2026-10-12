import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Modal,
  Pressable,
  ActivityIndicator,
} from "react-native";
import { CardImage } from "@/src/components/CardImage";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import * as api from "@/src/api/client";
import { LoadingState, EmptyState } from "@/src/components/states";
import { useCurrency } from "@/src/context/CurrencyContext";
import { useT } from "@/src/i18n";
import { formatPctSigned } from "@/src/utils/format";

export default function Collection() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { format } = useCurrency();
  const { t } = useT();
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<"all" | "gain" | "loss">("all");

  const load = useCallback(async () => {
    try {
      const d = await api.getCollection();
      setData(d);
    } catch {}
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  const remove = async (entryId: string) => {
    setRemoving(true);
    try {
      await api.deleteCollectionEntry(entryId);
      setData((d: any) =>
        d ? { ...d, items: d.items.filter((it: any) => it.entry_id !== entryId) } : d,
      );
      load();
    } catch {}
    setRemoving(false);
    setPendingRemove(null);
  };

  const removeModal = (
    <Modal
      transparent
      visible={!!pendingRemove}
      animationType="fade"
      onRequestClose={() => setPendingRemove(null)}
    >
      <Pressable style={styles.modalBackdrop} onPress={() => setPendingRemove(null)}>
        <Pressable style={styles.modalCard} testID="remove-confirm-modal">
          <Text style={styles.modalTitle}>{t("col_remove_title")}</Text>
          <Text style={styles.modalMsg}>{t("col_remove_msg")}</Text>
          <View style={styles.modalActions}>
            <TouchableOpacity
              testID="remove-cancel-button"
              style={[styles.modalBtn, styles.modalBtnGhost]}
              onPress={() => setPendingRemove(null)}
            >
              <Text style={styles.modalBtnGhostText}>{t("cancel")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="remove-confirm-button"
              style={[styles.modalBtn, styles.modalBtnDanger]}
              disabled={removing}
              onPress={() => pendingRemove && remove(pendingRemove)}
            >
              {removing ? (
                <ActivityIndicator color={colors.onSurface} />
              ) : (
                <Text style={styles.modalBtnDangerText}>{t("remove")}</Text>
              )}
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );

  if (loading)
    return (
      <View style={styles.container}>
        <LoadingState />
      </View>
    );

  const isEmpty = !data || data.items.length === 0;
  const filtered = (data?.items || []).filter((it: any) => {
    if (filter === "all") return true;
    const gain = (it.current_price || 0) - (it.purchase_price || 0);
    return filter === "gain" ? gain >= 0 : gain < 0;
  });

  const gainPositive = (data?.gain ?? 0) >= 0;

  return (
    <View style={styles.container} testID="collection-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <Text style={styles.title}>{t("collection_title")}</Text>
          {!isEmpty ? (
            <>
              <Text style={styles.subLabel}>{t("home_total_value")}</Text>
              <Text style={[styles.total, { fontFamily: typography.displayFamily }]}>
                {format(data?.total_value || 0)}
              </Text>
              <View style={styles.summaryRow}>
                <Text
                  style={{
                    color: gainPositive ? colors.success : colors.error,
                    fontWeight: "700",
                  }}
                >
                  {gainPositive ? "+" : ""}
                  {format(data.gain)} ({formatPctSigned(data.gain_pct)})
                </Text>
                <Text style={styles.count}>· {data.count} cards</Text>
              </View>

              <View style={styles.filterRow}>
                {(["all", "gain", "loss"] as const).map((f) => (
                  <TouchableOpacity
                    key={f}
                    testID={`filter-chip-${f}`}
                    onPress={() => setFilter(f)}
                    style={[styles.chip, filter === f && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>
                      {f === "all" ? t("filter_all") : f === "gain" ? t("filter_gainers") : t("filter_losers")}
                    </Text>
                  </TouchableOpacity>
                ))}
                <View style={{ flex: 1 }} />
                <TouchableOpacity
                  testID="open-sets-progress"
                  style={styles.setsBtn}
                  onPress={() => router.push("/sets")}
                >
                  <Ionicons name="grid-outline" size={14} color={colors.brand} />
                  <Text style={styles.setsBtnText}>{t("sets_button")}</Text>
                </TouchableOpacity>
              </View>
            </>
          ) : null}
        </View>
      </SafeAreaView>

      {isEmpty ? (
        <EmptyState
          icon="albums-outline"
          title={t("collection_empty")}
          subtitle={t("collection_empty_sub")}
        >
          <TouchableOpacity
            testID="collection-empty-scan"
            style={styles.emptyBtn}
            onPress={() => router.push("/(tabs)/scan")}
          >
            <Ionicons name="scan" size={16} color={colors.onBrandPrimary} />
            <Text style={styles.emptyBtnText}>{t("scan_card")}</Text>
          </TouchableOpacity>
        </EmptyState>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.entry_id}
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
          contentContainerStyle={{
            paddingHorizontal: spacing.xl,
            paddingTop: spacing.sm,
            paddingBottom: 140 + insets.bottom,
            gap: spacing.md,
          }}
          renderItem={({ item }) => {
            const gain =
              (item.current_price || 0) * (item.quantity || 1) -
              (item.purchase_price || 0) * (item.quantity || 1);
            const gainClr = gain >= 0 ? colors.success : colors.error;
            return (
              <View style={styles.row}>
                <TouchableOpacity
                  testID={`collection-item-${item.entry_id}`}
                  style={{ flexDirection: "row", flex: 1, gap: spacing.md, alignItems: "center" }}
                  onPress={() =>
                    router.push({ pathname: "/card/[id]", params: { id: item.card_id } })
                  }
                >
                  {item.image ? (
                    <CardImage source={{ uri: item.image }} style={styles.rowImg} />
                  ) : (
                    <View style={[styles.rowImg, { backgroundColor: colors.surfaceTertiary }]} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.rowMeta} numberOfLines={1}>
                      {item.set_name} · {item.condition} · x{item.quantity}
                    </Text>
                    <View style={styles.rowPriceLine}>
                      <Text style={styles.rowPrice}>
                        {format((item.current_price || 0) * (item.quantity || 1))}
                      </Text>
                      {item.purchase_price ? (
                        <Text style={[styles.rowGain, { color: gainClr }]}>
                          {gain >= 0 ? "+" : ""}
                          {format(gain)}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity
                  testID={`remove-${item.entry_id}`}
                  onPress={() => setPendingRemove(item.entry_id)}
                  hitSlop={8}
                  style={styles.removeBtn}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.error} />
                </TouchableOpacity>
              </View>
            );
          }}
        />
      )}
      {removeModal}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
  title: { color: colors.onSurface, fontSize: 26, fontWeight: "700" },
  subLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "600",
    marginTop: spacing.md,
  },
  total: {
    color: colors.onSurface,
    fontSize: 32,
    fontWeight: "700",
    marginTop: 2,
  },
  summaryRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
    alignItems: "center",
  },
  count: { color: colors.onSurfaceSecondary, fontSize: 13 },
  filterRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.lg,
    alignItems: "center",
  },
  setsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.md,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.brandTertiary,
    backgroundColor: "rgba(69,34,2,0.4)",
  },
  setsBtnText: { color: colors.brand, fontSize: 12, fontWeight: "700" },
  chip: {
    height: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { color: colors.onSurfaceSecondary, fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: colors.onBrandPrimary },
  row: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 76,
  },
  rowImg: {
    width: 48,
    height: 68,
    borderRadius: 6,
    resizeMode: "cover",
    backgroundColor: colors.surfaceTertiary,
  },
  rowName: { color: colors.onSurface, fontSize: 15, fontWeight: "600" },
  rowMeta: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  rowPriceLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
  },
  rowPrice: { color: colors.brand, fontWeight: "700", fontSize: 15 },
  rowGain: { fontSize: 12, fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
  },
  modalTitle: { color: colors.onSurface, fontSize: 18, fontWeight: "700" },
  modalMsg: { color: colors.onSurfaceSecondary, fontSize: 15, marginTop: spacing.sm },
  modalActions: { flexDirection: "row", gap: spacing.md, marginTop: spacing.xl },
  modalBtn: {
    flex: 1,
    height: 48,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  modalBtnGhost: { backgroundColor: colors.surfaceTertiary },
  modalBtnGhostText: { color: colors.onSurface, fontWeight: "600", fontSize: 15 },
  modalBtnDanger: { backgroundColor: colors.error },
  modalBtnDangerText: { color: colors.onSurface, fontWeight: "700", fontSize: 15 },
  removeBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: spacing.sm,
  },
  emptyBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.brand,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  emptyBtnText: { color: colors.onBrandPrimary, fontWeight: "700" },
});
