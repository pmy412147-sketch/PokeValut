import { useEffect } from "react";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { useRouter } from "expo-router";

import { useAuth } from "@/src/context/AuthContext";
import { useT } from "@/src/i18n";
import { colors } from "@/src/theme";

export default function Gate() {
  const { user, loading } = useAuth();
  const { hasChosen } = useT();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (!hasChosen) {
      router.replace("/welcome-language");
      return;
    }
    router.replace("/(tabs)/home");
  }, [user, loading, hasChosen, router]);

  return (
    <View style={styles.container} testID="app-gate">
      <ActivityIndicator size="large" color={colors.brand} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
});
