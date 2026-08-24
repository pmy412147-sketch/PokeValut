import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { LoadingState, EmptyState } from "@/src/components/states";
import { formatPct } from "@/src/utils/format";
import { useT } from "@/src/i18n";

export default function SetsProgress() {
  const router = useRouter();
  const { t } = useT();
  const [sets, setSets] = useState<any[] | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.getCollectionSets();
      setSets(r.sets || []);
    } catch {
      setSets([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={styles.container} testID="sets-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
            testID="back-btn"
          >
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>{t("sets_title")}</Text>
          <View style={{ width: 40 }} />
        </View>
      </SafeAreaView>
      {sets === null ? (
        <LoadingState />
      ) : sets.length === 0 ? (
        <EmptyState
          icon="grid-outline"
          title={t("sets_empty")}
          subtitle={t("sets_empty_sub")}
        />
      ) : (
        <FlatList
          data={sets}
          keyExtractor={(item) => item.set_id}
          contentContainerStyle={{ padding: spacing.xl, gap: spacing.md }}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.card}
              testID={`set-progress-${item.set_id}`}
              onPress={() => router.push(`/set/${item.set_id}`)}
              activeOpacity={0.85}
            >
              <View style={styles.rowTop}>
                {item.logo ? (
                  <Image source={{ uri: item.logo }} style={styles.logo} />
                ) : item.symbol ? (
                  <Image source={{ uri: item.symbol }} style={styles.symbol} />
                ) : (
                  <View style={styles.symbol} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.progress}>
                    {item.owned} / {item.total || "?"} · {formatPct(item.pct)}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.muted} />
              </View>
              <View style={styles.barTrack}>
                <View
                  style={[
                    styles.barFill,
                    { width: `${Math.min(100, item.pct)}%` },
                  ]}
                />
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
  card: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
  },
  rowTop: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  logo: {
    width: 80,
    height: 44,
    resizeMode: "contain",
  },
  symbol: {
    width: 32,
    height: 32,
    resizeMode: "contain",
    backgroundColor: colors.surfaceTertiary,
    borderRadius: 6,
  },
  name: { color: colors.onSurface, fontSize: 15, fontWeight: "600" },
  progress: { color: colors.onSurfaceSecondary, fontSize: 13, marginTop: 2 },
  barTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.surfaceTertiary,
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    backgroundColor: colors.brand,
  },
});
