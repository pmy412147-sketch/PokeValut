import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  ScrollView,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import { useCurrency } from "@/src/context/CurrencyContext";
import * as api from "@/src/api/client";
import { useT } from "@/src/i18n";
import { useSubscription } from "@/src/lib/revenuecat";
import { useScanQuota } from "@/src/components/ScanQuota";

type Result = {
  index: number;
  error?: string;
  best_match?: any;
  recognition?: any;
};

export default function BulkScanScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isSubscribed } = useSubscription();
  const { quota } = useScanQuota();
  const { t } = useT();
  const { format } = useCurrency();
  const [picked, setPicked] = useState<{ uri: string; b64: string }[]>([]);
  const [scanning, setScanning] = useState(false);
  const [reading, setReading] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [addingAll, setAddingAll] = useState(false);

  const pickImages = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(t("bs_perm_title"), t("bs_perm_msg"));
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"] as any,
        allowsMultipleSelection: true,
        selectionLimit: 12,
        quality: 0.7,
        base64: true, // get base64 directly (works on web + native; FS fallback below)
      });
      if (res.canceled) return;

      setReading(true);
      const items = await Promise.all(
        (res.assets || []).map(async (a) => {
          if (a.base64) return { uri: a.uri, b64: a.base64 };
          try {
            const b64 = await FileSystem.readAsStringAsync(a.uri, {
              encoding: FileSystem.EncodingType.Base64,
            });
            return { uri: a.uri, b64 };
          } catch {
            return null;
          }
        }),
      );
      const clean = items.filter(Boolean) as { uri: string; b64: string }[];
      if (clean.length === 0) {
        Alert.alert(t("bs_read_fail_title"), t("bs_read_fail_msg"));
        return;
      }
      setPicked(clean);
      setResults([]);
    } catch (e: any) {
      Alert.alert(t("bs_picker_err_title"), e?.message || t("bs_picker_err_msg"));
    } finally {
      setReading(false);
    }
  };

  const runBulkScan = async () => {
    if (picked.length === 0) return;
    if (!isSubscribed && quota && (quota.remaining ?? 0) < picked.length) {
      router.push("/premium");
      return;
    }
    setScanning(true);
    try {
      const r = await api.scanBulk(picked.map((p) => p.b64));
      setResults(r.results || []);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      Alert.alert(t("bs_scan_fail"), e?.message || t("bs_unknown_err"));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setScanning(false);
    }
  };

  const addAllMatched = async () => {
    const matched = results.filter((r) => r.best_match?.card_id);
    if (matched.length === 0) {
      Alert.alert(t("bs_nothing_title"), t("bs_nothing_msg"));
      return;
    }
    setAddingAll(true);
    let added = 0;
    let failed = 0;
    for (const r of matched) {
      try {
        await api.addToCollection({
          card_id: r.best_match.card_id,
          condition: "NM",
          quantity: 1,
        });
        added += 1;
      } catch {
        failed += 1;
      }
    }
    setAddingAll(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Alert.alert(
      t("bs_import_done"),
      `${added} ${t("bs_added")}${failed ? ` · ${failed} ${t("bs_failed")}` : ""}`,
      [{ text: t("ok"), onPress: () => router.replace("/(tabs)/collection") }],
    );
  };

  const clear = () => {
    setPicked([]);
    setResults([]);
  };

  return (
    <View style={styles.container} testID="bulk-scan-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} testID="bulk-back">
            <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={[styles.title, { fontFamily: typography.displayFamily }]}>
            {t("bs_title")}
          </Text>
          <View style={{ width: 24 }} />
        </View>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={{
          padding: spacing.xl,
          paddingBottom: 60 + insets.bottom,
        }}
      >
        <Text style={styles.hint}>
          {t("bs_hint")}
        </Text>

        {picked.length === 0 ? (
          <TouchableOpacity
            onPress={pickImages}
            style={styles.pickBtn}
            testID="bulk-pick"
            activeOpacity={0.85}
            disabled={reading}
          >
            {reading ? (
              <ActivityIndicator color={colors.onBrandPrimary} />
            ) : (
              <Ionicons name="images-outline" size={26} color={colors.onBrandPrimary} />
            )}
            <Text style={styles.pickBtnText}>{reading ? t("bs_loading") : t("bs_pick")}</Text>
          </TouchableOpacity>
        ) : (
          <>
            <View style={styles.grid}>
              {picked.map((p, i) => {
                const r = results[i];
                return (
                  <View key={i} style={styles.tile}>
                    <Image source={{ uri: p.uri }} style={styles.tileImg} />
                    {r ? (
                      r.best_match ? (
                        <View style={styles.tileFooter}>
                          <Text style={styles.tileName} numberOfLines={1}>
                            {r.best_match.name}
                          </Text>
                          <Text style={styles.tilePrice}>
                            {format(r.best_match.price)}
                          </Text>
                        </View>
                      ) : (
                        <View style={[styles.tileFooter, { backgroundColor: "rgba(239,68,68,0.35)" }]}>
                          <Text style={styles.tileName}>{t("bs_no_match")}</Text>
                        </View>
                      )
                    ) : scanning ? (
                      <View style={styles.tileOverlay}>
                        <ActivityIndicator size="small" color={colors.brand} />
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>

            <View style={styles.actionsRow}>
              <TouchableOpacity
                onPress={clear}
                style={[styles.actionBtn, styles.secondary]}
                disabled={scanning || addingAll}
              >
                <Ionicons name="trash-outline" size={16} color={colors.onSurface} />
                <Text style={styles.secondaryText}>{t("bs_clear")}</Text>
              </TouchableOpacity>

              {results.length === 0 ? (
                <TouchableOpacity
                  onPress={runBulkScan}
                  style={[styles.actionBtn, styles.primary]}
                  disabled={scanning}
                  testID="bulk-scan-run"
                >
                  {scanning ? (
                    <ActivityIndicator color={colors.onBrandPrimary} />
                  ) : (
                    <>
                      <Ionicons name="scan" size={16} color={colors.onBrandPrimary} />
                      <Text style={styles.primaryText}>
                        {t("bs_scan_action")} {picked.length} {t("trades_cards")}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={addAllMatched}
                  style={[styles.actionBtn, styles.primary]}
                  disabled={addingAll}
                  testID="bulk-add-all"
                >
                  {addingAll ? (
                    <ActivityIndicator color={colors.onBrandPrimary} />
                  ) : (
                    <>
                      <Ionicons name="add-circle" size={16} color={colors.onBrandPrimary} />
                      <Text style={styles.primaryText}>
                        {t("bs_add")} {results.filter((r) => r.best_match).length} {t("bs_to_collection")}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  title: { color: colors.onSurface, fontSize: 22, fontWeight: "700" },
  hint: {
    color: colors.onSurfaceSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: spacing.xl,
  },
  pickBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.brand,
    paddingVertical: spacing.lg,
    borderRadius: radius.md,
  },
  pickBtnText: {
    color: colors.onBrandPrimary,
    fontWeight: "700",
    fontSize: 15,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  tile: {
    width: "31%",
    aspectRatio: 0.72,
    borderRadius: radius.md,
    overflow: "hidden",
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    position: "relative",
  },
  tileImg: { width: "100%", height: "100%", resizeMode: "cover" },
  tileFooter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: 4,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  tileName: {
    color: colors.onSurface,
    fontSize: 10,
    fontWeight: "700",
  },
  tilePrice: {
    color: colors.brand,
    fontSize: 10,
    fontWeight: "600",
  },
  tileOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  actionsRow: { flexDirection: "row", gap: spacing.sm },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    minHeight: 46,
  },
  primary: { backgroundColor: colors.brand },
  primaryText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 14 },
  secondary: {
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryText: { color: colors.onSurface, fontWeight: "600", fontSize: 14 },
});
