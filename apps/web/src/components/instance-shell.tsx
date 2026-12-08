"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Archive,
  ArrowLeft,
  FolderOpen,
  Gauge,
  LogOut,
  Play,
  Puzzle,
  RotateCw,
  ScrollText,
  Settings2,
  SlidersHorizontal,
  Square,
  Users
} from "lucide-react"
import { BrandLogo } from "@/components/brand-logo"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { useInstance } from "@/components/instance-provider"
import { useI18n } from "@/i18n/locale-provider"
import { useAuth } from "@/lib/auth-context"
import { INSTANCE_SOFTWARE_LABELS } from "@/lib/types"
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
  const { me, signOut, isLoading } = useAuth()
  const { t } = useI18n()
  const {
    instanceId,
    instance,
    error,
    busy,
    stats,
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
        <div className="flex flex-col gap-3 p-5 sm:p-6">
          <BrandLogo size="sm" priority />
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[13px] font-bold text-accent-fg transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            tabIndex={0}
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            {t("instance.back")}
          </Link>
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
          {me ? (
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

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border bg-surface/40 px-4 py-4 backdrop-blur sm:px-6 lg:px-10">
          <div className="min-w-0 space-y-1">
            <h1 className="truncate font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {instance?.name ?? t("instance.fallbackTitle")}
            </h1>
            {instance ? (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
                <StatusBadge status={instance.status} />
                <span>
                  {INSTANCE_SOFTWARE_LABELS[instance.software] ??
                    instance.software}{" "}
                  ·{" "}
                  {stats?.displayVersion &&
                  stats.displayVersion !== "—" &&
                  stats.displayVersion.toUpperCase() !== "LATEST"
                    ? stats.displayVersion
                    : instance.version.toUpperCase() === "LATEST"
                      ? t("common.emDash")
                      : instance.version}{" "}
                  · :{instance.mcPort}
                </span>
              </div>
            ) : null}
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
      </div>
    </div>
  )
}
