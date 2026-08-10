import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Linking,
  Platform,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import * as api from "@/src/api/client";

type ScanResult = {
  recognition: any;
  matches: any[];
  best_match: any | null;
};

export default function Scan() {
  const router = useRouter();
  const cameraRef = useRef<any>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkQueue, setBulkQueue] = useState<ScanResult[]>([]);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission();
    }
  }, [permission, requestPermission]);

  const doScan = async (b64: string) => {
    setScanning(true);
    setError(null);
    setResult(null);
    try {
      const r = await api.scan(b64);
      setResult(r);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // Bulk mode: auto-queue matched result and reset for next scan
      if (bulkMode && r?.best_match) {
        setBulkQueue((prev) => [...prev, r]);
        setTimeout(() => setResult(null), 1200);
      }
    } catch (e: any) {
      if (e?.status === 429) {
        setError(e?.message || "Daily scan limit reached");
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      } else {
        setError(e?.message || "Recognition failed");
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
    } finally {
      setScanning(false);
    }
  };

  const finishBulk = async () => {
    if (bulkQueue.length === 0) {
      setBulkMode(false);
      return;
    }
    setAdding(true);
    let ok = 0;
    for (const r of bulkQueue) {
      try {
        await api.addToCollection({
          card_id: r.best_match.card_id,
          condition: "NM",
          quantity: 1,
        });
        ok += 1;
      } catch {}
    }
    setAdding(false);
    setBulkQueue([]);
    setBulkMode(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.replace("/(tabs)/collection");
  };

  const captureFromCamera = async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        base64: true,
        quality: 0.7,
        skipProcessing: true,
      });
      if (photo?.base64) await doScan(photo.base64);
    } catch (e) {
      setError("Could not capture photo");
    }
  };

  const pickFromLibrary = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      base64: true,
      quality: 0.7,
    });
    if (!res.canceled && res.assets?.[0]?.base64) {
      await doScan(res.assets[0].base64);
    }
  };

  // No permission yet or denied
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
        <Text style={styles.permSub}>
          Grant camera access to scan and identify Pokémon cards.
        </Text>
        {permission.canAskAgain ? (
          <TouchableOpacity
            testID="perm-request-btn"
            style={styles.permBtn}
            onPress={requestPermission}
          >
            <Text style={styles.permBtnText}>Allow camera</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            testID="perm-settings-btn"
            style={styles.permBtn}
            onPress={() => Linking.openSettings()}
          >
            <Text style={styles.permBtnText}>Open settings</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={pickFromLibrary} style={{ marginTop: spacing.lg }}>
          <Text style={{ color: colors.brand, fontWeight: "600" }}>
            Or pick a photo from library
          </Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.container} testID="scan-screen">
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
      <LinearGradient
        colors={["rgba(0,0,0,0.5)", "transparent", "transparent", "rgba(0,0,0,0.85)"]}
        locations={[0, 0.2, 0.55, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      <SafeAreaView style={styles.safeTop} edges={["top"]}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              setBulkMode(!bulkMode);
              setBulkQueue([]);
              setResult(null);
              Haptics.selectionAsync();
            }}
            style={[styles.bulkToggle, bulkMode && styles.bulkToggleOn]}
            testID="bulk-toggle"
          >
            <Ionicons
              name={bulkMode ? "layers" : "layers-outline"}
              size={16}
              color={bulkMode ? colors.onBrandPrimary : colors.onSurface}
            />
            <Text style={[styles.bulkToggleText, bulkMode && { color: colors.onBrandPrimary }]}>
              {bulkMode ? `Bulk (${bulkQueue.length})` : "Bulk"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={pickFromLibrary} style={styles.iconBtn}>
            <Ionicons name="images-outline" size={22} color={colors.onSurface} />
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      {/* Live overlay HUD (AR-style) showing recognition result over reticle */}
      {result?.best_match && !bulkMode && (
        <View pointerEvents="none" style={styles.arOverlay}>
          <View style={styles.arChip}>
            <View style={styles.arDot} />
            <Text style={styles.arChipText} numberOfLines={1}>
              {result.best_match.name} · {result.best_match.price != null ? `€${result.best_match.price.toFixed(2)}` : "—"}
              {" · "}
              {Math.round((result.recognition?.confidence ?? 0) * 100)}%
            </Text>
          </View>
        </View>
      )}

      {bulkMode && result?.best_match && (
        <View pointerEvents="none" style={styles.arOverlay}>
          <View style={[styles.arChip, { backgroundColor: colors.success }]}>
            <Ionicons name="checkmark" size={14} color={colors.onBrandPrimary} />
            <Text style={styles.arChipText}>
              Queued: {result.best_match.name}
            </Text>
          </View>
        </View>
      )}

      {/* Targeting reticle */}
      <View pointerEvents="none" style={styles.reticleWrap}>
        <View style={styles.reticle}>
          <View style={[styles.corner, styles.tl]} />
          <View style={[styles.corner, styles.tr]} />
          <View style={[styles.corner, styles.bl]} />
          <View style={[styles.corner, styles.br]} />
        </View>
        <Text style={styles.reticleHint}>Line the card up inside the frame</Text>
      </View>

      {/* Bottom sheet-like result */}
      <SafeAreaView style={styles.bottom} edges={["bottom"]}>
        {bulkMode && bulkQueue.length > 0 && !scanning && (
          <TouchableOpacity
            onPress={finishBulk}
            style={styles.finishBulkBtn}
            disabled={adding}
            testID="finish-bulk"
          >
            {adding ? (
              <ActivityIndicator color={colors.onBrandPrimary} />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={18} color={colors.onBrandPrimary} />
                <Text style={styles.finishBulkText}>
                  Add {bulkQueue.length} cards to collection
                </Text>
              </>
            )}
          </TouchableOpacity>
        )}
        {scanning ? (
          <View style={styles.resultCard}>
            <ActivityIndicator color={colors.brand} />
            <Text style={styles.resultTitle}>Identifying card…</Text>
          </View>
        ) : result && !bulkMode ? (
          <ResultView result={result} onDismiss={() => setResult(null)} />
        ) : error ? (
          <View style={styles.resultCard}>
            <Text style={[styles.resultTitle, { color: colors.error }]}>{error}</Text>
            {error?.includes("Daily scan limit") ? (
              <TouchableOpacity
                onPress={() => router.push("/premium")}
                style={styles.upgradeBtn}
                testID="scan-upgrade"
              >
                <Ionicons name="diamond" size={16} color={colors.onBrandPrimary} />
                <Text style={styles.upgradeText}>Upgrade to Premium</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={() => setError(null)} style={styles.dismissBtn}>
              <Text style={{ color: colors.onSurface }}>Dismiss</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            testID="capture-button"
            style={styles.captureBtn}
            onPress={captureFromCamera}
            activeOpacity={0.85}
          >
            <View style={styles.captureInner} />
          </TouchableOpacity>
        )}
      </SafeAreaView>
    </View>
  );
}

function ResultView({ result, onDismiss }: { result: ScanResult; onDismiss: () => void }) {
  const router = useRouter();
  const best = result.best_match;
  const conf = result.recognition?.confidence ?? 0;

  if (!best) {
    return (
      <View style={styles.resultCard}>
        <Text style={styles.resultTitle}>Couldn&apos;t match this card</Text>
        <Text style={styles.resultSub}>
          Try again with the whole card in frame and good lighting.
        </Text>
        <TouchableOpacity onPress={onDismiss} style={styles.dismissBtn}>
          <Text style={{ color: colors.onSurface, fontWeight: "600" }}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.resultCard} testID="scan-result">
      <View style={{ flexDirection: "row", gap: spacing.md }}>
        {best.image ? (
          <Image source={{ uri: best.image_low || best.image }} style={styles.resultImg} />
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.resultLabel}>Recognized</Text>
          <Text
            style={[styles.resultName, { fontFamily: typography.displayFamily }]}
            numberOfLines={2}
          >
            {best.name}
          </Text>
          <Text style={styles.resultMeta} numberOfLines={1}>
            {best.set_name}
            {best.number ? ` · #${best.number}` : ""}
          </Text>
          <Text style={styles.resultPrice}>
            {best.price ? `€${best.price.toFixed(2)}` : "No market price yet"}
          </Text>
          <Text style={styles.resultConf}>
            Confidence: {Math.round(conf * 100)}%
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: spacing.md, marginTop: spacing.md }}>
        <TouchableOpacity
          testID="scan-view-detail"
          style={[styles.actionBtn, { flex: 1, borderColor: colors.border, backgroundColor: colors.surfaceTertiary }]}
          onPress={() => router.push({ pathname: "/card/[id]", params: { id: best.card_id } })}
        >
          <Text style={{ color: colors.onSurface, fontWeight: "600" }}>See details</Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="scan-add-collection"
          style={[styles.actionBtn, { flex: 1, backgroundColor: colors.brand }]}
          onPress={async () => {
            try {
              await api.addToCollection({
                card_id: best.card_id,
                condition: "NM",
                quantity: 1,
              });
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              onDismiss();
              router.push("/(tabs)/collection");
            } catch {}
          }}
        >
          <Text style={{ color: colors.onBrandPrimary, fontWeight: "700" }}>Add to collection</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    backgroundColor: colors.surface,
  },
  permTitle: {
    color: colors.onSurface,
    fontSize: 20,
    fontWeight: "700",
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    textAlign: "center",
  },
  permSub: {
    color: colors.onSurfaceSecondary,
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    maxWidth: 280,
    marginBottom: spacing.xl,
  },
  permBtn: {
    backgroundColor: colors.brand,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
  },
  permBtnText: { color: colors.onBrandPrimary, fontWeight: "700" },
  safeTop: { position: "absolute", top: 0, left: 0, right: 0 },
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
  topTitle: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: "600",
    letterSpacing: 0.4,
  },
  bulkToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: "rgba(23,23,23,0.7)",
    borderWidth: 1,
    borderColor: colors.border,
  },
  bulkToggleOn: {
    backgroundColor: colors.brand,
    borderColor: colors.brand,
  },
  bulkToggleText: {
    color: colors.onSurface,
    fontWeight: "700",
    fontSize: 12,
  },
  arOverlay: {
    position: "absolute",
    top: "35%",
    left: 0,
    right: 0,
    alignItems: "center",
    pointerEvents: "none",
  },
  arChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.brand,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
    maxWidth: 320,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 6,
  },
  arDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.onBrandPrimary,
  },
  arChipText: {
    color: colors.onBrandPrimary,
    fontWeight: "700",
    fontSize: 13,
  },
  finishBulkBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.brand,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    marginBottom: spacing.md,
    marginHorizontal: spacing.lg,
  },
  finishBulkText: {
    color: colors.onBrandPrimary,
    fontWeight: "700",
    fontSize: 14,
  },
  upgradeBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  upgradeText: { color: colors.onBrandPrimary, fontWeight: "800", fontSize: 13 },
  reticleWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  reticle: {
    width: 260,
    height: 360,
    borderRadius: 20,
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
  reticleHint: {
    color: "rgba(255,255,255,0.7)",
    marginTop: spacing.lg,
    fontSize: 13,
  },
  bottom: {
    padding: spacing.lg,
  },
  captureBtn: {
    alignSelf: "center",
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg,
  },
  captureInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: colors.brand,
  },
  resultCard: {
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  resultImg: {
    width: 88,
    height: 122,
    borderRadius: radius.sm,
    resizeMode: "cover",
    backgroundColor: colors.surfaceTertiary,
  },
  resultLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "600",
  },
  resultName: {
    color: colors.onSurface,
    fontSize: 20,
    fontWeight: "700",
    marginTop: 4,
  },
  resultMeta: { color: colors.onSurfaceSecondary, fontSize: 13, marginTop: 4 },
  resultPrice: {
    color: colors.brand,
    fontSize: 16,
    fontWeight: "700",
    marginTop: spacing.sm,
  },
  resultConf: { color: colors.muted, fontSize: 11, marginTop: 4 },
  resultTitle: { color: colors.onSurface, fontSize: 16, fontWeight: "700", marginTop: spacing.sm },
  resultSub: { color: colors.onSurfaceSecondary, fontSize: 13, marginTop: 4 },
  actionBtn: {
    height: 46,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "transparent",
  },
  dismissBtn: {
    marginTop: spacing.md,
    paddingVertical: spacing.sm,
    alignItems: "center",
  },
});
