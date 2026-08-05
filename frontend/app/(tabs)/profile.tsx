import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { colors, spacing, radius } from "@/src/theme";
import { type as typography } from "@/src/theme/type";
import { useAuth } from "@/src/context/AuthContext";
import * as api from "@/src/api/client";

export default function Profile() {
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const router = useRouter();
  const [wishlistCount, setWishlistCount] = useState(0);
  const [alertsCount, setAlertsCount] = useState(0);
  const [pushEnabled, setPushEnabled] = useState<boolean | null>(null);

  const load = useCallback(async () => {
    try {
      const w = await api.getWishlist();
      setWishlistCount(w.items?.length ?? 0);
    } catch {}
    try {
      const a = await api.getAlerts();
      setAlertsCount(a.alerts?.length ?? 0);
    } catch {}
    if (Platform.OS !== "web") {
      const perm = await Notifications.getPermissionsAsync();
      setPushEnabled(perm.granted);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const enablePush = async () => {
    if (Platform.OS === "web") return;
    const perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) {
      setPushEnabled(false);
      return;
    }
    setPushEnabled(true);
    try {
      const tok = await Notifications.getDevicePushTokenAsync();
      if (user) {
        await api.registerPush({
          user_id: user.user_id,
          platform: Platform.OS,
          device_token: tok.data,
        });
      }
    } catch (e) {
      console.warn("push register failed", e);
    }
  };

  return (
    <View style={styles.container} testID="profile-screen">
      <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.surface }}>
        <Text style={styles.title}>Profile</Text>
      </SafeAreaView>
      <ScrollView contentContainerStyle={{ padding: spacing.xl, paddingBottom: 140 + insets.bottom }}>
        <View style={styles.userCard}>
          {user?.picture ? (
            <Image source={{ uri: user.picture }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, { alignItems: "center", justifyContent: "center" }]}>
              <Ionicons name="person" size={26} color={colors.onSurface} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text
              style={[styles.userName, { fontFamily: typography.displayFamily }]}
              numberOfLines={1}
            >
              {user?.name || "Trainer"}
            </Text>
            <Text style={styles.userEmail} numberOfLines={1}>
              {user?.email}
            </Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Preferences</Text>
          <Row
            icon="notifications-outline"
            title="Price alerts"
            subtitle={
              pushEnabled === null
                ? "Loading…"
                : pushEnabled
                ? `${alertsCount} active`
                : "Push notifications disabled"
            }
            onPress={() => router.push("/alerts")}
            trailing={
              pushEnabled === false ? (
                <TouchableOpacity onPress={enablePush} style={styles.enableBtn}>
                  <Text style={styles.enableBtnText}>Enable</Text>
                </TouchableOpacity>
              ) : (
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              )
            }
          />
          <Row
            icon="heart-outline"
            title="Wishlist"
            subtitle={`${wishlistCount} card${wishlistCount === 1 ? "" : "s"}`}
            onPress={() => router.push("/wishlist")}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Account</Text>
          <Row
            icon="log-out-outline"
            title="Log out"
            danger
            onPress={signOut}
            trailing={null}
            testID="logout-button"
          />
        </View>
        <Text style={styles.foot}>PokeVault · v1.0.0</Text>
      </ScrollView>
    </View>
  );
}

function Row({
  icon,
  title,
  subtitle,
  onPress,
  trailing,
  danger,
  testID,
}: {
  icon: any;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  trailing?: React.ReactNode;
  danger?: boolean;
  testID?: string;
}) {
  return (
    <TouchableOpacity
      testID={testID}
      style={rowStyles.row}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View
        style={[
          rowStyles.iconBubble,
          danger && { backgroundColor: "rgba(239,68,68,0.15)" },
        ]}
      >
        <Ionicons name={icon} size={18} color={danger ? colors.error : colors.brand} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[rowStyles.title, danger && { color: colors.error }]}>{title}</Text>
        {subtitle ? <Text style={rowStyles.sub}>{subtitle}</Text> : null}
      </View>
      {trailing !== undefined ? trailing : <Ionicons name="chevron-forward" size={18} color={colors.muted} />}
    </TouchableOpacity>
  );
}

const rowStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    minHeight: 62,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  iconBubble: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: colors.onSurface, fontSize: 15, fontWeight: "600" },
  sub: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  title: {
    color: colors.onSurface,
    fontSize: 26,
    fontWeight: "700",
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
  },
  userCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    marginBottom: spacing.xl,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.surfaceTertiary,
  },
  userName: { color: colors.onSurface, fontSize: 20, fontWeight: "700" },
  userEmail: { color: colors.onSurfaceSecondary, fontSize: 13, marginTop: 2 },
  section: { marginBottom: spacing.xl },
  sectionLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontWeight: "600",
    marginBottom: spacing.md,
  },
  enableBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  enableBtnText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 12 },
  foot: {
    color: colors.muted,
    fontSize: 11,
    textAlign: "center",
    marginTop: spacing.xl,
  },
});
