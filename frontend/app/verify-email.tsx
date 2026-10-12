import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { colors, spacing, radius } from "@/src/theme";
import { useAuth } from "@/src/context/AuthContext";
import { useT } from "@/src/i18n";
import * as api from "@/src/api/client";

export default function VerifyEmail() {
  const { verifyEmail } = useAuth();
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ email?: string }>();
  const email = (params?.email || "").trim();

  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const onVerify = async () => {
    setError(null);
    if (code.trim().length !== 6) {
      setError(t("ve_code_required"));
      return;
    }
    setBusy(true);
    try {
      await verifyEmail(email, code.trim());
      router.replace("/(tabs)/home");
    } catch (e: any) {
      setError(e?.message || t("login_failed"));
    } finally {
      setBusy(false);
    }
  };

  const onResend = async () => {
    setError(null);
    setNotice(null);
    setResending(true);
    try {
      await api.resendVerification(email);
      setNotice(t("ve_resent"));
    } catch {
      setNotice(t("ve_resent"));
    } finally {
      setResending(false);
    }
  };

  return (
    <View style={styles.container} testID="verify-email-screen">
      <LinearGradient
        colors={["#3B2405", "#140D02", "#0C0C0C"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.6, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <KeyboardAwareScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + spacing.xl,
            paddingBottom: insets.bottom + spacing.xl,
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <View style={styles.brandRow}>
          <Image
            source={require("@/assets/images/pocket-wordmark.png")}
            style={styles.wordmark}
            contentFit="contain"
            transition={150}
          />
        </View>

        <View style={styles.bottomBlock}>
          <View style={styles.copyBlock}>
            <Text style={styles.headline}>{t("ve_title")}</Text>
            <Text style={styles.sub}>
              {t("ve_sub").replace("{email}", email || "your email")}
            </Text>
          </View>

          <View style={styles.form}>
            {notice ? (
              <Text style={styles.notice} testID="verify-notice">
                {notice}
              </Text>
            ) : null}

            <View style={styles.inputWrap}>
              <Ionicons name="keypad-outline" size={18} color={colors.muted} />
              <TextInput
                testID="verify-code-input"
                style={styles.input}
                placeholder={t("ve_code")}
                placeholderTextColor={colors.muted}
                keyboardType="number-pad"
                maxLength={6}
                value={code}
                onChangeText={(v) => setCode(v.replace(/[^0-9]/g, ""))}
                onSubmitEditing={onVerify}
                returnKeyType="go"
                autoFocus
              />
            </View>

            {error ? (
              <Text style={styles.error} testID="verify-error">
                {error}
              </Text>
            ) : null}

            <TouchableOpacity
              testID="verify-submit-button"
              style={styles.submit}
              onPress={onVerify}
              disabled={busy}
              activeOpacity={0.9}
            >
              {busy ? (
                <ActivityIndicator color={colors.onBrandPrimary} />
              ) : (
                <Text style={styles.submitText}>{t("ve_verify")}</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              testID="verify-resend"
              onPress={onResend}
              disabled={resending}
              style={styles.resend}
            >
              {resending ? (
                <ActivityIndicator color={colors.brand} />
              ) : (
                <Text style={styles.resendText}>{t("ve_resend")}</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              testID="verify-back"
              onPress={() => router.replace("/login")}
              style={styles.back}
            >
              <Text style={styles.backText}>{t("ve_back")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  flex: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  wordmark: {
    width: 132,
    height: 50,
  },
  bottomBlock: {
    flexGrow: 1,
    justifyContent: "flex-end",
    marginTop: spacing.lg,
  },
  copyBlock: { marginBottom: spacing.md },
  headline: {
    color: colors.onSurface,
    fontSize: 24,
    lineHeight: 29,
    marginBottom: spacing.xs,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  sub: {
    color: colors.onSurfaceSecondary,
    fontSize: 13,
    lineHeight: 18,
    maxWidth: 340,
  },
  form: { gap: spacing.md },
  notice: {
    color: colors.success,
    fontSize: 13,
    lineHeight: 18,
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: "rgba(23,23,23,0.9)",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    height: 54,
  },
  input: {
    flex: 1,
    color: colors.onSurface,
    fontSize: 20,
    letterSpacing: 6,
    height: "100%",
  },
  error: {
    color: colors.error,
    fontSize: 13,
    marginTop: -spacing.xs,
  },
  submit: {
    backgroundColor: colors.brand,
    borderRadius: radius.md,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.xs,
  },
  submitText: {
    color: colors.onBrandPrimary,
    fontSize: 16,
    fontWeight: "700",
  },
  resend: { alignItems: "center", paddingVertical: spacing.sm },
  resendText: {
    color: colors.brand,
    fontSize: 14,
    fontWeight: "600",
  },
  back: { alignItems: "center", paddingTop: spacing.xs },
  backText: {
    color: colors.onSurfaceSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
});
