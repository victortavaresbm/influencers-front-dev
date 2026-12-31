"use client"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { toast } from "@/components/ui/toast"
import { useBillingError } from "@/components/financial/closing-detail"
import {
  commissionChange,
  formatRate,
  getCommissionTerms,
  parseRate,
  rateText,
  saveCommissionTerms,
  type CommissionBase,
  type CommissionChange,
  type CommissionForm,
  type CommissionTerms,
} from "@/lib/api/commission-terms"
import { apiErrorCode } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n, type MessageKey } from "@/lib/i18n"

const BASES: Record<CommissionBase, { label: MessageKey; hint: MessageKey }> = {
  PROGRAM_ITEMS: { label: "commission.base.program", hint: "commission.base.programHint" },
  COUPON_ITEMS: { label: "commission.base.coupon", hint: "commission.base.couponHint" },
}

const UNTOUCHED: CommissionForm = { rate: null, base: null }

// The Marca's default Comissão rate and base, for the Dono and the Gestor.
export function CommissionTermsCard() {
  const { t, locale } = useI18n()
  const { request } = useApi()
  const billingError = useBillingError()
  // undefined while loading.
  const [terms, setTerms] = useState<CommissionTerms>()
  const [form, setForm] = useState(UNTOUCHED)
  const [pending, setPending] = useState<CommissionChange | null>(null)
  const [invalid, setInvalid] = useState(false)
  // Translated on render, so changing the language does not read again.
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  // A second click must not send again.
  const sending = useRef(false)

  useEffect(() => {
    let current = true
    getCommissionTerms(request)
      .then((stored) => current && setTerms(stored))
      .catch((err: unknown) => current && setError(err))
    return () => {
      current = false
    }
  }, [request])

  const errorMessage = (err: unknown) => (apiErrorCode(err) === "module_disabled" ? t("commission.moduleDisabled") : billingError(err))
  const alert = error !== null && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMessage(error)}</p>
  if (!terms) return alert || <p className="text-sm text-zinc-500">{t("billing.loading")}</p>

  const rate = form.rate ?? (terms.defaultRate === null ? "" : rateText(terms.defaultRate, locale))
  const base = form.base ?? terms.base
  const change = (patch: Partial<CommissionForm>) => {
    setForm((current) => ({ ...current, ...patch }))
    setInvalid(false)
    setError(null)
  }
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
  const review = (event: React.FormEvent) => {
    event.preventDefault()
    if ("invalid" in commissionChange(terms, form)) return setInvalid(true)
    void exclusively(async () => {
      // Read again: the confirmation tells what is in force now.
      const stored = await getCommissionTerms(request)
      setTerms(stored)
      const next = commissionChange(stored, form)
      if ("invalid" in next) return setInvalid(true)
      if (next.rate || next.base) return setPending(next)
      setForm(UNTOUCHED)
      toast.add({ type: "info", title: t("commission.unchanged") })
    })
  }
  const save = () =>
    void exclusively(async () => {
      setTerms(await saveCommissionTerms(request, pending!.input))
      setForm(UNTOUCHED)
      setPending(null)
      toast.add({ type: "success", title: t("commission.saved") })
    })

  return (
    <Card className="max-w-lg p-4">
      <form onSubmit={review} noValidate className="space-y-4">
        {terms.defaultRate === null && (
          <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{t("commission.noRate")}</p>
        )}
        <div className="space-y-1">
          <Label htmlFor="commission-rate">{t("commission.rate")}</Label>
          <Input id="commission-rate" inputMode="decimal" readOnly={busy} aria-invalid={invalid} value={rate} onChange={(e) => change({ rate: e.target.value })} />
          {invalid && <p role="alert" className="text-xs text-red-600">{t("commission.rateInvalid")}</p>}
          {parseRate(rate) === "0" && <p className="text-xs text-zinc-500">{t("commission.rateZero")}</p>}
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">{t("commission.base")}</legend>
          <RadioGroup value={base} disabled={busy} onValueChange={(value) => change({ base: value as CommissionBase })}>
            {(Object.keys(BASES) as CommissionBase[]).map((option) => (
              <Label key={option} className="items-start">
                <RadioGroupItem value={option} />
                <span className="space-y-1">
                  <span className="block">{t(BASES[option].label)}</span>
                  <span className="block text-xs font-normal text-zinc-500">{t(BASES[option].hint)}</span>
                </span>
              </Label>
            ))}
          </RadioGroup>
          <p className="text-xs text-zinc-500">{t("commission.base.example")}</p>
        </fieldset>
        {alert}
        <Button type="submit" size="sm" disabled={busy}>{t("commission.save")}</Button>
      </form>
      {pending && (
        <Dialog open onOpenChange={(open) => !open && !busy && setPending(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("commission.confirm.title")}</DialogTitle>
              <DialogDescription>{t("commission.confirm.description")}</DialogDescription>
            </DialogHeader>
            <dl className="space-y-2 text-sm">
              {pending.rate && (
                <div>
                  <dt className="text-zinc-500">{t("commission.rate")}</dt>
                  <dd className="font-medium">
                    {pending.rate.from === null ? t("commission.confirm.noRate") : formatRate(pending.rate.from, locale)} → {formatRate(pending.rate.to, locale)}
                  </dd>
                  {pending.rate.to === "0" && <dd className="text-xs text-zinc-500">{t("commission.rateZero")}</dd>}
                </div>
              )}
              {pending.base && (
                <div>
                  <dt className="text-zinc-500">{t("commission.base")}</dt>
                  <dd className="font-medium">{t(BASES[pending.base.from].label)} → {t(BASES[pending.base.to].label)}</dd>
                </div>
              )}
            </dl>
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => setPending(null)}>{t("billing.cancel")}</Button>
              <Button disabled={busy} onClick={save}>{t("commission.confirm.submit")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  )
}
