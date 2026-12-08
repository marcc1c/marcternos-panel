"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { ClipboardList, LogOut, Server, Settings, Users } from "lucide-react"
import { PANEL_VERSION } from "@marcternos/shared"
import { BrandLogo } from "@/components/brand-logo"
import { LanguageSwitcher } from "@/i18n/language-switcher"
import { useI18n } from "@/i18n/locale-provider"
import { ThemeSwitcher } from "@/theme/theme-switcher"
import { useAuth } from "@/lib/auth-context"
import { canViewAudit, canViewSettings, canViewUsers } from "@/lib/permissions"
import { cn } from "@/lib/utils"

interface AppShellProps {
  children: React.ReactNode
  title: string
  description?: string
}

export function AppShell({ children, title, description }: AppShellProps) {
  const pathname = usePathname()
  const { me, signOut, isLoading } = useAuth()
  const { t } = useI18n()
  const showUsers = canViewUsers(me)
  const showAudit = canViewAudit(me)
  const showSettings = canViewSettings(me)

  const navItems = [
    {
      href: "/",
      label: t("shell.navServers"),
      icon: Server,
      visible: true
    },
    {
      href: "/users",
      label: t("shell.navUsers"),
      icon: Users,
      visible: showUsers
    },
    {
      href: "/audit",
      label: t("shell.navAudit"),
      icon: ClipboardList,
      visible: showAudit
    },
    {
      href: "/settings",
      label: t("shell.navSettings"),
      icon: Settings,
      visible: showSettings
    }
  ].filter((item) => item.visible)

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-border bg-surface/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <BrandLogo size="md" priority />
              <p className="text-sm text-muted">{t("shell.tagline")}</p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <ThemeSwitcher />
              <LanguageSwitcher />
              {me ? (
                <div className="flex items-center gap-3">
                  <div className="text-right text-sm">
                    <p className="font-medium text-foreground">{me.user.name}</p>
                    <p className="text-muted">{me.user.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                    aria-label={t("shell.signOutAria")}
                    tabIndex={0}
                  >
                    <LogOut className="size-4" aria-hidden />
                    {t("shell.signOut")}
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          <nav className="flex flex-wrap gap-2" aria-label={t("shell.navAria")}>
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href)

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
                    isActive
                      ? "bg-accent text-white"
                      : "bg-surface text-muted ring-1 ring-border hover:bg-surface-muted hover:text-foreground"
                  )}
                  aria-current={isActive ? "page" : undefined}
                >
                  <Icon className="size-4" aria-hidden />
                  {item.label}
                </Link>
              )
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
        <div className="space-y-1">
          <h1 className="font-[family-name:var(--font-display)] text-3xl tracking-tight text-foreground">
            {title}
          </h1>
          {description ? (
            <p className="max-w-2xl text-muted">{description}</p>
          ) : null}
        </div>

        {isLoading ? (
          <p className="rounded-2xl bg-surface/70 px-4 py-6 text-muted ring-1 ring-border">
            {t("shell.loadingSession")}
          </p>
        ) : (
          children
        )}
      </main>

      <footer className="mt-auto border-t border-border bg-surface-muted/60 px-4 py-4 sm:px-6">
        <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center gap-2 sm:flex-row sm:gap-3">
          <BrandLogo href={false} size="sm" className="opacity-90" />
          <p className="text-sm text-muted">v{PANEL_VERSION}</p>
        </div>
      </footer>
    </div>
  )
}
