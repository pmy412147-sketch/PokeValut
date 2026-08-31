import React from "react";
import { GoogleOAuthProvider } from "@react-oauth/google";

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "";

// On web we wrap the app in Google Identity Services (GIS) provider.
// GIS uses a popup credential flow keyed off the Authorized JavaScript origin,
// so there is NO redirect_uri to match -> no redirect_uri_mismatch.
export function WebGoogleProvider({ children }: { children: React.ReactNode }) {
  if (!WEB_CLIENT_ID) return <>{children}</>;
  return <GoogleOAuthProvider clientId={WEB_CLIENT_ID}>{children}</GoogleOAuthProvider>;
}
