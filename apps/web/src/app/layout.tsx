import type { Metadata } from "next"
import { JetBrains_Mono, Outfit, Sora } from "next/font/google"
import { AuthProvider } from "@/lib/auth-context"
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

export const metadata: Metadata = {
  title: "marcternos",
  description: "Panel self-hosted para gestionar servidores Minecraft",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/brand/ui_icon_marcternos_mark.png", type: "image/png" }
    ],
    apple: "/brand/ui_icon_marcternos_mark.png"
  }
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${outfit.variable} ${jetbrainsMono.variable} ${sora.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col text-stone-900">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  )
}
