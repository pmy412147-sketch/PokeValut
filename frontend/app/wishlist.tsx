import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
} from "react-native";
import { CardImage } from "@/src/components/CardImage";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { LoadingState, EmptyState } from "@/src/components/states";
import { useT } from "@/src/i18n";

export default function Wishlist() {
  const router = useRouter();
  const { t } = useT();
  const [items, setItems] = useState<any[] | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.getWishlist();
      setItems(r.items || []);
    } catch {
      setItems([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const remove = async (card_id: string) => {
    try {
      await api.deleteWishlist(card_id);
      load();
    } catch {}
  };

  return (
    <View style={styles.container} testID="wishlist-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} testID="back-btn">
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>{t("wishlist_title")}</Text>
          <View style={{ width: 40 }} />
        </View>
      </SafeAreaView>
      {items === null ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon="heart-outline"
          title={t("wishlist_empty")}
          subtitle={t("wishlist_empty_sub")}
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.entry_id}
          contentContainerStyle={{ padding: spacing.xl, gap: spacing.md }}
          renderItem={({ item }) => (
            <View style={styles.row}>
              <TouchableOpacity
                style={{ flexDirection: "row", flex: 1, gap: spacing.md, alignItems: "center" }}
                onPress={() =>
                  router.push({ pathname: "/card/[id]", params: { id: item.card_id } })
                }
              >
                {item.image ? (
                  <CardImage source={{ uri: item.image }} style={styles.img} />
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
                  <Text style={styles.price}>
                    €{Number(item.current_price || 0).toFixed(2)}
                  </Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                testID={`wishlist-remove-${item.card_id}`}
                onPress={() => remove(item.card_id)}
                style={styles.rmBtn}
              >
                <Ionicons name="heart" size={20} color={colors.error} />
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
  price: { color: colors.brand, fontSize: 14, fontWeight: "700", marginTop: 4 },
  rmBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
});
