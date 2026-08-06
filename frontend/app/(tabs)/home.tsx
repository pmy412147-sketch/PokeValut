import { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Image,
  Dimensions,
} from "react-native";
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

const { width: SCREEN_W } = Dimensions.get("window");

export default function Home() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { format } = useCurrency();
  const { t } = useT();
  const router = useRouter();
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tf, setTf] = useState<Timeframe>("1M");
  const [series, setSeries] = useState<{ value: number }[]>([]);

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
    }, [load, loadSeries]),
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
                <Image source={{ uri: user.picture }} style={styles.avatarImg} />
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
                    {data.gain_pct.toFixed(2)}%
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
                  Portfolio chart appears after 2+ days of price data. Prices are refreshed every day (or now, whenever you open a card).
                </Text>
              )}
              <View style={styles.metaRow}>
                <View style={styles.metaBlock}>
                  <Text style={styles.metaLabel}>Cards</Text>
                  <Text style={styles.metaValue}>{data.count}</Text>
                </View>
                <View style={styles.metaBlock}>
                  <Text style={styles.metaLabel}>Cost basis</Text>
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
                <Text style={styles.quickText}>{t("quick_feed")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-cards"
                style={styles.quickBtn}
                onPress={() => router.push("/(tabs)/search")}
              >
                <Ionicons name="albums" size={18} color={colors.brand} />
                <Text style={styles.quickText}>{t("quick_cards")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-deals"
                style={styles.quickBtn}
                onPress={() => router.push("/deals")}
              >
                <Ionicons name="pricetags" size={18} color={colors.brand} />
                <Text style={styles.quickText}>{t("quick_deals")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-grade"
                style={styles.quickBtn}
                onPress={() => router.push("/grade")}
              >
                <Ionicons name="ribbon" size={18} color={colors.brand} />
                <Text style={styles.quickText}>{t("quick_grade")}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.quickRow}>
              <TouchableOpacity
                testID="quick-trades"
                style={styles.quickBtn}
                onPress={() => router.push("/trades")}
              >
                <Ionicons name="swap-horizontal" size={18} color={colors.brand} />
                <Text style={styles.quickText}>{t("quick_trades")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-share"
                style={styles.quickBtn}
                onPress={() => router.push("/share")}
              >
                <Ionicons name="qr-code" size={18} color={colors.brand} />
                <Text style={styles.quickText}>{t("quick_share")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-sets"
                style={styles.quickBtn}
                onPress={() => router.push("/sets")}
              >
                <Ionicons name="grid" size={18} color={colors.brand} />
                <Text style={styles.quickText}>{t("quick_sets")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="quick-messages"
                style={styles.quickBtn}
                onPress={() => router.push("/messages")}
              >
                <Ionicons name="mail" size={18} color={colors.brand} />
                <Text style={styles.quickText}>{t("quick_inbox")}</Text>
              </TouchableOpacity>
            </View>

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
                      {m.image ? (
                        <Image source={{ uri: m.image }} style={styles.moverImg} />
                      ) : (
                        <View style={[styles.moverImg, { backgroundColor: colors.surfaceTertiary }]} />
                      )}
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
                          {m.change_pct.toFixed(1)}%
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            ) : (
              <View style={{ marginTop: spacing.xl, paddingHorizontal: spacing.xl }}>
                <Text style={styles.hintText}>
                  Movers appear here after at least 2 days of price data.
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
  },
  quickText: {
    color: colors.onSurface,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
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
