import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import * as api from "@/src/api/client";
import { useCurrency } from "@/src/context/CurrencyContext";
import { formatPctSigned } from "@/src/utils/format";
import { useAuth } from "@/src/context/AuthContext";
import ModerationMenu from "@/src/components/ModerationMenu";
import { useT } from "@/src/i18n";

export default function ListingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { format } = useCurrency();
  const { user: me } = useAuth();
  const [l, setL] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [safety, setSafety] = useState<any | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setL(await api.getListing(String(id)));
    } catch {}
    try {
      const s = await api.getListingSafety(String(id));
      setSafety(s);
    } catch {}
    setLoading(false);
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color={colors.brand} /></View>;
  }
  if (!l) {
    return (
      <View style={styles.center}>
        <Text style={{ color: colors.onSurfaceSecondary }} testID="listing-not-found">{t("content_unavailable")}</Text>
        <TouchableOpacity
          testID="listing-not-found-back"
          style={{ minHeight: 44, justifyContent: "center", marginTop: 12 }}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        >
          <Text style={{ color: colors.brand, fontWeight: "700" }}>{t("go_back")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isMe = me?.user_id === l.seller_id;
  const marketPrice = l.card?.market_price;
  const diff = marketPrice ? ((l.price - marketPrice) / marketPrice) * 100 : null;
  const diffColor = diff != null ? (diff <= 0 ? colors.success : colors.error) : colors.muted;

  const remove = () =>
    Alert.alert(t("delete_listing_title"), t("delete_listing_msg"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("delete"),
        style: "destructive",
        onPress: async () => {
          try { await api.deleteListing(l.listing_id); router.back(); } catch {}
        },
      },
    ]);

  return (
    <View style={styles.container} testID="listing-detail-screen">
      <ScrollView contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
            </TouchableOpacity>
            {isMe ? (
              <TouchableOpacity testID="delete-listing" onPress={remove} style={styles.iconBtn}>
                <Ionicons name="trash-outline" size={20} color={colors.error} />
              </TouchableOpacity>
            ) : me ? (
              <ModerationMenu
                targetType="listing"
                targetId={l.listing_id}
                userId={l.seller_id}
                onBlocked={() => (router.canGoBack() ? router.back() : router.replace("/"))}
                testID="listing-moderation"
              />
            ) : <View style={{ width: 40 }} />}
          </View>
        </SafeAreaView>

        <View style={styles.heroWrap}>
          {l.card?.image ? (
            <Image source={{ uri: l.card.image }} style={styles.heroImg} />
          ) : (
            <View style={[styles.heroImg, { backgroundColor: colors.surfaceSecondary }]} />
          )}
        </View>

        <View style={{ paddingHorizontal: spacing.xl, gap: spacing.md, marginTop: spacing.lg }}>
          <Text style={styles.setLabel}>{l.card?.set_name}</Text>
          <Text style={[styles.name, { fontFamily: typography.displayFamily }]}>{l.card?.name}</Text>

          <View style={styles.priceCard}>
            <View>
              <Text style={styles.priceLabel}>{t("li_asking_price")}</Text>
              <Text style={[styles.price, { fontFamily: typography.displayFamily }]}>
                {format(l.price)}
              </Text>
              {marketPrice ? (
                <Text style={styles.marketMeta}>
                  {t("ln_market")}: {format(marketPrice)}
                  {diff != null ? (
                    <Text style={{ color: diffColor, fontWeight: "700" }}>
                      {"  "}({formatPctSigned(diff)})
                    </Text>
                  ) : null}
                </Text>
              ) : null}
            </View>
            <View style={styles.conditionPill}>
              <Text style={styles.conditionText}>{l.condition}</Text>
            </View>
          </View>

          {l.quantity > 1 ? (
            <MetaRow icon="layers-outline" label={t("li_quantity")} value={`${l.quantity} ${t("li_available")}`} />
          ) : null}
          {l.shipping_note ? (
            <MetaRow icon="cube-outline" label={t("li_shipping")} value={l.shipping_note} />
          ) : null}
          {l.description ? (
            <MetaRow icon="document-text-outline" label={t("li_description")} value={l.description} />
          ) : null}

          {safety && (
            <View
              style={[
                styles.safetyCard,
                safety.verdict === "safe" && { borderColor: colors.success, backgroundColor: "rgba(16,185,129,0.08)" },
                safety.verdict === "caution" && { borderColor: "#F59E0B", backgroundColor: "rgba(245,158,11,0.08)" },
                safety.verdict === "risky" && { borderColor: colors.error, backgroundColor: "rgba(239,68,68,0.10)" },
              ]}
              testID="listing-safety"
            >
              <View style={styles.safetyHeader}>
                <Ionicons
                  name={
                    safety.verdict === "safe"
                      ? "shield-checkmark"
                      : safety.verdict === "caution"
                      ? "warning"
                      : "alert-circle"
                  }
                  size={20}
                  color={
                    safety.verdict === "safe"
                      ? colors.success
                      : safety.verdict === "caution"
                      ? "#F59E0B"
                      : colors.error
                  }
                />
                <Text style={styles.safetyTitle}>
                  {t("li_safety_check")}: {t(`li_verdict_${safety.verdict}`)}
                </Text>
                <Text style={styles.safetyScore}>{safety.score}/100</Text>
              </View>
              {safety.flags.length === 0 ? (
                <Text style={styles.safetyClean}>{t("li_no_flags")}</Text>
              ) : (
                safety.flags.map((f: any, i: number) => (
                  <View key={i} style={styles.flag}>
                    <View
                      style={[
                        styles.flagDot,
                        {
                          backgroundColor:
                            f.severity === "high" ? colors.error : f.severity === "medium" ? "#F59E0B" : colors.muted,
                        },
                      ]}
                    />
                    <Text style={styles.flagText}>{f.message}</Text>
                  </View>
                ))
              )}
            </View>
          )}

          {/* Seller */}
          <TouchableOpacity
            testID="listing-seller"
            style={styles.sellerCard}
            onPress={() => router.push({ pathname: "/user/[id]", params: { id: l.seller_id } })}
          >
            {l.seller?.picture ? (
              <Image source={{ uri: l.seller.picture }} style={styles.sellerAvatar} />
            ) : (
              <View style={[styles.sellerAvatar, { alignItems: "center", justifyContent: "center" }]}>
                <Ionicons name="person" size={18} color={colors.onSurface} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.sellerLabel}>{t("li_seller")}</Text>
              <Text style={styles.sellerName}>
                {l.seller?.handle ? `@${l.seller.handle}` : l.seller?.name || t("trainer")}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </TouchableOpacity>
        </View>
      </ScrollView>

      {!isMe ? (
        <SafeAreaView edges={["bottom"]} style={styles.footer}>
          <TouchableOpacity
            testID="listing-message-btn"
            style={styles.primaryBtn}
            onPress={() =>
              router.push({
                pathname: "/thread/[id]",
                params: {
                  id: l.seller_id,
                  seed: `${t("li_seed_pre")} ${l.card?.name} ${t("li_seed_mid")} ${format(l.price)}?`,
                  listingId: l.listing_id,
                },
              })
            }
          >
            <Ionicons name="chatbubbles" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.primaryBtnText}>{t("li_message_seller")}</Text>
          </TouchableOpacity>
        </SafeAreaView>
      ) : null}
    </View>
  );
}

function MetaRow({ icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <View style={styles.metaRow}>
      <Ionicons name={icon} size={16} color={colors.brand} />
      <View style={{ flex: 1 }}>
        <Text style={styles.metaLabel}>{label}</Text>
        <Text style={styles.metaValue}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  iconBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: "center", justifyContent: "center",
    backgroundColor: colors.surfaceSecondary,
  },
  heroWrap: {
    height: 340,
    backgroundColor: colors.surfaceSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  heroImg: {
    width: 240,
    height: 320,
    resizeMode: "contain",
    borderRadius: radius.md,
  },
  setLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    fontWeight: "600",
  },
  name: { color: colors.onSurface, fontSize: 26, fontWeight: "700" },
  priceCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  priceLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "600",
  },
  price: { color: colors.brand, fontSize: 30, fontWeight: "700", marginTop: 4 },
  marketMeta: { color: colors.muted, fontSize: 12, marginTop: 4 },
  conditionPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.brandTertiary,
  },
  conditionText: { color: colors.brand, fontWeight: "700", fontSize: 14 },
  metaRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  metaLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: "uppercase",
    fontWeight: "600",
  },
  metaValue: { color: colors.onSurface, fontSize: 14, marginTop: 2, lineHeight: 20 },
  sellerCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: spacing.sm,
  },
  sellerAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceTertiary },
  sellerLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: "uppercase",
    fontWeight: "600",
  },
  sellerName: { color: colors.onSurface, fontSize: 15, fontWeight: "700", marginTop: 2 },
  footer: {
    position: "absolute",
    left: 0, right: 0, bottom: 0,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  primaryBtn: {
    backgroundColor: colors.brand,
    height: 52,
    borderRadius: radius.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  primaryBtnText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
  safetyCard: {
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: 6,
  },
  safetyHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  safetyTitle: {
    flex: 1,
    color: colors.onSurface,
    fontWeight: "800",
    fontSize: 13,
    letterSpacing: 0.4,
  },
  safetyScore: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    fontWeight: "700",
  },
  safetyClean: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  flag: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginTop: 4,
  },
  flagDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 5,
  },
  flagText: {
    flex: 1,
    color: colors.onSurface,
    fontSize: 12,
    lineHeight: 17,
  },
});
