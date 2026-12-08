export const locales = ["es", "en"] as const

export type Locale = (typeof locales)[number]

export const DEFAULT_LOCALE: Locale = "es"

export const LOCALE_COOKIE = "marcternos-locale"

export const LOCALE_STORAGE_KEY = "marcternos-locale"

export function isLocale(value: string | null | undefined): value is Locale {
  return value === "es" || value === "en"
}

export function normalizeLocale(value: string | null | undefined): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE
}
