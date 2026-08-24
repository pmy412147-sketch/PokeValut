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
import { useAuth } from "@/src/context/AuthContext";
import { useT } from "@/src/i18n";

export default function EditProfile() {
  const { user, refresh } = useAuth();
  const router = useRouter();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const [handle, setHandle] = useState("");
  const [bio, setBio] = useState("");
  const [pinned, setPinned] = useState<any[]>([]);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const u = await api.getUser(user.user_id);
      setHandle(u.handle || "");
      setBio(u.bio || "");
      setPinned(u.pinned || []);
    } catch {}
  }, [user]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(() => {
      api.searchCards(query).then((r) => setSuggestions((r.cards || []).slice(0, 6))).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const addPinned = async (card: any) => {
    if (pinned.length >= 3 || pinned.some((p) => p.card_id === card.card_id)) return;
    try {
      const full = await api.getCard(card.card_id);
      setPinned((p) => [...p, {
        card_id: full.card_id,
        name: full.name,
        image: full.image_low || full.image,
        price: full.price,
      }]);
      setQuery("");
      setSuggestions([]);
    } catch {}
  };

  const removePinned = (id: string) => setPinned((p) => p.filter((x) => x.card_id !== id));

  const save = async () => {
    setSaving(true);
    try {
      await api.updateProfile({
        handle: handle.trim() || undefined,
        bio: bio.trim() || undefined,
        pinned_card_ids: pinned.map((p) => p.card_id),
      });
      await refresh();
      router.back();
    } catch (e: any) {
      Alert.alert(t("error"), e?.message || t("ep_save_fail"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container} testID="edit-profile-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
            <Ionicons name="close" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t("edit_profile_title")}</Text>
          <TouchableOpacity testID="save-profile" onPress={save} disabled={saving} style={styles.saveBtn}>
            <Text style={styles.saveText}>{saving ? "…" : t("save")}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ padding: spacing.xl, paddingBottom: 80 + insets.bottom, gap: spacing.lg }}
          keyboardShouldPersistTaps="handled"
        >
          <View>
            <Text style={styles.fieldLabel}>{t("ep_handle")}</Text>
            <View style={styles.handleWrap}>
              <Text style={styles.at}>@</Text>
              <TextInput
                value={handle}
                onChangeText={(v) => setHandle(v.replace(/[^a-zA-Z0-9_]/g, ""))}
                placeholder="ash_ketchum"
                placeholderTextColor={colors.muted}
                style={styles.handleInput}
                autoCapitalize="none"
                testID="edit-handle"
              />
            </View>
            <Text style={styles.hint}>{t("ep_handle_hint")}</Text>
          </View>

          <View>
            <Text style={styles.fieldLabel}>{t("ep_bio")}</Text>
            <TextInput
              value={bio}
              onChangeText={setBio}
              placeholder={t("ep_bio_ph")}
              placeholderTextColor={colors.muted}
              style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]}
              multiline
              maxLength={280}
              testID="edit-bio"
            />
          </View>

          <View>
            <Text style={styles.fieldLabel}>{t("ep_featured")} ({pinned.length}/3)</Text>
            <Text style={styles.hint}>{t("ep_featured_hint")}</Text>
            <View style={styles.pinRow}>
              {pinned.map((p) => (
                <View key={p.card_id} style={styles.pinCard}>
                  {p.image ? <Image source={{ uri: p.image }} style={styles.pinImg} /> : null}
                  <Text style={styles.pinName} numberOfLines={1}>{p.name}</Text>
                  <TouchableOpacity onPress={() => removePinned(p.card_id)} style={styles.pinRm}>
                    <Ionicons name="close-circle" size={18} color={colors.error} />
                  </TouchableOpacity>
                </View>
              ))}
              {pinned.length < 3 ? (
                <View style={[styles.pinCard, { justifyContent: "center", alignItems: "center", opacity: 0.6 }]}>
                  <Ionicons name="add" size={24} color={colors.brand} />
                  <Text style={{ color: colors.brand, fontSize: 11, fontWeight: "700" }}>{t("ep_search_below")}</Text>
                </View>
              ) : null}
            </View>
            {pinned.length < 3 ? (
              <>
                <View style={styles.searchBar}>
                  <Ionicons name="search" size={16} color={colors.onSurfaceSecondary} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder={t("ep_search_ph")}
                    placeholderTextColor={colors.muted}
                    style={{ flex: 1, color: colors.onSurface }}
                  />
                </View>
                {suggestions.map((s) => (
                  <TouchableOpacity
                    key={s.card_id}
                    onPress={() => addPinned(s)}
                    style={styles.suggestion}
                    testID={`pin-suggest-${s.card_id}`}
                  >
                    {s.image ? (
                      <Image source={{ uri: s.image }} style={styles.suggestImg} />
                    ) : (
                      <View style={[styles.suggestImg, { backgroundColor: colors.surfaceTertiary }]} />
                    )}
                    <Text style={styles.suggestName}>{s.name}</Text>
                  </TouchableOpacity>
                ))}
              </>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
  saveBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  saveText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 13 },
  fieldLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "600",
    marginBottom: spacing.sm,
  },
  handleWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  at: { color: colors.muted, fontSize: 18, fontWeight: "600" },
  handleInput: { flex: 1, marginLeft: spacing.sm, color: colors.onSurface, fontSize: 15 },
  input: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.onSurface,
    fontSize: 15,
  },
  hint: { color: colors.muted, fontSize: 11, marginTop: 4, lineHeight: 16 },
  pinRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm, marginBottom: spacing.sm },
  pinCard: {
    flex: 1,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    height: 140,
  },
  pinImg: { width: "100%", aspectRatio: 0.72, borderRadius: 6, resizeMode: "cover" },
  pinName: { color: colors.onSurface, fontSize: 11, fontWeight: "600", marginTop: 4 },
  pinRm: { position: "absolute", top: 4, right: 4 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 44,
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
  suggestImg: { width: 32, height: 44, borderRadius: 4, resizeMode: "cover" },
  suggestName: { color: colors.onSurface, fontSize: 13, fontWeight: "600", flex: 1 },
});
