import React, { useEffect, useState } from "react";
import { Platform, StyleSheet, Text } from "react-native";
import * as AppleAuthentication from "expo-apple-authentication";
import { useAuth } from "@/src/context/AuthContext";
import { colors } from "@/src/theme";

/** Native Sign in with Apple button — rendered on iOS only. */
export default function AppleSignInButton() {
  const { loginWithApple } = useAuth();
  const [available, setAvailable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    AppleAuthentication.isAvailableAsync().then(setAvailable).catch(() => setAvailable(false));
  }, []);

  if (!available) return null;

  const onPress = async () => {
    setError(null);
    try {
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!cred.identityToken) throw new Error("Apple did not return a token");
      const name = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(" ") || undefined;
      await loginWithApple(cred.identityToken, name, cred.email || undefined);
    } catch (e: any) {
      if (e?.code === "ERR_REQUEST_CANCELED") return;
      setError(e?.message || "Apple sign-in failed");
    }
  };

  return (
    <>
      <AppleAuthentication.AppleAuthenticationButton
        testID="apple-signin-button"
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
        cornerRadius={12}
        style={styles.btn}
        onPress={onPress}
      />
      {error ? <Text style={styles.err}>{error}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  btn: { width: "100%", height: 50 },
  err: { color: colors.error, textAlign: "center", marginTop: 8 },
});
