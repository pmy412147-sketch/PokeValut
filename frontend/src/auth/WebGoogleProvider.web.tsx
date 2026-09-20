import React from "react";

// Emergent-managed auth uses a redirect flow (no Google Identity Services),
// so this provider is a passthrough on web too.
export function WebGoogleProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
