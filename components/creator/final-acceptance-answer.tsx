"use client"

import { useState } from "react"
import { Mail, RefreshCw } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import {
  acceptFinalAcceptance,
  canAnswer,
  declineFinalAcceptance,
  entryMoved,
  needsSignature,
  type BrandEntry,
} from "@/lib/api/brand-entry"
import { commissionLines } from "@/lib/onboardings/commission"
import { missingFromError } from "@/lib/onboardings/final-acceptance"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { formatDateBR } from "@/lib/dates"
import { useI18n, type MessageKey } from "@/lib/i18n"

const MAX_REASON = 1000

// What the Brand sent, with the contract signature and the two answers. The
// buttons exist only while a version waits; each press asks the server, which
// re-checks the signature, the deadline and what is still missing.
export function FinalAcceptanceAnswer({ address, entry, onChanged }: { address: string; entry: BrandEntry; onChanged: () => Promise<void> }) {
  const { t, locale } = useI18n()
  const { request } = useApi()
  const sent = entry.finalAcceptance
  const [busy, setBusy] = useState<"accept" | "decline" | "reload" | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [declining, setDeclining] = useState(false)
  const [reason, setReason] = useState("")
  if (!sent) return null
  const commission = commissionLines(sent.commission, sent.currentCommission, locale, sent.outcome === "accepted")
  const date = (value: string) => (locale === "pt" ? formatDateBR(value.slice(0, 10)) : value.slice(0, 10))
  const row = (label: MessageKey, value: string) => (
    <div key={label} className="flex justify-between gap-3 text-sm">
      <dt className="text-zinc-500">{t(label)}</dt>
      <dd className="text-right font-medium text-zinc-900">{value}</dd>
    </div>
  )

  const run = async (kind: "accept" | "decline", action: () => Promise<unknown>, done: MessageKey) => {
    if (busy) return
    setBusy(kind)
    setError(null)
    try {
      await action()
      toast.add({ type: "success", title: t(done) })
      setDeclining(false)
      setReason("")
      await onChanged()
    } catch (err) {
      setError(err)
      if (entryMoved(apiErrorCode(err))) await onChanged().catch(() => undefined)
    } finally {
      setBusy(null)
    }
  }

  const reload = async () => {
    if (busy) return
    setBusy("reload")
    try {
      await onChanged()
    } finally {
      setBusy(null)
    }
  }

  const waiting = needsSignature(entry)
  const answerable = canAnswer(entry)

  return (
    <div className="grid gap-4">
      <dl className="grid gap-2" aria-label={t("entry.summary.title")}>
        {row("entry.summary.coupon", sent.couponCode)}
        {sent.benefitKind && row("entry.summary.benefit", t(`onboarding.benefit.${sent.benefitKind}` as MessageKey))}
        {sent.benefitNote && row("entry.summary.benefitNote", sent.benefitNote)}
        {sent.noticeChannel && sent.noticeChannel !== "not_applicable" && row("entry.summary.notice", t(`onboarding.notice.${sent.noticeChannel}` as MessageKey))}
        {commission.lines.map(({ labelKey, valueKey, vars }) => row(labelKey, t(valueKey, vars)))}
        {sent.paymentMode && row("entry.summary.payment", t(`onboarding.payment.${sent.paymentMode}` as MessageKey))}
        {row("entry.summary.contract", sent.hasContract ? t("entry.summary.withContract") : t("entry.summary.noContract"))}
        {row("entry.summary.paymentData", sent.paymentDataComplete ? t("entry.summary.paymentDataComplete") : t("entry.summary.paymentDataIncomplete"))}
      </dl>
      {commission.noteKey && (
        <p role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {t(commission.noteKey)}
        </p>
      )}
      <p className="text-xs text-zinc-500">
        {t("entry.summary.version", { version: sent.version })} · {t("entry.summary.expires", { date: date(sent.expiresAt) })}
      </p>

      {sent.hasContract && (
        <section className="grid gap-2 rounded-md border px-3 py-2" aria-label={t("entry.signature.title")}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-zinc-900">{t("entry.signature.title")}</span>
            <Badge variant={sent.signatureStatus === "signed" ? "outline" : "secondary"}>{t(`onboarding.signature.${sent.signatureStatus}` as MessageKey)}</Badge>
          </div>
          {waiting && (
            <p className="flex items-start gap-1.5 text-sm text-zinc-600">
              <Mail size={14} className="mt-0.5 shrink-0" aria-hidden /> {t("entry.signature.help")}
            </p>
          )}
          {sent.signatureStatus !== "signed" && !sent.outcome && (
            <div>
              <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => void reload()}>
                <RefreshCw size={14} aria-hidden /> {t("entry.signature.reload")}
              </Button>
            </div>
          )}
        </section>
      )}

      {error ? (
        <div role="alert" className="grid gap-1 text-sm text-red-600">
          <p>{apiErrorMessage(t, error)}</p>
          {missingFromError(error).length > 0 && (
            <ul className="grid gap-0.5" aria-label={t("onboarding.missing.title")}>
              {missingFromError(error).map((code) => (
                <li key={code} data-missing={code}>
                  {t(`onboarding.missing.${code}` as MessageKey)}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {answerable && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy !== null} onClick={() => void run("accept", () => acceptFinalAcceptance(request, address), "entry.accepted")}>
            {busy === "accept" ? t("entry.accepting") : t("entry.accept")}
          </Button>
          <Button type="button" variant="outline" disabled={busy !== null} onClick={() => setDeclining(true)}>
            {t("entry.decline")}
          </Button>
        </div>
      )}

      <Dialog open={declining} onOpenChange={(open) => !busy && setDeclining(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("entry.decline.confirm")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="decline-reason">{t("entry.decline.reason")}</Label>
            <Textarea id="decline-reason" maxLength={MAX_REASON} value={reason} onChange={(event) => setReason(event.target.value)} />
            <p className="text-xs text-zinc-500">{t("entry.decline.help")}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy !== null} onClick={() => setDeclining(false)}>
              {t("entry.decline.cancel")}
            </Button>
            <Button type="button" variant="destructive" disabled={busy !== null} onClick={() => void run("decline", () => declineFinalAcceptance(request, address, reason), "entry.declined")}>
              {t("entry.decline.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
