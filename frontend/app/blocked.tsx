import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, RefreshControl } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { useT } from "@/src/i18n";

export default function BlockedUsers() {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<any[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await api.getBlocks()).blocks);
    } catch {
      setItems([]);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const unblock = async (id: string) => {
    setBusy(id);
    try {
      await api.unblockUser(id);
      setItems((x) => (x || []).filter((b) => b.user_id !== id));
    } catch {}
    setBusy(null);
  };

  return (
    <View style={styles.container} testID="blocked-users-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <TouchableOpacity testID="blocked-back" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </TouchableOpacity>
        <Text style={styles.title}>{t("pf_blocked_users")}</Text>
        <View style={styles.iconBtn} />
      </View>
      {items === null ? (
        <ActivityIndicator color={colors.brand} style={{ marginTop: spacing.xxl }} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.xl, paddingBottom: insets.bottom + spacing.xl }}
          refreshControl={<RefreshControl refreshing={false} onRefresh={load} tintColor={colors.brand} />}
        >
          {items.length === 0 ? (
            <Text style={styles.empty} testID="blocked-empty">{t("blocked_empty")}</Text>
          ) : (
            items.map((b) => (
              <View key={b.user_id} style={styles.row} testID={`blocked-${b.user_id}`}>
                {b.user?.picture ? (
                  <Image source={{ uri: b.user.picture }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, styles.avatarPh]}>
                    <Ionicons name="person" size={18} color={colors.onSurfaceSecondary} />
                  </View>
                )}
                <Text style={styles.name} numberOfLines={1}>
                  {b.user?.name || (b.user?.handle ? `@${b.user.handle}` : b.user_id)}
                </Text>
                <TouchableOpacity
                  testID={`unblock-${b.user_id}`}
                  style={styles.unblock}
                  onPress={() => unblock(b.user_id)}
                  disabled={busy === b.user_id}
                >
                  {busy === b.user_id ? (
                    <ActivityIndicator color={colors.onSurface} />
                  ) : (
                    <Text style={styles.unblockText}>{t("unblock")}</Text>
                  )}
                </TouchableOpacity>
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  title: { color: colors.onSurface, fontSize: 17, fontWeight: "700" },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  empty: { color: colors.onSurfaceSecondary, textAlign: "center", marginTop: spacing.xxl },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 64, borderBottomWidth: 1, borderBottomColor: colors.border },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarPh: { backgroundColor: colors.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  name: { flex: 1, color: colors.onSurface, fontSize: 15, fontWeight: "600" },
  unblock: { height: 36, minWidth: 96, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  unblockText: { color: colors.onSurface, fontWeight: "700", fontSize: 13 },
});
