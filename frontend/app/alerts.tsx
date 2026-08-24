import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { LoadingState, EmptyState } from "@/src/components/states";
import { useT } from "@/src/i18n";

export default function Alerts() {
  const router = useRouter();
  const { t } = useT();
  const [items, setItems] = useState<any[] | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.getAlerts();
      setItems(r.alerts || []);
    } catch {
      setItems([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const remove = async (id: string) => {
    try {
      await api.deleteAlert(id);
      load();
    } catch {}
  };

  return (
    <View style={styles.container} testID="alerts-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} testID="back-btn">
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>{t("alerts_title")}</Text>
          <View style={{ width: 40 }} />
        </View>
      </SafeAreaView>
      {items === null ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon="notifications-outline"
          title={t("alerts_empty")}
          subtitle={t("alerts_empty_sub")}
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.alert_id}
          contentContainerStyle={{ padding: spacing.xl, gap: spacing.md }}
          renderItem={({ item }) => (
            <View style={styles.row}>
              <View style={styles.iconBubble}>
                <Ionicons name="notifications" size={16} color={colors.brand} />
              </View>
              <TouchableOpacity
                style={{ flex: 1 }}
                onPress={() =>
                  router.push({ pathname: "/card/[id]", params: { id: item.card_id } })
                }
              >
                <Text style={styles.name}>{t("alerts_card")} #{item.card_id}</Text>
                <Text style={styles.sub}>
                  ±{item.threshold_percent}% · {item.direction}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID={`alert-remove-${item.alert_id}`}
                onPress={() => remove(item.alert_id)}
                style={styles.rmBtn}
              >
                <Ionicons name="trash-outline" size={18} color={colors.error} />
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
  title: { color: colors.onSurface, fontSize: 18, fontWeight: "700" },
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
  iconBubble: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { color: colors.onSurface, fontSize: 14, fontWeight: "600" },
  sub: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  rmBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
});
