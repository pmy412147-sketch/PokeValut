import { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Dimensions,
} from "react-native";
import { CardImage } from "@/src/components/CardImage";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import * as api from "@/src/api/client";
import { useAuth } from "@/src/context/AuthContext";
import { Sparkline } from "@/src/components/Sparkline";
import { LoadingState, EmptyState } from "@/src/components/states";
import { TimeframeChips, TF_DAYS, Timeframe } from "@/src/components/TimeframeChips";
import { useCurrency } from "@/src/context/CurrencyContext";
import { useT } from "@/src/i18n";
import { formatPctSigned, formatPct } from "@/src/utils/format";
import { useOwned } from "@/src/context/OwnedContext";
import { OwnedBadge } from "@/src/components/OwnedBadge";

const { width: SCREEN_W } = Dimensions.get("window");

export default function Home() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { format } = useCurrency();
  const { t } = useT();
  const { isOwned, isWished } = useOwned();
  const router = useRouter();
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tf, setTf] = useState<Timeframe>("1M");
  const [series, setSeries] = useState<{ value: number }[]>([]);
  const [cotd, setCotd] = useState<any | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api.getHome();
      setData(d);
    } catch (e: any) {
      console.warn("home load failed", e?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadCotd = useCallback(async () => {
    try {
      const r = await api.getCardOfTheDay();
      setCotd(r?.card || null);
    } catch {
      setCotd(null);
    }
  }, []);

  const loadSeries = useCallback(async () => {
    try {
      const r = await api.getPortfolioHistory(TF_DAYS[tf]);
      setSeries((r.series || []).map((s) => ({ value: s.value })));
    } catch {
      setSeries([]);
    }
  }, [tf]);

  useFocusEffect(
    useCallback(() => {
      load();
      loadSeries();
      loadCotd();
    }, [load, loadSeries, loadCotd]),
  );

  useEffect(() => {
    loadSeries();
  }, [loadSeries]);

  if (loading) {
    return (
      <View style={styles.container} testID="home-screen">
        <LoadingState />
      </View>
    );
  }

  const gainPositive = (data?.gain ?? 0) >= 0;
  const isEmpty = !data || data.count === 0;

  return (
    <View style={styles.container} testID="home-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <View>
            <Text style={styles.hello}>{t("home_hello")}{user?.name ? `, ${user.name.split(" ")[0]}` : ""}</Text>
            <Text style={styles.heroLabel}>{t("home_portfolio")}</Text>
          </View>
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <TouchableOpacity
              testID="header-feed"
              onPress={() => router.push("/feed")}
              style={styles.avatar}
            >
              <Ionicons name="chatbubbles-outline" size={20} color={colors.onSurface} />
            </TouchableOpacity>
            <TouchableOpacity
              testID="header-messages"
              onPress={() => router.push("/messages")}
              style={styles.avatar}
            >
              <Ionicons name="mail-outline" size={20} color={colors.onSurface} />
            </TouchableOpacity>
            <TouchableOpacity
              testID="header-profile-avatar"
              onPress={() => router.push("/(tabs)/profile")}
              style={styles.avatar}
            >
              {user?.picture ? (
                <CardImage source={{ uri: user.picture }} style={styles.avatarImg} />
              ) : (
                <Ionicons name="person" size={18} color={colors.onSurface} />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 140 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={colors.brand}
          />
        }
      >
        {isEmpty ? (
          <EmptyState
            icon="albums-outline"
            title={t("home_empty_title")}
            subtitle={t("home_empty_sub")}
          >
            <TouchableOpacity
              testID="empty-scan-cta"
              style={styles.primaryCta}
              onPress={() => router.push("/(tabs)/scan")}
            >
              <Ionicons name="scan" size={18} color={colors.onBrandPrimary} />
              <Text style={styles.primaryCtaText}>{t("home_scan_first")}</Text>
            </TouchableOpacity>
          </EmptyState>
        ) : (
          <>
            <View style={styles.portfolioCard}>
              <LinearGradient
                colors={[colors.brandTertiary, "rgba(23,23,23,0)"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <Text style={styles.portfolioLabel}>{t("home_total_value")}</Text>
              <Text
                testID="portfolio-total"
                style={[styles.portfolioValue, { fontFamily: typography.displayFamily }]}
              >
                {format(data.total_value)}
              </Text>
              <View style={styles.gainRow}>
                <View
                  style={[
                    styles.gainPill,
                    { backgroundColor: gainPositive ? "rgba(16,185,129,0.15)" : "rgba(239,68,68,0.15)" },
                  ]}
                >
                  <Ionicons
                    name={gainPositive ? "arrow-up" : "arrow-down"}
                    size={12}
                    color={gainPositive ? colors.success : colors.error}
                  />
                  <Text style={[styles.gainText, { color: gainPositive ? colors.success : colors.error }]}>
                    {formatPctSigned(data.gain_pct)}
                  </Text>
                </View>
                <Text style={styles.gainCurrency}>
                  {gainPositive ? "+" : ""}{format(data.gain)} {t("home_all_time")}
                </Text>
              </View>
              {series.length >= 2 ? (
                <>
                  <View style={{ marginTop: spacing.md, alignItems: "flex-end" }}>
                    <Sparkline
                      data={series}
                      width={SCREEN_W - spacing.xl * 2 - spacing.xl * 2}
                      height={64}
                    />
                  </View>
                  <View style={{ marginTop: spacing.md, alignSelf: "flex-start" }}>
                    <TimeframeChips value={tf} onChange={setTf} testIDPrefix="home-tf" />
                  </View>
                </>
              ) : (
                <Text style={styles.hintText}>
                  {t("home_chart_hint")}
                </Text>
              )}
              <View style={styles.metaRow}>
                <View style={styles.metaBlock}>
                  <Text style={styles.metaLabel}>{t("home_cards")}</Text>
                  <Text style={styles.metaValue}>{data.count}</Text>
                </View>
                <View style={styles.metaBlock}>
                  <Text style={styles.metaLabel}>{t("home_cost_basis")}</Text>
                  <Text style={styles.metaValue}>{format(data.total_cost)}</Text>
                </View>
              </View>
            </View>

            <View style={styles.quickRow}>
              <TouchableOpacity
                testID="quick-feed"
                style={styles.quickBtn}
                onPress={() => router.push("/feed")}
              >
                <Ionicons name="chatbubbles" size={18} color={colors.brand} />
                <Text style={styles.quickText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t("quick_feed")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-cards"
                style={styles.quickBtn}
                onPress={() => router.push("/(tabs)/search")}
              >
                <Ionicons name="albums" size={18} color={colors.brand} />
                <Text style={styles.quickText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t("quick_cards")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-deals"
                style={styles.quickBtn}
                onPress={() => router.push("/deals")}
              >
                <Ionicons name="pricetags" size={18} color={colors.brand} />
                <Text style={styles.quickText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t("quick_deals")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-grade"
                style={styles.quickBtn}
                onPress={() => router.push("/grade")}
              >
                <Ionicons name="ribbon" size={18} color={colors.brand} />
                <Text style={styles.quickText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t("quick_grade")}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.quickRow}>
              <TouchableOpacity
                testID="quick-trades"
                style={styles.quickBtn}
                onPress={() => router.push("/trades")}
              >
                <Ionicons name="swap-horizontal" size={18} color={colors.brand} />
                <Text style={styles.quickText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t("quick_trades")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-share"
                style={styles.quickBtn}
                onPress={() => router.push("/share")}
              >
                <Ionicons name="qr-code" size={18} color={colors.brand} />
                <Text style={styles.quickText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t("quick_share")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-sets"
                style={styles.quickBtn}
                onPress={() => router.push("/sets")}
              >
                <Ionicons name="grid" size={18} color={colors.brand} />
                <Text style={styles.quickText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t("quick_sets")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-messages"
                style={styles.quickBtn}
                onPress={() => router.push("/messages")}
              >
                <Ionicons name="mail" size={18} color={colors.brand} />
                <Text style={styles.quickText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t("quick_inbox")}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.quickRow}>
              <TouchableOpacity
                testID="quick-sealed"
                style={styles.quickBtn}
                onPress={() => router.push("/sealed")}
              >
                <Ionicons name="cube" size={18} color={colors.brand} />
                <Text style={styles.quickText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t("home_q_sealed")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-leaderboards"
                style={styles.quickBtn}
                onPress={() => router.push("/leaderboards")}
              >
                <Ionicons name="trophy" size={18} color={colors.brand} />
                <Text style={styles.quickText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t("home_q_ranks")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-achievements"
                style={styles.quickBtn}
                onPress={() => router.push("/achievements")}
              >
                <Ionicons name="medal" size={18} color={colors.brand} />
                <Text style={styles.quickText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t("home_q_badges")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-bulk"
                style={styles.quickBtn}
                onPress={() => router.push("/bulk-scan")}
              >
                <Ionicons name="albums" size={18} color={colors.brand} />
                <Text style={styles.quickText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t("home_q_bulk")}</Text>
              </TouchableOpacity>
            </View>

            {cotd && (
              <TouchableOpacity
                onPress={() => router.push(`/card/${cotd.card_id}`)}
                style={styles.cotdCard}
                testID="cotd-card"
                activeOpacity={0.85}
              >
                <View style={styles.cotdRibbon}>
                  <Ionicons name="star" size={12} color={colors.onBrandPrimary} />
                  <Text style={styles.cotdRibbonText}>{t("home_cotd")}</Text>
                </View>
                {cotd.image ? (
                  <CardImage source={{ uri: cotd.image }} style={styles.cotdImg} />
                ) : (
                  <View style={[styles.cotdImg, { backgroundColor: colors.surfaceTertiary }]} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.cotdName} numberOfLines={1}>{cotd.name}</Text>
                  <Text style={styles.cotdMeta} numberOfLines={1}>
                    {cotd.set_name} · #{cotd.number}
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: 4 }}>
                    <Text style={styles.cotdPrice}>{format(cotd.price || 0)}</Text>
                    {typeof cotd.change_pct === "number" && cotd.change_pct !== 0 && (
                      <Text
                        style={{
                          color: cotd.change_pct >= 0 ? colors.success : colors.error,
                          fontWeight: "700",
                          fontSize: 12,
                        }}
                      >
                        {formatPctSigned(cotd.change_pct)}
                      </Text>
                    )}
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.muted} />
              </TouchableOpacity>
            )}

            {data.movers?.length > 0 ? (
              <View style={{ marginTop: spacing.xl }}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{t("home_top_movers")}</Text>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.moversRow}
                >
                  {data.movers.map((m: any) => (
                    <TouchableOpacity
                      key={m.card_id}
                      testID={`mover-${m.card_id}`}
                      onPress={() => router.push({ pathname: "/card/[id]", params: { id: m.card_id } })}
                      style={styles.moverCard}
                    >
                      <View>
                        {m.image ? (
                          <CardImage source={{ uri: m.image }} style={styles.moverImg} />
                        ) : (
                          <View style={[styles.moverImg, { backgroundColor: colors.surfaceTertiary }]} />
                        )}
                        <OwnedBadge owned={isOwned(m.card_id)} wished={!isOwned(m.card_id) && isWished(m.card_id)} />
                      </View>
                      <Text style={styles.moverName} numberOfLines={1}>
                        {m.name}
                      </Text>
                      <View style={styles.moverPriceRow}>
                        <Text style={styles.moverPrice}>{format(Number(m.price))}</Text>
                        <Text
                          style={{
                            color: m.change_pct >= 0 ? colors.success : colors.error,
                            fontWeight: "700",
                            fontSize: 12,
                          }}
                        >
                          {m.change_pct >= 0 ? "+" : ""}
                          {formatPct(m.change_pct)}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            ) : (
              <View style={{ marginTop: spacing.xl, paddingHorizontal: spacing.xl }}>
                <Text style={styles.hintText}>
                  {t("home_movers_hint")}
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
  hello: {
    color: colors.onSurfaceSecondary,
    fontSize: 13,
    letterSpacing: 0.5,
  },
  heroLabel: {
    color: colors.onSurface,
    fontSize: 22,
    fontWeight: "700",
    marginTop: 2,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceSecondary,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatarImg: { width: 40, height: 40 },
  portfolioCard: {
    marginHorizontal: spacing.xl,
    marginTop: spacing.md,
    padding: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  portfolioLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    fontWeight: "600",
  },
  portfolioValue: {
    color: colors.onSurface,
    fontSize: 42,
    fontWeight: "700",
    marginTop: spacing.sm,
  },
  gainRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  gainPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  gainText: { fontSize: 12, fontWeight: "700" },
  gainCurrency: { color: colors.onSurfaceSecondary, fontSize: 13 },
  metaRow: {
    flexDirection: "row",
    marginTop: spacing.lg,
    gap: spacing.xl,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.lg,
  },
  metaBlock: { flex: 1 },
  metaLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 1.2,
    fontWeight: "600",
    marginBottom: 4,
  },
  metaValue: { color: colors.onSurface, fontSize: 16, fontWeight: "700" },
  hintText: {
    color: colors.muted,
    fontSize: 12,
    marginTop: spacing.md,
    lineHeight: 18,
  },
  sectionHeader: {
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.md,
  },
  quickRow: {
    flexDirection: "row",
    marginTop: spacing.md,
    marginHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  quickBtn: {
    flex: 1,
    height: 68,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 4,
    overflow: "hidden",
  },
  quickText: {
    color: colors.onSurface,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0,
    textAlign: "center",
    maxWidth: "100%",
  },
  sectionTitle: { color: colors.onSurface, fontSize: 18, fontWeight: "700" },
  moversRow: { paddingHorizontal: spacing.xl, gap: spacing.md },
  moverCard: {
    width: 140,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  moverImg: {
    width: "100%",
    height: 150,
    borderRadius: radius.sm,
    resizeMode: "cover",
    marginBottom: spacing.sm,
  },
  moverName: { color: colors.onSurface, fontSize: 13, fontWeight: "600" },
  moverPriceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  moverPrice: { color: colors.onSurfaceSecondary, fontSize: 12 },
  cotdCard: {
    marginHorizontal: spacing.xl,
    marginTop: spacing.lg,
    padding: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.brand,
    overflow: "hidden",
  },
  cotdRibbon: {
    position: "absolute",
    top: 0,
    left: 0,
    backgroundColor: colors.brand,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderBottomRightRadius: radius.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  cotdRibbonText: {
    color: colors.onBrandPrimary,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  cotdImg: { width: 54, height: 76, borderRadius: 4, backgroundColor: colors.surfaceTertiary },
  cotdName: { color: colors.onSurface, fontWeight: "700", fontSize: 15, marginTop: spacing.md },
  cotdMeta: { color: colors.onSurfaceSecondary, fontSize: 11, marginTop: 2 },
  cotdPrice: { color: colors.brand, fontWeight: "800", fontSize: 15 },
  primaryCta: {
    marginTop: spacing.lg,
    backgroundColor: colors.brand,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  primaryCtaText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
});
