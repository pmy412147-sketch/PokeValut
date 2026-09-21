import React from "react";
import Svg, {
  Circle,
  Path,
  G,
  Rect,
  Defs,
  ClipPath,
} from "react-native-svg";

import { colors } from "@/src/theme";

/**
 * PokeVault logo mark — a Pokéball fused with a vault (keyhole in the center
 * button). Pure vector so it stays crisp at any size and needs no asset.
 */
export default function Logo({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <ClipPath id="pv-ball">
          <Circle cx="50" cy="50" r="44" />
        </ClipPath>
      </Defs>

      {/* base (bottom half) */}
      <Circle cx="50" cy="50" r="44" fill={colors.surfaceSecondary} />
      {/* top half in brand amber */}
      <G clipPath="url(#pv-ball)">
        <Rect x="0" y="0" width="100" height="50" fill={colors.brand} />
      </G>
      {/* equator band */}
      <Rect x="6" y="44.5" width="88" height="11" fill={colors.surface} />
      {/* outer ring */}
      <Circle
        cx="50"
        cy="50"
        r="44"
        fill="none"
        stroke={colors.surface}
        strokeWidth="5"
      />
      {/* center button */}
      <Circle cx="50" cy="50" r="16" fill={colors.surface} />
      <Circle cx="50" cy="50" r="10" fill={colors.onSurface} />
      {/* vault keyhole */}
      <Circle cx="50" cy="47.5" r="3.4" fill={colors.surface} />
      <Path d="M48.4 49.5 h3.2 l1.1 5.2 h-5.4 z" fill={colors.surface} />
    </Svg>
  );
}
