/**
 * Typography tokens. Uses system fonts (no external font packages).
 * "display" is a slightly heavier system serif-like feel; body is regular system sans.
 */
import { Platform } from "react-native";

const systemSerif = Platform.select({
  ios: "Georgia",
  android: "serif",
  default: "serif",
});

export const type = {
  displayFamily: systemSerif,
  bodyFamily: undefined, // system default
};
