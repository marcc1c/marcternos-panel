"use client"

import { FormEvent, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { PANEL_VERSION } from "@marcternos/shared"
import { BrandLogo } from "@/components/brand-logo"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { LanguageSwitcher } from "@/i18n/language-switcher"
import { useI18n } from "@/i18n/locale-provider"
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
        setError(err.message)
      } else {
        setError(t("login.errorGeneric"))
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <div className="flex justify-end px-4 pt-4 sm:px-6">
        <LanguageSwitcher />
      </div>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-4 py-12 sm:px-6">
        <div className="space-y-3 text-center">
          <div className="flex justify-center">
            <BrandLogo href={false} size="lg" priority />
          </div>
          <p className="font-[family-name:var(--font-display)] text-lg font-medium tracking-tight text-stone-800 sm:text-xl">
            {t("login.headline")}
          </p>
          <p className="text-stone-600">{t("login.subtitle")}</p>
        </div>

        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="space-y-4 rounded-2xl bg-white/80 p-6 shadow-sm ring-1 ring-stone-200"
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
              className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200"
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

      <footer className="border-t border-stone-200 bg-[#eef2eb] px-4 py-4">
        <div className="flex flex-col items-center justify-center gap-2 sm:flex-row sm:gap-3">
          <BrandLogo href={false} size="sm" className="opacity-90" />
          <p className="text-sm text-stone-500">v{PANEL_VERSION}</p>
        </div>
      </footer>
    </div>
  )
}
