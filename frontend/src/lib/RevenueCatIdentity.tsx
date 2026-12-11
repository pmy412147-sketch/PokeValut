import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import Purchases from "react-native-purchases";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/src/context/AuthContext";
import { rcEnabled } from "@/src/lib/revenuecat";

const IdentityErrorContext = createContext<string | null>(null);
export const usePurchaseIdentityError = () => useContext(IdentityErrorContext);

/** Binds RevenueCat to the signed-in app user (session restore, sign-in, sign-up, sign-out). */
export function RevenueCatIdentity({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const rcIdentityRef = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const uid = user?.user_id;

  useEffect(() => {
    if (!rcEnabled) return;
    (async () => {
      try {
        if (uid && rcIdentityRef.current !== uid) {
          const { customerInfo } = await Purchases.logIn(uid);
          rcIdentityRef.current = uid;
          queryClient.setQueryData(["revenuecat", "customer-info"], customerInfo);
          queryClient.invalidateQueries({ queryKey: ["revenuecat", "is-anonymous"] });
          setError(null);
        } else if (!uid && rcIdentityRef.current) {
          const info = await Purchases.logOut();
          rcIdentityRef.current = null;
          queryClient.setQueryData(["revenuecat", "customer-info"], info);
          queryClient.invalidateQueries({ queryKey: ["revenuecat", "is-anonymous"] });
        }
      } catch (e) {
        setError(String(e));
      }
    })();
  }, [uid, queryClient]);

  return <IdentityErrorContext.Provider value={error}>{children}</IdentityErrorContext.Provider>;
}
