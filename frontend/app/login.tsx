import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Image,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import { useAuth } from "@/src/context/AuthContext";
import { useT } from "@/src/i18n";
import GoogleSignInButton from "@/src/components/GoogleSignInButton";
import Logo from "@/src/components/Logo";

const HERO_IMG =
  "https://images.pexels.com/photos/37743087/pexels-photo-37743087.png?auto=compress&cs=tinysrgb&dpr=2&h=1200&w=800";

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

  const compact = mode === "signup";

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
      }
    } catch (e: any) {
      setError(e?.message || t("login_failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container} testID="login-screen">
      <Image source={{ uri: HERO_IMG }} style={styles.hero} resizeMode="cover" />
      <LinearGradient
        colors={["rgba(12,12,12,0.15)", "rgba(12,12,12,0.9)", "#0C0C0C"]}
        style={StyleSheet.absoluteFill}
      />

      {/* Brand pinned to the top */}
      <View style={[styles.brandRow, { top: insets.top + spacing.md }]}>
        <Logo size={26} />
        <Text style={styles.brandLabel}>PokeVault</Text>
      </View>

      <KeyboardAvoidingView
        style={styles.scroll}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingBottom: insets.bottom + spacing.md,
              paddingTop: insets.top + (compact ? 72 : 84),
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
        <View style={[styles.copyBlock, compact && styles.copyBlockCompact]}>
          <Text
            style={[styles.headline, { fontFamily: typography.displayFamily }]}
          >
            {t("login_headline")}
          </Text>
          {compact ? null : <Text style={styles.sub}>{t("login_sub")}</Text>}
        </View>

        <View style={[styles.form, compact && styles.formCompact]}>
          {params?.reset ? (
            <Text style={styles.notice} testID="login-reset-notice">
              {t("fp_done")}
            </Text>
          ) : null}
          <View style={[styles.inputWrap, compact && styles.inputWrapCompact]}>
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
            <View style={[styles.inputWrap, compact && styles.inputWrapCompact]}>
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

          <View style={[styles.inputWrap, compact && styles.inputWrapCompact]}>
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
            style={[styles.submit, compact && styles.submitCompact]}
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

          <GoogleSignInButton />
        </View>

          <Text style={styles.terms}>{t("login_terms")}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  hero: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "100%",
  },
  brandRow: {
    position: "absolute",
    left: spacing.xl,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    zIndex: 2,
  },
  brandDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.brand,
  },
  notice: {
    color: colors.success,
    fontSize: 13,
    lineHeight: 18,
  },
  forgot: { alignItems: "center", paddingTop: spacing.xs },
  forgotText: {
    color: colors.brand,
    fontSize: 13,
    fontWeight: "600",
  },
  brandLabel: {
    color: colors.onSurface,
    fontSize: 14,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    fontWeight: "600",
  },
  scroll: { flex: 1, backgroundColor: "transparent" },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "flex-end",
    paddingHorizontal: spacing.xl,
  },
  copyBlock: { marginBottom: spacing.lg },
  copyBlockCompact: { marginBottom: spacing.sm },
  headline: {
    color: colors.onSurface,
    fontSize: 24,
    lineHeight: 30,
    marginBottom: spacing.sm,
    fontWeight: "700",
  },
  sub: {
    color: colors.onSurfaceSecondary,
    fontSize: 14,
    lineHeight: 20,
    maxWidth: 340,
  },
  form: { gap: spacing.md },
  formCompact: { gap: spacing.sm },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: "rgba(23,23,23,0.85)",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    height: 54,
  },
  inputWrapCompact: { height: 48 },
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
  submitCompact: { height: 50, marginTop: 0 },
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
