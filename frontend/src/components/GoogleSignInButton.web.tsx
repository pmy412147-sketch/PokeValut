import React from "react";
import { View, StyleSheet } from "react-native";
import { GoogleLogin } from "@react-oauth/google";

import { useAuth } from "@/src/context/AuthContext";

// WEB sign-in via Google Identity Services. The <GoogleLogin> button returns a
// Google ID token in `credential`, which our backend (/api/auth/google) verifies.
export default function GoogleSignInButton() {
  const { handleGoogleCredential } = useAuth();
  const [err, setErr] = React.useState(false);

  return (
    <View style={styles.wrap} testID="google-signin-button">
      <GoogleLogin
        onSuccess={(resp: any) => {
          setErr(false);
          if (resp?.credential) {
            handleGoogleCredential(resp.credential).catch(() => setErr(true));
          }
        }}
        onError={() => setErr(true)}
        theme="filled_black"
        size="large"
        shape="pill"
        text="continue_with"
        width="320"
        useOneTap={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center", minHeight: 56 },
});
