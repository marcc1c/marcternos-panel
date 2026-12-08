"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react"
import {
  DEFAULT_THEME,
  THEME_COOKIE,
  THEME_STORAGE_KEY,
  type Theme,
  normalizeTheme
} from "./config"

interface ThemeContextValue {
  theme: Theme
  setTheme: (theme: Theme) => void
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function applyTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme)
  document.documentElement.style.colorScheme = theme
}

function persistTheme(theme: Theme) {
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; SameSite=Lax`
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // ignore quota / private mode
  }
  applyTheme(theme)
}

interface ThemeProviderProps {
  children: React.ReactNode
  initialTheme?: Theme
}

export function ThemeProvider({
  children,
  initialTheme = DEFAULT_THEME
}: ThemeProviderProps) {
  const [theme, setThemeState] = useState<Theme>(normalizeTheme(initialTheme))

  useEffect(() => {
    let preferred: string | null = null
    try {
      preferred = window.localStorage.getItem(THEME_STORAGE_KEY)
    } catch {
      preferred = null
    }

    if (!preferred) {
      const match = document.cookie
        .split("; ")
        .find((row) => row.startsWith(`${THEME_COOKIE}=`))
      preferred = match?.split("=")[1] ?? null
    }

    const next = normalizeTheme(preferred)
    setThemeState((current) => (current === next ? current : next))
    persistTheme(next)
  }, [])

  const setTheme = useCallback((next: Theme) => {
    const normalized = normalizeTheme(next)
    setThemeState(normalized)
    persistTheme(normalized)
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark")
  }, [setTheme, theme])

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      toggleTheme
    }),
    [theme, setTheme, toggleTheme]
  )

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error("useTheme must be used within ThemeProvider")
  }
  return context
}
