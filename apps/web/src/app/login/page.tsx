"use client"

import { FormEvent, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { PANEL_VERSION } from "@marcternos/shared"
import { BrandLogo } from "@/components/brand-logo"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { Button } from "@/components/ui/button"
import { Field, Input } from "@/components/ui/field"

export default function LoginPage() {
  const router = useRouter()
  const { refresh, isLoading, me } = useAuth()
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
        setError("Inicio de sesión correcto, pero no se pudo cargar /api/me")
        return
      }

      router.replace("/")
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError("No se pudo iniciar sesión. Revisa email y contraseña.")
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-4 py-12 sm:px-6">
        <div className="space-y-3 text-center">
          <div className="flex justify-center">
            <BrandLogo href={false} size="lg" priority />
          </div>
          <p className="font-[family-name:var(--font-display)] text-lg font-medium tracking-tight text-stone-800 sm:text-xl">
            Tu panel de casa
          </p>
          <p className="text-stone-600">
            Entra para cuidar tus mundos Minecraft en casa.
          </p>
        </div>

        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="space-y-4 rounded-2xl bg-white/80 p-6 shadow-sm ring-1 ring-stone-200"
          aria-label="Formulario de inicio de sesión"
        >
          <Field label="Email" htmlFor="email">
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="tu@casa.local"
            />
          </Field>

          <Field label="Contraseña" htmlFor="password">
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
            aria-label="Iniciar sesión"
          >
            {isSubmitting ? "Entrando…" : "Entrar"}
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
