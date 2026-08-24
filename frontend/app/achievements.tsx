import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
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
import { useT } from "@/src/i18n";

type Ach = {
  code: string;
  icon: string;
  title: string;
  desc: string;
  target: number;
  stat: string;
  current: number;
  progress: number;
  unlocked: boolean;
};

export default function AchievementsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useT();
  const { format } = useCurrency();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<{
    achievements: Ach[];
    unlocked_count: number;
    total: number;
    stats: Record<string, number>;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.getAchievements();
      setData(r as any);
    } catch (e) {
      console.warn("achievements load failed", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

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

  const formatCurrent = (a: Ach) => {
    if (a.stat === "portfolio_value") return format(a.current);
    if (a.stat === "best_set_pct") return `${a.current.toFixed(0)}%`;
    return String(Math.round(a.current));
  };
  const formatTarget = (a: Ach) => {
    if (a.stat === "portfolio_value") return format(a.target);
    if (a.stat === "best_set_pct") return `${a.target}%`;
    return String(a.target);
  };

  return (
    <View style={styles.container} testID="achievements-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
            hitSlop={10}
            testID="ach-back"
          >
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={[styles.title, { fontFamily: typography.displayFamily }]}>
            {t("row_achievements")}
          </Text>
          <View style={{ width: 32 }} />
        </View>
      </SafeAreaView>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.xl, paddingBottom: 60 + insets.bottom }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.brand}
            />
          }
        >
          {data && (
            <View style={styles.summary}>
              <Text style={styles.summaryTitle}>
                {data.unlocked_count} / {data.total}
              </Text>
              <Text style={styles.summarySub}>{t("ach_badges_unlocked")}</Text>
              <View style={styles.progressBar}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${(data.unlocked_count / Math.max(1, data.total)) * 100}%`,
                    },
                  ]}
                />
              </View>
            </View>
          )}

          {data?.achievements.map((a) => (
            <View
              key={a.code}
              style={[styles.badge, a.unlocked && styles.badgeUnlocked]}
              testID={`ach-${a.code}`}
            >
              <View
                style={[
                  styles.iconBubble,
                  a.unlocked && { backgroundColor: colors.brand },
                ]}
              >
                <Text style={{ fontSize: 24 }}>{a.icon}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.badgeHeader}>
                  <Text
                    style={[
                      styles.badgeTitle,
                      !a.unlocked && { color: colors.onSurfaceSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {a.title}
                  </Text>
                  {a.unlocked && (
                    <Ionicons name="checkmark-circle" size={18} color={colors.brand} />
                  )}
                </View>
                <Text style={styles.badgeDesc} numberOfLines={2}>
                  {a.desc}
                </Text>
                <View style={styles.progressRow}>
                  <View style={styles.miniBar}>
                    <View
                      style={[
                        styles.miniFill,
                        {
                          width: `${Math.min(100, a.progress * 100)}%`,
                          backgroundColor: a.unlocked ? colors.brand : colors.brandSecondary,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.progressText}>
                    {formatCurrent(a)} / {formatTarget(a)}
                  </Text>
                </View>
              </View>
            </View>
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
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    justifyContent: "space-between",
  },
  backBtn: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: colors.onSurface, fontSize: 22, fontWeight: "700" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },

  summary: {
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: "center",
    marginBottom: spacing.xl,
  },
  summaryTitle: {
    color: colors.brand,
    fontSize: 36,
    fontWeight: "800",
  },
  summarySub: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    letterSpacing: 1,
    textTransform: "uppercase",
    marginTop: 4,
    marginBottom: spacing.md,
  },
  progressBar: {
    width: "100%",
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.surfaceTertiary,
    overflow: "hidden",
  },
  progressFill: { height: "100%", backgroundColor: colors.brand },

  badge: {
    flexDirection: "row",
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
    opacity: 0.75,
  },
  badgeUnlocked: {
    opacity: 1,
    borderColor: colors.brand,
    backgroundColor: "rgba(245,158,11,0.08)",
  },
  iconBubble: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  badgeTitle: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: "700",
    flexShrink: 1,
  },
  badgeDesc: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  miniBar: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surfaceTertiary,
    overflow: "hidden",
  },
  miniFill: { height: "100%" },
  progressText: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    fontWeight: "600",
    minWidth: 60,
    textAlign: "right",
  },
});
