import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { useT } from "@/src/i18n";

const CONDITIONS = ["NM", "LP", "MP", "HP", "DMG"] as const;

export default function NewListing() {
  const router = useRouter();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { card_id } = useLocalSearchParams<{ card_id?: string }>();
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [card, setCard] = useState<any | null>(null);
  const [condition, setCondition] = useState<(typeof CONDITIONS)[number]>("NM");
  const [price, setPrice] = useState("");
  const [shipping, setShipping] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (card_id && !card) {
      api.getCard(String(card_id))
        .then((c) => {
          setCard(c);
          setPrice(c.price ? c.price.toFixed(2) : "");
        })
        .catch(() => {});
    }
  }, [card_id, card]);

  useEffect(() => {
    if (card || query.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      api.searchCards(query).then((r) => setSuggestions((r.cards || []).slice(0, 8))).catch(() => setSuggestions([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [query, card]);

  const pick = async (item: any) => {
    try {
      const full = await api.getCard(item.card_id);
      setCard(full);
      setPrice(full.price ? String(full.price.toFixed(2)) : "");
      setQuery("");
      setSuggestions([]);
    } catch {}
  };

  const save = async () => {
    if (!card) return Alert.alert(t("ln_missing"), t("ln_pick_first"));
    const p = parseFloat(price);
    if (!p || p <= 0) return Alert.alert(t("ln_missing"), t("ln_valid_price"));
    setSaving(true);
    try {
      const res = await api.createListing({
        card_id: card.card_id,
        condition,
        price: p,
        currency: "EUR",
        quantity: 1,
        shipping_note: shipping || undefined,
        description: description || undefined,
      });
      router.replace({ pathname: "/listing/[id]", params: { id: res.listing.listing_id } });
    } catch (e: any) {
      Alert.alert(t("error"), e?.message || t("ln_create_fail"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container} testID="new-listing-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
            <Ionicons name="close" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t("list_a_card")}</Text>
          <View style={{ width: 40 }} />
        </View>
      </SafeAreaView>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ padding: spacing.xl, paddingBottom: 120 + insets.bottom, gap: spacing.lg }}
          keyboardShouldPersistTaps="handled"
        >
          {card ? (
            <View style={styles.cardCard}>
              {card.image ? (
                <Image source={{ uri: card.image_low || card.image }} style={styles.cardImg} />
              ) : null}
              <View style={{ flex: 1 }}>
                <Text style={styles.cardName}>{card.name}</Text>
                <Text style={styles.cardMeta}>{card.set_name}</Text>
                {card.price ? (
                  <Text style={styles.cardMarket}>{t("ln_market")}: €{card.price.toFixed(2)}</Text>
                ) : null}
              </View>
              <TouchableOpacity onPress={() => setCard(null)} style={styles.swapBtn} testID="swap-card">
                <Ionicons name="swap-horizontal" size={16} color={colors.onSurface} />
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <Text style={styles.fieldLabel}>{t("ln_which_card")}</Text>
              <View style={styles.searchBar}>
                <Ionicons name="search" size={18} color={colors.onSurfaceSecondary} />
                <TextInput
                  autoFocus
                  value={query}
                  onChangeText={setQuery}
                  placeholder={t("ph_search_card")}
                  placeholderTextColor={colors.muted}
                  style={{ flex: 1, color: colors.onSurface, fontSize: 15 }}
                  testID="listing-card-search"
                />
              </View>
              {suggestions.map((s) => (
                <TouchableOpacity
                  key={s.card_id}
                  onPress={() => pick(s)}
                  style={styles.suggestion}
                  testID={`suggest-${s.card_id}`}
                >
                  {s.image ? (
                    <Image source={{ uri: s.image }} style={styles.suggestImg} />
                  ) : (
                    <View style={[styles.suggestImg, { backgroundColor: colors.surfaceTertiary }]} />
                  )}
                  <Text style={styles.suggestName} numberOfLines={1}>{s.name}</Text>
                </TouchableOpacity>
              ))}
            </>
          )}

          <View>
            <Text style={styles.fieldLabel}>{t("ln_condition")}</Text>
            <View style={styles.condRow}>
              {CONDITIONS.map((c) => (
                <TouchableOpacity
                  key={c}
                  testID={`condition-${c}`}
                  onPress={() => setCondition(c)}
                  style={[styles.condBtn, condition === c && styles.condBtnActive]}
                >
                  <Text style={[styles.condText, condition === c && styles.condTextActive]}>{c}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View>
            <Text style={styles.fieldLabel}>{t("ln_price_eur")}</Text>
            <TextInput
              value={price}
              onChangeText={setPrice}
              placeholder="0.00"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              style={styles.input}
              testID="listing-price"
            />
          </View>

          <View>
            <Text style={styles.fieldLabel}>{t("ln_shipping")}</Text>
            <TextInput
              value={shipping}
              onChangeText={setShipping}
              placeholder={t("ln_shipping_ph")}
              placeholderTextColor={colors.muted}
              style={styles.input}
              testID="listing-shipping"
            />
          </View>

          <View>
            <Text style={styles.fieldLabel}>{t("ln_notes")}</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder={t("ln_notes_ph")}
              placeholderTextColor={colors.muted}
              style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]}
              multiline
              testID="listing-desc"
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <SafeAreaView edges={["bottom"]} style={styles.footer}>
        <TouchableOpacity
          testID="save-listing"
          style={[styles.saveBtn, saving && { opacity: 0.7 }]}
          onPress={save}
          disabled={saving || !card}
        >
          <Text style={styles.saveText}>{saving ? t("ln_publishing") : t("ln_publish")}</Text>
        </TouchableOpacity>
      </SafeAreaView>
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
  headerTitle: { color: colors.onSurface, fontSize: 16, fontWeight: "700" },
  fieldLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "600",
    marginBottom: spacing.sm,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: spacing.md,
  },
  suggestion: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: 6,
  },
  suggestImg: { width: 40, height: 56, borderRadius: 4, resizeMode: "cover" },
  suggestName: { color: colors.onSurface, fontSize: 14, fontWeight: "600", flex: 1 },
  cardCard: {
    flexDirection: "row",
    gap: spacing.md,
    alignItems: "center",
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardImg: { width: 60, height: 84, borderRadius: 6, resizeMode: "cover" },
  cardName: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  cardMeta: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  cardMarket: { color: colors.brand, fontSize: 12, marginTop: 4, fontWeight: "600" },
  swapBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: "center", justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  condRow: { flexDirection: "row", gap: spacing.sm },
  condBtn: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  condBtnActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  condText: { color: colors.onSurfaceSecondary, fontSize: 13, fontWeight: "700" },
  condTextActive: { color: colors.onBrandPrimary },
  input: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.onSurface,
    fontSize: 15,
  },
  footer: {
    position: "absolute",
    left: 0, right: 0, bottom: 0,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  saveBtn: {
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  saveText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
});
