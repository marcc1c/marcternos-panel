export const themes = ["dark", "light"] as const

export type Theme = (typeof themes)[number]

export const DEFAULT_THEME: Theme = "dark"

export const THEME_COOKIE = "marcternos-theme"

export const THEME_STORAGE_KEY = "marcternos-theme"

export function isTheme(value: string | null | undefined): value is Theme {
  return value === "dark" || value === "light"
}

export function normalizeTheme(value: string | null | undefined): Theme {
  return isTheme(value) ? value : DEFAULT_THEME
}
