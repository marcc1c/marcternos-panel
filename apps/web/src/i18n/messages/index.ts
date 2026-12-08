import type { Locale } from "../config"
import { en } from "./en"
import { es, type Messages } from "./es"

export type { Messages }

export const catalogs: Record<Locale, Messages> = {
  es,
  en
}
