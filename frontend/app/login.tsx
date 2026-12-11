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
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { colors, spacing, radius } from "@/src/theme";
import { useAuth } from "@/src/context/AuthContext";
import { useT } from "@/src/i18n";
import GoogleSignInButton from "@/src/components/GoogleSignInButton";
import AppleSignInButton from "@/src/components/AppleSignInButton";
import { Linking } from "react-native";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export default function Login() {
  const { user, loginWithPassword, registerWithPassword } = useAuth();
  const { t } = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{ reset?: string }>();
  const insets = useSafeAreaInsets();

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (user) router.replace("/(tabs)/home");
  }, [user, router]);

  const onSubmit = async () => {
    setError(null);
    const em = email.trim();
    if (!EMAIL_RE.test(em)) {
      setError(t("login_email_invalid"));
      return;
    }
    if (password.length < 8) {
      setError(t("login_password_short"));
      return;
    }
    setBusy(true);
    try {
      if (mode === "signin") {
        await loginWithPassword(em, password);
      } else {
        await registerWithPassword(em, password, name.trim() || undefined);
        router.push({ pathname: "/verify-email", params: { email: em } });
      }
    } catch (e: any) {
      if (e?.status === 403 || e?.message === "email_not_verified") {
        router.push({ pathname: "/verify-email", params: { email: em } });
        return;
      }
      setError(e?.message || t("login_failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container} testID="login-screen">
      {/* Decorative background — pure gradient, no network image, always renders */}
      <LinearGradient
        colors={["#3B2405", "#140D02", "#0C0C0C"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.6, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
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
        >
          {/* Brand — Pocket wordmark, normal flow so it never depends on
              absolute positioning */}
          <View style={styles.brandRow} testID="login-brand">
            <Image
              source={require("@/assets/images/pocket-wordmark.png")}
              style={styles.wordmark}
              contentFit="contain"
              transition={150}
            />
          </View>

          {/* Flexible spacer pushes the form toward the bottom, but if space
              collapses on any device the content simply stacks under the brand
              and stays fully visible. */}
          <View style={styles.bottomBlock}>
            <View style={styles.copyBlock}>
              <Text style={styles.headline}>
                {t("login_headline")
                  .split(" ")
                  .map((word, i, arr) => (
                    <Text
                      key={`${word}-${i}`}
                      style={i === 1 ? styles.headlineAccent : undefined}
                    >
                      {word}
                      {i < arr.length - 1 ? " " : ""}
                    </Text>
                  ))}
              </Text>
              <Text style={styles.sub}>{t("login_sub")}</Text>
            </View>

            <View style={styles.form}>
              {params?.reset ? (
                <Text style={styles.notice} testID="login-reset-notice">
                  {t("fp_done")}
                </Text>
              ) : null}

              <View style={styles.inputWrap}>
                <Ionicons name="mail-outline" size={18} color={colors.muted} />
                <TextInput
                  testID="login-email-input"
                  style={styles.input}
                  placeholder={t("login_email")}
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  autoComplete="email"
                  value={email}
                  onChangeText={setEmail}
                />
              </View>

              {mode === "signup" ? (
                <View style={styles.inputWrap}>
                  <Ionicons name="person-outline" size={18} color={colors.muted} />
                  <TextInput
                    testID="login-name-input"
                    style={styles.input}
                    placeholder={t("login_name")}
                    placeholderTextColor={colors.muted}
                    value={name}
                    onChangeText={setName}
                  />
                </View>
              ) : null}

              <View style={styles.inputWrap}>
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color={colors.muted}
                />
                <TextInput
                  testID="login-password-input"
                  style={styles.input}
                  placeholder={t("login_password")}
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry={!showPw}
                  value={password}
                  onChangeText={setPassword}
                  onSubmitEditing={onSubmit}
                  returnKeyType="go"
                />
                <TouchableOpacity
                  testID="login-toggle-visibility"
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
                <Text style={styles.error} testID="login-error">
                  {error}
                </Text>
              ) : null}

              <TouchableOpacity
                testID="login-submit-button"
                style={styles.submit}
                onPress={onSubmit}
                disabled={busy}
                activeOpacity={0.9}
              >
                {busy ? (
                  <ActivityIndicator color={colors.onBrandPrimary} />
                ) : (
                  <Text style={styles.submitText}>
                    {mode === "signin" ? t("login_signin") : t("login_signup")}
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                testID="login-toggle-mode"
                onPress={() => {
                  setMode((m) => (m === "signin" ? "signup" : "signin"));
                  setError(null);
                }}
                style={styles.toggle}
              >
                <Text style={styles.toggleText}>
                  {mode === "signin"
                    ? t("login_no_account")
                    : t("login_have_account")}
                </Text>
              </TouchableOpacity>

              {mode === "signin" ? (
                <TouchableOpacity
                  testID="login-forgot-link"
                  onPress={() => router.push("/forgot-password")}
                  style={styles.forgot}
                >
                  <Text style={styles.forgotText}>{t("login_forgot")}</Text>
                </TouchableOpacity>
              ) : null}

              <View style={styles.dividerRow}>
                <View style={styles.divider} />
                <Text style={styles.dividerText}>{t("login_or")}</Text>
                <View style={styles.divider} />
              </View>

              <AppleSignInButton />
              <GoogleSignInButton />

              <Text style={styles.terms}>
                {t("login_terms")}{" "}
                <Text
                  testID="login-terms-link"
                  style={{ textDecorationLine: "underline" }}
                  onPress={() => Linking.openURL(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/terms`)}
                >
                  {t("pr_terms")}
                </Text>{" "}
                ·{" "}
                <Text
                  testID="login-privacy-link"
                  style={{ textDecorationLine: "underline" }}
                  onPress={() => Linking.openURL(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/privacy`)}
                >
                  {t("pr_privacy")}
                </Text>
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
    gap: spacing.sm,
  },
  wordmark: {
    width: 132,
    height: 50,
  },
  brandLabel: {
    color: colors.onSurface,
    fontSize: 14,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    fontWeight: "600",
  },
  // Takes the remaining vertical space and anchors the form near the bottom.
  // If the space is zero on some device, content still flows and stays visible.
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
  headlineAccent: {
    color: colors.brand,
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
    fontSize: 16,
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
  toggle: { alignItems: "center", paddingVertical: spacing.xs },
  toggleText: {
    color: colors.onSurfaceSecondary,
    fontSize: 14,
    fontWeight: "600",
  },
  forgot: { alignItems: "center", paddingTop: spacing.xs },
  forgotText: {
    color: colors.brand,
    fontSize: 13,
    fontWeight: "600",
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginVertical: spacing.xs,
  },
  divider: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerText: { color: colors.muted, fontSize: 12 },
  terms: {
    color: colors.muted,
    fontSize: 12,
    marginTop: spacing.md,
    textAlign: "center",
  },
});
