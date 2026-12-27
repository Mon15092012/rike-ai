"use client";

import { useSyncExternalStore } from "react";
import { getDict, resolveLocale, type Dict, type Locale } from "@/lib/i18n";
import type { LanguagePreference } from "@/lib/types";

function readLanguage(): LanguagePreference {
  try {
    const raw = localStorage.getItem("rike.v1.settings");
    if (!raw) return "auto";
    const parsed = JSON.parse(raw) as { language?: LanguagePreference };
    if (parsed.language === "bn" || parsed.language === "en" || parsed.language === "auto") {
      return parsed.language;
    }
  } catch {
    // Use auto when settings cannot be read.
  }
  return "auto";
}

function subscribe() {
  return () => {};
}

function getLocaleSnapshot(): Locale {
  return resolveLocale(readLanguage());
}

function getServerLocale(): Locale {
  return "en";
}

export function useAuthDict(): { dict: Dict; locale: Locale } {
  const locale = useSyncExternalStore(subscribe, getLocaleSnapshot, getServerLocale);
  return { dict: getDict(locale), locale };
}
