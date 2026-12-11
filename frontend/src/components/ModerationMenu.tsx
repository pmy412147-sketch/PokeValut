import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Modal, Pressable, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, radius } from "@/src/theme";
import * as api from "@/src/api/client";
import { useT } from "@/src/i18n";

type TargetType = "post" | "comment" | "user" | "listing" | "message";

const REASONS = ["mod_reason_spam", "mod_reason_abuse", "mod_reason_scam", "mod_reason_inappropriate", "mod_reason_other"];

/** "⋯" button that lets users report content and block its author (Apple 1.2). */
export default function ModerationMenu({
  targetType,
  targetId,
  userId,
  onBlocked,
  testID,
  size = 22,
}: {
  targetType: TargetType;
  targetId: string;
  userId?: string;
  onBlocked?: () => void;
  testID?: string;
  size?: number;
}) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"menu" | "reasons" | "confirmBlock" | "done">("menu");
  const [busy, setBusy] = useState(false);
  const [doneText, setDoneText] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const close = () => {
    setOpen(false);
    setStep("menu");
    setErr(null);
  };

  const report = async (reasonKey: string) => {
    setBusy(true);
    setErr(null);
    try {
      await api.reportContent(targetType, targetId, t(reasonKey));
      setDoneText(t("mod_reported"));
      setStep("done");
    } catch (e: any) {
      setErr(e?.message || t("bs_unknown_err"));
    }
    setBusy(false);
  };

  const block = async () => {
    if (!userId) return;
    setBusy(true);
    setErr(null);
    try {
      await api.blockUser(userId);
      setDoneText(t("mod_blocked"));
      setStep("done");
    } catch (e: any) {
      setErr(e?.message || t("bs_unknown_err"));
    }
    setBusy(false);
  };

  return (
    <>
      <TouchableOpacity
        testID={testID || `moderation-${targetType}-${targetId}`}
        onPress={() => setOpen(true)}
        style={styles.trigger}
        hitSlop={8}
      >
        <Ionicons name="ellipsis-horizontal" size={size} color={colors.onSurface} />
      </TouchableOpacity>
      <Modal transparent visible={open} animationType="slide" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]} testID="moderation-sheet">
            <View style={styles.handle} />
            {step === "menu" && (
              <>
                <Row icon="flag-outline" label={t(`mod_report_${targetType}`)} onPress={() => setStep("reasons")} testID="moderation-report" />
                {userId ? (
                  <Row icon="ban-outline" danger label={t("mod_block_user")} onPress={() => setStep("confirmBlock")} testID="moderation-block" />
                ) : null}
                <Row icon="close" label={t("cancel")} onPress={close} testID="moderation-cancel" />
              </>
            )}
            {step === "reasons" && (
              <>
                <Text style={styles.title}>{t("mod_why")}</Text>
                {REASONS.map((r) => (
                  <Row key={r} icon="chevron-forward" label={t(r)} onPress={() => report(r)} testID={`moderation-${r}`} disabled={busy} />
                ))}
                <Row icon="close" label={t("cancel")} onPress={close} testID="moderation-reasons-cancel" />
              </>
            )}
            {step === "confirmBlock" && (
              <>
                <Text style={styles.title}>{t("mod_block_title")}</Text>
                <Text style={styles.msg}>{t("mod_block_msg")}</Text>
                <TouchableOpacity testID="moderation-block-confirm" style={styles.danger} onPress={block} disabled={busy}>
                  {busy ? <ActivityIndicator color={colors.onSurface} /> : <Text style={styles.dangerText}>{t("mod_block_user")}</Text>}
                </TouchableOpacity>
                <Row icon="close" label={t("cancel")} onPress={close} testID="moderation-block-cancel" />
              </>
            )}
            {step === "done" && (
              <>
                <View style={styles.doneRow}>
                  <Ionicons name="checkmark-circle" size={22} color={colors.success} />
                  <Text style={styles.doneText} testID="moderation-done">{doneText}</Text>
                </View>
                <TouchableOpacity
                  testID="moderation-done-ok"
                  style={styles.okBtn}
                  onPress={() => {
                    const wasBlock = doneText === t("mod_blocked");
                    close();
                    if (wasBlock) onBlocked?.();
                  }}
                >
                  <Text style={styles.okText}>OK</Text>
                </TouchableOpacity>
              </>
            )}
            {err ? <Text style={styles.err}>{err}</Text> : null}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function Row({ icon, label, onPress, danger, testID, disabled }: any) {
  return (
    <TouchableOpacity style={styles.row} onPress={onPress} testID={testID} disabled={disabled}>
      <Ionicons name={icon} size={20} color={danger ? colors.error : colors.onSurface} />
      <Text style={[styles.rowText, danger && { color: colors.error }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  trigger: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surfaceSecondary,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.surfaceTertiary, marginBottom: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 52 },
  rowText: { color: colors.onSurface, fontSize: 16, fontWeight: "600", flex: 1 },
  title: { color: colors.onSurface, fontSize: 18, fontWeight: "800", marginBottom: spacing.sm },
  msg: { color: colors.onSurfaceSecondary, fontSize: 14, lineHeight: 20, marginBottom: spacing.lg },
  danger: { height: 50, borderRadius: radius.md, backgroundColor: colors.error, alignItems: "center", justifyContent: "center" },
  dangerText: { color: colors.onSurface, fontWeight: "800", fontSize: 15 },
  doneRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 52 },
  doneText: { color: colors.onSurface, fontSize: 15, fontWeight: "600", flex: 1 },
  okBtn: { height: 50, borderRadius: radius.md, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center", marginTop: spacing.md },
  okText: { color: colors.onBrandPrimary, fontWeight: "800", fontSize: 15 },
  err: { color: colors.error, textAlign: "center", marginTop: spacing.sm },
});
