import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  FlatList,
  Image,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { KeyboardAvoidingView, Platform } from "react-native";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { EmptyState } from "@/src/components/states";

export default function Search() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [sets, setSets] = useState<any[]>([]);
  const [activeSet, setActiveSet] = useState<string | null>(null);
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.listSets().then((r) => setSets(r.sets || [])).catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const runSearch = useCallback(async () => {
    if (!debounced && !activeSet) {
      setResults([]);
      return;
    }
    setLoading(true);
    try {
      const r = await api.searchCards(debounced || undefined, activeSet || undefined);
      setResults(r.cards || []);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, [debounced, activeSet]);

  useEffect(() => {
    runSearch();
  }, [runSearch]);

  const filterChips = useMemo(
    () => [
      { key: null as string | null, label: "All" },
      ...sets.slice(0, 30).map((s) => ({ key: s.set_id as string | null, label: s.name })),
    ],
    [sets],
  );

  return (
    <View style={styles.container} testID="search-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <Text style={styles.title}>Search</Text>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <View style={styles.searchBar}>
              <Ionicons name="search" size={18} color={colors.onSurfaceSecondary} />
              <TextInput
                testID="search-input"
                value={query}
                onChangeText={setQuery}
                placeholder="Charizard, Pikachu, Mewtwo…"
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
        </View>
      </SafeAreaView>

      {loading ? (
        <View style={styles.loader}>
          <ActivityIndicator color={colors.brand} />
        </View>
      ) : results.length === 0 ? (
        <EmptyState
          icon="search-outline"
          title={debounced || activeSet ? "No matches" : "Start typing to search"}
          subtitle={
            debounced || activeSet
              ? "Try a different name, set or filter."
              : "Search by name, or pick a set to browse."
          }
        />
      ) : (
        <FlatList
          data={results}
          numColumns={2}
          keyExtractor={(item) => item.card_id}
          contentContainerStyle={{
            paddingHorizontal: spacing.lg,
            paddingBottom: 140 + insets.bottom,
            gap: spacing.md,
          }}
          columnWrapperStyle={{ gap: spacing.md }}
          renderItem={({ item }) => (
            <TouchableOpacity
              testID={`search-card-${item.card_id}`}
              style={styles.cardTile}
              onPress={() => router.push({ pathname: "/card/[id]", params: { id: item.card_id } })}
              activeOpacity={0.85}
            >
              {item.image ? (
                <Image source={{ uri: item.image }} style={styles.cardImg} />
              ) : (
                <View style={[styles.cardImg, styles.cardImgPlaceholder]}>
                  <Ionicons name="image-outline" size={26} color={colors.muted} />
                </View>
              )}
              <Text style={styles.cardName} numberOfLines={1}>
                {item.name}
              </Text>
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
  searchInput: {
    flex: 1,
    color: colors.onSurface,
    fontSize: 15,
  },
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
  cardName: {
    color: colors.onSurface,
    fontSize: 13,
    fontWeight: "600",
    marginTop: spacing.sm,
  },
});
