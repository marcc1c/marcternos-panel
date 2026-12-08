"use client"

import { FormEvent, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { PANEL_VERSION } from "@marcternos/shared"
import { BrandLogo } from "@/components/brand-logo"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { LanguageSwitcher } from "@/i18n/language-switcher"
import { useI18n } from "@/i18n/locale-provider"
import { ThemeSwitcher } from "@/theme/theme-switcher"
import { Button } from "@/components/ui/button"
import { Field, Input } from "@/components/ui/field"

export default function LoginPage() {
  const router = useRouter()
  const { refresh, isLoading, me } = useAuth()
  const { t } = useI18n()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!isLoading && me) {
      router.replace("/")
    }
  }, [isLoading, me, router])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setIsSubmitting(true)

    try {
      await apiFetch("/api/auth/sign-in/email", {
        method: "POST",
        body: { email, password }
      })

      const session = await refresh()

      if (!session) {
        setError(t("login.errorSession"))
        return
      }

      router.replace("/")
    } catch (err) {
      if (err instanceof ApiError) {
        const looksInvalidAuth =
          err.status === 400 ||
          err.status === 401 ||
          /invalid|password|credentials|unauthorized/i.test(
            `${err.code} ${err.message}`
          )
        setError(looksInvalidAuth ? t("login.errorInvalid") : err.message)
      } else {
        setError(t("login.errorGeneric"))
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <div className="flex justify-end gap-2 px-4 pt-4 sm:px-6">
        <ThemeSwitcher />
        <LanguageSwitcher />
      </div>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-4 py-12 sm:px-6">
        <div className="flex justify-center">
          <BrandLogo href={false} size="lg" priority />
        </div>

        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="space-y-4 rounded-2xl bg-surface/80 p-6 shadow-sm ring-1 ring-border backdrop-blur"
          aria-label={t("login.formAria")}
        >
          <Field label={t("common.email")} htmlFor="email">
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={t("login.emailPlaceholder")}
            />
          </Field>

          <Field label={t("login.passwordLabel")} htmlFor="password">
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
            />
          </Field>

          {error ? (
            <p
              className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-fg ring-1 ring-danger-fg/25"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <Button
            type="submit"
            className="w-full"
            disabled={isSubmitting}
            aria-label={t("login.submitAria")}
          >
            {isSubmitting ? t("login.submitting") : t("login.submit")}
          </Button>
        </form>
      </main>

      <footer className="sticky bottom-0 z-20 mt-auto border-t border-border/30 bg-background/35 px-4 py-3 backdrop-blur-md">
        <div className="flex flex-col items-center justify-center gap-2 opacity-80 sm:flex-row sm:gap-3">
          <BrandLogo href={false} size="sm" className="opacity-70" />
          <p className="text-xs text-muted">v{PANEL_VERSION}</p>
        </div>
      </footer>
    </div>
  )
}
