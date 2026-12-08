import { cookies } from "next/headers"
import { DEFAULT_LOCALE, LOCALE_COOKIE, normalizeLocale, type Locale } from "./config"

export async function getRequestLocale(): Promise<Locale> {
  try {
    const jar = await cookies()
    return normalizeLocale(jar.get(LOCALE_COOKIE)?.value)
  } catch {
    return DEFAULT_LOCALE
  }
}
