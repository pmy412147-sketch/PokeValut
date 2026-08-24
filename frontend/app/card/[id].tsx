import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
  Alert,
  Linking,
} from "react-native";
import { CardImage } from "@/src/components/CardImage";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import * as api from "@/src/api/client";
import { Sparkline } from "@/src/components/Sparkline";
import { TimeframeChips, TF_DAYS, Timeframe } from "@/src/components/TimeframeChips";
import { useCurrency } from "@/src/context/CurrencyContext";
import { useOwned } from "@/src/context/OwnedContext";
import { formatPctSigned } from "@/src/utils/format";
import { useT } from "@/src/i18n";

const { width: SCREEN_W } = Dimensions.get("window");

const CONDITIONS = ["NM", "LP", "MP", "HP", "DMG"] as const;
const VARIANTS = [
  { code: "normal", label: "Normal", labelKey: "cd_v_normal" },
  { code: "holo", label: "Holo", labelKey: "cd_v_holo" },
  { code: "reverse_holo", label: "Reverse Holo", labelKey: "cd_v_reverse" },
  { code: "first_edition", label: "1st Edition", labelKey: "cd_v_first" },
] as const;

export default function CardDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { format } = useCurrency();
  const { refresh: refreshOwned } = useOwned();
  const [card, setCard] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [condition, setCondition] = useState<(typeof CONDITIONS)[number]>("NM");
  const [variant, setVariant] = useState<(typeof VARIANTS)[number]["code"]>("normal");
  const [inWishlist, setInWishlist] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tf, setTf] = useState<Timeframe>("1M");
  const [history, setHistory] = useState<{ date: string; value: number }[]>([]);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const c = await api.getCard(String(id));
      setCard(c);
    } catch {}
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!id) return;
    api
      .getCardHistory(String(id), TF_DAYS[tf])
      .then((r) => setHistory((r.history || []).map((h: any) => ({ date: h.ts, value: h.price }))))
      .catch(() => setHistory([]));
  }, [id, tf, card]);

  const displayPrice = useMemo(() => {
    if (!card) return null;
    // Prefer variant-specific price when TCGdex provides one; then apply condition multiplier.
    const tp = (card.pricing_raw && card.pricing_raw.tcgplayer) || {};
    const variantKeys: Record<string, string[]> = {
      normal: ["normal", "unlimited"],
      holo: ["holofoil", "holo"],
      reverse_holo: ["reverseHolofoil", "reverseHolo"],
      first_edition: ["1stEditionHolofoil", "1stEdition"],
    };
    let variantPrice: number | null = null;
    for (const k of variantKeys[variant] || []) {
      const v = tp[k];
      if (v && typeof v === "object") {
        const mp = v.marketPrice ?? v.midPrice ?? v.avg;
        if (typeof mp === "number" && mp > 0) {
          variantPrice = mp;
          break;
        }
      }
    }
    if (variantPrice == null) {
      const base = card.price ?? null;
      if (base != null) {
        if (variant === "reverse_holo") variantPrice = base * 1.6;
        else if (variant === "holo") variantPrice = base * 1.2;
        else if (variant === "first_edition") variantPrice = base * 3.0;
        else variantPrice = base;
      }
    }
    if (variantPrice == null) return null;
    const condMult: Record<string, number> = {
      NM: 1.0,
      LP: 0.85,
      MP: 0.65,
      HP: 0.45,
      DMG: 0.25,
    };
    return Math.round(variantPrice * (condMult[condition] ?? 1) * 100) / 100;
  }, [card, condition, variant]);

  const historyPoints = useMemo(
    () => history.map((h) => ({ value: h.value })),
    [history],
  );

  const priceChange = useMemo(() => {
    if (history.length < 2) return null;
    const first = history[0].value;
    const last = history[history.length - 1].value;
    if (!first) return null;
    const pct = ((last - first) / first) * 100;
    return { abs: last - first, pct };
  }, [history]);

  const addToCollection = async () => {
    if (!card) return;
    setSaving(true);
    try {
      await api.addToCollection({
        card_id: card.card_id,
        condition,
        variant,
        quantity: 1,
        purchase_price: displayPrice ?? undefined,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      refreshOwned();
      Alert.alert(t("cd_added_title"), `${card.name} ${t("cd_added_suffix")}`);
    } catch (e: any) {
      Alert.alert(t("error"), e?.message || t("cd_add_fail"));
    } finally {
      setSaving(false);
    }
  };

  const toggleWishlist = async () => {
    if (!card) return;
    try {
      if (inWishlist) {
        await api.deleteWishlist(card.card_id);
        setInWishlist(false);
      } else {
        await api.addToWishlist({ card_id: card.card_id });
        setInWishlist(true);
      }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
  };

  const createAlert = async () => {
    if (!card) return;
    try {
      await api.createAlert({ card_id: card.card_id, threshold_percent: 10, direction: "any" });
      Alert.alert(t("cd_alert_set"), t("cd_alert_msg"));
    } catch (e: any) {
      Alert.alert(t("error"), e?.message || t("cd_alert_fail"));
    }
  };

  if (loading || !card) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.brand} />
      </View>
    );
  }

  return (
    <View style={styles.container} testID="card-detail-screen">
      <ScrollView contentContainerStyle={{ paddingBottom: 160 + insets.bottom }}>
        <View style={styles.hero}>
          {card.image ? (
            <CardImage source={{ uri: card.image }} style={styles.heroImg} blurRadius={10} />
          ) : (
            <View style={[styles.heroImg, { backgroundColor: colors.surfaceSecondary }]} />
          )}
          <LinearGradient
            colors={["rgba(12,12,12,0)", "rgba(12,12,12,0.6)", "#0C0C0C"]}
            style={StyleSheet.absoluteFill}
          />
          <SafeAreaView edges={["top"]} style={styles.heroTopBar}>
            <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
              <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
            </TouchableOpacity>
            <TouchableOpacity onPress={toggleWishlist} style={styles.iconBtn} testID="wishlist-btn">
              <Ionicons
                name={inWishlist ? "heart" : "heart-outline"}
                size={22}
                color={inWishlist ? colors.error : colors.onSurface}
              />
            </TouchableOpacity>
          </SafeAreaView>
          <View style={styles.heroContent}>
            {card.image ? (
              <CardImage source={{ uri: card.image }} style={styles.cardArt} contentFit="contain" />
            ) : null}
          </View>
        </View>

        <View style={{ paddingHorizontal: spacing.xl }}>
          <Text style={styles.setLabel}>{card.set_name}</Text>
          <Text style={[styles.name, { fontFamily: typography.displayFamily }]}>
            {card.name}
          </Text>
          <View style={styles.metaRow}>
            {card.rarity ? <MetaPill icon="star-outline" text={card.rarity} /> : null}
            {card.hp ? <MetaPill icon="heart-outline" text={`HP ${card.hp}`} /> : null}
            {card.number ? <MetaPill icon="pricetag-outline" text={`#${card.number}`} /> : null}
          </View>

          <Text style={styles.subLabel}>{t("market_price")}</Text>
          <Text style={[styles.price, { fontFamily: typography.displayFamily }]}>
            {displayPrice != null ? format(Number(displayPrice)) : "—"}
          </Text>

          <Text style={styles.subLabel}>{t("cd_variant")}</Text>
          <View style={styles.variantRow}>
            {VARIANTS.map((v) => {
              const active = v.code === variant;
              return (
                <TouchableOpacity
                  key={v.code}
                  testID={`variant-${v.code}`}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setVariant(v.code);
                  }}
                  style={[styles.variantChip, active && styles.variantChipActive]}
                >
                  <Text style={[styles.variantChipText, active && styles.variantChipTextActive]}>
                    {t(v.labelKey)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.subLabel}>{t("ln_condition")}</Text>
          {/* Condition selector */}
          <View style={styles.condRow}>
            {CONDITIONS.map((c) => {
              const p = card.prices_by_condition?.[c];
              const active = c === condition;
              return (
                <TouchableOpacity
                  key={c}
                  testID={`cond-${c}`}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setCondition(c);
                  }}
                  style={[styles.condCell, active && styles.condCellActive]}
                >
                  <Text style={[styles.condLabel, active && styles.condLabelActive]}>{c}</Text>
                  <Text style={[styles.condPrice, active && { color: colors.onBrandPrimary }]}>
                    {p ? format(p, { decimals: 0 }) : "—"}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.chartCard}>
            <View style={styles.chartHeader}>
              <View>
                <Text style={styles.chartTitle}>{t("price_history")}</Text>
                {priceChange ? (
                  <Text
                    style={{
                      color: priceChange.pct >= 0 ? colors.success : colors.error,
                      fontSize: 12,
                      fontWeight: "700",
                      marginTop: 2,
                    }}
                  >
                    {formatPctSigned(priceChange.pct)} ({priceChange.abs >= 0 ? "+" : ""}
                    {format(priceChange.abs)})
                  </Text>
                ) : (
                  <Text style={styles.chartSub}>{history.length} {t("cd_data_points")}</Text>
                )}
              </View>
              <TimeframeChips value={tf} onChange={setTf} testIDPrefix="card-tf" />
            </View>
            {historyPoints.length >= 2 ? (
              <Sparkline
                data={historyPoints}
                width={SCREEN_W - spacing.xl * 2 - spacing.md * 2}
                height={110}
              />
            ) : (
              <View style={styles.chartEmpty}>
                <Ionicons name="analytics-outline" size={24} color={colors.muted} />
                <Text style={styles.chartEmptyText}>
                  {t("chart_empty")}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.buyRow}>
            <TouchableOpacity
              testID="buy-cardmarket"
              style={styles.buyBtn}
              onPress={() => Linking.openURL(card.buy_links?.cardmarket)}
            >
              <Ionicons name="cart-outline" size={16} color={colors.onSurface} />
              <Text style={styles.buyBtnText}>Cardmarket</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="buy-tcgplayer"
              style={styles.buyBtn}
              onPress={() => Linking.openURL(card.buy_links?.tcgplayer)}
            >
              <Ionicons name="cart-outline" size={16} color={colors.onSurface} />
              <Text style={styles.buyBtnText}>TCGplayer</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            testID="list-for-sale-btn"
            style={styles.listBtn}
            onPress={() =>
              router.push({
                pathname: "/listing/new",
                params: { card_id: card.card_id },
              })
            }
          >
            <Ionicons name="storefront" size={16} color={colors.brand} />
            <Text style={styles.listBtnText}>{t("list_this_card")}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="post-about-card-btn"
            style={styles.postAboutBtn}
            onPress={() =>
              router.push({ pathname: "/post/new", params: { card_id: card.card_id } })
            }
          >
            <Ionicons name="megaphone-outline" size={16} color={colors.onSurface} />
            <Text style={styles.postAboutText}>{t("post_about_card")}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="create-alert-btn"
            style={styles.alertBtn}
            onPress={createAlert}
          >
            <Ionicons name="notifications-outline" size={16} color={colors.brand} />
            <Text style={styles.alertBtnText}>{t("notify_movement")}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <SafeAreaView edges={["bottom"]} style={styles.stickyFooter}>
        <TouchableOpacity
          testID="add-to-collection-btn"
          style={[styles.primaryCta, saving && { opacity: 0.7 }]}
          onPress={addToCollection}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color={colors.onBrandPrimary} />
          ) : (
            <>
              <Ionicons name="add-circle" size={18} color={colors.onBrandPrimary} />
              <Text style={styles.primaryCtaText}>{t("add_to_collection")} {condition} · {displayPrice != null ? format(Number(displayPrice)) : ""}</Text>
            </>
          )}
        </TouchableOpacity>
      </SafeAreaView>
    </View>
  );
}

function MetaPill({ icon, text }: { icon: any; text: string }) {
  return (
    <View style={styles.metaPill}>
      <Ionicons name={icon} size={12} color={colors.onSurfaceSecondary} />
      <Text style={styles.metaPillText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  hero: {
    height: 420,
    width: "100%",
    backgroundColor: colors.surfaceSecondary,
  },
  heroImg: {
    ...StyleSheet.absoluteFillObject,
    resizeMode: "cover",
  },
  heroTopBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(23,23,23,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroContent: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 40,
  },
  cardArt: {
    width: 220,
    height: 300,
    borderRadius: radius.md,
    resizeMode: "contain",
  },
  setLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    fontWeight: "600",
    marginTop: -spacing.md,
  },
  name: {
    color: colors.onSurface,
    fontSize: 30,
    fontWeight: "700",
    marginTop: 4,
    marginBottom: spacing.md,
  },
  metaRow: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap", marginBottom: spacing.xl },
  metaPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  metaPillText: { color: colors.onSurfaceSecondary, fontSize: 12, fontWeight: "600" },
  subLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "600",
  },
  price: { color: colors.brand, fontSize: 36, fontWeight: "700", marginTop: 4 },
  condRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  variantRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  variantChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  variantChipActive: {
    backgroundColor: colors.brand,
    borderColor: colors.brand,
  },
  variantChipText: { color: colors.onSurfaceSecondary, fontSize: 12, fontWeight: "700" },
  variantChipTextActive: { color: colors.onBrandPrimary },
  condCell: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  condCellActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  condLabel: { color: colors.onSurfaceSecondary, fontSize: 12, fontWeight: "700" },
  condLabelActive: { color: colors.onBrandPrimary },
  condPrice: { color: colors.onSurfaceSecondary, fontSize: 11, marginTop: 4 },
  chartCard: {
    marginTop: spacing.xl,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chartHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.md,
  },
  chartTitle: { color: colors.onSurface, fontSize: 14, fontWeight: "700" },
  chartSub: { color: colors.onSurfaceSecondary, fontSize: 11, marginTop: 2 },
  buyRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  buyBtn: {
    flex: 1,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  buyBtnText: { color: colors.onSurface, fontSize: 13, fontWeight: "600" },
  listBtn: {
    marginTop: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    height: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.brand,
    backgroundColor: "rgba(69,34,2,0.4)",
  },
  listBtnText: { color: colors.brand, fontWeight: "700", fontSize: 14 },
  postAboutBtn: {
    marginTop: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    height: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  postAboutText: { color: colors.onSurface, fontWeight: "600", fontSize: 14 },
  chartEmpty: {
    height: 100,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  chartEmptyText: {
    color: colors.muted,
    fontSize: 12,
    textAlign: "center",
    maxWidth: 240,
  },
  alertBtn: {
    marginTop: spacing.xl,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.brandTertiary,
    backgroundColor: "rgba(69,34,2,0.4)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  alertBtnText: { color: colors.brand, fontSize: 13, fontWeight: "600" },
  stickyFooter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    padding: spacing.lg,
  },
  primaryCta: {
    backgroundColor: colors.brand,
    height: 54,
    borderRadius: radius.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  primaryCtaText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
});
