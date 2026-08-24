import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Share,
  Platform,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";

import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { BACKEND_URL } from "@/src/api/client";
import { useT } from "@/src/i18n";

export default function ShareScreen() {
  const router = useRouter();
  const { t } = useT();
  const [state, setState] = useState<{ loading: boolean; enabled: boolean; share_id?: string }>({
    loading: true,
    enabled: false,
  });

  const load = useCallback(async () => {
    try {
      const r = await api.getShare();
      setState({ loading: false, enabled: r.enabled, share_id: r.share_id });
    } catch {
      setState({ loading: false, enabled: false });
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const toggle = async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const r = await api.setShare(!state.enabled);
      setState({ loading: false, enabled: r.enabled, share_id: r.share_id });
    } catch {
      setState((s) => ({ ...s, loading: false }));
    }
  };

  const shareUrl = state.share_id ? `${BACKEND_URL}/api/public/collection/${state.share_id}` : "";

  return (
    <View style={styles.container} testID="share-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} testID="back-btn">
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>{t("share_title")}</Text>
          <View style={{ width: 40 }} />
        </View>
      </SafeAreaView>

      <View style={styles.content}>
        {state.loading ? (
          <ActivityIndicator color={colors.brand} />
        ) : state.enabled && state.share_id ? (
          <>
            <View style={styles.qrCard} testID="qr-card">
              <View style={styles.qrBox}>
                <QRCode value={shareUrl} size={220} backgroundColor="#fff" color="#000" />
              </View>
              <Text style={styles.qrLabel}>{t("share_qr_label")}</Text>
              <Text style={styles.linkText} numberOfLines={1}>
                {shareUrl.replace(/^https?:\/\//, "")}
              </Text>
            </View>
            <TouchableOpacity
              testID="copy-link-btn"
              style={styles.actionBtn}
              onPress={() => Share.share({ message: shareUrl })}
            >
              <Ionicons name="share-outline" size={16} color={colors.onSurface} />
              <Text style={styles.actionText}>{t("share_link_btn")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="disable-share-btn"
              style={[styles.actionBtn, { backgroundColor: "rgba(239,68,68,0.15)", borderColor: "rgba(239,68,68,0.3)" }]}
              onPress={toggle}
            >
              <Ionicons name="close-circle-outline" size={16} color={colors.error} />
              <Text style={[styles.actionText, { color: colors.error }]}>{t("share_stop")}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <View style={styles.hero}>
              <Ionicons name="qr-code-outline" size={72} color={colors.brand} />
              <Text style={styles.heroTitle}>{t("share_hero_title")}</Text>
              <Text style={styles.heroSub}>
                {t("share_hero_sub")}
              </Text>
            </View>
            <TouchableOpacity
              testID="enable-share-btn"
              style={styles.enableBtn}
              onPress={toggle}
            >
              <Ionicons name="qr-code" size={18} color={colors.onBrandPrimary} />
              <Text style={styles.enableText}>{t("share_generate")}</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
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
    paddingVertical: spacing.md,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceSecondary,
  },
  title: { color: colors.onSurface, fontSize: 18, fontWeight: "700" },
  content: {
    flex: 1,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.lg,
  },
  qrCard: {
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    width: "100%",
  },
  qrBox: {
    padding: spacing.md,
    backgroundColor: "#fff",
    borderRadius: radius.md,
  },
  qrLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    textAlign: "center",
    maxWidth: 260,
  },
  linkText: {
    color: colors.brand,
    fontSize: 12,
    fontFamily: Platform.select({ ios: "Courier", android: "monospace" }),
  },
  actionBtn: {
    flexDirection: "row",
    gap: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  actionText: { color: colors.onSurface, fontWeight: "600", fontSize: 14 },
  hero: {
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.xxl,
  },
  heroTitle: {
    color: colors.onSurface,
    fontSize: 20,
    fontWeight: "700",
    marginTop: spacing.md,
  },
  heroSub: {
    color: colors.onSurfaceSecondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    maxWidth: 300,
  },
  enableBtn: {
    marginTop: spacing.xl,
    backgroundColor: colors.brand,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  enableText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
});
