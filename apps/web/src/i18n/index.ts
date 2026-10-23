import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
import ar from "./locales/ar.json";
import en from "./locales/en.json";

export const DEFAULT_LANGUAGE = "ar";

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      ar: { translation: ar },
      en: { translation: en },
    },
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: ["ar", "en"],
    nonExplicitSupportedLngs: true,
    interpolation: { escapeValue: false },
    detection: {
      order: ["localStorage"],
      caches: ["localStorage"],
    },
  });

function applyDocumentDirection(lng: string) {
  const isAr = lng.startsWith("ar");
  document.documentElement.lang = isAr ? "ar" : "en";
  document.documentElement.dir = isAr ? "rtl" : "ltr";
}

applyDocumentDirection(i18n.language || DEFAULT_LANGUAGE);
i18n.on("languageChanged", applyDocumentDirection);

export function isRtl(): boolean {
  return (i18n.language || DEFAULT_LANGUAGE).startsWith("ar");
}

/** Translate zod/validation messages coming from shared schemas. */
export function translateValidation(message?: string): string {
  if (!message) return "";
  const t = i18n.t.bind(i18n);
  if (message === "letters, digits, _ . - only") return t("validation.usernameChars");
  let m = /^String must contain at least (\d+) character/.exec(message);
  if (m) return t("validation.tooShort", { count: Number(m[1]) });
  m = /^String must contain at most (\d+) character/.exec(message);
  if (m) return t("validation.tooLong", { count: Number(m[1]) });
  if (message === "Required") return t("validation.required");
  if (/^Expected number/.test(message) || /^Invalid input/.test(message)) {
    return t("validation.invalidNumber");
  }
  m = /^Number must be greater than or equal to (-?[\d.]+)/.exec(message);
  if (m) return t("validation.numberTooSmall", { count: m[1] });
  m = /^Number must be less than or equal to (-?[\d.]+)/.exec(message);
  if (m) return t("validation.numberTooLarge", { count: m[1] });
  return message;
}

export default i18n;
