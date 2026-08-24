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
import { LoadingState, EmptyState } from "@/src/components/states";
import { useT } from "@/src/i18n";

export default function Messages() {
  const router = useRouter();
  const { t } = useT();
  const [threads, setThreads] = useState<any[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.listThreads();
      setThreads(r.threads || []);
    } catch {
      setThreads([]);
    }
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={styles.container} testID="messages-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>{t("messages_title")}</Text>
          <View style={{ width: 40 }} />
        </View>
      </SafeAreaView>
      {threads === null ? (
        <LoadingState />
      ) : threads.length === 0 ? (
        <EmptyState
          icon="chatbubbles-outline"
          title={t("no_conversations")}
          subtitle={t("no_conversations_sub")}
        />
      ) : (
        <FlatList
          data={threads}
          keyExtractor={(th) => th.other_user_id}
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
          contentContainerStyle={{ padding: spacing.xl, gap: spacing.sm }}
          renderItem={({ item }) => (
            <TouchableOpacity
              testID={`thread-${item.other_user_id}`}
              style={styles.row}
              onPress={() => router.push({ pathname: "/thread/[id]", params: { id: item.other_user_id } })}
            >
              {item.other?.picture ? (
                <Image source={{ uri: item.other.picture }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, { alignItems: "center", justifyContent: "center" }]}>
                  <Ionicons name="person" size={18} color={colors.onSurface} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.other?.handle ? `@${item.other.handle}` : item.other?.name || t("trainer")}
                </Text>
                <Text style={styles.preview} numberOfLines={1}>{item.last_message}</Text>
              </View>
              {item.unread > 0 ? (
                <View style={styles.unread}>
                  <Text style={styles.unreadText}>{item.unread}</Text>
                </View>
              ) : null}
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
  iconBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: "center", justifyContent: "center",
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
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceTertiary },
  name: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  preview: { color: colors.onSurfaceSecondary, fontSize: 13, marginTop: 2 },
  unread: {
    minWidth: 22,
    paddingHorizontal: 6,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadText: { color: colors.onBrandPrimary, fontSize: 11, fontWeight: "700" },
});
