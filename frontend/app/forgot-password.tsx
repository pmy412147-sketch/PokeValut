import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import { useT } from "@/src/i18n";
import * as api from "@/src/api/client";
import Logo from "@/src/components/Logo";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export default function ForgotPassword() {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const sendCode = async () => {
    setError(null);
    setNotice(null);
    const em = email.trim();
    if (!EMAIL_RE.test(em)) {
      setError(t("login_email_invalid"));
      return;
    }
    setBusy(true);
    try {
      await api.forgotPassword(em);
      setNotice(t("fp_sent"));
      setStep("code");
    } catch {
      // still move forward — response is intentionally generic
      setNotice(t("fp_sent"));
      setStep("code");
    } finally {
      setBusy(false);
    }
  };

  const doReset = async () => {
    setError(null);
    if (code.trim().length !== 6) {
      setError(t("fp_code_required"));
      return;
    }
    if (password.length < 8) {
      setError(t("login_password_short"));
      return;
    }
    setBusy(true);
    try {
      await api.resetPassword(email.trim(), code.trim(), password);
      router.replace({ pathname: "/login", params: { reset: "1" } });
    } catch (e: any) {
      setError(e?.message || t("login_failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container} testID="forgot-screen">
      <KeyboardAvoidingView
        style={styles.scroll}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: insets.top + spacing.xl,
              paddingBottom: insets.bottom + spacing.lg,
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
        <TouchableOpacity
          testID="forgot-back-button"
          style={styles.backBtn}
          onPress={() => router.replace("/login")}
          hitSlop={8}
        >
          <Ionicons name="arrow-back" size={22} color={colors.onSurface} />
        </TouchableOpacity>

        <View style={styles.logoRow}>
          <Logo size={44} />
        </View>

        <Text style={[styles.title, { fontFamily: typography.displayFamily }]}>
          {t("fp_title")}
        </Text>
        <Text style={styles.sub}>
          {step === "email" ? t("fp_sub_email") : t("fp_sub_code")}
        </Text>

        {notice ? (
          <Text style={styles.notice} testID="forgot-notice">
            {notice}
          </Text>
        ) : null}

        <View style={styles.form}>
          {step === "email" ? (
            <>
              <View style={styles.inputWrap}>
                <Ionicons name="mail-outline" size={18} color={colors.muted} />
                <TextInput
                  testID="forgot-email-input"
                  style={styles.input}
                  placeholder={t("fp_email")}
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  autoComplete="email"
                  value={email}
                  onChangeText={setEmail}
                  onSubmitEditing={sendCode}
                  returnKeyType="send"
                />
              </View>

              {error ? (
                <Text style={styles.error} testID="forgot-error">
                  {error}
                </Text>
              ) : null}

              <TouchableOpacity
                testID="forgot-send-button"
                style={styles.submit}
                onPress={sendCode}
                disabled={busy}
                activeOpacity={0.9}
              >
                {busy ? (
                  <ActivityIndicator color={colors.onBrandPrimary} />
                ) : (
                  <Text style={styles.submitText}>{t("fp_send_code")}</Text>
                )}
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={styles.inputWrap}>
                <Ionicons
                  name="keypad-outline"
                  size={18}
                  color={colors.muted}
                />
                <TextInput
                  testID="forgot-code-input"
                  style={[styles.input, styles.codeInput]}
                  placeholder={t("fp_code")}
                  placeholderTextColor={colors.muted}
                  keyboardType="number-pad"
                  maxLength={6}
                  value={code}
                  onChangeText={(v) => setCode(v.replace(/[^0-9]/g, ""))}
                />
              </View>

              <View style={styles.inputWrap}>
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color={colors.muted}
                />
                <TextInput
                  testID="forgot-new-password-input"
                  style={styles.input}
                  placeholder={t("fp_new_password")}
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry={!showPw}
                  value={password}
                  onChangeText={setPassword}
                  onSubmitEditing={doReset}
                  returnKeyType="go"
                />
                <TouchableOpacity
                  onPress={() => setShowPw((s) => !s)}
                  hitSlop={8}
                >
                  <Ionicons
                    name={showPw ? "eye-off-outline" : "eye-outline"}
                    size={18}
                    color={colors.muted}
                  />
                </TouchableOpacity>
              </View>

              {error ? (
                <Text style={styles.error} testID="forgot-error">
                  {error}
                </Text>
              ) : null}

              <TouchableOpacity
                testID="forgot-reset-button"
                style={styles.submit}
                onPress={doReset}
                disabled={busy}
                activeOpacity={0.9}
              >
                {busy ? (
                  <ActivityIndicator color={colors.onBrandPrimary} />
                ) : (
                  <Text style={styles.submitText}>{t("fp_reset")}</Text>
                )}
              </TouchableOpacity>
            </>
          )}

          <TouchableOpacity
            testID="forgot-back-link"
            style={styles.toggle}
            onPress={() => router.replace("/login")}
          >
            <Text style={styles.toggleText}>{t("fp_back")}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  scroll: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    justifyContent: "center",
  },
  backBtn: { alignSelf: "flex-start", marginBottom: spacing.xl },
  logoRow: { marginBottom: spacing.lg },
  title: {
    color: colors.onSurface,
    fontSize: 26,
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  sub: {
    color: colors.onSurfaceSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: spacing.lg,
    maxWidth: 340,
  },
  notice: {
    color: colors.success,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: spacing.md,
  },
  form: { gap: spacing.md },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    height: 54,
  },
  input: { flex: 1, color: colors.onSurface, fontSize: 16, height: "100%" },
  codeInput: { letterSpacing: 6, fontWeight: "700" },
  error: { color: colors.error, fontSize: 13, marginTop: -spacing.xs },
  submit: {
    backgroundColor: colors.brand,
    borderRadius: radius.md,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.xs,
  },
  submitText: { color: colors.onBrandPrimary, fontSize: 16, fontWeight: "700" },
  toggle: { alignItems: "center", paddingVertical: spacing.sm },
  toggleText: {
    color: colors.onSurfaceSecondary,
    fontSize: 14,
    fontWeight: "600",
  },
});
