// Fast, cached image for card art / avatars.
// Uses expo-image (memory + disk cache, smooth fade-in) instead of the
// react-native Image, which re-downloads on every mount and stutters in long
// grids. Drop-in for card thumbnails: pass source={{ uri }} + a style.
import React from "react";
import { Image, type ImageContentFit } from "expo-image";
import type { StyleProp, ImageStyle } from "react-native";

type Props = {
  source?: { uri?: string | null } | string | number | null;
  style?: StyleProp<ImageStyle>;
  contentFit?: ImageContentFit;
  blurRadius?: number;
  transition?: number;
};

export function CardImage({
  source,
  style,
  contentFit = "cover",
  blurRadius,
  transition = 150,
}: Props) {
  return (
    <Image
      style={style as any}
      source={source as any}
      contentFit={contentFit}
      blurRadius={blurRadius}
      transition={transition}
      cachePolicy="memory-disk"
    />
  );
}
