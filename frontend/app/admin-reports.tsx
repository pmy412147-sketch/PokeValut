import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, RefreshControl, Modal, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { useT } from "@/src/i18n";

type Action = "remove" | "ban" | "dismiss";

export default function AdminReports() {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<"open" | "resolved">("open");
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ r: any; action: Action } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (s: "open" | "resolved") => {
    setError(null);
    try {
      setItems((await api.adminReports(s)).reports);
    } catch (e: any) {
      setItems([]);
      setError(e?.message || t("bs_unknown_err"));
    }
  }, [t]);
  useFocusEffect(useCallback(() => { load(tab); }, [load, tab]));

  const resolve = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await api.adminResolve(pending.r.report_id, pending.action);
      setItems((x) => (x || []).filter((i) => i.report_id !== pending.r.report_id));
      setPending(null);
      if (pending.action === "ban") load(tab);
    } catch (e: any) {
      setError(e?.message || t("bs_unknown_err"));
      setPending(null);
    }
    setBusy(false);
  };

  const open = (r: any) => {
    if (!r.target?.exists) return;
    if (r.target_type === "post") router.push({ pathname: "/post/[id]", params: { id: r.target_id } });
    else if (r.target_type === "listing") router.push({ pathname: "/listing/[id]", params: { id: r.target_id } });
    else if (r.target_type === "user") router.push({ pathname: "/user/[id]", params: { id: r.target_id } });
  };

  const actionLabel: Record<Action, string> = {
    remove: t("adm_remove"),
    ban: t("adm_ban"),
    dismiss: t("adm_dismiss"),
  };

  return (
    <View style={styles.container} testID="admin-reports-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <TouchableOpacity testID="admin-back" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </TouchableOpacity>
        <Text style={styles.title}>{t("adm_title")}</Text>
        <View style={styles.iconBtn} />
      </View>
      <View style={styles.tabs}>
        {(["open", "resolved"] as const).map((s) => (
          <TouchableOpacity
            key={s}
            testID={`admin-tab-${s}`}
            style={[styles.tab, tab === s && styles.tabActive]}
            onPress={() => { setItems(null); setTab(s); }}
          >
            <Text style={[styles.tabText, tab === s && styles.tabTextActive]}>
              {s === "open" ? t("adm_open") : t("adm_resolved")}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={styles.help}>{t("adm_help")}</Text>

      {items === null ? (
        <ActivityIndicator color={colors.brand} style={{ marginTop: spacing.xxl }} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + spacing.xl }}
          refreshControl={<RefreshControl refreshing={false} onRefresh={() => load(tab)} tintColor={colors.brand} />}
        >
          {error ? <Text style={styles.err} testID="admin-error">{error}</Text> : null}
          {items.length === 0 && !error ? (
            <View style={styles.emptyBox} testID="admin-empty">
              <Ionicons name="shield-checkmark" size={40} color={colors.success} />
              <Text style={styles.empty}>{tab === "open" ? t("adm_empty_open") : t("adm_empty_resolved")}</Text>
            </View>
          ) : null}
          {items.map((r) => (
            <View key={r.report_id} style={styles.card} testID={`report-${r.report_id}`}>
              <View style={styles.cardTop}>
                <View style={styles.typeBadge}>
                  <Text style={styles.typeText}>{t(`adm_type_${r.target_type}`)}</Text>
                </View>
                {r.report_count > 1 && (
                  <Text style={styles.countText}>{r.report_count}× {t("adm_reported")}</Text>
                )}
                <Text style={styles.date}>{new Date(r.created_at).toLocaleDateString()}</Text>
              </View>
              <Text style={styles.reason} numberOfLines={2}>{r.reasons.join(" · ")}</Text>
              <TouchableOpacity onPress={() => open(r)} disabled={!r.target?.exists} style={styles.preview}>
                {r.target?.exists ? (
                  <Text style={styles.previewText} numberOfLines={4}>
                    {r.target.text || (r.target.price != null ? `€${r.target.price}` : t("adm_no_text"))}
                  </Text>
                ) : (
                  <Text style={styles.gone}>{t("adm_content_gone")}</Text>
                )}
              </TouchableOpacity>
              <Text style={styles.meta} numberOfLines={1}>
                {t("adm_author")}: {r.author?.name || r.author?.handle || "—"}
                {r.author?.banned ? ` (${t("adm_banned")})` : ""}
              </Text>
              {tab === "open" ? (
                <View style={styles.actions}>
                  {r.target_type !== "user" && r.target?.exists && (
                    <TouchableOpacity testID={`admin-remove-${r.report_id}`} style={[styles.act, styles.actWarn]} onPress={() => setPending({ r, action: "remove" })}>
                      <Text style={styles.actText}>{t("adm_remove")}</Text>
                    </TouchableOpacity>
                  )}
                  {r.author && !r.author.banned && (
                    <TouchableOpacity testID={`admin-ban-${r.report_id}`} style={[styles.act, styles.actDanger]} onPress={() => setPending({ r, action: "ban" })}>
                      <Text style={styles.actText}>{t("adm_ban")}</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity testID={`admin-dismiss-${r.report_id}`} style={styles.act} onPress={() => setPending({ r, action: "dismiss" })}>
                    <Text style={styles.actText}>{t("adm_dismiss")}</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <Text style={styles.meta}>{t("adm_result")}: {actionLabel[r.resolution as Action] || r.resolution}</Text>
              )}
            </View>
          ))}
        </ScrollView>
      )}

      <Modal transparent visible={!!pending} animationType="fade" onRequestClose={() => setPending(null)}>
        <Pressable style={styles.backdrop} onPress={() => !busy && setPending(null)}>
          <Pressable style={styles.modalCard} testID="admin-confirm-modal">
            <Text style={styles.modalTitle}>{pending ? actionLabel[pending.action] : ""}?</Text>
            <Text style={styles.modalMsg}>{pending ? t(`adm_confirm_${pending.action}`) : ""}</Text>
            <View style={styles.modalActions}>
              <TouchableOpacity testID="admin-confirm-cancel" style={[styles.modalBtn, { backgroundColor: colors.surfaceTertiary }]} onPress={() => setPending(null)} disabled={busy}>
                <Text style={styles.actText}>{t("cancel")}</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="admin-confirm-ok" style={[styles.modalBtn, { backgroundColor: pending?.action === "dismiss" ? colors.brand : colors.error }]} onPress={resolve} disabled={busy}>
                {busy ? <ActivityIndicator color={colors.onSurface} /> : <Text style={styles.actText}>OK</Text>}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  title: { color: colors.onSurface, fontSize: 17, fontWeight: "700" },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  tabs: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, height: 56, alignItems: "center" },
  tab: { height: 36, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, justifyContent: "center", flexShrink: 0 },
  tabActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  tabText: { color: colors.onSurface, fontWeight: "600", fontSize: 14 },
  tabTextActive: { color: colors.onBrandPrimary },
  help: { color: colors.onSurfaceSecondary, fontSize: 13, lineHeight: 18, paddingHorizontal: spacing.lg },
  err: { color: colors.error, textAlign: "center" },
  emptyBox: { alignItems: "center", gap: spacing.md, marginTop: spacing.xxl },
  empty: { color: colors.onSurfaceSecondary, textAlign: "center", fontSize: 15 },
  card: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, gap: spacing.sm },
  cardTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  typeBadge: { backgroundColor: colors.surfaceTertiary, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  typeText: { color: colors.onSurface, fontSize: 12, fontWeight: "700" },
  countText: { color: colors.error, fontSize: 12, fontWeight: "700" },
  date: { color: colors.onSurfaceSecondary, fontSize: 12, marginLeft: "auto" },
  reason: { color: colors.brand, fontSize: 14, fontWeight: "700" },
  preview: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md },
  previewText: { color: colors.onSurface, fontSize: 14, lineHeight: 20 },
  gone: { color: colors.onSurfaceSecondary, fontStyle: "italic" },
  meta: { color: colors.onSurfaceSecondary, fontSize: 13 },
  actions: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap", marginTop: spacing.xs },
  act: { minHeight: 40, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  actWarn: { backgroundColor: colors.brand },
  actDanger: { backgroundColor: colors.error },
  actText: { color: colors.onSurface, fontWeight: "700", fontSize: 14 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  modalCard: { width: "100%", maxWidth: 360, backgroundColor: colors.surfaceSecondary, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: colors.border },
  modalTitle: { color: colors.onSurface, fontSize: 18, fontWeight: "800" },
  modalMsg: { color: colors.onSurfaceSecondary, fontSize: 14, lineHeight: 20, marginTop: spacing.sm },
  modalActions: { flexDirection: "row", gap: spacing.md, marginTop: spacing.xl },
  modalBtn: { flex: 1, height: 48, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
});
