import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { storage } from "@/src/utils/storage";
import * as api from "@/src/api/client";

type Currency = "EUR" | "USD" | "GBP";
const SYMBOLS: Record<Currency, string> = { EUR: "€", USD: "$", GBP: "£" };
const KEY = "pv_currency";

type Ctx = {
  currency: Currency;
  setCurrency: (c: Currency) => void;
  rates: Record<Currency, number>;
  symbol: string;
  format: (eurAmount?: number | null, opts?: { decimals?: number }) => string;
};

const CurrencyContext = createContext<Ctx>({
  currency: "EUR",
  setCurrency: () => {},
  rates: { EUR: 1, USD: 1.08, GBP: 0.86 },
  symbol: "€",
  format: () => "—",
});

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const [currency, setCurrencyState] = useState<Currency>("EUR");
  const [rates, setRates] = useState<Record<Currency, number>>({ EUR: 1, USD: 1.08, GBP: 0.86 });

  useEffect(() => {
    (async () => {
      const stored = await storage.getItem<Currency | null>(KEY, null);
      if (stored && ["EUR", "USD", "GBP"].includes(stored)) setCurrencyState(stored);
    })();
    api
      .getRates()
      .then((r) => setRates({ EUR: 1, USD: r.rates.USD ?? 1.08, GBP: r.rates.GBP ?? 0.86 }))
      .catch(() => {});
  }, []);

  const setCurrency = useCallback((c: Currency) => {
    setCurrencyState(c);
    storage.setItem(KEY, c);
  }, []);

  const format = useCallback(
    (eurAmount?: number | null, opts?: { decimals?: number }) => {
      if (eurAmount == null || Number.isNaN(eurAmount)) return "—";
      const converted = eurAmount * (rates[currency] || 1);
      const d = opts?.decimals ?? 2;
      return `${SYMBOLS[currency]}${converted.toFixed(d)}`;
    },
    [currency, rates],
  );

  const value = useMemo(
    () => ({ currency, setCurrency, rates, symbol: SYMBOLS[currency], format }),
    [currency, setCurrency, rates, format],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  return useContext(CurrencyContext);
}
