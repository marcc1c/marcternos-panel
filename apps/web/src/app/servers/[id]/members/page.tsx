"use client"

import { FormEvent, useCallback, useEffect, useState } from "react"
import {
  ALL_INSTANCE_ROLES,
  type InstanceRole
} from "@marcternos/shared"
import { useInstance } from "@/components/instance-provider"
import { Button } from "@/components/ui/button"
import { Field, Select } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import {
  canManageInstanceMembers,
  canViewInstanceMembers
} from "@/lib/permissions"
import type {
  InstanceMember,
  InstanceMembersResponse
} from "@/lib/types"

interface MemberCandidate {
  id: string
  email: string
  name: string
}

interface MemberCandidatesResponse {
  users: MemberCandidate[]
}

export default function InstanceMembersPage() {
  const { t } = useI18n()
  const { me } = useAuth()
  const { instanceId, busy, setBusy, setError } = useInstance()
  const canView = canViewInstanceMembers(me, instanceId)
  const canManage = canManageInstanceMembers(me, instanceId)

  const [members, setMembers] = useState<InstanceMember[]>([])
  const [candidates, setCandidates] = useState<MemberCandidate[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [addUserId, setAddUserId] = useState("")
  const [addRole, setAddRole] = useState<InstanceRole>("operator")

  const roleLabel = useCallback(
    (role: InstanceRole) => {
      if (role === "admin") {
        return t("members.roleAdmin")
      }
      if (role === "operator") {
        return t("members.roleOperator")
      }
      return t("members.roleViewer")
    },
    [t]
  )

  const roleHint = useCallback(
    (role: InstanceRole) => {
      if (role === "admin") {
        return t("members.roleAdminHint")
      }
      if (role === "operator") {
        return t("members.roleOperatorHint")
      }
      return t("members.roleViewerHint")
    },
    [t]
  )

  const loadMembers = useCallback(async () => {
    if (!canView) {
      return
    }
    setIsLoading(true)
    setError(null)
    try {
      const data = await apiFetch<InstanceMembersResponse>(
        `/api/instances/${instanceId}/members`
      )
      setMembers(data.members ?? [])
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return
      }
      setError(err instanceof Error ? err.message : t("members.loadError"))
    } finally {
      setIsLoading(false)
    }
  }, [canView, instanceId, setError, t])

  const loadCandidates = useCallback(async () => {
    if (!canManage) {
      return
    }
    try {
      const data = await apiFetch<MemberCandidatesResponse>(
        `/api/instances/${instanceId}/member-candidates`
      )
      setCandidates(data.users ?? [])
    } catch {
      setCandidates([])
    }
  }, [canManage, instanceId])

  useEffect(() => {
    void loadMembers()
    void loadCandidates()
  }, [loadMembers, loadCandidates])

  useEffect(() => {
    if (candidates.length === 0) {
      setAddUserId("")
      return
    }
    setAddUserId((current) =>
      current && candidates.some((user) => user.id === current)
        ? current
        : candidates[0]!.id
    )
  }, [candidates])

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault()
    if (!canManage || !addUserId) {
      return
    }
    setBusy(true)
    setStatus(null)
    setError(null)
    try {
      await apiFetch(`/api/instances/${instanceId}/members/${addUserId}`, {
        method: "PUT",
        body: { role: addRole }
      })
      setStatus(t("members.added"))
      await loadMembers()
      await loadCandidates()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("members.saveError"))
    } finally {
      setBusy(false)
    }
  }

  const handleRoleChange = async (userId: string, role: InstanceRole) => {
    if (!canManage) {
      return
    }
    setBusy(true)
    setStatus(null)
    setError(null)
    try {
      await apiFetch(`/api/instances/${instanceId}/members/${userId}`, {
        method: "PUT",
        body: { role }
      })
      setStatus(t("members.updated"))
      await loadMembers()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("members.saveError"))
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async (member: InstanceMember) => {
    if (
      !canManage ||
      !window.confirm(
        t("members.confirmRemove", { name: member.name || member.email })
      )
    ) {
      return
    }
    setBusy(true)
    setStatus(null)
    setError(null)
    try {
      await apiFetch(`/api/instances/${instanceId}/members/${member.userId}`, {
        method: "DELETE"
      })
      setStatus(t("members.removed"))
      await loadMembers()
      await loadCandidates()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("members.removeError"))
    } finally {
      setBusy(false)
    }
  }

  if (!canView) {
    return (
      <section className="rounded-2xl bg-surface/80 p-5 ring-1 ring-border">
        <p className="text-sm text-muted">{t("members.denied")}</p>
      </section>
    )
  }

  return (
    <section className="space-y-5">
      <div>
        <h2 className="font-[family-name:var(--font-display)] text-xl text-foreground">
          {t("members.title")}
        </h2>
        <p className="mt-1 text-sm text-muted">{t("members.description")}</p>
      </div>

      {status ? (
        <p
          className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent-fg ring-1 ring-accent/30"
          role="status"
        >
          {status}
        </p>
      ) : null}

      {canManage ? (
        <form
          onSubmit={(event) => void handleAdd(event)}
          className="space-y-4 rounded-2xl bg-surface/80 p-5 ring-1 ring-border"
          aria-label={t("members.addAria")}
        >
          <h3 className="text-sm font-medium text-foreground">
            {t("members.addTitle")}
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t("members.user")} htmlFor="member-user">
              <Select
                id="member-user"
                value={addUserId}
                onChange={(event) => setAddUserId(event.target.value)}
                disabled={candidates.length === 0}
              >
                {candidates.length === 0 ? (
                  <option value="">{t("members.pickUser")}</option>
                ) : null}
                {candidates.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name || user.email}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={t("members.role")}
              htmlFor="member-role"
              hint={roleHint(addRole)}
            >
              <Select
                id="member-role"
                value={addRole}
                onChange={(event) =>
                  setAddRole(event.target.value as InstanceRole)
                }
              >
                {ALL_INSTANCE_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {roleLabel(role)}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex items-end">
              <Button
                type="submit"
                disabled={busy || !addUserId || candidates.length === 0}
              >
                {t("members.add")}
              </Button>
            </div>
          </div>
        </form>
      ) : null}

      <div aria-label={t("members.listAria")} className="space-y-3">
        {isLoading ? (
          <p className="rounded-xl bg-surface/70 px-4 py-6 text-muted ring-1 ring-border">
            {t("members.loading")}
          </p>
        ) : null}

        {!isLoading && members.length === 0 ? (
          <div className="rounded-2xl bg-surface/70 px-5 py-10 text-center ring-1 ring-border">
            <p className="text-sm text-muted">{t("members.empty")}</p>
          </div>
        ) : null}

        <ul className="space-y-3">
          {members.map((member) => (
            <li
              key={member.userId}
              className="flex flex-col gap-3 rounded-2xl bg-surface/85 p-4 ring-1 ring-border sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="font-medium text-foreground">
                  {member.name || member.email}
                </p>
                <p className="text-sm text-muted">{member.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canManage ? (
                  <>
                    <Select
                      aria-label={t("members.role")}
                      value={member.role}
                      disabled={busy}
                      onChange={(event) =>
                        void handleRoleChange(
                          member.userId,
                          event.target.value as InstanceRole
                        )
                      }
                    >
                      {ALL_INSTANCE_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {roleLabel(role)}
                        </option>
                      ))}
                    </Select>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      onClick={() => void handleRemove(member)}
                    >
                      {t("common.remove")}
                    </Button>
                  </>
                ) : (
                  <span className="inline-flex rounded-md bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-fg ring-1 ring-accent/30">
                    {roleLabel(member.role)}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
