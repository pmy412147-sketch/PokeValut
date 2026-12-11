import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  Image,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { useAuth } from "@/src/context/AuthContext";
import ModerationMenu from "@/src/components/ModerationMenu";
import { useT } from "@/src/i18n";

export default function Thread() {
  const { id, seed, listingId } = useLocalSearchParams<{ id: string; seed?: string; listingId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user: me } = useAuth();
  const { t } = useT();
  const listRef = useRef<FlatList>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [other, setOther] = useState<any>(null);
  const [text, setText] = useState(seed ? String(seed) : "");
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const r = await api.getThread(String(id));
      setMessages(r.messages || []);
      setOther(r.other);
    } catch {}
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Poll every 6s
  useEffect(() => {
    const iv = setInterval(load, 6000);
    return () => clearInterval(iv);
  }, [load]);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (messages.length && listRef.current) {
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 60);
    }
  }, [messages.length]);

  const send = async () => {
    const trimmed = text.trim();
    if (!trimmed || !id) return;
    setSending(true);
    try {
      const res = await api.sendMessage({
        to_user_id: String(id),
        text: trimmed,
        listing_id: listingId ? String(listingId) : undefined,
      });
      setMessages((m) => [...m, res.message]);
      setText("");
    } catch {}
    setSending(false);
  };

  return (
    <View style={styles.container} testID="thread-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => other && router.push({ pathname: "/user/[id]", params: { id: other.user_id } })}
            style={styles.headerCenter}
          >
            {other?.picture ? (
              <Image source={{ uri: other.picture }} style={styles.headerAvatar} />
            ) : (
              <View style={[styles.headerAvatar, { alignItems: "center", justifyContent: "center" }]}>
                <Ionicons name="person" size={16} color={colors.onSurface} />
              </View>
            )}
            <View>
              <Text style={styles.headerName} numberOfLines={1}>
                {other?.handle ? `@${other.handle}` : other?.name || "…"}
              </Text>
              <Text style={styles.headerSub}>{t("tap_view_profile")}</Text>
            </View>
          </TouchableOpacity>
          {other ? (
            <ModerationMenu
              targetType="user"
              targetId={other.user_id}
              userId={other.user_id}
              onBlocked={() => (router.canGoBack() ? router.back() : router.replace("/"))}
              testID="thread-moderation"
            />
          ) : (
            <View style={{ width: 40 }} />
          )}
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView
        behavior="translate-with-padding"
        keyboardVerticalOffset={0}
        style={{ flex: 1 }}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.msg_id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.lg }}
          renderItem={({ item }) => {
            const mine = item.from_id === me?.user_id;
            return (
              <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                <Text style={[styles.bubbleText, mine && { color: colors.onBrandPrimary }]}>
                  {item.text}
                </Text>
              </View>
            );
          }}
        />

        <SafeAreaView edges={["bottom"]} style={styles.composer}>
          <TextInput
            testID="thread-input"
            value={text}
            onChangeText={setText}
            placeholder={t("write_message")}
            placeholderTextColor={colors.muted}
            style={styles.input}
            multiline
          />
          <TouchableOpacity
            testID="thread-send"
            onPress={send}
            disabled={sending || !text.trim()}
            style={[styles.sendBtn, (!text.trim() || sending) && { opacity: 0.5 }]}
          >
            <Ionicons name="arrow-up" size={20} color={colors.onBrandPrimary} />
          </TouchableOpacity>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  iconBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: "center", justifyContent: "center",
    backgroundColor: colors.surfaceSecondary,
  },
  headerCenter: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm, marginLeft: spacing.md },
  headerAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceTertiary },
  headerName: { color: colors.onSurface, fontSize: 14, fontWeight: "700" },
  headerSub: { color: colors.muted, fontSize: 11, marginTop: 2 },
  bubble: {
    maxWidth: "75%",
    padding: spacing.md,
    borderRadius: 18,
  },
  bubbleMine: {
    backgroundColor: colors.brand,
    alignSelf: "flex-end",
    borderBottomRightRadius: 4,
  },
  bubbleTheirs: {
    backgroundColor: colors.surfaceSecondary,
    alignSelf: "flex-start",
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bubbleText: { color: colors.onSurface, fontSize: 15, lineHeight: 20 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.onSurface,
    fontSize: 15,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
});
