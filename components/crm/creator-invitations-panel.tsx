"use client"
import { useCallback, useEffect, useMemo, useState } from "react"
import { RefreshCw, X } from "lucide-react"
import { ActionsMenu } from "@/components/ui/actions-menu"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { ApiError } from "@/lib/api/client"
import {
  cancelInvitation,
  getInvitationSettings,
  listInvitations,
  resendInvitation,
  saveInvitationSettings,
  type CreatorInvitation,
} from "@/lib/api/creator-invitations"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n, type MessageKey } from "@/lib/i18n"
import {
  DEADLINE_MAX_DAYS,
  DEADLINE_MIN_DAYS,
  canResend,
  effectiveStatus,
  isOpen,
  readDeadline,
  replaceInvitation,
  replaceResent,
  resendAvailableAt,
} from "@/lib/invitations/creator-invitations"

const DATE_LOCALE = { pt: "pt-BR", en: "en-US", es: "es-ES" } as const

const STATUS_KEY: Record<CreatorInvitation["status"], MessageKey> = {
  sent: "invitations.status.sent",
  accepted: "invitations.status.accepted",
  declined: "invitations.status.declined",
  expired: "invitations.status.expired",
  cancelled: "invitations.status.cancelled",
}

// The Marca's Creator invitations: status, resend, cancel and the deadline
// new invitations get. `version` changes when the CRM sent a batch.
export function CreatorInvitationsPanel({ version }: { version: number }) {
  const { t, locale } = useI18n()
  const { marcaId, request } = useApi()
  const [items, setItems] = useState<CreatorInvitation[] | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [days, setDays] = useState("")
  const [deadlineInvalid, setDeadlineInvalid] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [savingDeadline, setSavingDeadline] = useState(false)

  const formatDate = useMemo(() => {
    const format = new Intl.DateTimeFormat(DATE_LOCALE[locale], { dateStyle: "short" })
    return (iso: string) => format.format(new Date(iso))
  }, [locale])

  useEffect(() => {
    if (!marcaId) return
    let cancelled = false
    listInvitations(request).then(
      (list) => {
        if (!cancelled) {
          setItems(list)
          setLoadError(null)
        }
      },
      (err: unknown) => {
        if (!cancelled) setLoadError(err)
      }
    )
    return () => {
      cancelled = true
    }
  }, [marcaId, request, version])

  useEffect(() => {
    if (!marcaId) return
    let cancelled = false
    getInvitationSettings(request).then(
      (settings) => {
        if (!cancelled && settings) setDays(String(settings.deadlineDays))
      },
      // Without the setting the form stays empty; saving still validates it.
      () => undefined
    )
    return () => {
      cancelled = true
    }
  }, [marcaId, request])

  const fail = useCallback(
    (err: unknown) => {
      const at = resendAvailableAt(err)
      const description = at ? t("invitations.error.resendTooSoonAt", { date: formatDate(at) }) : undefined
      toast.add({ type: "error", title: apiErrorMessage(t, err), description })
      // The row on screen is out of date: bring the real list.
      if (err instanceof ApiError && err.code === "invitation_not_active") {
        listInvitations(request).then(setItems, () => undefined)
      }
    },
    [formatDate, request, t]
  )

  const resend = async (invitation: CreatorInvitation) => {
    // The chain already went out twice: the identity would refuse, so say it now.
    if (!canResend(invitation)) {
      toast.add({ type: "error", title: t("invitations.error.resendLimitReached") })
      return
    }
    setBusy(invitation.id)
    try {
      const next = await resendInvitation(request, invitation.id)
      setItems((current) => replaceResent(current ?? [], invitation.id, next))
      toast.add({ type: "success", title: t("invitations.resent", { date: formatDate(next.expiresAt) }) })
    } catch (err) {
      fail(err)
    } finally {
      setBusy(null)
    }
  }

  const cancel = async (invitation: CreatorInvitation) => {
    setBusy(invitation.id)
    try {
      const next = await cancelInvitation(request, invitation.id)
      setItems((current) => replaceInvitation(current ?? [], next))
      toast.add({ type: "success", title: t("invitations.cancelled") })
    } catch (err) {
      fail(err)
    } finally {
      setBusy(null)
    }
  }

  const saveDeadline = async () => {
    const form = readDeadline(days)
    setDeadlineInvalid(!form.ok)
    if (!form.ok) return
    setSavingDeadline(true)
    try {
      const saved = await saveInvitationSettings(request, form.days)
      setDays(String(saved.deadlineDays))
      toast.add({ type: "success", title: t("invitations.deadline.saved") })
    } catch (err) {
      fail(err)
    } finally {
      setSavingDeadline(false)
    }
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="invitation-deadline">{t("invitations.deadline.label")}</Label>
            <Input
              id="invitation-deadline"
              type="number"
              inputMode="numeric"
              min={DEADLINE_MIN_DAYS}
              max={DEADLINE_MAX_DAYS}
              className="w-28"
              value={days}
              aria-invalid={deadlineInvalid}
              onChange={(event) => setDays(event.target.value)}
            />
          </div>
          <Button type="button" size="sm" variant="outline" onClick={saveDeadline} disabled={savingDeadline}>
            {t("invitations.deadline.save")}
          </Button>
        </div>
        <p className={deadlineInvalid ? "mt-2 text-sm text-red-600" : "mt-2 text-sm text-zinc-500"}>
          {deadlineInvalid ? t("invitations.deadline.invalid") : t("invitations.deadline.help")}
        </p>
      </Card>

      <Card className="p-0">
        {loadError ? (
          <p className="p-6 text-sm text-red-600">{apiErrorMessage(t, loadError)}</p>
        ) : items === null ? (
          <p className="p-6 text-sm text-zinc-500">{t("invitations.panel.loading")}</p>
        ) : items.length === 0 ? (
          <p className="p-6 text-sm text-zinc-500">{t("invitations.panel.empty")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("invitations.col.email")}</TableHead>
                <TableHead>{t("invitations.col.status")}</TableHead>
                <TableHead>{t("invitations.col.expires")}</TableHead>
                <TableHead>{t("invitations.col.resends")}</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((invitation) => (
                <TableRow key={invitation.id}>
                  <TableCell>{invitation.email}</TableCell>
                  <TableCell>
                    <Badge variant={isOpen(invitation) ? "default" : "secondary"}>{t(STATUS_KEY[effectiveStatus(invitation)])}</Badge>
                  </TableCell>
                  <TableCell>{formatDate(invitation.expiresAt)}</TableCell>
                  <TableCell>{invitation.resendCount}</TableCell>
                  <TableCell>
                    {isOpen(invitation) && (
                      <ActionsMenu
                        trigger="ellipsis"
                        items={[
                          { label: t("invitations.action.resend"), icon: RefreshCw, onSelect: () => resend(invitation), disabled: busy !== null },
                          { label: t("invitations.action.cancel"), icon: X, onSelect: () => cancel(invitation), destructive: true, disabled: busy !== null },
                        ]}
                      />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  )
}
