"use client"

import { cn } from "@/lib/utils"
import { type Locale, locales } from "./config"
import { useI18n } from "./locale-provider"

interface LanguageSwitcherProps {
  className?: string
  compact?: boolean
}

export function LanguageSwitcher({
  className,
  compact = false
}: LanguageSwitcherProps) {
  const { locale, setLocale, t } = useI18n()

  const handleSelect = (next: Locale) => {
    if (next === locale) {
      return
    }
    setLocale(next)
  }

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1 rounded-lg border border-border bg-surface p-1",
        className
      )}
      role="group"
      aria-label={t("language.switchTo")}
    >
      {!compact ? (
        <span className="sr-only">{t("language.label")}</span>
      ) : null}
      {locales.map((code) => {
        const isActive = code === locale
        return (
          <button
            key={code}
            type="button"
            onClick={() => handleSelect(code)}
            className={cn(
              "rounded-md px-2.5 py-1.5 text-xs font-medium uppercase tracking-wide transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
              isActive
                ? "bg-accent text-accent-contrast"
                : "text-muted hover:bg-surface-muted hover:text-foreground"
            )}
            aria-pressed={isActive}
            aria-label={t(`language.${code}`)}
            tabIndex={0}
          >
            {code}
          </button>
        )
      })}
    </div>
  )
}
