import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";

import { colors, spacing, radius } from "@/src/theme";

export type Timeframe = "1W" | "1M" | "3M" | "ALL";
export const TF_DAYS: Record<Timeframe, number> = {
  "1W": 7,
  "1M": 30,
  "3M": 90,
  ALL: 365,
};

export function TimeframeChips({
  value,
  onChange,
  testIDPrefix = "tf",
}: {
  value: Timeframe;
  onChange: (v: Timeframe) => void;
  testIDPrefix?: string;
}) {
  const options: Timeframe[] = ["1W", "1M", "3M", "ALL"];
  return (
    <View style={styles.row}>
      {options.map((o) => {
        const active = o === value;
        return (
          <TouchableOpacity
            key={o}
            testID={`${testIDPrefix}-${o}`}
            onPress={() => onChange(o)}
            style={[styles.chip, active && styles.chipActive]}
          >
            <Text style={[styles.text, active && styles.textActive]}>{o}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    backgroundColor: colors.surfaceTertiary,
    borderRadius: radius.pill,
    padding: 4,
    alignSelf: "flex-start",
    gap: 2,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    minWidth: 44,
    alignItems: "center",
  },
  chipActive: { backgroundColor: colors.brand },
  text: { color: colors.onSurfaceSecondary, fontSize: 12, fontWeight: "700" },
  textActive: { color: colors.onBrandPrimary },
});
