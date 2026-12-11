import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Linking,
} from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { useT } from "@/src/i18n";
import { QuotaChip, UpgradeSheet, useScanQuota, shouldNudge } from "@/src/components/ScanQuota";
import { useSubscription } from "@/src/lib/revenuecat";

export default function BoxScan() {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { quota, refresh } = useScanQuota();
  const { isSubscribed } = useSubscription();
  const [photo, setPhoto] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [camBlocked, setCamBlocked] = useState(false);
  const [sheet, setSheet] = useState(false);

  const run = async (asset: ImagePicker.ImagePickerAsset | undefined) => {
    if (!asset?.base64) return;
    if (!isSubscribed && quota && (quota.remaining ?? 1) <= 0) {
      setError("__limit__");
      setSheet(true);
      return;
    }
    setPhoto(asset.uri);
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const r = await api.scanBox(asset.base64);
      setResult(r);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const q = await refresh();
      if (q && !isSubscribed && (await shouldNudge(q.remaining))) setSheet(true);
    } catch (e: any) {
      if (e?.status === 429) {
        setSheet(true);
        setError("__limit__");
      } else setError("__fail__");
    } finally {
      setLoading(false);
    }
  };

  const takePhoto = async () => {
    let perm = await ImagePicker.getCameraPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setCamBlocked(!perm.canAskAgain);
      if (perm.canAskAgain) return;
      return;
    }
    setCamBlocked(false);
    const res = await ImagePicker.launchCameraAsync({ base64: true, quality: 0.7 });
    if (!res.canceled) run(res.assets?.[0]);
  };

  const pickPhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"] as any,
      base64: true,
      quality: 0.7,
    });
    if (!res.canceled) run(res.assets?.[0]);
  };

  const set = result?.set;
  const detected = (result?.sealed || []).find((s: any) => s.is_detected_type) || result?.sealed?.[0];

  return (
    <View style={styles.container} testID="box-scan-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <TouchableOpacity testID="box-scan-back" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t("box_title")}</Text>
        <View style={styles.iconBtn} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}>
        <QuotaChip quota={quota} />
        <Text style={styles.hint}>{t("box_hint")}</Text>

        <View style={styles.photoBox}>
          {photo ? (
            <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <Ionicons name="cube-outline" size={56} color={colors.onSurfaceSecondary} />
          )}
          {loading && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator color={colors.brand} size="large" />
              <Text style={styles.loadingText}>{t("box_analyzing")}</Text>
            </View>
          )}
        </View>

        <View style={styles.actions}>
          <TouchableOpacity testID="box-scan-camera" style={styles.primaryBtn} onPress={takePhoto} disabled={loading}>
            <Ionicons name="camera" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.primaryText}>{t("box_take_photo")}</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="box-scan-gallery" style={styles.secondaryBtn} onPress={pickPhoto} disabled={loading}>
            <Ionicons name="images-outline" size={18} color={colors.onSurface} />
            <Text style={styles.secondaryText}>{t("pick_from_gallery")}</Text>
          </TouchableOpacity>
        </View>

        {camBlocked && (
          <TouchableOpacity testID="box-scan-open-settings" style={styles.notice} onPress={() => Linking.openSettings()}>
            <Ionicons name="settings-outline" size={16} color={colors.brand} />
            <Text style={styles.noticeText}>{t("box_camera_blocked")}</Text>
          </TouchableOpacity>
        )}

        {error && (
          <Text style={styles.errorText} testID="box-scan-error">
            {error === "__limit__" ? t("scan_daily_limit") : t("box_failed")}
          </Text>
        )}

        {result && !set && (
          <Text style={styles.errorText} testID="box-scan-no-set">{t("box_no_set")}</Text>
        )}

        {set && (
          <View testID="box-scan-result">
            <View style={styles.setCard}>
              {set.logo ? <Image source={{ uri: set.logo }} style={styles.setLogo} contentFit="contain" /> : null}
              <View style={{ flex: 1 }}>
                <Text style={styles.setName} testID="box-scan-set-name">{set.name}</Text>
                <Text style={styles.setMeta}>
                  {result.recognition?.product_type || "—"} · {set.card_count ?? "?"} {t("trades_cards")}
                </Text>
              </View>
            </View>

            {detected && (
              <View style={styles.valueCard} testID="box-scan-sealed-value">
                <Text style={styles.valueLabel}>{t("box_value")}</Text>
                <Text style={styles.valueName} numberOfLines={1}>{detected.name}</Text>
                <View style={styles.valueRow}>
                  <Text style={styles.valuePrice}>€{detected.market.toFixed(2)}</Text>
                  <Text style={[styles.valueGain, { color: detected.gain_pct >= 0 ? colors.success : colors.error }]}>
                    {detected.gain_pct >= 0 ? "+" : ""}{detected.gain_pct}% {t("box_vs_msrp")}
                  </Text>
                </View>
              </View>
            )}

            <Text style={styles.sectionTitle}>{t("box_top_hits")}</Text>
            {result.top_cards.map((c: any, i: number) => (
              <TouchableOpacity
                key={c.card_id}
                testID={`box-hit-${c.card_id}`}
                style={styles.hitRow}
                onPress={() => router.push({ pathname: "/card/[id]", params: { id: c.card_id } })}
              >
                <Text style={styles.rank}>{i + 1}</Text>
                <Image source={{ uri: c.image_low || c.image }} style={styles.hitImg} contentFit="contain" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.hitName} numberOfLines={1}>{c.name}</Text>
                  <Text style={styles.hitMeta} numberOfLines={1}>#{c.number} · {c.rarity || "—"}</Text>
                </View>
                <Text style={styles.hitPrice}>€{c.price.toFixed(2)}</Text>
              </TouchableOpacity>
            ))}
            {result.top_cards.length > 0 && (
              <TouchableOpacity
                testID="box-scan-view-set"
                style={styles.secondaryBtn}
                onPress={() => router.push({ pathname: "/set/[id]", params: { id: set.set_id } })}
              >
                <Text style={styles.secondaryText}>{t("box_view_set")}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>
      <UpgradeSheet visible={sheet} remaining={quota?.remaining ?? 0} onClose={() => setSheet(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: colors.surface,
  },
  headerTitle: { color: colors.onSurface, fontSize: 17, fontWeight: "700" },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  content: { paddingHorizontal: spacing.xl, gap: spacing.lg },
  hint: { color: colors.onSurfaceSecondary, fontSize: 14, textAlign: "center", lineHeight: 20 },
  photoBox: {
    height: 220,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  loadingOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  loadingText: { color: colors.onSurface, fontWeight: "600" },
  actions: { flexDirection: "row", gap: spacing.md },
  primaryBtn: {
    flex: 1,
    height: 50,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  primaryText: { color: colors.onBrandPrimary, fontWeight: "800", fontSize: 15 },
  secondaryBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  secondaryText: { color: colors.onSurface, fontWeight: "700", fontSize: 15 },
  notice: { flexDirection: "row", gap: spacing.sm, alignItems: "center", justifyContent: "center", minHeight: 44 },
  noticeText: { color: colors.brand, fontWeight: "600" },
  errorText: { color: colors.error, textAlign: "center", fontWeight: "600" },
  setCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  setLogo: { width: 72, height: 40 },
  setName: { color: colors.onSurface, fontSize: 18, fontWeight: "800" },
  setMeta: { color: colors.onSurfaceSecondary, fontSize: 13, marginTop: 2 },
  valueCard: {
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.brand,
    backgroundColor: colors.surfaceSecondary,
  },
  valueLabel: { color: colors.brand, fontSize: 12, fontWeight: "800", textTransform: "uppercase" },
  valueName: { color: colors.onSurface, fontSize: 15, fontWeight: "600", marginTop: 4 },
  valueRow: { flexDirection: "row", alignItems: "baseline", gap: spacing.md, marginTop: 4 },
  valuePrice: { color: colors.onSurface, fontSize: 24, fontWeight: "800" },
  valueGain: { fontSize: 13, fontWeight: "700" },
  sectionTitle: { color: colors.onSurface, fontSize: 18, fontWeight: "700", marginTop: spacing.xl, marginBottom: spacing.sm },
  hitRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    minHeight: 72,
  },
  rank: { color: colors.onSurfaceSecondary, width: 20, fontWeight: "800", textAlign: "center" },
  hitImg: { width: 44, height: 62, borderRadius: 4 },
  hitName: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  hitMeta: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  hitPrice: { color: colors.brand, fontSize: 16, fontWeight: "800" },
});
