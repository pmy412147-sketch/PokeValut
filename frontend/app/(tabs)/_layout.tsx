import React from "react";
import { View, StyleSheet, Platform, TouchableOpacity, Text } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { BlurView } from "expo-blur";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/src/context/AuthContext";
import { useT } from "@/src/i18n";
import { colors, spacing } from "@/src/theme";

function ScanFab() {
  const router = useRouter();
  return (
    <TouchableOpacity
      testID="scan-fab"
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        router.push("/(tabs)/scan");
      }}
      style={styles.fabWrap}
      activeOpacity={0.85}
    >
      <View style={styles.fab}>
        <Ionicons name="scan" size={26} color={colors.onBrandPrimary} />
      </View>
      <Text style={styles.fabLabel}>Scan</Text>
    </TouchableOpacity>
  );
}

export default function TabsLayout() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useT();

  React.useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [user, loading, router]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarShowLabel: true,
          tabBarActiveTintColor: colors.brand,
          tabBarInactiveTintColor: colors.onSurfaceSecondary,
          tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
          tabBarStyle: {
            position: "absolute",
            left: spacing.lg,
            right: spacing.lg,
            bottom: insets.bottom > 0 ? insets.bottom : spacing.md,
            height: 68,
            borderRadius: 24,
            borderTopWidth: 0,
            backgroundColor: Platform.OS === "android" ? "rgba(23,23,23,0.95)" : "transparent",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.06)",
            elevation: 0,
            paddingTop: 8,
          },
          tabBarBackground: () =>
            Platform.OS === "ios" ? (
              <BlurView
                tint="dark"
                intensity={80}
                style={[StyleSheet.absoluteFill, { borderRadius: 24, overflow: "hidden" }]}
              />
            ) : null,
        }}
      >
        <Tabs.Screen
          name="home"
          options={{
            title: t("tab_home"),
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? "trending-up" : "trending-up-outline"} size={22} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="search"
          options={{
            title: t("tab_market"),
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? "storefront" : "storefront-outline"} size={22} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="scan"
          options={{
            title: "",
            tabBarButton: () => <ScanFab />,
            tabBarStyle: { display: "none" },
          }}
        />
        <Tabs.Screen
          name="collection"
          options={{
            title: t("tab_collection"),
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? "albums" : "albums-outline"} size={22} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: t("tab_profile"),
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? "person" : "person-outline"} size={22} color={color} />
            ),
          }}
        />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  fabWrap: {
    top: -18,
    alignItems: "center",
    justifyContent: "center",
    flex: 1,
  },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.brand,
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
    borderWidth: 3,
    borderColor: "rgba(12,12,12,1)",
  },
  fabLabel: {
    color: colors.brand,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 4,
  },
});
