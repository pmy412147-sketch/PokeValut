import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";

import { colors, spacing, radius } from "@/src/theme";

type Props = { children: React.ReactNode };
type State = { hasError: boolean; message: string };

/**
 * Root-level safety net. If any screen throws while rendering — including the
 * kind of release-build-only error that used to leave the login screen blank —
 * we show a readable message instead of an invisible white/dark screen.
 */
export default class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: any): State {
    return { hasError: true, message: error?.message || "Something went wrong" };
  }

  componentDidCatch(error: any) {
    // eslint-disable-next-line no-console
    console.warn("ErrorBoundary caught:", error);
  }

  handleReset = () => this.setState({ hasError: false, message: "" });

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <View style={styles.container} testID="app-error-boundary">
        <Text style={styles.title}>PokeVault hit a snag</Text>
        <Text style={styles.message}>{this.state.message}</Text>
        <TouchableOpacity
          testID="error-retry-button"
          style={styles.button}
          onPress={this.handleReset}
          activeOpacity={0.9}
        >
          <Text style={styles.buttonText}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    gap: spacing.md,
  },
  title: {
    color: colors.onSurface,
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
  },
  message: {
    color: colors.onSurfaceSecondary,
    fontSize: 14,
    textAlign: "center",
  },
  button: {
    marginTop: spacing.md,
    backgroundColor: colors.brand,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xl,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    color: colors.onBrandPrimary,
    fontSize: 16,
    fontWeight: "700",
  },
});
