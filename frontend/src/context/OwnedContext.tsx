import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { useAuth } from "@/src/context/AuthContext";
import * as api from "@/src/api/client";

type Ctx = {
  owned: Set<string>;
  wishlist: Set<string>;
  isOwned: (card_id: string) => boolean;
  isWished: (card_id: string) => boolean;
  refresh: () => Promise<void>;
};

const OwnedContext = createContext<Ctx>({
  owned: new Set(),
  wishlist: new Set(),
  isOwned: () => false,
  isWished: () => false,
  refresh: async () => {},
});

export function OwnedProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [owned, setOwned] = useState<Set<string>>(new Set());
  const [wishlist, setWishlist] = useState<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    if (!user) {
      setOwned(new Set());
      setWishlist(new Set());
      return;
    }
    try {
      const r = await api.getOwnedIds();
      setOwned(new Set(r.owned || []));
      setWishlist(new Set(r.wishlist || []));
    } catch (e) {
      // Silent fail - badges just won't show
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const isOwned = useCallback((id: string) => owned.has(id), [owned]);
  const isWished = useCallback((id: string) => wishlist.has(id), [wishlist]);

  const value = useMemo(
    () => ({ owned, wishlist, isOwned, isWished, refresh }),
    [owned, wishlist, isOwned, isWished, refresh],
  );
  return <OwnedContext.Provider value={value}>{children}</OwnedContext.Provider>;
}

export function useOwned() {
  return useContext(OwnedContext);
}
