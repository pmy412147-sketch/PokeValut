import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  ScrollView,
  Linking,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import { useCurrency } from "@/src/context/CurrencyContext";
import * as api from "@/src/api/client";

type GradeResult = {
  estimate: {
    centering?: number;
    corners?: number;
    edges?: number;
    surface?: number;
    overall?: number;
    confidence?: number;
    notes?: string;
  };
  market_price_raw: number | null;
  graded_value_estimate: number | null;
};

export default function GradeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { format } = useCurrency();
  const { card_id } = useLocalSearchParams<{ card_id?: string }>();
  const cameraRef = useRef<any>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [grading, setGrading] = useState(false);
  const [result, setResult] = useState<GradeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [population, setPopulation] = useState<any | null>(null);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission();
    }
  }, [permission, requestPermission]);

  useEffect(() => {
    if (card_id) {
      api.getGradingPopulation(String(card_id))
        .then((r) => setPopulation(r))
        .catch(() => {});
    }
  }, [card_id]);

  const doGrade = async (b64: string) => {
    setGrading(true);
    setError(null);
    setResult(null);
    setPreview(`data:image/jpeg;base64,${b64}`);
    try {
      const r = await api.gradeCard(b64, card_id ? String(card_id) : undefined);
      setResult(r);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      setError(e?.message || "Grading failed");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setGrading(false);
    }
  };

  const capture = async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        base64: true,
        quality: 0.7,
        skipProcessing: true,
      });
      if (photo?.base64) await doGrade(photo.base64);
    } catch {
      setError("Could not capture photo");
    }
  };

  const pick = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      base64: true,
      quality: 0.7,
    });
    if (!res.canceled && res.assets?.[0]?.base64) {
      await doGrade(res.assets[0].base64);
    }
  };

  const reset = () => {
    setResult(null);
    setError(null);
    setPreview(null);
  };

  if (!permission) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.center} edges={["top", "bottom"]}>
        <Ionicons name="camera-outline" size={48} color={colors.brand} />
        <Text style={styles.permTitle}>Camera access needed</Text>
        <Text style={styles.permSub}>Grant access to grade cards from a photo.</Text>
        {permission.canAskAgain ? (
          <TouchableOpacity style={styles.permBtn} onPress={requestPermission} testID="perm-request">
            <Text style={styles.permBtnText}>Allow camera</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.permBtn} onPress={() => Linking.openSettings()}>
            <Text style={styles.permBtnText}>Open settings</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={pick} style={{ marginTop: spacing.lg }}>
          <Text style={{ color: colors.brand, fontWeight: "600" }}>Or pick from gallery</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  // If we have a result, show the result screen
  if (result || grading) {
    return (
      <View style={styles.container} testID="grade-result-screen">
        <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
          <View style={styles.headerBar}>
            <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
              <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Grade estimate</Text>
            <TouchableOpacity onPress={reset} style={styles.iconBtn}>
              <Ionicons name="refresh" size={20} color={colors.onSurface} />
            </TouchableOpacity>
          </View>
        </SafeAreaView>
        <ScrollView
          contentContainerStyle={{
            padding: spacing.xl,
            paddingBottom: 80 + insets.bottom,
            gap: spacing.lg,
          }}
        >
          {preview ? (
            <View style={styles.previewWrap}>
              <Image source={{ uri: preview }} style={styles.preview} />
            </View>
          ) : null}
          {grading ? (
            <View style={styles.loader}>
              <ActivityIndicator color={colors.brand} />
              <Text style={styles.loaderText}>Analyzing centering, corners, edges & surface…</Text>
            </View>
          ) : result ? (
            <>
              <View style={styles.gradeCircle}>
                <Text style={styles.gradeLabel}>PSA</Text>
                <Text style={[styles.gradeNumber, { fontFamily: typography.displayFamily }]}>
                  {result.estimate.overall != null
                    ? Number(result.estimate.overall).toFixed(1)
                    : "—"}
                </Text>
                <Text style={styles.gradeConf}>
                  Confidence {Math.round((result.estimate.confidence || 0) * 100)}%
                </Text>
              </View>

              <View style={styles.metricsCard}>
                <MetricRow label="Centering" value={result.estimate.centering} />
                <MetricRow label="Corners" value={result.estimate.corners} />
                <MetricRow label="Edges" value={result.estimate.edges} />
                <MetricRow label="Surface" value={result.estimate.surface} />
              </View>

              {result.estimate.notes ? (
                <View style={styles.notesCard}>
                  <Text style={styles.notesLabel}>Analyst notes</Text>
                  <Text style={styles.notesText}>{result.estimate.notes}</Text>
                </View>
              ) : null}

              {result.graded_value_estimate ? (
                <View style={styles.valueCard}>
                  <Text style={styles.valueLabel}>Estimated graded value</Text>
                  <Text style={[styles.valueAmt, { fontFamily: typography.displayFamily }]}>
                    {format(result.graded_value_estimate)}
                  </Text>
                  <Text style={styles.valueHint}>
                    Rough estimate using our grade × NM market price × PSA multiplier.
                  </Text>
                </View>
              ) : null}

              {population && (
                <View style={styles.populationCard}>
                  <Text style={styles.populationTitle}>PSA population estimate</Text>
                  <Text style={styles.populationSub}>
                    ~{population.total_graded.toLocaleString()} cards graded
                  </Text>
                  {(["10", "9", "8", "7", "6", "5-"] as const).map((g) => {
                    const count = population.distribution[g] || 0;
                    const pct = (count / Math.max(1, population.total_graded)) * 100;
                    const val = population.values[g] || 0;
                    return (
                      <View key={g} style={styles.popRow}>
                        <View style={styles.popGrade}>
                          <Text style={styles.popGradeText}>PSA {g}</Text>
                        </View>
                        <View style={styles.popBarWrap}>
                          <View
                            style={[
                              styles.popBar,
                              { width: `${Math.min(100, pct * 2)}%` },
                            ]}
                          />
                        </View>
                        <Text style={styles.popCount}>
                          {count.toLocaleString()}
                        </Text>
                        <Text style={styles.popValue}>{format(val)}</Text>
                      </View>
                    );
                  })}
                  <Text style={styles.populationNote}>
                    ℹ️ Heuristic estimate. Real PSA GemRate data requires paid provider.
                  </Text>
                </View>
              )}

              <Text style={styles.disclaimer}>
                ⚠️ This is an AI estimate for reference only. Final grading requires professional
                inspection (PSA, BGS, CGC).
              </Text>
            </>
          ) : null}
        </ScrollView>
      </View>
    );
  }

  // Empty state — camera live view
  return (
    <View style={styles.container} testID="grade-screen">
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
      <LinearGradient
        colors={["rgba(0,0,0,0.5)", "transparent", "transparent", "rgba(0,0,0,0.85)"]}
        locations={[0, 0.2, 0.55, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      <SafeAreaView edges={["top"]}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Grade card</Text>
          <TouchableOpacity onPress={pick} style={styles.iconBtn}>
            <Ionicons name="images-outline" size={22} color={colors.onSurface} />
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      <View pointerEvents="none" style={styles.reticleWrap}>
        <View style={styles.reticle}>
          <View style={[styles.corner, styles.tl]} />
          <View style={[styles.corner, styles.tr]} />
          <View style={[styles.corner, styles.bl]} />
          <View style={[styles.corner, styles.br]} />
        </View>
        <Text style={styles.hint}>
          Fill the frame with the card{"\n"}Bright, even light. No glare.
        </Text>
      </View>

      <SafeAreaView edges={["bottom"]}>
        <View style={{ padding: spacing.lg }}>
          {error ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity onPress={() => setError(null)}>
                <Text style={{ color: colors.onSurface, marginTop: spacing.sm }}>Dismiss</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity testID="grade-capture" style={styles.captureBtn} onPress={capture}>
              <View style={styles.captureInner} />
            </TouchableOpacity>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

function MetricRow({ label, value }: { label: string; value?: number }) {
  const v = typeof value === "number" ? value : 0;
  const pct = Math.min(100, Math.max(0, (v / 10) * 100));
  const clr = v >= 8 ? colors.success : v >= 6 ? colors.brand : colors.error;
  return (
    <View style={{ marginBottom: spacing.md }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={styles.metricLabel}>{label}</Text>
        <Text style={[styles.metricValue, { color: clr }]}>
          {typeof value === "number" ? value.toFixed(1) : "—"}
        </Text>
      </View>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: clr }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    backgroundColor: colors.surface,
  },
  permTitle: { color: colors.onSurface, fontSize: 20, fontWeight: "700", marginTop: spacing.lg },
  permSub: { color: colors.onSurfaceSecondary, fontSize: 14, textAlign: "center", marginTop: spacing.sm, marginBottom: spacing.xl },
  permBtn: { backgroundColor: colors.brand, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.pill },
  permBtnText: { color: colors.onBrandPrimary, fontWeight: "700" },
  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(23,23,23,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { color: colors.onSurface, fontSize: 15, fontWeight: "700", letterSpacing: 0.4 },
  reticleWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  reticle: {
    width: 280,
    height: 380,
  },
  corner: {
    position: "absolute",
    width: 30,
    height: 30,
    borderColor: colors.brand,
  },
  tl: { top: 0, left: 0, borderLeftWidth: 3, borderTopWidth: 3, borderTopLeftRadius: 20 },
  tr: { top: 0, right: 0, borderRightWidth: 3, borderTopWidth: 3, borderTopRightRadius: 20 },
  bl: { bottom: 0, left: 0, borderLeftWidth: 3, borderBottomWidth: 3, borderBottomLeftRadius: 20 },
  br: { bottom: 0, right: 0, borderRightWidth: 3, borderBottomWidth: 3, borderBottomRightRadius: 20 },
  hint: {
    color: "rgba(255,255,255,0.8)",
    marginTop: spacing.lg,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 20,
  },
  captureBtn: {
    alignSelf: "center",
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  captureInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: colors.brand,
  },
  errorCard: {
    backgroundColor: colors.surfaceSecondary,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  errorText: { color: colors.error, fontSize: 14, fontWeight: "600" },
  previewWrap: { alignItems: "center" },
  preview: { width: 220, height: 300, borderRadius: radius.md, resizeMode: "contain" },
  loader: { alignItems: "center", padding: spacing.xl, gap: spacing.md },
  loaderText: { color: colors.onSurfaceSecondary, textAlign: "center", fontSize: 13 },
  gradeCircle: {
    alignSelf: "center",
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: colors.brandTertiary,
    borderWidth: 3,
    borderColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  gradeLabel: {
    color: colors.brand,
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 2,
  },
  gradeNumber: {
    color: colors.onSurface,
    fontSize: 64,
    fontWeight: "700",
    lineHeight: 70,
  },
  gradeConf: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  metricsCard: {
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  metricLabel: { color: colors.onSurface, fontSize: 14, fontWeight: "600" },
  metricValue: { fontSize: 14, fontWeight: "700" },
  barTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.surfaceTertiary,
    marginTop: 6,
    overflow: "hidden",
  },
  barFill: { height: "100%" },
  notesCard: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  notesLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "600",
    marginBottom: spacing.sm,
  },
  notesText: { color: colors.onSurface, fontSize: 13, lineHeight: 20 },
  valueCard: {
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.brand,
    backgroundColor: "rgba(69,34,2,0.4)",
    alignItems: "center",
    gap: 4,
  },
  valueLabel: {
    color: colors.brand,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "700",
  },
  valueAmt: { color: colors.onSurface, fontSize: 32, fontWeight: "700" },
  valueHint: { color: colors.muted, fontSize: 11, textAlign: "center" },
  populationCard: {
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    gap: spacing.sm,
  },
  populationTitle: {
    color: colors.onSurface,
    fontWeight: "700",
    fontSize: 14,
  },
  populationSub: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    marginBottom: spacing.sm,
  },
  popRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  popGrade: {
    width: 46,
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderRadius: 4,
    backgroundColor: colors.brand,
    alignItems: "center",
  },
  popGradeText: {
    color: colors.onBrandPrimary,
    fontWeight: "800",
    fontSize: 10,
  },
  popBarWrap: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.surfaceTertiary,
    overflow: "hidden",
  },
  popBar: {
    height: "100%",
    backgroundColor: colors.brand,
  },
  popCount: {
    width: 60,
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    textAlign: "right",
    fontWeight: "600",
  },
  popValue: {
    width: 60,
    color: colors.brand,
    fontSize: 11,
    textAlign: "right",
    fontWeight: "800",
  },
  populationNote: {
    color: colors.muted,
    fontSize: 10,
    marginTop: spacing.sm,
    fontStyle: "italic",
  },
  disclaimer: {
    color: colors.muted,
    fontSize: 11,
    textAlign: "center",
    lineHeight: 16,
  },
});
