import en from "./en.json";
import kn from "./kn.json";
import hi from "./hi.json";

/** PRD §13: Worker Portal ships English + Kannada + Hindi from day one. */
export const LOCALES = ["en", "kn", "hi"] as const;
export type Locale = (typeof LOCALES)[number];
export type MessageKey = keyof typeof en;

const DICTIONARIES: Record<Locale, Record<string, string>> = { en, kn, hi };

export const DEFAULT_LOCALE: Locale = "en";

export function translate(key: MessageKey, locale: Locale = DEFAULT_LOCALE): string {
  return DICTIONARIES[locale][key] ?? DICTIONARIES.en[key] ?? key;
}

/**
 * Returns a bound `t()` for the given locale. Locale resolution (cookie / header /
 * worker profile preference) is wired in Phase 2 — defaults to English for now.
 */
export function getTranslations(locale: Locale = DEFAULT_LOCALE): (key: MessageKey) => string {
  return (key) => translate(key, locale);
}
