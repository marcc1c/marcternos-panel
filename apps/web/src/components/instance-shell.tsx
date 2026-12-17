"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Archive,
  FolderOpen,
  Gauge,
  LogOut,
  Play,
  Puzzle,
  RotateCw,
  ScrollText,
  Settings2,
  Shield,
  SlidersHorizontal,
  Square,
  Users
} from "lucide-react"
import { BrandLogo } from "@/components/brand-logo"
import { Button } from "@/components/ui/button"
import { useInstance } from "@/components/instance-provider"
import { useI18n } from "@/i18n/locale-provider"
import { useAuth } from "@/lib/auth-context"
import { canViewInstanceMembers } from "@/lib/permissions"
import { cn } from "@/lib/utils"

interface NavItem {
  href: string
  label: string
  icon: typeof Gauge
  visible: boolean
  exact?: boolean
}

export function InstanceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { me, signOut, isLoading, authDisabled } = useAuth()
  const { t } = useI18n()
  const {
    instanceId,
    instance,
    error,
    busy,
    canStart,
    canStop,
    canRestart,
    canSeePlayers,
    canSeeFiles,
    canSeeBackups,
    handleStart,
    handleStop,
    handleRestart
  } = useInstance()

  const canSeeMembers = canViewInstanceMembers(me, instanceId)
  const base = `/servers/${instanceId}`

  const navItems: NavItem[] = [
    {
      href: base,
      label: t("instance.tabDashboard"),
      icon: Gauge,
      visible: true,
      exact: true
    },
    {
      href: `${base}/players`,
      label: t("instance.tabPlayers"),
      icon: Users,
      visible: canSeePlayers
    },
    {
      href: `${base}/files`,
      label: t("instance.tabFiles"),
      icon: FolderOpen,
      visible: canSeeFiles
    },
    {
      href: `${base}/backups`,
      label: t("instance.tabBackups"),
      icon: Archive,
      visible: canSeeBackups
    },
    {
      href: `${base}/properties`,
      label: t("instance.tabProperties"),
      icon: SlidersHorizontal,
      visible: true
    },
    {
      href: `${base}/gamerules`,
      label: t("instance.tabGamerules"),
      icon: ScrollText,
      visible: true
    },
    {
      href: `${base}/addons`,
      label: t("instance.tabAddons"),
      icon: Puzzle,
      visible: canSeeFiles
    },
    {
      href: `${base}/settings`,
      label: t("instance.tabConfig"),
      icon: Settings2,
      visible: true
    },
    {
      href: `${base}/members`,
      label: t("instance.tabMembers"),
      icon: Shield,
      visible: canSeeMembers
    }
  ].filter((item) => item.visible)

  const isActive = (item: NavItem) => {
    if (item.exact) {
      return pathname === item.href
    }
    return pathname === item.href || pathname.startsWith(`${item.href}/`)
  }

  return (
    <div className="flex min-h-full flex-1 flex-col lg:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-border bg-background lg:sticky lg:top-0 lg:h-screen lg:w-[250px] lg:border-b-0 lg:border-r">
        <div className="p-5 sm:p-6">
          <BrandLogo size="md" priority />
        </div>

        <nav
          className="flex flex-1 flex-col gap-1.5 overflow-x-auto px-3 pb-4 sm:px-4 lg:overflow-y-auto"
          aria-label={t("instance.navAria")}
        >
          <div className="flex gap-1 lg:flex-col">
            {navItems.map((item) => {
              const Icon = item.icon
              const active = isActive(item)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "instance-nav-link inline-flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 lg:px-4 lg:py-3",
                    active && "is-active"
                  )}
                  aria-current={active ? "page" : undefined}
                  tabIndex={0}
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  {item.label}
                </Link>
              )
            })}
          </div>
        </nav>

        <div
          className="mt-auto flex flex-wrap items-center gap-2 border-t border-border px-4 py-3"
          aria-label={t("instance.panelChromeAria")}
        >
          {me && !authDisabled ? (
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-medium text-muted transition hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              aria-label={t("shell.signOutAria")}
              tabIndex={0}
            >
              <LogOut className="size-3.5" aria-hidden />
              {t("shell.signOut")}
            </button>
          ) : null}
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-4 border-b border-border/50 bg-background/75 px-4 py-4 backdrop-blur-md sm:px-6 lg:px-10">
          <div className="min-w-0">
            <h1 className="truncate font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {instance?.name ?? t("instance.fallbackTitle")}
            </h1>
          </div>

          <div className="glass-card flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2">
            {canStart ? (
              <Button
                size="sm"
                className="bg-emerald-500 text-white hover:bg-emerald-600"
                disabled={busy || instance?.status === "running" || instance?.status === "starting"}
                onClick={() => void handleStart()}
                aria-label={t("instance.startAria")}
              >
                <Play className="size-3.5" aria-hidden />
                {t("instance.start")}
              </Button>
            ) : null}
            {canRestart ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || !instance || instance.status === "stopped"}
                onClick={() => void handleRestart()}
                aria-label={t("instance.restartAria")}
              >
                <RotateCw className="size-3.5" aria-hidden />
                {t("instance.restart")}
              </Button>
            ) : null}
            {canStop ? (
              <Button
                size="sm"
                variant="danger"
                disabled={busy || instance?.status === "stopped" || instance?.status === "stopping"}
                onClick={() => void handleStop()}
                aria-label={t("instance.stopAria")}
              >
                <Square className="size-3.5" aria-hidden />
                {t("instance.stop")}
              </Button>
            ) : null}
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-10">
          {error ? (
            <p
              className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-fg ring-1 ring-danger-fg/25"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          {isLoading ? (
            <p className="glass-card rounded-2xl px-4 py-6 text-muted">
              {t("shell.loadingSession")}
            </p>
          ) : !instance ? (
            <p className="glass-card rounded-2xl px-4 py-6 text-muted">
              {t("instance.loadingInstance")}
            </p>
          ) : (
            children
          )}
        </main>

        <footer className="sticky bottom-0 z-20 border-t border-border/30 bg-background/35 px-4 py-3 backdrop-blur-md sm:px-6 lg:px-10">
          <div className="mx-auto flex w-full max-w-[1400px] items-center justify-center gap-2 opacity-80">
            <BrandLogo href={false} size="sm" className="opacity-70" />
            <p className="text-xs text-muted">marcternos</p>
          </div>
        </footer>
      </div>
    </div>
  )
}
