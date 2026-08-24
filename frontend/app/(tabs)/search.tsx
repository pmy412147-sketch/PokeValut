import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  FlatList,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { CardImage } from "@/src/components/CardImage";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { useCurrency } from "@/src/context/CurrencyContext";
import { useT } from "@/src/i18n";
import { EmptyState } from "@/src/components/states";
import { OwnedBadge } from "@/src/components/OwnedBadge";
import { useOwned } from "@/src/context/OwnedContext";

type Tab = "cards" | "market" | "people";

export default function Market() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { format } = useCurrency();
  const { t } = useT();
  const { isOwned, isWished } = useOwned();
  const [ownedFilter, setOwnedFilter] = useState<"all" | "owned" | "missing">("all");
  const [tab, setTab] = useState<Tab>("cards");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  // --- Cards catalog ---
  const [sets, setSets] = useState<any[]>([]);
  const [activeSet, setActiveSet] = useState<string | null>(null);
  const [cardResults, setCardResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.listSets().then((r) => setSets(r.sets || [])).catch(() => {});
  }, []);

  const runCards = useCallback(async () => {
    if (tab !== "cards") return;
    if (!debounced && !activeSet) {
      setCardResults([]);
      return;
    }
    setLoading(true);
    try {
      const r = await api.searchCards(debounced || undefined, activeSet || undefined);
      setCardResults(r.cards || []);
    } catch {
      setCardResults([]);
    } finally {
      setLoading(false);
    }
  }, [tab, debounced, activeSet]);
  useEffect(() => { runCards(); }, [runCards]);

  const filterChips = useMemo(
    () => [
      { key: null as string | null, label: t("market_all_sets") },
      ...sets.slice(0, 30).map((s) => ({ key: s.set_id as string | null, label: s.name })),
    ],
    [sets, t],
  );

  // --- Marketplace listings ---
  const [listings, setListings] = useState<any[]>([]);
  const [marketLoading, setMarketLoading] = useState(false);
  const runMarket = useCallback(async () => {
    if (tab !== "market") return;
    setMarketLoading(true);
    try {
      const r = await api.listMarket({ q: debounced || undefined });
      setListings(r.listings || []);
    } catch {
      setListings([]);
    } finally {
      setMarketLoading(false);
    }
  }, [tab, debounced]);
  useEffect(() => { runMarket(); }, [runMarket]);

  // --- People ---
  const [people, setPeople] = useState<any[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const runPeople = useCallback(async () => {
    if (tab !== "people") return;
    if (debounced.length < 2) {
      setPeople([]);
      return;
    }
    setPeopleLoading(true);
    try {
      const r = await api.searchUsers(debounced);
      setPeople(r.users || []);
    } catch {
      setPeople([]);
    } finally {
      setPeopleLoading(false);
    }
  }, [tab, debounced]);
  useEffect(() => { runPeople(); }, [runPeople]);

  return (
    <View style={styles.container} testID="market-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <Text style={styles.title}>{t("market_title")}</Text>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <View style={styles.searchBar}>
              <Ionicons name="search" size={18} color={colors.onSurfaceSecondary} />
              <TextInput
                testID="market-search-input"
                value={query}
                onChangeText={setQuery}
                placeholder={
                  tab === "cards"
                    ? t("market_search_cards")
                    : tab === "market"
                    ? t("market_search_listings")
                    : t("market_search_users")
                }
                placeholderTextColor={colors.muted}
                style={styles.searchInput}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
              />
              {query.length > 0 ? (
                <TouchableOpacity onPress={() => setQuery("")}>
                  <Ionicons name="close-circle" size={18} color={colors.muted} />
                </TouchableOpacity>
              ) : null}
            </View>
          </KeyboardAvoidingView>
          <View style={styles.segRow}>
            {(["cards", "market", "people"] as Tab[]).map((seg) => {
              const active = tab === seg;
              return (
                <TouchableOpacity
                  key={seg}
                  testID={`seg-${seg}`}
                  onPress={() => setTab(seg)}
                  style={[styles.seg, active && styles.segActive]}
                >
                  <Text style={[styles.segText, active && styles.segTextActive]}>
                    {seg === "cards" ? t("market_seg_cards") : seg === "market" ? t("market_seg_forsale") : t("market_seg_people")}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {tab === "cards" ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
              style={{ height: 56 }}
            >
              {filterChips.map((c) => {
                const active = activeSet === c.key;
                return (
                  <TouchableOpacity
                    key={String(c.key ?? "all")}
                    testID={`set-chip-${c.key ?? "all"}`}
                    onPress={() => setActiveSet(c.key)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
                      {c.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}
        </View>
      </SafeAreaView>

      {tab === "cards" ? (
        <View style={{ flexDirection: "row", gap: 6, paddingHorizontal: spacing.xl, paddingBottom: spacing.sm }}>
          {(["all", "owned", "missing"] as const).map((f) => (
            <TouchableOpacity
              key={f}
              onPress={() => setOwnedFilter(f)}
              style={[
                styles.filterChip,
                ownedFilter === f && styles.filterChipActive,
              ]}
              testID={`filter-${f}`}
            >
              {f === "owned" && (
                <Ionicons
                  name="checkmark-circle"
                  size={12}
                  color={ownedFilter === f ? colors.onBrandPrimary : colors.brand}
                />
              )}
              {f === "missing" && (
                <Ionicons
                  name="ellipse-outline"
                  size={12}
                  color={ownedFilter === f ? colors.onBrandPrimary : colors.onSurfaceSecondary}
                />
              )}
              <Text
                style={[
                  styles.filterChipText,
                  ownedFilter === f && styles.filterChipTextActive,
                ]}
              >
                {f === "all" ? t("filter_all") : f === "owned" ? t("ssl_owned") : t("ssl_missing")}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {tab === "cards" ? (
        loading ? (
          <View style={styles.loader}>
            <ActivityIndicator color={colors.brand} />
          </View>
        ) : cardResults.filter((c) => {
            if (ownedFilter === "owned") return isOwned(c.card_id);
            if (ownedFilter === "missing") return !isOwned(c.card_id);
            return true;
          }).length === 0 ? (
          <EmptyState
            icon="search-outline"
            title={debounced || activeSet ? t("no_matches") : t("search_start")}
            subtitle={debounced || activeSet ? t("try_different") : t("search_start_hint")}
          />
        ) : (
          <FlatList
            data={cardResults.filter((c) => {
              if (ownedFilter === "owned") return isOwned(c.card_id);
              if (ownedFilter === "missing") return !isOwned(c.card_id);
              return true;
            })}
            numColumns={2}
            keyExtractor={(item) => item.card_id}
            contentContainerStyle={styles.gridContent(insets.bottom)}
            columnWrapperStyle={{ gap: spacing.md }}
            renderItem={({ item }) => (
              <TouchableOpacity
                testID={`market-card-${item.card_id}`}
                style={styles.cardTile}
                onPress={() => router.push({ pathname: "/card/[id]", params: { id: item.card_id } })}
                activeOpacity={0.85}
              >
                <View>
                  {item.image ? (
                    <CardImage source={{ uri: item.image }} style={styles.cardImg} />
                  ) : (
                    <View style={[styles.cardImg, styles.cardImgPlaceholder]}>
                      <Ionicons name="image-outline" size={26} color={colors.muted} />
                    </View>
                  )}
                  <OwnedBadge
                    owned={isOwned(item.card_id)}
                    wished={!isOwned(item.card_id) && isWished(item.card_id)}
                  />
                </View>
                <Text style={styles.cardName} numberOfLines={1}>{item.name}</Text>
              </TouchableOpacity>
            )}
          />
        )
      ) : tab === "market" ? (
        marketLoading ? (
          <View style={styles.loader}><ActivityIndicator color={colors.brand} /></View>
        ) : listings.length === 0 ? (
          <EmptyState
            icon="storefront-outline"
            title={t("no_listings")}
            subtitle={t("no_listings_sub")}
          >
            <TouchableOpacity
              testID="empty-new-listing"
              style={styles.primaryBtn}
              onPress={() => router.push("/listing/new")}
            >
              <Ionicons name="add-circle" size={18} color={colors.onBrandPrimary} />
              <Text style={styles.primaryBtnText}>{t("list_a_card")}</Text>
            </TouchableOpacity>
          </EmptyState>
        ) : (
          <FlatList
            data={listings}
            keyExtractor={(l) => l.listing_id}
            contentContainerStyle={styles.listContent(insets.bottom)}
            renderItem={({ item }) => (
              <TouchableOpacity
                testID={`listing-${item.listing_id}`}
                style={styles.listingRow}
                onPress={() => router.push({ pathname: "/listing/[id]", params: { id: item.listing_id } })}
              >
                {item.card?.image ? (
                  <CardImage source={{ uri: item.card.image }} style={styles.listingImg} />
                ) : (
                  <View style={[styles.listingImg, { backgroundColor: colors.surfaceTertiary }]} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.listingName} numberOfLines={1}>{item.card?.name}</Text>
                  <Text style={styles.listingSub} numberOfLines={1}>
                    {item.condition} · {item.card?.set_name}
                  </Text>
                  <Text style={styles.listingSeller} numberOfLines={1}>
                    @{item.seller?.handle || item.seller?.name || "trainer"}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={styles.listingPrice}>{format(item.price)}</Text>
                  {item.card?.market_price ? (
                    <Text style={styles.listingMarket}>mkt {format(item.card.market_price)}</Text>
                  ) : null}
                </View>
              </TouchableOpacity>
            )}
          />
        )
      ) : (
        peopleLoading ? (
          <View style={styles.loader}><ActivityIndicator color={colors.brand} /></View>
        ) : people.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title={t("find_trainers")}
            subtitle={t("find_trainers_hint")}
          />
        ) : (
          <FlatList
            data={people}
            keyExtractor={(u) => u.user_id}
            contentContainerStyle={styles.listContent(insets.bottom)}
            renderItem={({ item }) => (
              <TouchableOpacity
                testID={`user-${item.user_id}`}
                style={styles.userRow}
                onPress={() => router.push({ pathname: "/user/[id]", params: { id: item.user_id } })}
              >
                {item.picture ? (
                  <CardImage source={{ uri: item.picture }} style={styles.userAvatar} />
                ) : (
                  <View style={[styles.userAvatar, { alignItems: "center", justifyContent: "center" }]}>
                    <Ionicons name="person" size={18} color={colors.onSurface} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.userName}>{item.name || item.handle}</Text>
                  {item.handle ? <Text style={styles.userHandle}>@{item.handle}</Text> : null}
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </TouchableOpacity>
            )}
          />
        )
      )}

      {tab === "market" ? (
        <TouchableOpacity
          testID="fab-new-listing"
          style={[styles.fab, { bottom: 88 + insets.bottom }]}
          onPress={() => router.push("/listing/new")}
          activeOpacity={0.9}
        >
          <Ionicons name="add" size={26} color={colors.onBrandPrimary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles: any = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  title: { color: colors.onSurface, fontSize: 26, fontWeight: "700", marginBottom: spacing.md },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 48,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: spacing.md,
  },
  searchInput: { flex: 1, color: colors.onSurface, fontSize: 15 },
  segRow: {
    flexDirection: "row",
    marginTop: spacing.md,
    backgroundColor: colors.surfaceTertiary,
    borderRadius: radius.pill,
    padding: 4,
    gap: 2,
  },
  seg: { flex: 1, paddingVertical: 8, borderRadius: radius.pill, alignItems: "center" },
  segActive: { backgroundColor: colors.brand },
  segText: { color: colors.onSurfaceSecondary, fontSize: 13, fontWeight: "700" },
  segTextActive: { color: colors.onBrandPrimary },
  chipsRow: {
    marginTop: spacing.md,
    gap: spacing.sm,
    paddingRight: spacing.xl,
    alignItems: "center",
  },
  chip: {
    height: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    maxWidth: 180,
  },
  chipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { color: colors.onSurfaceSecondary, fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: colors.onBrandPrimary },
  loader: { paddingVertical: spacing.xxl, alignItems: "center" },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: {
    backgroundColor: colors.brand,
    borderColor: colors.brand,
  },
  filterChipText: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    fontWeight: "700",
  },
  filterChipTextActive: { color: colors.onBrandPrimary },
  gridContent: (b: number) => ({ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: 140 + b, gap: spacing.md }),
  listContent: (b: number) => ({ paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: 140 + b, gap: spacing.md }),
  cardTile: {
    flex: 1,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  cardImg: {
    width: "100%",
    aspectRatio: 0.72,
    borderRadius: radius.sm,
    resizeMode: "cover",
    backgroundColor: colors.surfaceTertiary,
  },
  cardImgPlaceholder: { alignItems: "center", justifyContent: "center" },
  cardName: { color: colors.onSurface, fontSize: 13, fontWeight: "600", marginTop: spacing.sm },
  listingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  listingImg: { width: 48, height: 68, borderRadius: 6, resizeMode: "cover", backgroundColor: colors.surfaceTertiary },
  listingName: { color: colors.onSurface, fontSize: 15, fontWeight: "600" },
  listingSub: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  listingSeller: { color: colors.brand, fontSize: 12, marginTop: 4, fontWeight: "600" },
  listingPrice: { color: colors.brand, fontSize: 16, fontWeight: "700" },
  listingMarket: { color: colors.muted, fontSize: 11, textDecorationLine: "line-through", marginTop: 2 },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  userAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceTertiary },
  userName: { color: colors.onSurface, fontSize: 15, fontWeight: "600" },
  userHandle: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  primaryBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.brand,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  primaryBtnText: { color: colors.onBrandPrimary, fontWeight: "700" },
  fab: {
    position: "absolute",
    right: spacing.xl,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.brand,
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
});
