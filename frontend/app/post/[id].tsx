import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Image,
  ActivityIndicator,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { PostCard } from "@/src/components/PostCard";
import { useAuth } from "@/src/context/AuthContext";
import ModerationMenu from "@/src/components/ModerationMenu";
import { useT } from "@/src/i18n";

export default function PostDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { user: me } = useAuth();

  const [post, setPost] = useState<any | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [comments, setComments] = useState<any[]>([]);
  const [text, setText] = useState("");
  const [posting, setPosting] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const p = await api.getPost(String(id));
      setPost(p);
      const c = await api.listComments(String(id));
      setComments(c.comments || []);
    } catch (e: any) {
      if (e?.status === 404) setNotFound(true);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const send = async () => {
    if (!text.trim()) return;
    setPosting(true);
    try {
      const res = await api.createComment(String(id), text.trim());
      setComments((c) => [...c, res.comment]);
      setText("");
      setPost((p: any) => (p ? { ...p, comment_count: (p.comment_count || 0) + 1 } : p));
    } catch {}
    setPosting(false);
  };

  const removeComment = async (comment_id: string) => {
    try {
      await api.deleteComment(String(id), comment_id);
      setComments((c) => c.filter((x) => x.comment_id !== comment_id));
      setPost((p: any) => (p ? { ...p, comment_count: (p.comment_count || 0) - 1 } : p));
    } catch {}
  };

  if (!post) {
    return (
      <View style={styles.center}>
        {notFound ? (
          <>
            <Text style={{ color: colors.onSurfaceSecondary }} testID="post-not-found">{t("content_unavailable")}</Text>
            <TouchableOpacity
              testID="post-not-found-back"
              style={{ minHeight: 44, justifyContent: "center", marginTop: 12 }}
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            >
              <Text style={{ color: colors.brand, fontWeight: "700" }}>{t("go_back")}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <ActivityIndicator color={colors.brand} />
        )}
      </View>
    );
  }

  return (
    <View style={styles.container} testID="post-detail-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>{t("post")}</Text>
          {post && me && post.user_id !== me.user_id ? (
            <ModerationMenu
              targetType="post"
              targetId={post.post_id}
              userId={post.user_id}
              onBlocked={() => (router.canGoBack() ? router.back() : router.replace("/"))}
              testID="post-moderation"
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
        <ScrollView
          contentContainerStyle={{ padding: spacing.xl, gap: spacing.md, paddingBottom: 20 + insets.bottom }}
        >
          <PostCard post={post} onChange={load} />
          <Text style={styles.sectionLabel}>{t("comments")} · {post.comment_count || 0}</Text>
          {comments.length === 0 ? (
            <Text style={styles.empty}>{t("no_comments")}</Text>
          ) : (
            comments.map((c) => (
              <View style={styles.comment} key={c.comment_id} testID={`comment-${c.comment_id}`}>
                {c.author?.picture ? (
                  <Image source={{ uri: c.author.picture }} style={styles.commentAvatar} />
                ) : (
                  <View style={[styles.commentAvatar, { alignItems: "center", justifyContent: "center" }]}>
                    <Ionicons name="person" size={14} color={colors.onSurface} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.commentAuthor}>
                    {c.author?.handle ? `@${c.author.handle}` : c.author?.name || t("trainer")}
                  </Text>
                  <Text style={styles.commentText}>{c.text}</Text>
                </View>
                {me?.user_id === c.user_id ? (
                  <TouchableOpacity
                    onPress={() => removeComment(c.comment_id)}
                    testID={`del-comment-${c.comment_id}`}
                  >
                    <Ionicons name="trash-outline" size={16} color={colors.error} />
                  </TouchableOpacity>
                ) : me ? (
                  <ModerationMenu
                    targetType="comment"
                    targetId={c.comment_id}
                    userId={c.user_id}
                    onBlocked={load}
                    size={16}
                  />
                ) : null}
              </View>
            ))
          )}
        </ScrollView>
        <SafeAreaView edges={["bottom"]} style={styles.composer}>
          <TextInput
            testID="comment-input"
            value={text}
            onChangeText={setText}
            placeholder={t("write_comment")}
            placeholderTextColor={colors.muted}
            style={styles.input}
            multiline
          />
          <TouchableOpacity
            testID="comment-send"
            onPress={send}
            disabled={posting || !text.trim()}
            style={[styles.sendBtn, (!text.trim() || posting) && { opacity: 0.5 }]}
          >
            <Ionicons name="arrow-up" size={18} color={colors.onBrandPrimary} />
          </TouchableOpacity>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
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
  title: { color: colors.onSurface, fontSize: 18, fontWeight: "700" },
  sectionLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: "uppercase",
    fontWeight: "600",
    marginTop: spacing.md,
  },
  empty: { color: colors.muted, fontSize: 13 },
  comment: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  commentAvatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.surfaceTertiary },
  commentAuthor: { color: colors.brand, fontSize: 12, fontWeight: "700" },
  commentText: { color: colors.onSurface, fontSize: 14, lineHeight: 20, marginTop: 2 },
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
    minHeight: 40,
    maxHeight: 100,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.onSurface,
    fontSize: 14,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
});
