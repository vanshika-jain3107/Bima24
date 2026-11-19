import React, { createContext, useContext, useState, useEffect } from "react";
import * as SecureStore from "expo-secure-store";
import { Language, Translations } from "./types.js";
import { hi } from "./hi.js";
import { hinglish } from "./hinglish.js";
import { en } from "./en.js";

const translations: Record<Language, Translations> = {
  hi,
  hinglish,
  en,
};

interface I18nContextType {
  lang: Language;
  t: Translations;
  setLanguage: (lang: Language) => void;
}

const I18nContext = createContext<I18nContextType>({
  lang: "hinglish",
  t: hinglish,
  setLanguage: () => {},
});

const LANG_STORAGE_KEY = "bima24_user_lang";

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Language>("hinglish");

  useEffect(() => {
    SecureStore.getItemAsync(LANG_STORAGE_KEY).then((saved) => {
      if (saved && (saved === "hi" || saved === "hinglish" || saved === "en")) {
        setLang(saved as Language);
      }
    });
  }, []);

  const changeLanguage = (newLang: Language) => {
    setLang(newLang);
    SecureStore.setItemAsync(LANG_STORAGE_KEY, newLang).catch(() => {});
  };

  return React.createElement(
    I18nContext.Provider,
    {
      value: {
        lang,
        t: translations[lang],
        setLanguage: changeLanguage,
      },
    },
    children
  );
}

export function useI18n(): I18nContextType {
  return useContext(I18nContext);
}
