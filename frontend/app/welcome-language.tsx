import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import { useT } from "@/src/i18n";
import { Lang } from "@/src/i18n/translations";

const LANGS: { code: Lang; label: string; native: string; flag: string; greeting: string }[] = [
  { code: "en", label: "English",  native: "English",   flag: "🇬🇧", greeting: "Welcome to PokéVault!" },
  { code: "sk", label: "Slovak",   native: "Slovenčina", flag: "🇸🇰", greeting: "Vitaj v PokéVaulte!" },
  { code: "cs", label: "Czech",    native: "Čeština",    flag: "🇨🇿", greeting: "Vítej v PokéVaultu!" },
];

export default function WelcomeLanguage() {
  const router = useRouter();
  const { lang, setLang, markChosen } = useT();
  const [selected, setSelected] = useState<Lang>(lang);

  const active = LANGS.find((l) => l.code === selected) || LANGS[0];

  const onContinue = () => {
    setLang(selected); // this also marks chosen
    markChosen();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.replace("/(tabs)/home");
  };

  return (
    <SafeAreaView style={styles.container} testID="welcome-language">
      <View style={styles.content}>
        <View style={styles.hero}>
          <Text style={styles.flag}>{active.flag}</Text>
          <Text style={[styles.greeting, { fontFamily: typography.displayFamily }]}>
            {active.greeting}
          </Text>
          <Text style={styles.sub}>Choose your preferred language · Vyber si jazyk</Text>
        </View>

        <View style={styles.list}>
          {LANGS.map((l) => {
            const isActive = l.code === selected;
            return (
              <Pressable
                key={l.code}
                onPress={() => {
                  setSelected(l.code);
                  Haptics.selectionAsync();
                }}
                style={({ pressed }) => [
                  styles.row,
                  isActive && styles.rowActive,
                  pressed && { opacity: 0.85 },
                ]}
                testID={`lang-option-${l.code}`}
              >
                <Text style={styles.rowFlag}>{l.flag}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowNative}>{l.native}</Text>
                  <Text style={styles.rowLabel}>{l.label}</Text>
                </View>
                <View style={[styles.radio, isActive && styles.radioActive]}>
                  {isActive && <Ionicons name="checkmark" size={16} color={colors.onBrandPrimary} />}
                </View>
              </Pressable>
            );
          })}
        </View>

        <TouchableOpacity
          onPress={onContinue}
          style={styles.cta}
          activeOpacity={0.9}
          testID="continue-btn"
        >
          <Text style={styles.ctaText}>Continue · Pokračovať</Text>
          <Ionicons name="arrow-forward" size={18} color={colors.onBrandPrimary} />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  content: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl,
    justifyContent: "space-between",
  },
  hero: {
    alignItems: "center",
    marginTop: spacing.xl * 2,
    gap: spacing.md,
  },
  flag: { fontSize: 72 },
  greeting: {
    color: colors.onSurface,
    fontSize: 26,
    fontWeight: "800",
    textAlign: "center",
  },
  sub: {
    color: colors.onSurfaceSecondary,
    fontSize: 13,
    textAlign: "center",
  },
  list: { gap: spacing.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 2,
    borderColor: colors.border,
  },
  rowActive: {
    borderColor: colors.brand,
    backgroundColor: "rgba(245,158,11,0.08)",
  },
  rowFlag: { fontSize: 32 },
  rowNative: { color: colors.onSurface, fontSize: 17, fontWeight: "700" },
  rowLabel: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  radioActive: {
    backgroundColor: colors.brand,
    borderColor: colors.brand,
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.brand,
    paddingVertical: spacing.lg,
    borderRadius: radius.pill,
  },
  ctaText: {
    color: colors.onBrandPrimary,
    fontWeight: "800",
    fontSize: 15,
  },
});
