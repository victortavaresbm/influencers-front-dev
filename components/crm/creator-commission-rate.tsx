"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"
import {
  creatorRateChange,
  creatorRateInForce,
  formatRate,
  getCommissionTerms,
  parseRate,
  rateText,
  removeCreatorRate,
  saveCreatorRate,
  withCreatorRate,
  type CommissionTerms,
  type CreatorRateChange,
} from "@/lib/api/commission-terms"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"

// The Comissão terms of the Marca, for the screens that show the rate of a
// Creator. Without the finance Módulo there is no Comissão: nothing is shown.
export function useCommissionTerms() {
  const { marcaId, request } = useApi()
  const [terms, setTerms] = useState<CommissionTerms>()
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!marcaId) return
    let cancelled = false
    getCommissionTerms(request).then(
      (stored) => {
        if (cancelled) return
        setTerms(stored)
        setError(null)
      },
      (err: unknown) => {
        if (cancelled) return
        setTerms(undefined)
        setError(apiErrorCode(err) === "module_disabled" ? null : err)
      },
    )
    return () => {
      cancelled = true
      setTerms(undefined)
    }
  }, [marcaId, request, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  return { terms, setTerms, error, retry }
}

export function CommissionTermsError({ commission }: { commission: ReturnType<typeof useCommissionTerms> }) {
  const { t } = useI18n()
  if (!commission.error) return null
  return (
    <div className="grid justify-items-start gap-2">
      <p role="alert" className="text-sm text-red-600">{apiErrorMessage(t, commission.error)}</p>
      <Button type="button" variant="outline" size="sm" onClick={commission.retry}>{t("marca.retry")}</Button>
    </div>
  )
}

// The rate of the Creator before the Final Acceptance is sent. An own rate from
// an older Vínculo shows here too.
export function FinalAcceptanceCommissionRate({ creatorId }: { creatorId: string }) {
  const commission = useCommissionTerms()
  if (!commission.terms) return <CommissionTermsError commission={commission} />
  return <CreatorCommissionRate creatorId={creatorId} terms={commission.terms} onTerms={commission.setTerms} />
}

interface Props {
  creatorId: string
  // Absent where the screen does not know it.
  creatorName?: string
  terms: CommissionTerms
  onTerms: (terms: CommissionTerms) => void
}

// The rate that holds for one Creator, with the action to change it.
export function CreatorCommissionRate(props: Props) {
  const { t, locale } = useI18n()
  const [editing, setEditing] = useState(false)
  const inForce = creatorRateInForce(props.terms, props.creatorId)
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-zinc-700">
        {inForce.kind === "none"
          ? t("commission.creator.none")
          : t(`commission.creator.${inForce.kind}`, { rate: formatRate(inForce.rate, locale) })}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={props.creatorName && t("commission.creator.editName", { name: props.creatorName })}
        onClick={() => setEditing(true)}
      >
        {t("commission.creator.edit")}
      </Button>
      {editing && <RateDialog {...props} onClose={() => setEditing(false)} />}
    </div>
  )
}

function RateDialog({ creatorId, creatorName, terms, onTerms, onClose }: Props & { onClose: () => void }) {
  const { t, locale } = useI18n()
  const { request } = useApi()
  const inForce = creatorRateInForce(terms, creatorId)
  const [rate, setRate] = useState(inForce.kind === "own" ? rateText(inForce.rate, locale) : "")
  const [pending, setPending] = useState<CreatorRateChange | null>(null)
  const [invalid, setInvalid] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  // A second click must not send again.
  const sending = useRef(false)

  const exclusively = async (send: () => Promise<void>) => {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setError(null)
    try {
      await send()
    } catch (err) {
      setPending(null)
      if (apiErrorCode(err) === "commission_rate_invalid") setInvalid(true)
      else setError(err)
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  // `typed` null goes back to the default.
  const review = (typed: string | null) => {
    if (typed !== null && parseRate(typed) === null) return setInvalid(true)
    setInvalid(false)
    void exclusively(async () => {
      // Read again: the confirmation tells what is in force now.
      const stored = await getCommissionTerms(request)
      onTerms(stored)
      const next = creatorRateChange(stored, creatorId, typed)
      if (next && "invalid" in next) return setInvalid(true)
      if (next) return setPending(next)
      toast.add({ type: "info", title: t("commission.unchanged") })
      onClose()
    })
  }

  const save = () =>
    void exclusively(async () => {
      let saved = null
      if (pending!.own === null) await removeCreatorRate(request, creatorId)
      else saved = await saveCreatorRate(request, creatorId, pending!.own)
      onTerms(withCreatorRate(terms, creatorId, saved))
      toast.add({ type: "success", title: t("commission.creator.saved") })
      onClose()
    })

  const text = (value: string | null) => (value === null ? t("commission.creator.none") : formatRate(value, locale))
  const message =
    error !== null &&
    (apiErrorCode(error) === "creator_not_visible"
      ? t("commission.creator.notVisible")
      : apiErrorCode(error) === "module_disabled"
        ? t("commission.moduleDisabled")
        : apiErrorMessage(t, error))
  const alert = message && <p role="alert" className="text-sm text-red-600">{message}</p>

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        {pending ? (
          <>
            <DialogHeader>
              <DialogTitle>{t("commission.confirm.title")}</DialogTitle>
              <DialogDescription>{t(pending.from === pending.to ? "commission.creator.same" : "commission.creator.notify")}</DialogDescription>
            </DialogHeader>
            <p className="text-sm font-medium">{text(pending.from)} → {text(pending.to)}</p>
            {pending.to === "0" && <p className="text-xs text-zinc-500">{t("commission.creator.zero")}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setPending(null)}>{t("billing.cancel")}</Button>
              <Button type="button" disabled={busy} onClick={save}>{t("commission.confirm.submit")}</Button>
            </DialogFooter>
          </>
        ) : (
          <form
            noValidate
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              review(rate)
            }}
          >
            <DialogHeader>
              <DialogTitle>{creatorName ? t("commission.creator.title", { name: creatorName }) : t("commission.creator.edit")}</DialogTitle>
            </DialogHeader>
            <div className="grid gap-1">
              <Label htmlFor="creator-commission-rate">{t("commission.creator.input")}</Label>
              <Input
                id="creator-commission-rate"
                inputMode="decimal"
                readOnly={busy}
                aria-invalid={invalid}
                value={rate}
                onChange={(event) => {
                  setRate(event.target.value)
                  setInvalid(false)
                  setError(null)
                }}
              />
              {invalid && <p role="alert" className="text-xs text-red-600">{t("commission.rateInvalid")}</p>}
            </div>
            {alert}
            <DialogFooter>
              {inForce.kind === "own" && (
                <Button type="button" variant="outline" disabled={busy} onClick={() => review(null)}>{t("commission.creator.useDefault")}</Button>
              )}
              <Button type="submit" disabled={busy}>{t("commission.save")}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
