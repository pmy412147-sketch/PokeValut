import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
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

export default function MyListings() {
  const router = useRouter();
  const { t } = useT();
  const { format } = useCurrency();
  const [items, setItems] = useState<any[] | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.getMyListings();
      setItems(r.listings || []);
    } catch { setItems([]); }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const remove = (id: string) =>
    Alert.alert(t("delete_listing_title"), t("delete_listing_msg"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("delete"), style: "destructive", onPress: async () => {
        try { await api.deleteListing(id); load(); } catch {}
      }},
    ]);

  return (
    <View style={styles.container} testID="my-listings-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>{t("my_listings_title")}</Text>
          <TouchableOpacity onPress={() => router.push("/listing/new")} style={styles.addBtn} testID="new-listing">
            <Ionicons name="add" size={22} color={colors.onBrandPrimary} />
          </TouchableOpacity>
        </View>
      </SafeAreaView>
      {items === null ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon="storefront-outline"
          title={t("my_listings_empty")}
          subtitle={t("my_listings_empty_sub")}
        >
          <TouchableOpacity style={styles.cta} onPress={() => router.push("/listing/new")}>
            <Ionicons name="add-circle" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.ctaText}>{t("list_a_card")}</Text>
          </TouchableOpacity>
        </EmptyState>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.listing_id}
          contentContainerStyle={{ padding: spacing.xl, gap: spacing.md }}
          renderItem={({ item }) => (
            <View style={styles.row}>
              <TouchableOpacity
                onPress={() => router.push({ pathname: "/listing/[id]", params: { id: item.listing_id } })}
                style={{ flexDirection: "row", flex: 1, gap: spacing.md, alignItems: "center" }}
              >
                {item.card?.image ? (
                  <Image source={{ uri: item.card.image }} style={styles.img} />
                ) : (
                  <View style={[styles.img, { backgroundColor: colors.surfaceTertiary }]} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>{item.card?.name}</Text>
                  <Text style={styles.sub}>{item.condition} · {item.status}</Text>
                  <Text style={styles.price}>{format(item.price)}</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => remove(item.listing_id)} style={styles.delBtn} testID={`del-${item.listing_id}`}>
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
  iconBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: "center", justifyContent: "center",
    backgroundColor: colors.surfaceSecondary,
  },
  addBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: "center", justifyContent: "center",
    backgroundColor: colors.brand,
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
  img: { width: 48, height: 68, borderRadius: 6, resizeMode: "cover", backgroundColor: colors.surfaceTertiary },
  name: { color: colors.onSurface, fontSize: 15, fontWeight: "600" },
  sub: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  price: { color: colors.brand, fontSize: 14, fontWeight: "700", marginTop: 4 },
  delBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  cta: {
    marginTop: spacing.lg,
    backgroundColor: colors.brand,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  ctaText: { color: colors.onBrandPrimary, fontWeight: "700" },
});
