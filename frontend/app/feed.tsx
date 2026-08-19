import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  TouchableOpacity,
  Image,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { PostCard } from "@/src/components/PostCard";
import { useCurrency } from "@/src/context/CurrencyContext";
import { useT } from "@/src/i18n";
import { LoadingState, EmptyState } from "@/src/components/states";

export default function Feed() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { format } = useCurrency();
  const { t } = useT();
  const [items, setItems] = useState<any[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.getFeed(40);
      setItems(r.items || []);
    } catch { setItems([]); }
    setRefreshing(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <View style={styles.container} testID="feed-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>{t("feed_title")}</Text>
          <TouchableOpacity
            onPress={() => router.push("/post/new")}
            style={styles.newBtn}
            testID="new-post-btn"
          >
            <Ionicons name="add" size={22} color={colors.onBrandPrimary} />
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      {items === null ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon="chatbubbles-outline"
          title={t("feed_empty")}
          subtitle={t("feed_empty_sub")}
        >
          <TouchableOpacity
            testID="empty-new-post"
            style={styles.cta}
            onPress={() => router.push("/post/new")}
          >
            <Ionicons name="add-circle" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.ctaText}>{t("post_something")}</Text>
          </TouchableOpacity>
        </EmptyState>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(it, idx) =>
            it.type === "post" ? `p-${it.post.post_id}` : `l-${it.listing.listing_id}-${idx}`
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); load(); }}
              tintColor={colors.brand}
            />
          }
          contentContainerStyle={{
            padding: spacing.xl,
            paddingBottom: 40 + insets.bottom,
            gap: spacing.md,
          }}
          renderItem={({ item }) => {
            if (item.type === "post") {
              return (
                <PostCard post={item.post} onChange={load} testID={`feed-post-${item.post.post_id}`} />
              );
            }
            const l = item.listing;
            return (
              <TouchableOpacity
                testID={`feed-listing-${l.listing_id}`}
                style={styles.listingCard}
                onPress={() => router.push({ pathname: "/listing/[id]", params: { id: l.listing_id } })}
              >
                <View style={styles.listingBadge}>
                  <Ionicons name="storefront" size={11} color={colors.brand} />
                  <Text style={styles.listingBadgeText}>{t("for_sale")}</Text>
                </View>
                <View style={styles.listingRow}>
                  {l.card?.image ? (
                    <Image source={{ uri: l.card.image }} style={styles.listingImg} />
                  ) : (
                    <View style={[styles.listingImg, { backgroundColor: colors.surfaceTertiary }]} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listingName} numberOfLines={1}>{l.card?.name}</Text>
                    <Text style={styles.listingSub}>{l.condition} · {l.card?.set_name}</Text>
                    <Text style={styles.listingSeller}>
                      @{l.seller?.handle || l.seller?.name || "trainer"}
                    </Text>
                  </View>
                  <Text style={styles.listingPrice}>{format(l.price)}</Text>
                </View>
              </TouchableOpacity>
            );
          }}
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
  newBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: "center", justifyContent: "center",
    backgroundColor: colors.brand,
  },
  title: { color: colors.onSurface, fontSize: 22, fontWeight: "700" },
  listingCard: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  listingBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.brandTertiary,
  },
  listingBadgeText: { color: colors.brand, fontSize: 10, fontWeight: "700", letterSpacing: 0.8 },
  listingRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  listingImg: { width: 48, height: 68, borderRadius: 6, resizeMode: "cover" },
  listingName: { color: colors.onSurface, fontSize: 15, fontWeight: "600" },
  listingSub: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  listingSeller: { color: colors.brand, fontSize: 12, fontWeight: "600", marginTop: 4 },
  listingPrice: { color: colors.brand, fontSize: 16, fontWeight: "700" },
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
