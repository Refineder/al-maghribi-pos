import { Languages } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

export function LanguageSwitcher({ dark = false }: { dark?: boolean }) {
  const { i18n } = useTranslation();
  const current = i18n.language.startsWith("ar") ? "ar" : "en";

  return (
    <div
      className={cn(
        "flex items-center gap-1 rounded-md border p-0.5",
        dark ? "border-white/20" : "border-border"
      )}
      role="group"
      aria-label="Language / اللغة"
    >
      <Languages
        className={cn("mx-1 h-3.5 w-3.5", dark ? "text-white/60" : "text-muted-foreground")}
      />
      {(
        [
          { lng: "ar", label: "العربية" },
          { lng: "en", label: "English" },
        ] as const
      ).map(({ lng, label }) => (
        <button
          key={lng}
          type="button"
          onClick={() => i18n.changeLanguage(lng)}
          className={cn(
            "rounded-sm px-2 py-1 text-xs font-medium transition-colors",
            current === lng
              ? dark
                ? "bg-white/15 text-white"
                : "bg-primary text-primary-foreground"
              : dark
                ? "text-white/60 hover:text-white"
                : "text-muted-foreground hover:text-foreground"
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
