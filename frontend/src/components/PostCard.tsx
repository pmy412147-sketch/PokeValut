import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { colors, spacing, radius } from "@/src/theme";
import { useCurrency } from "@/src/context/CurrencyContext";
import * as api from "@/src/api/client";

function timeAgo(iso: string): string {
  const d = new Date(iso).getTime();
  const diff = Math.max(0, (Date.now() - d) / 1000);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d`;
  return new Date(iso).toLocaleDateString();
}

export function PostCard({
  post,
  onChange,
  testID,
}: {
  post: any;
  onChange?: () => void;
  testID?: string;
}) {
  const router = useRouter();
  const { format } = useCurrency();
  const [liked, setLiked] = React.useState<boolean>(!!post.liked_by_me);
  const [likeCount, setLikeCount] = React.useState<number>(post.like_count || 0);

  const toggleLike = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = !liked;
    setLiked(next);
    setLikeCount((c) => c + (next ? 1 : -1));
    try {
      if (next) await api.likePost(post.post_id);
      else await api.unlikePost(post.post_id);
      onChange?.();
    } catch {
      // revert
      setLiked(!next);
      setLikeCount((c) => c + (next ? -1 : 1));
    }
  };

  const openDetail = () => router.push({ pathname: "/post/[id]", params: { id: post.post_id } });
  const openAuthor = () => router.push({ pathname: "/user/[id]", params: { id: post.user_id } });

  return (
    <View style={styles.card} testID={testID}>
      <TouchableOpacity style={styles.authorRow} onPress={openAuthor}>
        {post.author?.picture ? (
          <Image source={{ uri: post.author.picture }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, { alignItems: "center", justifyContent: "center" }]}>
            <Ionicons name="person" size={16} color={colors.onSurface} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.authorName}>
            {post.author?.handle ? `@${post.author.handle}` : post.author?.name || "Trainer"}
          </Text>
          <Text style={styles.time}>{timeAgo(post.created_at)}</Text>
        </View>
      </TouchableOpacity>

      {post.text ? (
        <TouchableOpacity onPress={openDetail} activeOpacity={0.9}>
          <Text style={styles.text}>{post.text}</Text>
        </TouchableOpacity>
      ) : null}

      {post.image_base64 ? (
        <TouchableOpacity onPress={openDetail} activeOpacity={0.9}>
          <Image
            source={{ uri: `data:image/jpeg;base64,${post.image_base64}` }}
            style={styles.postImg}
          />
        </TouchableOpacity>
      ) : null}

      {post.card ? (
        <TouchableOpacity
          onPress={() => router.push({ pathname: "/card/[id]", params: { id: post.card.card_id } })}
          style={styles.cardAttach}
          activeOpacity={0.85}
        >
          {post.card.image ? (
            <Image source={{ uri: post.card.image }} style={styles.cardAttachImg} />
          ) : (
            <View style={[styles.cardAttachImg, { backgroundColor: colors.surfaceTertiary }]} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.cardAttachName} numberOfLines={1}>{post.card.name}</Text>
            <Text style={styles.cardAttachSet} numberOfLines={1}>{post.card.set_name}</Text>
            {post.card.price ? (
              <Text style={styles.cardAttachPrice}>{format(post.card.price)}</Text>
            ) : null}
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.muted} />
        </TouchableOpacity>
      ) : null}

      <View style={styles.actionsRow}>
        <TouchableOpacity
          onPress={toggleLike}
          style={styles.actionBtn}
          testID={`post-like-${post.post_id}`}
        >
          <Ionicons
            name={liked ? "heart" : "heart-outline"}
            size={20}
            color={liked ? colors.error : colors.onSurfaceSecondary}
          />
          <Text style={[styles.actionText, liked && { color: colors.error }]}>{likeCount}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={openDetail}
          style={styles.actionBtn}
          testID={`post-comment-${post.post_id}`}
        >
          <Ionicons name="chatbubble-outline" size={19} color={colors.onSurfaceSecondary} />
          <Text style={styles.actionText}>{post.comment_count || 0}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
  },
  authorRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceTertiary },
  authorName: { color: colors.onSurface, fontSize: 14, fontWeight: "700" },
  time: { color: colors.muted, fontSize: 11, marginTop: 2 },
  text: { color: colors.onSurface, fontSize: 15, lineHeight: 22 },
  postImg: {
    width: "100%",
    height: 320,
    borderRadius: radius.sm,
    resizeMode: "cover",
    backgroundColor: colors.surface,
  },
  cardAttach: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardAttachImg: { width: 40, height: 56, borderRadius: 4, resizeMode: "cover" },
  cardAttachName: { color: colors.onSurface, fontSize: 13, fontWeight: "700" },
  cardAttachSet: { color: colors.onSurfaceSecondary, fontSize: 11, marginTop: 2 },
  cardAttachPrice: { color: colors.brand, fontSize: 12, fontWeight: "700", marginTop: 4 },
  actionsRow: {
    flexDirection: "row",
    gap: spacing.lg,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 4,
  },
  actionText: { color: colors.onSurfaceSecondary, fontSize: 13, fontWeight: "600" },
});
