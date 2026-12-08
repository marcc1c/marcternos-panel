import type { Metadata } from "next"
import { Fraunces, Geist, Geist_Mono } from "next/font/google"
import { AuthProvider } from "@/lib/auth-context"
import "./globals.css"

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"]
})

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"]
})

const fraunces = Fraunces({
  variable: "--font-display",
  subsets: ["latin"]
})

export const metadata: Metadata = {
  title: "marcternos",
  description: "Panel self-hosted para gestionar servidores Minecraft"
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col text-stone-900">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  )
}
