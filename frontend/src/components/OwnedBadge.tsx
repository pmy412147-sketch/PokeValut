import React from "react";
import { View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/src/theme";

/**
 * Small overlay badge shown on card thumbnails when the user owns the card
 * (or has it wishlisted). Meant to be placed as an absolutely positioned
 * child inside a card thumbnail container.
 */
export function OwnedBadge({
  owned,
  wished,
  size = "sm",
}: {
  owned?: boolean;
  wished?: boolean;
  size?: "sm" | "md";
}) {
  if (!owned && !wished) return null;
  const dim = size === "md" ? 24 : 18;
  const icon = size === "md" ? 14 : 11;
  const bg = owned ? colors.brand : "rgba(139,92,246,0.95)"; // brand vs purple for wishlist
  const name = owned ? "checkmark" : "heart";
  return (
    <View
      pointerEvents="none"
      style={[
        styles.wrap,
        { width: dim, height: dim, borderRadius: dim / 2, backgroundColor: bg },
      ]}
    >
      <Ionicons name={name as any} size={icon} color={colors.onBrandPrimary} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 4,
    right: 4,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#0C0C0C",
    shadowColor: "#000",
    shadowOpacity: 0.5,
    shadowRadius: 3,
    elevation: 3,
  },
});
