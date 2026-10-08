import React from "react";
import { Image } from "expo-image";

/**
 * Pocket logo mark — the dark "P + Pokéball" icon. Rendered from the brand
 * asset so it always matches the app icon exactly.
 */
export default function Logo({ size = 40 }: { size?: number }) {
  return (
    <Image
      source={require("@/assets/images/pocket-mark.png")}
      style={{ width: size, height: size }}
      contentFit="contain"
      transition={150}
    />
  );
}
