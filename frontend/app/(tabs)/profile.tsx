import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Platform,
  Share,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import * as Notifications from "expo-notifications";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as Print from "expo-print";
import * as Clipboard from "expo-clipboard";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import { useAuth } from "@/src/context/AuthContext";
import { useCurrency } from "@/src/context/CurrencyContext";
import { useT } from "@/src/i18n";
import { Lang } from "@/src/i18n/translations";
import * as api from "@/src/api/client";

export default function Profile() {
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const { currency, setCurrency } = useCurrency();
  const { t, lang, setLang } = useT();
  const router = useRouter();
  const [wishlistCount, setWishlistCount] = useState(0);
  const [alertsCount, setAlertsCount] = useState(0);
  const [pushEnabled, setPushEnabled] = useState<boolean | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingText, setExportingText] = useState(false);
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

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await api.exportCollection();
      if (Platform.OS === "web") {
        await Share.share({ message: res.csv, title: res.filename });
      } else {
        const uri = FileSystem.cacheDirectory + res.filename;
        await FileSystem.writeAsStringAsync(uri, res.csv);
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri, { mimeType: "text/csv", dialogTitle: "Export collection" });
        } else {
          Alert.alert("Exported", `Saved to ${uri}`);
        }
      }
    } catch (e: any) {
      Alert.alert("Export failed", e?.message || "Unknown error");
    } finally {
      setExporting(false);
    }
  };

  const exportPdf = async () => {
    setExportingPdf(true);
    try {
      const res = await api.exportCollection();
      // Build a simple, well-designed HTML table for expo-print
      const rows = res.csv.split("\n");
      const headerCells = rows[0]?.split(",") || [];
      const bodyRows = rows.slice(1).filter((l) => l.trim());
      const totalValue = bodyRows.reduce((acc, r) => {
        const parts = r.split(",");
        return acc + (parseFloat(parts[parts.length - 1]) || 0);
      }, 0);
      const html = `
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      * { box-sizing: border-box; }
      body { font-family: -apple-system, Segoe UI, Roboto, sans-serif; padding: 32px; color: #111; }
      h1 { margin: 0 0 4px; font-size: 24px; }
      .sub { color: #666; font-size: 12px; margin-bottom: 24px; }
      table { width: 100%; border-collapse: collapse; font-size: 11px; }
      th { background: #F59E0B; color: #1C1917; padding: 8px 6px; text-align: left; }
      td { padding: 6px; border-bottom: 1px solid #eee; }
      tr:nth-child(even) td { background: #FAFAF9; }
      .footer { margin-top: 24px; padding-top: 12px; border-top: 2px solid #F59E0B; font-weight: 700; font-size: 14px; }
      .brand { color: #F59E0B; }
    </style>
  </head>
  <body>
    <h1>PokéVault <span class="brand">·</span> Collection Report</h1>
    <div class="sub">${bodyRows.length} cards · Exported ${new Date().toLocaleDateString()}</div>
    <table>
      <thead>
        <tr>${headerCells.map((h) => `<th>${h}</th>`).join("")}</tr>
      </thead>
      <tbody>
        ${bodyRows
          .map(
            (r) => `<tr>${r
              .split(",")
              .map((c) => `<td>${c}</td>`)
              .join("")}</tr>`,
          )
          .join("")}
      </tbody>
    </table>
    <div class="footer">Total portfolio value: <span class="brand">${totalValue.toFixed(2)}</span></div>
  </body>
</html>`;
      const { uri } = await Print.printToFileAsync({ html });
      if (Platform.OS === "web") {
        // On web, printToFileAsync may not work — fallback to Print.printAsync
        try {
          await Print.printAsync({ html });
        } catch {}
      } else if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: "Export collection (PDF)",
        });
      } else {
        Alert.alert("Exported", `PDF saved to ${uri}`);
      }
    } catch (e: any) {
      Alert.alert("PDF export failed", e?.message || "Unknown error");
    } finally {
      setExportingPdf(false);
    }
  };

  const copyTextList = async () => {
    setExportingText(true);
    try {
      const res = await api.exportCollectionText();
      await Clipboard.setStringAsync(res.text);
      Alert.alert(
        "Copied to clipboard 📋",
        `${res.count} cards.\n\nOpen your email / WhatsApp and paste (Ctrl+V or long-press → Paste).`,
        [
          { text: "OK" },
          Platform.OS !== "web"
            ? {
                text: "Share…",
                onPress: async () => {
                  try {
                    const uri = FileSystem.cacheDirectory + res.filename;
                    await FileSystem.writeAsStringAsync(uri, res.text);
                    if (await Sharing.isAvailableAsync()) {
                      await Sharing.shareAsync(uri, {
                        mimeType: "text/plain",
                        dialogTitle: "Share collection list",
                      });
                    }
                  } catch {}
                },
              }
            : { text: "Share", onPress: () => Share.share({ message: res.text }) },
        ],
      );
    } catch (e: any) {
      Alert.alert("Copy failed", e?.message || "Unknown error");
    } finally {
      setExportingText(false);
    }
  };

  const exportWishlistList = async () => {
    setExportingWishlist(true);
    try {
      const res = await api.exportWishlist("text");
      if (!res.count) {
        Alert.alert("Wishlist empty", "Add some cards to your wishlist first.");
        return;
      }
      const text = res.text || "";
      await Clipboard.setStringAsync(text);
      Alert.alert(
        "Wishlist copied 📋",
        `${res.count} cards.\n\nList is on your clipboard — paste it into an email / chat.`,
        [
          { text: "OK" },
          Platform.OS !== "web"
            ? {
                text: "Share…",
                onPress: async () => {
                  try {
                    const uri = FileSystem.cacheDirectory + res.filename;
                    await FileSystem.writeAsStringAsync(uri, text);
                    if (await Sharing.isAvailableAsync()) {
                      await Sharing.shareAsync(uri, {
                        mimeType: "text/plain",
                        dialogTitle: "Share wishlist",
                      });
                    }
                  } catch {}
                },
              }
            : { text: "Share", onPress: () => Share.share({ message: text }) },
        ],
      );
    } catch (e: any) {
      Alert.alert("Export failed", e?.message || "Unknown error");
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
            icon="download-outline"
            title={t("row_export")}
            subtitle={exporting ? "Preparing…" : "Share your card list"}
            onPress={exportCsv}
            testID="row-export"
          />
          <Row
            icon="document-text-outline"
            title={t("row_export_pdf")}
            subtitle={exportingPdf ? "Preparing…" : "Beautiful printable report"}
            onPress={exportPdf}
            testID="row-export-pdf"
          />
          <Row
            icon="clipboard-outline"
            title="Copy list to clipboard"
            subtitle={exportingText ? "Preparing…" : "Plain-text — paste to email or WhatsApp"}
            onPress={copyTextList}
            testID="row-copy-text"
          />
          <Row
            icon="heart-outline"
            title="Share wishlist"
            subtitle={exportingWishlist ? "Preparing…" : "Send what you're looking for"}
            onPress={exportWishlistList}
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
