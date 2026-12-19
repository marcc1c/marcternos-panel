import type { Metadata } from "next"
import { JetBrains_Mono, Outfit, Sora } from "next/font/google"
import { AuthProvider } from "@/lib/auth-context"
import { getRequestLocale } from "@/i18n/get-request-locale"
import { LocaleProvider } from "@/i18n/locale-provider"
import { catalogs } from "@/i18n/messages"
import { ThemeProvider } from "@/theme/theme-provider"
import { themeBootScript } from "@/theme/theme-boot-script"
import "./globals.css"

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin", "latin-ext"],
  adjustFontFallback: false
})

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin", "latin-ext"],
  adjustFontFallback: false
})

const sora = Sora({
  variable: "--font-display",
  subsets: ["latin", "latin-ext"],
  adjustFontFallback: false
})

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return {
    title: "MARCternos",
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
      data-theme="dark"
      className={`${outfit.variable} ${jetbrainsMono.variable} ${sora.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <LocaleProvider initialLocale={locale}>
          <ThemeProvider>
            <AuthProvider>{children}</AuthProvider>
          </ThemeProvider>
        </LocaleProvider>
      </body>
    </html>
  )
}
