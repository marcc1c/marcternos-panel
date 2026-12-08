"use client"

import { Moon, Sun } from "lucide-react"
import { cn } from "@/lib/utils"
import { useI18n } from "@/i18n/locale-provider"
import { themes, type Theme } from "./config"
import { useTheme } from "./theme-provider"

interface ThemeSwitcherProps {
  className?: string
  compact?: boolean
}

export function ThemeSwitcher({
  className,
  compact = false
}: ThemeSwitcherProps) {
  const { theme, setTheme } = useTheme()
  const { t } = useI18n()

  const handleSelect = (next: Theme) => {
    if (next === theme) {
      return
    }
    setTheme(next)
  }

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1 rounded-lg border border-border bg-surface p-1",
        className
      )}
      role="group"
      aria-label={t("theme.switchTo")}
    >
      {!compact ? (
        <span className="sr-only">{t("theme.label")}</span>
      ) : null}
      {themes.map((code) => {
        const isActive = code === theme
        const Icon = code === "dark" ? Moon : Sun
        return (
          <button
            key={code}
            type="button"
            onClick={() => handleSelect(code)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
              isActive
                ? "bg-accent text-white"
                : "text-muted hover:bg-surface-muted hover:text-foreground"
            )}
            aria-pressed={isActive}
            aria-label={t(`theme.${code}`)}
            tabIndex={0}
          >
            <Icon className="size-3.5" aria-hidden />
            {t(`theme.${code}`)}
          </button>
        )
      })}
    </div>
  )
}
