import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Platform,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import * as Notifications from "expo-notifications";
import * as Sharing from "expo-sharing";
import * as Print from "expo-print";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import { useAuth } from "@/src/context/AuthContext";
import { useCurrency } from "@/src/context/CurrencyContext";
import { useT } from "@/src/i18n";
import { Lang } from "@/src/i18n/translations";
import * as api from "@/src/api/client";

// ---- PDF export helpers (price-free card lists) ---------------------------
function escapeHtml(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

type ListItem = {
  name: string;
  set_name: string;
  number: string;
  variant: string;
  condition?: string;
  rarity?: string;
  quantity?: number;
};

function buildListHtml(opts: {
  title: string;
  subtitle: string;
  items: ListItem[];
  showCondition: boolean;
}): string {
  const { title, subtitle, items, showCondition } = opts;
  const bySet: Record<string, ListItem[]> = {};
  items.forEach((it) => {
    const s = it.set_name || "Other";
    (bySet[s] = bySet[s] || []).push(it);
  });
  const sections = Object.keys(bySet)
    .sort()
    .map((setName) => {
      const rows = bySet[setName]
        .map(
          (it) => `
        <tr>
          <td class="num">${escapeHtml(it.number ? "#" + it.number : "")}</td>
          <td class="name">${escapeHtml(it.name)}</td>
          <td>${escapeHtml(it.variant && it.variant !== "Normal" ? it.variant : "")}</td>
          ${showCondition ? `<td>${escapeHtml(it.condition || "")}</td>` : ""}
          <td class="qty">${it.quantity && it.quantity > 1 ? it.quantity + "\u00d7" : ""}</td>
        </tr>`,
        )
        .join("");
      return `
      <h2>${escapeHtml(setName)} <span class="count">(${bySet[setName].length})</span></h2>
      <table>
        <thead><tr>
          <th class="num">#</th><th>Card</th><th>Variant</th>
          ${showCondition ? "<th>Cond.</th>" : ""}<th class="qty">Qty</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
    })
    .join("");
  return `<html>
  <head>
    <meta charset="utf-8" />
    <style>
      * { box-sizing: border-box; }
      body { font-family: -apple-system, Segoe UI, Roboto, sans-serif; padding: 32px; color: #111; }
      h1 { margin: 0 0 4px; font-size: 24px; }
      h1 .brand { color: #F59E0B; }
      .sub { color: #666; font-size: 12px; margin-bottom: 24px; }
      h2 { font-size: 14px; margin: 22px 0 6px; color: #1C1917; }
      h2 .count { color: #999; font-weight: 400; font-size: 12px; }
      table { width: 100%; border-collapse: collapse; font-size: 11px; }
      th { background: #F59E0B; color: #1C1917; padding: 7px 6px; text-align: left; }
      th.num, td.num { width: 46px; }
      th.qty, td.qty { width: 44px; text-align: right; }
      td { padding: 6px; border-bottom: 1px solid #eee; }
      td.name { font-weight: 600; }
      tr:nth-child(even) td { background: #FAFAF9; }
      .footer { margin-top: 28px; padding-top: 12px; border-top: 2px solid #F59E0B; font-size: 11px; color: #666; }
    </style>
  </head>
  <body>
    <h1>Poke<span class="brand">Vault</span> \u00b7 ${escapeHtml(title)}</h1>
    <div class="sub">${escapeHtml(subtitle)} \u00b7 ${new Date().toLocaleDateString()}</div>
    ${sections}
    <div class="footer">Generated with PokeVault \u2014 prices intentionally omitted.</div>
  </body>
</html>`;
}

async function printOrShare(html: string, name: string): Promise<void> {
  if (Platform.OS === "web") {
    // IMPORTANT: Print.printAsync on web can end up printing the whole app page
    // (the Profile screen) instead of our generated HTML. Render the card list
    // into a dedicated hidden iframe and print ONLY that iframe.
    await printHtmlViaIframe(html);
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: "application/pdf",
      dialogTitle: `Export ${name} (PDF)`,
    });
  } else {
    Alert.alert("Exported", `PDF saved to ${uri}`);
  }
}

function printHtmlViaIframe(html: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const doc: any = (globalThis as any).document;
      const win: any = (globalThis as any).window;
      if (!doc || !win) {
        resolve();
        return;
      }
      const iframe = doc.createElement("iframe");
      iframe.setAttribute("aria-hidden", "true");
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      doc.body.appendChild(iframe);

      const cleanup = () => {
        try {
          doc.body.removeChild(iframe);
        } catch {}
        resolve();
      };

      const idoc = iframe.contentWindow?.document || iframe.contentDocument;
      idoc.open();
      idoc.write(html);
      idoc.close();

      // give the iframe a moment to lay out images/fonts, then print only it
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {}
        setTimeout(cleanup, 1500);
      }, 400);
    } catch {
      resolve();
    }
  });
}

export default function Profile() {
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const { currency, setCurrency } = useCurrency();
  const { t, lang, setLang } = useT();
  const router = useRouter();
  const [wishlistCount, setWishlistCount] = useState(0);
  const [alertsCount, setAlertsCount] = useState(0);
  const [pushEnabled, setPushEnabled] = useState<boolean | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingWishlist, setExportingWishlist] = useState(false);

  const load = useCallback(async () => {
    try {
      const w = await api.getWishlist();
      setWishlistCount(w.items?.length ?? 0);
    } catch {}
    try {
      const a = await api.getAlerts();
      setAlertsCount(a.alerts?.length ?? 0);
    } catch {}
    if (Platform.OS !== "web") {
      const perm = await Notifications.getPermissionsAsync();
      setPushEnabled(perm.granted);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const enablePush = async () => {
    if (Platform.OS === "web") return;
    const perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) {
      setPushEnabled(false);
      return;
    }
    setPushEnabled(true);
    try {
      const tok = await Notifications.getDevicePushTokenAsync();
      if (user) {
        await api.registerPush({
          user_id: user.user_id,
          platform: Platform.OS,
          device_token: tok.data,
        });
      }
    } catch (e) {
      console.warn("push register failed", e);
    }
  };

  const exportCollectionPdf = async () => {
    setExportingPdf(true);
    try {
      const res = await api.exportCollectionList();
      if (!res.count) {
        Alert.alert("Collection empty", "Add some cards to your collection first.");
        return;
      }
      const html = buildListHtml({
        title: "Collection",
        subtitle: `${res.total_qty} card${res.total_qty === 1 ? "" : "s"}`,
        items: res.items,
        showCondition: true,
      });
      await printOrShare(html, "collection");
    } catch (e: any) {
      Alert.alert("PDF export failed", e?.message || "Unknown error");
    } finally {
      setExportingPdf(false);
    }
  };

  const exportWishlistPdf = async () => {
    setExportingWishlist(true);
    try {
      const res = await api.exportWishlistList();
      if (!res.count) {
        Alert.alert("Wishlist empty", "Add some cards to your wishlist first.");
        return;
      }
      const html = buildListHtml({
        title: "Wishlist",
        subtitle: `${res.count} card${res.count === 1 ? "" : "s"} I'm looking for`,
        items: res.items,
        showCondition: false,
      });
      await printOrShare(html, "wishlist");
    } catch (e: any) {
      Alert.alert("PDF export failed", e?.message || "Unknown error");
    } finally {
      setExportingWishlist(false);
    }
  };

  return (
    <View style={styles.container} testID="profile-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <Text style={styles.title}>{t("profile_title")}</Text>
      </SafeAreaView>
      <ScrollView contentContainerStyle={{ padding: spacing.xl, paddingBottom: 140 + insets.bottom }}>
        <View style={styles.userCard}>
          {user?.picture ? (
            <Image source={{ uri: user.picture }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, { alignItems: "center", justifyContent: "center" }]}>
              <Ionicons name="person" size={26} color={colors.onSurface} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text
              style={[styles.userName, { fontFamily: typography.displayFamily }]}
              numberOfLines={1}
            >
              {user?.name || "Trainer"}
            </Text>
            <Text style={styles.userEmail} numberOfLines={1}>
              {user?.email}
            </Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t("row_language")}</Text>
          <View style={styles.ccyRow}>
            {(["en", "sk", "cs"] as Lang[]).map((l) => {
              const active = lang === l;
              return (
                <TouchableOpacity
                  key={l}
                  testID={`lang-${l}`}
                  onPress={() => setLang(l)}
                  style={[styles.ccyBtn, active && styles.ccyBtnActive]}
                >
                  <Text style={[styles.ccyText, active && styles.ccyTextActive]}>
                    {t(`lang_${l}`)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t("section_currency")}</Text>
          <View style={styles.ccyRow}>
            {(["EUR", "USD", "GBP"] as const).map((c) => {
              const active = currency === c;
              return (
                <TouchableOpacity
                  key={c}
                  testID={`currency-${c}`}
                  onPress={() => setCurrency(c)}
                  style={[styles.ccyBtn, active && styles.ccyBtnActive]}
                >
                  <Text style={[styles.ccyText, active && styles.ccyTextActive]}>{c}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t("section_preferences")}</Text>
          <Row
            icon="notifications-outline"
            title={t("row_alerts")}
            subtitle={
              pushEnabled === null
                ? "Loading…"
                : pushEnabled
                ? `${alertsCount} active`
                : "Push notifications disabled"
            }
            onPress={() => router.push("/alerts")}
            trailing={
              pushEnabled === false ? (
                <TouchableOpacity onPress={enablePush} style={styles.enableBtn}>
                  <Text style={styles.enableBtnText}>Enable</Text>
                </TouchableOpacity>
              ) : (
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              )
            }
          />
          <Row
            icon="heart-outline"
            title={t("row_wishlist")}
            subtitle={`${wishlistCount} card${wishlistCount === 1 ? "" : "s"}`}
            onPress={() => router.push("/wishlist")}
          />
          <Row
            icon="chatbubbles-outline"
            title={t("row_feed")}
            subtitle="Posts from trainers you follow"
            onPress={() => router.push("/feed")}
            testID="row-feed"
          />
          <Row
            icon="chatbubble-ellipses-outline"
            title={t("row_messages")}
            subtitle="Chat with buyers & sellers"
            onPress={() => router.push("/messages")}
            testID="row-messages"
          />
          <Row
            icon="storefront-outline"
            title={t("row_my_listings")}
            subtitle="Cards you've listed for sale"
            onPress={() => router.push("/my-listings")}
            testID="row-my-listings"
          />
          <Row
            icon="pencil-outline"
            title={t("row_edit_profile")}
            subtitle="Handle, bio, featured cards"
            onPress={() => router.push("/edit-profile")}
            testID="row-edit-profile"
          />
          <Row
            icon="grid-outline"
            title={t("row_sets")}
            subtitle="See progress per set"
            onPress={() => router.push("/sets")}
            testID="row-sets"
          />
          <Row
            icon="swap-horizontal-outline"
            title={t("row_trades")}
            subtitle="Log & track your card trades"
            onPress={() => router.push("/trades")}
            testID="row-trades"
          />
          <Row
            icon="ribbon-outline"
            title={t("row_grade")}
            subtitle="Estimate PSA / BGS grade from a photo"
            onPress={() => router.push("/grade")}
            testID="row-grade"
          />
          <Row
            icon="qr-code-outline"
            title={t("row_share")}
            subtitle="Public QR code + link"
            onPress={() => router.push("/share")}
            testID="row-share"
          />
          <Row
            icon="pricetags-outline"
            title={t("row_deals")}
            subtitle="Cards trading below trend"
            onPress={() => router.push("/deals")}
            testID="row-deals"
          />
          <Row
            icon="diamond-outline"
            title="Premium"
            subtitle="Unlimited scans, exports & more"
            onPress={() => router.push("/premium")}
            testID="row-premium"
          />
          <Row
            icon="trophy-outline"
            title={t("row_achievements")}
            subtitle="Badges & progress"
            onPress={() => router.push("/achievements")}
            testID="row-achievements"
          />
          <Row
            icon="podium-outline"
            title="Leaderboards"
            subtitle="Top collectors this week"
            onPress={() => router.push("/leaderboards")}
            testID="row-leaderboards"
          />
          <Row
            icon="cube-outline"
            title="Sealed products"
            subtitle="Booster boxes, ETBs & bundles"
            onPress={() => router.push("/sealed")}
            testID="row-sealed"
          />
          <Row
            icon="albums-outline"
            title={t("row_bulk_scan")}
            subtitle="Scan up to 12 cards at once"
            onPress={() => router.push("/bulk-scan")}
            testID="row-bulk-scan"
          />
          <Row
            icon="document-text-outline"
            title={t("row_export_pdf")}
            subtitle={exportingPdf ? "Preparing…" : "PDF card list — no prices"}
            onPress={exportCollectionPdf}
            testID="row-export-pdf"
          />
          <Row
            icon="heart-outline"
            title="Export wishlist (PDF)"
            subtitle={exportingWishlist ? "Preparing…" : "PDF list of cards you want"}
            onPress={exportWishlistPdf}
            testID="row-wishlist-export"
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t("section_account")}</Text>
          <Row
            icon="log-out-outline"
            title={t("logout")}
            danger
            onPress={signOut}
            trailing={null}
            testID="logout-button"
          />
        </View>
        <Text style={styles.foot}>PokeVault · v1.0.0</Text>
      </ScrollView>
    </View>
  );
}

function Row({
  icon,
  title,
  subtitle,
  onPress,
  trailing,
  danger,
  testID,
}: {
  icon: any;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  trailing?: React.ReactNode;
  danger?: boolean;
  testID?: string;
}) {
  return (
    <TouchableOpacity
      testID={testID}
      style={rowStyles.row}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View
        style={[
          rowStyles.iconBubble,
          danger && { backgroundColor: "rgba(239,68,68,0.15)" },
        ]}
      >
        <Ionicons name={icon} size={18} color={danger ? colors.error : colors.brand} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[rowStyles.title, danger && { color: colors.error }]}>{title}</Text>
        {subtitle ? <Text style={rowStyles.sub}>{subtitle}</Text> : null}
      </View>
      {trailing !== undefined ? trailing : <Ionicons name="chevron-forward" size={18} color={colors.muted} />}
    </TouchableOpacity>
  );
}

const rowStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    minHeight: 62,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  iconBubble: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: colors.onSurface, fontSize: 15, fontWeight: "600" },
  sub: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  title: {
    color: colors.onSurface,
    fontSize: 26,
    fontWeight: "700",
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
  },
  userCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    marginBottom: spacing.xl,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.surfaceTertiary,
  },
  userName: { color: colors.onSurface, fontSize: 20, fontWeight: "700" },
  userEmail: { color: colors.onSurfaceSecondary, fontSize: 13, marginTop: 2 },
  section: { marginBottom: spacing.xl },
  sectionLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "600",
    marginBottom: spacing.md,
  },
  enableBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  enableBtnText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 12 },
  ccyRow: {
    flexDirection: "row",
    gap: spacing.sm,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 4,
  },
  ccyBtn: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.sm,
    alignItems: "center",
  },
  ccyBtnActive: { backgroundColor: colors.brand },
  ccyText: { color: colors.onSurfaceSecondary, fontSize: 14, fontWeight: "700" },
  ccyTextActive: { color: colors.onBrandPrimary },
  foot: {
    color: colors.muted,
    fontSize: 11,
    textAlign: "center",
    marginTop: spacing.xl,
  },
});
