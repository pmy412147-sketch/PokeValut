import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as Localization from "expo-localization";
import { storage } from "@/src/utils/storage";
import { TRANSLATIONS, Lang } from "./translations";

const KEY = "pv_lang";

type Ctx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string) => string;
};

const LangContext = createContext<Ctx>({
  lang: "en",
  setLang: () => {},
  t: (k) => k,
});

function detectLang(): Lang {
  try {
    const locales = Localization.getLocales();
    const code = (locales?.[0]?.languageCode || "en").toLowerCase();
    if (code === "sk") return "sk";
    if (code === "cs") return "cs";
  } catch {}
  return "en";
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang());

  useEffect(() => {
    (async () => {
      const stored = await storage.getItem<Lang | null>(KEY, null);
      if (stored && ["en", "sk", "cs"].includes(stored)) setLangState(stored);
    })();
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    storage.setItem(KEY, l);
  }, []);

  const t = useCallback(
    (key: string) => {
      const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
      return dict[key] || TRANSLATIONS.en[key] || key;
    },
    [lang],
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useT() {
  return useContext(LangContext);
}
