import React, { useCallback, useEffect, useState } from "react";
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
import { useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { useT } from "@/src/i18n";

type Leg = {
  card_id: string;
  name: string;
  image?: string;
  quantity: number;
  value: number;
};

export default function NewTrade() {
  const router = useRouter();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const [counterparty, setCounterparty] = useState("");
  const [note, setNote] = useState("");
  const [given, setGiven] = useState<Leg[]>([]);
  const [received, setReceived] = useState<Leg[]>([]);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [searchTarget, setSearchTarget] = useState<"given" | "received" | null>(null);
  const [suggestions, setSuggestions] = useState<any[]>([]);

  useEffect(() => {
    if (!query || !searchTarget) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .searchCards(query, undefined)
        .then((r) => setSuggestions(r.cards.slice(0, 8)))
        .catch(() => setSuggestions([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [query, searchTarget]);

  const addLeg = async (target: "given" | "received", card: any) => {
    try {
      const full = await api.getCard(card.card_id);
      const leg: Leg = {
        card_id: card.card_id,
        name: card.name,
        image: card.image,
        quantity: 1,
        value: full.price || 0,
      };
      if (target === "given") setGiven((g) => [...g, leg]);
      else setReceived((g) => [...g, leg]);
      setQuery("");
      setSearchTarget(null);
      setSuggestions([]);
    } catch {}
  };

  const updateLeg = (target: "given" | "received", i: number, patch: Partial<Leg>) => {
    const arr = target === "given" ? given : received;
    const setter = target === "given" ? setGiven : setReceived;
    setter(arr.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  };

  const removeLeg = (target: "given" | "received", i: number) => {
    const setter = target === "given" ? setGiven : setReceived;
    setter((arr) => arr.filter((_, idx) => idx !== i));
  };

  const save = async () => {
    if (!counterparty.trim()) {
      Alert.alert(t("ln_missing"), t("tn_enter_name"));
      return;
    }
    setSaving(true);
    try {
      await api.createTrade({
        counterparty: counterparty.trim(),
        given: given.map((l) => ({ card_id: l.card_id, quantity: l.quantity, value: l.value })),
        received: received.map((l) => ({ card_id: l.card_id, quantity: l.quantity, value: l.value })),
        note: note || undefined,
      });
      router.back();
    } catch (e: any) {
      Alert.alert(t("error"), e?.message || t("ep_save_fail"));
    } finally {
      setSaving(false);
    }
  };

  const givenTotal = given.reduce((s, l) => s + l.value * l.quantity, 0);
  const recvTotal = received.reduce((s, l) => s + l.value * l.quantity, 0);
  const net = recvTotal - givenTotal;

  return (
    <View style={styles.container} testID="new-trade-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} testID="back-btn">
            <Ionicons name="close" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>{t("tn_title")}</Text>
          <View style={{ width: 40 }} />
        </View>
      </SafeAreaView>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={{ padding: spacing.xl, paddingBottom: 120 + insets.bottom, gap: spacing.lg }}
          keyboardShouldPersistTaps="handled"
        >
          <Field
            label={t("tn_with_who")}
            value={counterparty}
            onChangeText={setCounterparty}
            placeholder={t("tn_with_who_ph")}
            testID="counterparty-input"
          />

          <LegSection
            title={t("tn_cards_gave")}
            legs={given}
            onSearch={() => setSearchTarget("given")}
            onRemove={(i) => removeLeg("given", i)}
            onUpdate={(i, p) => updateLeg("given", i, p)}
            total={givenTotal}
          />
          <LegSection
            title={t("tn_cards_received")}
            legs={received}
            onSearch={() => setSearchTarget("received")}
            onRemove={(i) => removeLeg("received", i)}
            onUpdate={(i, p) => updateLeg("received", i, p)}
            total={recvTotal}
          />

          <View style={styles.netCard}>
            <Text style={styles.netLabel}>{t("tn_net_for_you")}</Text>
            <Text style={[styles.netValue, { color: net >= 0 ? colors.success : colors.error }]}>
              {net >= 0 ? "+" : ""}€{net.toFixed(2)}
            </Text>
          </View>

          <Field
            label={t("tn_note")}
            value={note}
            onChangeText={setNote}
            placeholder={t("tn_note_ph")}
            testID="note-input"
            multiline
          />

          {searchTarget ? (
            <View style={styles.searchOverlay}>
              <View style={styles.searchBar}>
                <Ionicons name="search" size={18} color={colors.onSurfaceSecondary} />
                <TextInput
                  autoFocus
                  value={query}
                  onChangeText={setQuery}
                  placeholder={t("ph_search_card")}
                  placeholderTextColor={colors.muted}
                  style={{ flex: 1, color: colors.onSurface }}
                />
                <TouchableOpacity onPress={() => { setSearchTarget(null); setQuery(""); }}>
                  <Ionicons name="close" size={18} color={colors.muted} />
                </TouchableOpacity>
              </View>
              {suggestions.map((s) => (
                <TouchableOpacity
                  key={s.card_id}
                  onPress={() => addLeg(searchTarget, s)}
                  style={styles.suggestion}
                  testID={`trade-suggest-${s.card_id}`}
                >
                  {s.image ? (
                    <Image source={{ uri: s.image }} style={styles.suggestImg} />
                  ) : (
                    <View style={[styles.suggestImg, { backgroundColor: colors.surfaceTertiary }]} />
                  )}
                  <Text style={styles.suggestName} numberOfLines={1}>{s.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      <SafeAreaView edges={["bottom"]} style={styles.footer}>
        <TouchableOpacity
          testID="save-trade-btn"
          style={styles.saveBtn}
          onPress={save}
          disabled={saving}
        >
          <Text style={styles.saveBtnText}>{saving ? t("tn_saving") : t("tn_save")}</Text>
        </TouchableOpacity>
      </SafeAreaView>
    </View>
  );
}

function Field({
  label,
  ...props
}: React.ComponentProps<typeof TextInput> & { label: string }) {
  return (
    <View>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        {...props}
        style={styles.input}
      />
    </View>
  );
}

function LegSection({
  title,
  legs,
  onSearch,
  onRemove,
  onUpdate,
  total,
}: {
  title: string;
  legs: Leg[];
  onSearch: () => void;
  onRemove: (i: number) => void;
  onUpdate: (i: number, p: Partial<Leg>) => void;
  total: number;
}) {
  const { t } = useT();
  return (
    <View>
      <View style={styles.legHeader}>
        <Text style={styles.legTitle}>{title}</Text>
        <Text style={styles.legTotal}>€{total.toFixed(2)}</Text>
      </View>
      {legs.map((l, i) => (
        <View key={i} style={styles.legRow}>
          {l.image ? (
            <Image source={{ uri: l.image }} style={styles.legImg} />
          ) : (
            <View style={[styles.legImg, { backgroundColor: colors.surfaceTertiary }]} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.legName} numberOfLines={1}>{l.name}</Text>
            <View style={styles.legInputs}>
              <TextInput
                value={String(l.quantity)}
                onChangeText={(v) => onUpdate(i, { quantity: parseInt(v || "1", 10) || 1 })}
                keyboardType="number-pad"
                style={styles.smallInput}
                placeholder={t("tn_qty")}
                placeholderTextColor={colors.muted}
              />
              <TextInput
                value={l.value ? String(l.value) : ""}
                onChangeText={(v) => onUpdate(i, { value: parseFloat(v || "0") || 0 })}
                keyboardType="decimal-pad"
                style={[styles.smallInput, { flex: 1 }]}
                placeholder={t("tn_each")}
                placeholderTextColor={colors.muted}
              />
            </View>
          </View>
          <TouchableOpacity onPress={() => onRemove(i)} style={styles.legRm}>
            <Ionicons name="close-circle" size={20} color={colors.muted} />
          </TouchableOpacity>
        </View>
      ))}
      <TouchableOpacity style={styles.addLegBtn} onPress={onSearch}>
        <Ionicons name="add" size={16} color={colors.brand} />
        <Text style={styles.addLegText}>{t("tn_add_card")}</Text>
      </TouchableOpacity>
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
  fieldLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "600",
    marginBottom: spacing.sm,
  },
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
  legHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  legTitle: { color: colors.onSurface, fontSize: 14, fontWeight: "700" },
  legTotal: { color: colors.brand, fontSize: 14, fontWeight: "700" },
  legRow: {
    flexDirection: "row",
    gap: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    alignItems: "center",
  },
  legImg: { width: 40, height: 56, borderRadius: 4, resizeMode: "cover" },
  legName: { color: colors.onSurface, fontSize: 13, fontWeight: "600" },
  legInputs: { flexDirection: "row", gap: spacing.sm, marginTop: 4 },
  smallInput: {
    height: 32,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 6,
    paddingHorizontal: spacing.sm,
    color: colors.onSurface,
    minWidth: 60,
    fontSize: 12,
  },
  legRm: { padding: 4 },
  addLegBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.brandTertiary,
    borderStyle: "dashed",
    backgroundColor: "rgba(69,34,2,0.2)",
  },
  addLegText: { color: colors.brand, fontWeight: "700", fontSize: 13 },
  netCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  netLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    letterSpacing: 1,
    textTransform: "uppercase",
    fontWeight: "600",
  },
  netValue: { fontSize: 20, fontWeight: "700" },
  searchOverlay: {
    position: "absolute",
    left: spacing.xl,
    right: spacing.xl,
    top: 0,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 44,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
  },
  suggestion: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: 6,
  },
  suggestImg: { width: 32, height: 44, borderRadius: 4, resizeMode: "cover" },
  suggestName: { color: colors.onSurface, fontSize: 13, fontWeight: "600", flex: 1 },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  saveBtn: {
    backgroundColor: colors.brand,
    height: 52,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
});
