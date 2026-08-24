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
import * as ImagePicker from "expo-image-picker";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { useT } from "@/src/i18n";

export default function NewPost() {
  const router = useRouter();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { card_id } = useLocalSearchParams<{ card_id?: string }>();
  const [text, setText] = useState("");
  const [imageB64, setImageB64] = useState<string | null>(null);
  const [attachedCard, setAttachedCard] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [showCardPicker, setShowCardPicker] = useState(false);

  const INTENTS = [
    { key: "want", emoji: "🔎", label: t("intent_want_label"), text: t("intent_want_text") },
    { key: "sell", emoji: "💰", label: t("intent_sell_label"), text: t("intent_sell_text") },
    { key: "trade", emoji: "🔁", label: t("intent_trade_label"), text: t("intent_trade_text") },
    { key: "show", emoji: "✨", label: t("intent_show_label"), text: t("intent_show_text") },
  ];

  const applyIntent = (preset: string) => {
    setText((prev) => (prev.trim() ? prev : preset));
  };

  useEffect(() => {
    if (card_id) {
      api.getCard(String(card_id)).then(setAttachedCard).catch(() => {});
    }
  }, [card_id]);

  useEffect(() => {
    if (!showCardPicker || query.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      api.searchCards(query).then((r) => setSuggestions((r.cards || []).slice(0, 6))).catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [query, showCardPicker]);

  const pickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"] as any,
      base64: true,
      quality: 0.6,
    });
    if (!res.canceled && res.assets?.[0]?.base64) {
      setImageB64(res.assets[0].base64);
    }
  };

  const pickCard = async (c: any) => {
    try {
      const full = await api.getCard(c.card_id);
      setAttachedCard(full);
      setShowCardPicker(false);
      setQuery("");
      setSuggestions([]);
    } catch {}
  };

  const submit = async () => {
    if (!text.trim() && !imageB64 && !attachedCard) {
      Alert.alert(t("np_empty_title"), t("np_empty_msg"));
      return;
    }
    setSaving(true);
    try {
      await api.createPost({
        text: text.trim(),
        image_base64: imageB64 || undefined,
        card_id: attachedCard?.card_id,
      });
      router.back();
    } catch (e: any) {
      Alert.alert(t("error"), e?.message || t("np_fail"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container} testID="new-post-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
            <Ionicons name="close" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t("new_post")}</Text>
          <TouchableOpacity
            testID="submit-post"
            onPress={submit}
            disabled={saving}
            style={styles.postBtn}
          >
            <Text style={styles.postBtnText}>{saving ? "…" : t("post")}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg, paddingBottom: 80 + insets.bottom }}
          keyboardShouldPersistTaps="handled"
        >
          <TextInput
            testID="post-text-input"
            value={text}
            onChangeText={setText}
            placeholder={t("whats_on_mind")}
            placeholderTextColor={colors.muted}
            style={styles.textArea}
            multiline
            maxLength={1000}
            autoFocus
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: spacing.sm }}
          >
            {INTENTS.map((it) => (
              <TouchableOpacity
                key={it.key}
                onPress={() => applyIntent(it.text)}
                style={styles.intentChip}
                testID={`intent-${it.key}`}
              >
                <Text style={styles.intentText}>{it.emoji} {it.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {imageB64 ? (
            <View style={styles.attach}>
              <Image
                source={{ uri: `data:image/jpeg;base64,${imageB64}` }}
                style={styles.attachImg}
              />
              <TouchableOpacity onPress={() => setImageB64(null)} style={styles.attachRm}>
                <Ionicons name="close-circle" size={26} color="rgba(0,0,0,0.7)" />
              </TouchableOpacity>
            </View>
          ) : null}

          {attachedCard ? (
            <View style={styles.attach}>
              <View style={styles.cardAttach}>
                {attachedCard.image ? (
                  <Image source={{ uri: attachedCard.image_low || attachedCard.image }} style={styles.cardAttachImg} />
                ) : null}
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardName}>{attachedCard.name}</Text>
                  <Text style={styles.cardSub}>{attachedCard.set_name}</Text>
                </View>
                <TouchableOpacity onPress={() => setAttachedCard(null)}>
                  <Ionicons name="close-circle" size={22} color={colors.muted} />
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {showCardPicker ? (
            <View style={styles.pickerBox}>
              <View style={styles.searchBar}>
                <Ionicons name="search" size={16} color={colors.onSurfaceSecondary} />
                <TextInput
                  autoFocus
                  value={query}
                  onChangeText={setQuery}
                  placeholder={t("np_search_card")}
                  placeholderTextColor={colors.muted}
                  style={{ flex: 1, color: colors.onSurface }}
                />
                <TouchableOpacity onPress={() => setShowCardPicker(false)}>
                  <Ionicons name="close" size={18} color={colors.muted} />
                </TouchableOpacity>
              </View>
              {suggestions.map((s) => (
                <TouchableOpacity
                  key={s.card_id}
                  onPress={() => pickCard(s)}
                  style={styles.suggestion}
                >
                  {s.image ? (
                    <Image source={{ uri: s.image }} style={styles.suggestImg} />
                  ) : (
                    <View style={[styles.suggestImg, { backgroundColor: colors.surfaceTertiary }]} />
                  )}
                  <Text style={styles.suggestName}>{s.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      <SafeAreaView edges={["bottom"]} style={styles.toolbar}>
        <TouchableOpacity onPress={pickImage} style={styles.toolBtn} testID="attach-image">
          <Ionicons name="image-outline" size={22} color={colors.brand} />
          <Text style={styles.toolText}>{t("image")}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setShowCardPicker(true)}
          style={styles.toolBtn}
          testID="attach-card"
          disabled={!!attachedCard}
        >
          <Ionicons name="pricetag-outline" size={22} color={attachedCard ? colors.muted : colors.brand} />
          <Text style={[styles.toolText, attachedCard && { color: colors.muted }]}>{t("card")}</Text>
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
  postBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  postBtnText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 13 },
  textArea: {
    color: colors.onSurface,
    fontSize: 18,
    minHeight: 100,
    textAlignVertical: "top",
  },
  attach: { position: "relative" },
  attachImg: {
    width: "100%",
    height: 260,
    borderRadius: radius.md,
    resizeMode: "cover",
  },
  attachRm: {
    position: "absolute",
    top: spacing.sm,
    right: spacing.sm,
    backgroundColor: "rgba(255,255,255,0.6)",
    borderRadius: 13,
  },
  cardAttach: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  cardAttachImg: { width: 50, height: 70, borderRadius: 6, resizeMode: "cover" },
  cardName: { color: colors.onSurface, fontSize: 14, fontWeight: "700" },
  cardSub: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  pickerBox: {
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    gap: spacing.sm,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 40,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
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
  toolbar: {
    flexDirection: "row",
    gap: spacing.md,
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  toolBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  toolText: { color: colors.brand, fontWeight: "700", fontSize: 13 },
  intentChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  intentText: { color: colors.onSurface, fontSize: 13, fontWeight: "600" },
});
