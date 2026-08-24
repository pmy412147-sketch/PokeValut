import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { useCurrency } from "@/src/context/CurrencyContext";
import { LoadingState, EmptyState } from "@/src/components/states";
import { useT } from "@/src/i18n";

export default function Trades() {
  const router = useRouter();
  const { t } = useT();
  const { format } = useCurrency();
  const [items, setItems] = useState<any[] | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.listTrades();
      setItems(r.trades || []);
    } catch {
      setItems([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const remove = (id: string) =>
    Alert.alert(t("delete_trade_title"), t("delete_trade_msg"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await api.deleteTrade(id);
            load();
          } catch {}
        },
      },
    ]);

  const totalNet = (items || []).reduce((s, t) => s + (t.net_value || 0), 0);

  return (
    <View style={styles.container} testID="trades-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} testID="back-btn">
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>{t("trades_title")}</Text>
          <TouchableOpacity
            testID="new-trade-btn"
            style={styles.addBtn}
            onPress={() => router.push("/trade/new")}
          >
            <Ionicons name="add" size={22} color={colors.onBrandPrimary} />
          </TouchableOpacity>
        </View>
        {items && items.length > 0 ? (
          <View style={styles.summary}>
            <Text style={styles.summaryLabel}>{t("trades_net_pl")}</Text>
            <Text
              style={[
                styles.summaryValue,
                { color: totalNet >= 0 ? colors.success : colors.error },
              ]}
            >
              {totalNet >= 0 ? "+" : ""}
              {format(totalNet)}
            </Text>
          </View>
        ) : null}
      </SafeAreaView>
      {items === null ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon="swap-horizontal-outline"
          title={t("trades_empty")}
          subtitle={t("trades_empty_sub")}
        >
          <TouchableOpacity
            testID="empty-new-trade"
            style={styles.emptyCta}
            onPress={() => router.push("/trade/new")}
          >
            <Ionicons name="add-circle" size={16} color={colors.onBrandPrimary} />
            <Text style={styles.emptyCtaText}>{t("trades_log")}</Text>
          </TouchableOpacity>
        </EmptyState>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.trade_id}
          contentContainerStyle={{ padding: spacing.xl, gap: spacing.md }}
          renderItem={({ item }) => (
            <View style={styles.card} testID={`trade-${item.trade_id}`}>
              <View style={styles.rowTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.who}>{item.counterparty}</Text>
                  <Text style={styles.when}>
                    {new Date(item.happened_at).toLocaleDateString()}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.net,
                    { color: item.net_value >= 0 ? colors.success : colors.error },
                  ]}
                >
                  {item.net_value >= 0 ? "+" : ""}
                  {format(item.net_value)}
                </Text>
              </View>
              <View style={styles.legRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.legLabel}>{t("trades_you_gave")}</Text>
                  <Text style={styles.legValue}>
                    {item.given?.length || 0} {t("trades_cards")} · {format(item.given_value)}
                  </Text>
                </View>
                <Ionicons name="arrow-forward" size={16} color={colors.muted} />
                <View style={{ flex: 1, alignItems: "flex-end" }}>
                  <Text style={styles.legLabel}>{t("trades_you_got")}</Text>
                  <Text style={styles.legValue}>
                    {item.received?.length || 0} {t("trades_cards")} · {format(item.received_value)}
                  </Text>
                </View>
              </View>
              {item.note ? <Text style={styles.note}>“{item.note}”</Text> : null}
              <TouchableOpacity
                testID={`trade-del-${item.trade_id}`}
                onPress={() => remove(item.trade_id)}
                style={styles.delBtn}
              >
                <Ionicons name="trash-outline" size={14} color={colors.error} />
                <Text style={{ color: colors.error, fontSize: 12, fontWeight: "600" }}>{t("delete")}</Text>
              </TouchableOpacity>
            </View>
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
    justifyContent: "space-between",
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
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: colors.onSurface, fontSize: 18, fontWeight: "700" },
  summary: {
    marginHorizontal: spacing.xl,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  summaryLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "600",
  },
  summaryValue: { fontSize: 22, fontWeight: "700", marginTop: 4 },
  card: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  rowTop: { flexDirection: "row", alignItems: "center" },
  who: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  when: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  net: { fontSize: 16, fontWeight: "700" },
  legRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  legLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 1,
    fontWeight: "600",
  },
  legValue: { color: colors.onSurface, fontSize: 13, fontWeight: "600", marginTop: 2 },
  note: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    fontStyle: "italic",
  },
  delBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-end",
    padding: 4,
  },
  emptyCta: {
    marginTop: spacing.lg,
    backgroundColor: colors.brand,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  emptyCtaText: { color: colors.onBrandPrimary, fontWeight: "700" },
});
