import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import * as api from "@/src/api/client";
import { useCurrency } from "@/src/context/CurrencyContext";
import { useAuth } from "@/src/context/AuthContext";
import ModerationMenu from "@/src/components/ModerationMenu";
import { useT } from "@/src/i18n";

export default function UserProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { format } = useCurrency();
  const { user: me } = useAuth();
  const { t } = useT();

  const [u, setU] = useState<any | null>(null);
  const [listings, setListings] = useState<any[]>([]);
  const [following, setFollowing] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const doc = await api.getUser(String(id));
      setU(doc);
      const ls = await api.getUserListings(doc.user_id);
      setListings(ls.listings || []);
      if (me && me.user_id !== doc.user_id) {
        const s = await api.followStatus(doc.user_id);
        setFollowing(s.following);
      }
    } catch {}
    setLoading(false);
  }, [id, me]);

  useEffect(() => { load(); }, [load]);

  const toggleFollow = async () => {
    if (!u) return;
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      if (following) await api.unfollow(u.user_id);
      else await api.follow(u.user_id);
      setFollowing(!following);
      load();
    } catch {}
  };

  if (loading || !u) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  const isMe = me?.user_id === u.user_id;

  return (
    <View style={styles.container} testID="user-profile-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{u.handle ? `@${u.handle}` : t("profile_title")}</Text>
          {!isMe && me ? (
            <ModerationMenu
              targetType="user"
              targetId={u.user_id}
              userId={u.user_id}
              onBlocked={() => (router.canGoBack() ? router.back() : router.replace("/"))}
              testID="user-moderation"
            />
          ) : (
            <View style={{ width: 40 }} />
          )}
        </View>
      </SafeAreaView>
      <ScrollView contentContainerStyle={{ padding: spacing.xl, paddingBottom: 100 + insets.bottom, gap: spacing.lg }}>
        <View style={styles.identity}>
          {u.picture ? (
            <Image source={{ uri: u.picture }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, { alignItems: "center", justifyContent: "center" }]}>
              <Ionicons name="person" size={30} color={colors.onSurface} />
            </View>
          )}
          <Text style={[styles.name, { fontFamily: typography.displayFamily }]}>{u.name}</Text>
          {u.handle ? <Text style={styles.handle}>@{u.handle}</Text> : null}
          {u.bio ? <Text style={styles.bio}>{u.bio}</Text> : null}

          <View style={styles.statsRow}>
            <Stat label={t("stat_followers")} value={u.followers ?? 0} />
            <Stat label={t("stat_following")} value={u.following ?? 0} />
            <Stat label={t("stat_listings")} value={u.listings_count ?? 0} />
            <Stat label={t("stat_portfolio")} value={u.portfolio_count ?? 0} />
          </View>

          {!isMe ? (
            <View style={styles.actionsRow}>
              <TouchableOpacity
                testID="user-follow-btn"
                style={[styles.actionBtn, following ? styles.actionMuted : styles.actionPrimary]}
                onPress={toggleFollow}
              >
                <Ionicons
                  name={following ? "checkmark-circle" : "person-add"}
                  size={16}
                  color={following ? colors.onSurface : colors.onBrandPrimary}
                />
                <Text style={{ color: following ? colors.onSurface : colors.onBrandPrimary, fontWeight: "700" }}>
                  {following ? t("follow_following") : t("follow_btn")}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="user-message-btn"
                style={[styles.actionBtn, styles.actionMuted]}
                onPress={() => router.push({ pathname: "/thread/[id]", params: { id: u.user_id } })}
              >
                <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.onSurface} />
                <Text style={{ color: colors.onSurface, fontWeight: "700" }}>{t("user_message")}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {u.pinned?.length ? (
          <View>
            <Text style={styles.sectionLabel}>{t("ep_featured")}</Text>
            <View style={styles.pinnedRow}>
              {u.pinned.map((p: any) => (
                <TouchableOpacity
                  key={p.card_id}
                  onPress={() => router.push({ pathname: "/card/[id]", params: { id: p.card_id } })}
                  style={styles.pinnedCard}
                >
                  {p.image ? (
                    <Image source={{ uri: p.image }} style={styles.pinnedImg} />
                  ) : (
                    <View style={[styles.pinnedImg, { backgroundColor: colors.surfaceTertiary }]} />
                  )}
                  <Text style={styles.pinnedName} numberOfLines={1}>{p.name}</Text>
                  <Text style={styles.pinnedPrice}>{format(p.price || 0)}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : null}

        <View>
          <Text style={styles.sectionLabel}>{t("user_listings_for_sale")} · {listings.length}</Text>
          {listings.length === 0 ? (
            <Text style={styles.emptyText}>{t("user_nothing_listed")}</Text>
          ) : (
            listings.map((l: any) => (
              <TouchableOpacity
                key={l.listing_id}
                style={styles.listingRow}
                onPress={() => router.push({ pathname: "/listing/[id]", params: { id: l.listing_id } })}
                testID={`user-listing-${l.listing_id}`}
              >
                {l.card?.image ? (
                  <Image source={{ uri: l.card.image }} style={styles.listingImg} />
                ) : (
                  <View style={[styles.listingImg, { backgroundColor: colors.surfaceTertiary }]} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.listingName}>{l.card?.name}</Text>
                  <Text style={styles.listingSub}>{l.condition} · {l.card?.set_name}</Text>
                </View>
                <Text style={styles.listingPrice}>{format(l.price)}</Text>
              </TouchableOpacity>
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statVal}>{value}</Text>
      <Text style={styles.statLbl}>{label}</Text>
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
  headerTitle: { color: colors.onSurface, fontSize: 16, fontWeight: "700" },
  identity: { alignItems: "center", gap: 6 },
  avatar: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.surfaceTertiary },
  name: { color: colors.onSurface, fontSize: 22, fontWeight: "700", marginTop: spacing.md },
  handle: { color: colors.brand, fontSize: 14, fontWeight: "600" },
  bio: { color: colors.onSurfaceSecondary, fontSize: 14, textAlign: "center", marginTop: spacing.sm, lineHeight: 20, maxWidth: 300 },
  statsRow: { flexDirection: "row", marginTop: spacing.lg, gap: spacing.md },
  stat: { alignItems: "center", flex: 1 },
  statVal: { color: colors.onSurface, fontSize: 18, fontWeight: "700" },
  statLbl: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: "uppercase",
    fontWeight: "600",
    marginTop: 2,
  },
  actionsRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg, width: "100%" },
  actionBtn: {
    flex: 1,
    height: 44,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  actionPrimary: { backgroundColor: colors.brand },
  actionMuted: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  sectionLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "600",
    marginBottom: spacing.md,
  },
  pinnedRow: { flexDirection: "row", gap: spacing.sm },
  pinnedCard: {
    flex: 1,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pinnedImg: { width: "100%", aspectRatio: 0.72, borderRadius: radius.sm, resizeMode: "cover" },
  pinnedName: { color: colors.onSurface, fontSize: 12, fontWeight: "600", marginTop: spacing.sm },
  pinnedPrice: { color: colors.brand, fontSize: 12, fontWeight: "700", marginTop: 2 },
  emptyText: { color: colors.muted, fontSize: 13, marginTop: spacing.sm },
  listingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
  },
  listingImg: { width: 40, height: 56, borderRadius: 6, resizeMode: "cover" },
  listingName: { color: colors.onSurface, fontSize: 14, fontWeight: "600" },
  listingSub: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  listingPrice: { color: colors.brand, fontSize: 15, fontWeight: "700" },
});
