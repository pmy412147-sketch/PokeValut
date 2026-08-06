import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as Localization from "expo-localization";
import { storage } from "@/src/utils/storage";
import { TRANSLATIONS, Lang } from "./translations";

const KEY = "pv_lang";
const CHOSEN_KEY = "pv_lang_chosen";

type Ctx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string) => string;
  hasChosen: boolean;
  markChosen: () => void;
};

const LangContext = createContext<Ctx>({
  lang: "en",
  setLang: () => {},
  t: (k) => k,
  hasChosen: false,
  markChosen: () => {},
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
  const [hasChosen, setHasChosen] = useState<boolean>(false);
  const [hydrated, setHydrated] = useState<boolean>(false);

  useEffect(() => {
    (async () => {
      try {
        const stored = await storage.getItem<Lang | null>(KEY, null);
        if (stored && ["en", "sk", "cs"].includes(stored)) setLangState(stored);
        const chosen = await storage.getItem<boolean>(CHOSEN_KEY, false);
        setHasChosen(!!chosen);
      } finally {
        setHydrated(true);
      }
    })();
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    storage.setItem(KEY, l);
    setHasChosen(true);
    storage.setItem(CHOSEN_KEY, true);
  }, []);

  const markChosen = useCallback(() => {
    setHasChosen(true);
    storage.setItem(CHOSEN_KEY, true);
  }, []);

  const t = useCallback(
    (key: string) => {
      const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
      return dict[key] || TRANSLATIONS.en[key] || key;
    },
    [lang],
  );

  const value = useMemo(
    () => ({ lang, setLang, t, hasChosen: hydrated ? hasChosen : true, markChosen }),
    [lang, setLang, t, hasChosen, hydrated, markChosen],
  );
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useT() {
  return useContext(LangContext);
}
