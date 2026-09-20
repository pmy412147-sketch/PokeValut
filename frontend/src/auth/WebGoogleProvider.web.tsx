import React from "react";
import { GoogleOAuthProvider } from "@react-oauth/google";

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "";

// Wraps the web app in the Google Identity Services provider so the web
// GoogleLogin button can render. Passthrough when no client id is configured.
export function WebGoogleProvider({ children }: { children: React.ReactNode }) {
  if (!WEB_CLIENT_ID) return <>{children}</>;
  return (
    <GoogleOAuthProvider clientId={WEB_CLIENT_ID}>{children}</GoogleOAuthProvider>
  );
}
