import React from "react";

// Native builds use expo-auth-session (custom scheme), so the GIS web provider
// is a no-op passthrough here.
export function WebGoogleProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
