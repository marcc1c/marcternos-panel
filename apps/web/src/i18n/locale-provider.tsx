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
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  LOCALE_STORAGE_KEY,
  type Locale,
  normalizeLocale
} from "./config"
import { catalogs, type Messages } from "./messages"
import { translate, type MessageParams } from "./translate"

interface LocaleContextValue {
  locale: Locale
  messages: Messages
  setLocale: (locale: Locale) => void
  t: (key: string, params?: MessageParams) => string
}

const LocaleContext = createContext<LocaleContextValue | null>(null)

function persistLocale(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; SameSite=Lax`
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    // ignore quota / private mode
  }
  document.documentElement.lang = locale
}

interface LocaleProviderProps {
  children: React.ReactNode
  initialLocale?: Locale
}

export function LocaleProvider({
  children,
  initialLocale = DEFAULT_LOCALE
}: LocaleProviderProps) {
  const [locale, setLocaleState] = useState<Locale>(
    normalizeLocale(initialLocale)
  )

  useEffect(() => {
    let preferred: string | null = null
    try {
      preferred = window.localStorage.getItem(LOCALE_STORAGE_KEY)
    } catch {
      preferred = null
    }

    if (!preferred) {
      const match = document.cookie
        .split("; ")
        .find((row) => row.startsWith(`${LOCALE_COOKIE}=`))
      preferred = match?.split("=")[1] ?? null
    }

    const next = normalizeLocale(preferred)
    setLocaleState((current) => (current === next ? current : next))
    document.documentElement.lang = next
    persistLocale(next)
  }, [])

  const setLocale = useCallback((next: Locale) => {
    const normalized = normalizeLocale(next)
    setLocaleState(normalized)
    persistLocale(normalized)
  }, [])

  const messages = catalogs[locale]

  const t = useCallback(
    (key: string, params?: MessageParams) => translate(messages, key, params),
    [messages]
  )

  const value = useMemo(
    () => ({
      locale,
      messages,
      setLocale,
      t
    }),
    [locale, messages, setLocale, t]
  )

  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  )
}

export function useI18n() {
  const context = useContext(LocaleContext)
  if (!context) {
    throw new Error("useI18n must be used within LocaleProvider")
  }
  return context
}
