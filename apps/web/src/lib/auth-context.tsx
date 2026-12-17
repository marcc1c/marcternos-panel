"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react"
import { usePathname, useRouter } from "next/navigation"
import { useI18n } from "@/i18n/locale-provider"
import { ApiError, apiFetch } from "./api"
import type { MeResponse } from "./types"

interface AuthContextValue {
  me: MeResponse | null
  isLoading: boolean
  error: string | null
  authDisabled: boolean
  refresh: () => Promise<MeResponse | null>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const PUBLIC_PATHS = new Set(["/login"])

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const router = useRouter()
  const pathname = usePathname()
  const { t } = useI18n()
  const [me, setMe] = useState<MeResponse | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const authDisabled = Boolean(me?.authDisabled)

  const refresh = useCallback(async () => {
    try {
      const data = await apiFetch<MeResponse>("/api/me")
      setMe(data)
      setError(null)
      return data
    } catch (err) {
      setMe(null)
      if (err instanceof ApiError && err.status === 401) {
        setError(null)
        return null
      }

      const message =
        err instanceof Error ? err.message : t("common.sessionLoadError")
      setError(message)
      return null
    }
  }, [t])

  const signOut = useCallback(async () => {
    if (authDisabled) {
      return
    }

    try {
      await apiFetch("/api/auth/sign-out", { method: "POST", body: {} })
    } catch {
      // Best-effort: still clear local session state
    }

    setMe(null)
    router.replace("/login")
  }, [authDisabled, router])

  useEffect(() => {
    let cancelled = false

    const boot = async () => {
      setIsLoading(true)
      const session = await refresh()

      if (cancelled) {
        return
      }

      const isPublic = PUBLIC_PATHS.has(pathname)

      if (!session && !isPublic) {
        router.replace("/login")
      }

      if (session && pathname === "/login") {
        router.replace("/")
      }

      setIsLoading(false)
    }

    void boot()

    return () => {
      cancelled = true
    }
  }, [pathname, refresh, router])

  const value = useMemo(
    () => ({
      me,
      isLoading,
      error,
      authDisabled,
      refresh,
      signOut
    }),
    [me, isLoading, error, authDisabled, refresh, signOut]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error("useAuth debe usarse dentro de AuthProvider")
  }

  return context
}
