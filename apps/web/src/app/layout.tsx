import type { Metadata } from "next"
import { JetBrains_Mono, Outfit, Sora } from "next/font/google"
import { AuthProvider } from "@/lib/auth-context"
import { getRequestLocale } from "@/i18n/get-request-locale"
import { LocaleProvider } from "@/i18n/locale-provider"
import { catalogs } from "@/i18n/messages"
import "./globals.css"

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"]
})

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"]
})

const sora = Sora({
  variable: "--font-display",
  subsets: ["latin"]
})

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return {
    title: "marcternos",
    description: catalogs[locale].meta.description,
    icons: {
      icon: [
        { url: "/favicon.ico" },
        { url: "/brand/ui_icon_marcternos_mark.png", type: "image/png" }
      ],
      apple: "/brand/ui_icon_marcternos_mark.png"
    }
  }
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getRequestLocale()

  return (
    <html
      lang={locale}
      className={`${outfit.variable} ${jetbrainsMono.variable} ${sora.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col text-stone-900">
        <LocaleProvider initialLocale={locale}>
          <AuthProvider>{children}</AuthProvider>
        </LocaleProvider>
      </body>
    </html>
  )
}
