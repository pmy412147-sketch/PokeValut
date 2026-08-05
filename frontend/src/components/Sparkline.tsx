import React from "react";
import { View, StyleSheet } from "react-native";
import Svg, { Path, Defs, LinearGradient, Stop } from "react-native-svg";

import { colors } from "@/src/theme";

type Point = { value: number };

export function Sparkline({
  data,
  width = 200,
  height = 60,
  color,
}: {
  data: Point[];
  width?: number;
  height?: number;
  color?: string;
}) {
  if (!data || data.length < 2) {
    return <View style={{ width, height }} />;
  }
  const values = data.map((d) => d.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const step = width / (data.length - 1);
  const trending = values[values.length - 1] >= values[0];
  const stroke = color ?? (trending ? colors.success : colors.error);

  const points = data.map((d, i) => {
    const x = i * step;
    const y = height - ((d.value - min) / range) * height;
    return { x, y };
  });

  const path = points.reduce(
    (acc, p, i) => (i === 0 ? `M${p.x},${p.y}` : `${acc} L${p.x},${p.y}`),
    "",
  );
  const fillPath = `${path} L${width},${height} L0,${height} Z`;

  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={stroke} stopOpacity="0.35" />
          <Stop offset="1" stopColor={stroke} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Path d={fillPath} fill="url(#grad)" />
      <Path d={path} stroke={stroke} strokeWidth={2} fill="none" />
    </Svg>
  );
}
