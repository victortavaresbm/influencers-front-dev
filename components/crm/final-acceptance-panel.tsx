"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { AlertTriangle, Upload } from "lucide-react"
import { FinalAcceptanceCommissionRate } from "@/components/crm/creator-commission-rate"
import { CommissionRateHint } from "@/components/onboardings/commission-rate-hint"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { toast } from "@/components/ui/toast"
import { apiErrorMessage } from "@/lib/api/errors"
import {
  getFinalAcceptanceSettings,
  listFinalAcceptances,
  sendFinalAcceptance,
  updateFinalAcceptanceSettings,
  uploadContract,
  type FinalAcceptanceVersion,
} from "@/lib/api/final-acceptance"
import { getOnboarding, type Onboarding } from "@/lib/api/onboardings"
import { useApi } from "@/lib/api/use-api"
import { formatDateBR } from "@/lib/dates"
import type { Locale } from "@/lib/stores/preferences"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { commissionLines } from "@/lib/onboardings/commission"
import { deadlineInvalid, missingFromError, versionOutcome } from "@/lib/onboardings/final-acceptance"
import { isFinal, shouldReload } from "@/lib/onboardings/onboarding"

// The last step of the onboarding: contract, sending and the versions already
// sent. The button always asks the server; the refusal and its list of
// missing items are shown as they come (it never enables from the screen's own
// idea of "complete").
export function FinalAcceptancePanel({
  onboarding,
  onChanged,
}: {
  onboarding: Onboarding
  onChanged: (onboarding: Onboarding) => void
}) {
  const { t, locale } = useI18n()
  const { request } = useApi()
  const [history, setHistory] = useState<FinalAcceptanceVersion[] | null>(null)
  const [historyError, setHistoryError] = useState<unknown>(null)
  const [refused, setRefused] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  const [uploading, setUploading] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const id = onboarding.id
  const locked = isFinal(onboarding.status)
  const hasContract = onboarding.contractMode === "has_contract"

  const loadHistory = useCallback(async () => {
    try {
      setHistory(await listFinalAcceptances(request, id))
      setHistoryError(null)
    } catch (err) {
      setHistoryError(err)
    }
  }, [id, request])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadHistory()
  }, [loadHistory])

  const refresh = async () => {
    const fresh = await getOnboarding(request, id)
    onChanged(fresh)
    return fresh
  }

  const send = async () => {
    if (sending) return
    setSending(true)
    setRefused([])
    try {
      await sendFinalAcceptance(request, id)
      toast.add({ type: "success", title: t("onboarding.final.sent") })
      await refresh()
      await loadHistory()
    } catch (err) {
      setRefused(missingFromError(err))
      toast.add({ type: "error", title: apiErrorMessage(t, err) })
      if (shouldReload(err)) {
        await refresh().catch(() => undefined)
        await loadHistory()
      }
    } finally {
      setSending(false)
    }
  }

  const attach = async (file: File | undefined) => {
    if (!file || uploading) return
    setUploading(true)
    try {
      const attached = await uploadContract(request, id, file)
      onChanged(attached)
      setRefused([])
      toast.add({ type: "success", title: t("onboarding.contract.done") })
      // A new contract supersedes a pending version.
      await loadHistory()
    } catch (err) {
      toast.add({ type: "error", title: apiErrorMessage(t, err) })
    } finally {
      setUploading(false)
      if (picker.current) picker.current.value = ""
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {hasContract && (
        <section className="grid gap-1.5" aria-label={t("onboarding.contract.label")}>
          <Label htmlFor="contract-file">{t("onboarding.contract.file")}</Label>
          <p className="text-sm text-zinc-500">{onboarding.hasContractFile ? t("onboarding.contract.attached") : t("onboarding.contract.none")}</p>
          <Input
            id="contract-file"
            ref={picker}
            type="file"
            accept="application/pdf,.pdf"
            disabled={locked || uploading}
            onChange={(event) => void attach(event.target.files?.[0])}
          />
          {uploading && (
            <p role="status" className="flex items-center gap-1.5 text-sm text-zinc-500">
              <Upload size={14} aria-hidden /> {t("onboarding.contract.uploading")}
            </p>
          )}
        </section>
      )}

      <section className="grid gap-2">
        <p className="text-sm text-zinc-500">{t("onboarding.final.help")}</p>
        {!locked && <FinalAcceptanceCommissionRate key={onboarding.creatorId} creatorId={onboarding.creatorId} />}
        {refused.length > 0 && (
          <div role="alert" className="grid gap-1 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <p>{t("onboarding.final.refused")}</p>
            <ul className="grid gap-1">
              {refused.map((code) => (
                <li key={code} data-refused={code} className="flex items-center gap-1.5">
                  <AlertTriangle size={14} aria-hidden /> {t(`onboarding.missing.${code}` as MessageKey)}
                </li>
              ))}
            </ul>
            {refused.includes("commission_rate") && <CommissionRateHint />}
          </div>
        )}
        <div>
          <Button type="button" disabled={sending || uploading || locked} onClick={() => void send()}>
            {sending ? t("onboarding.final.sending") : t("onboarding.final.send")}
          </Button>
        </div>
      </section>

      <Separator />
      <DeadlineSetting />
      <Separator />

      <section className="grid gap-2" aria-label={t("onboarding.history.title")}>
        <h3 className="text-sm font-medium text-zinc-900">{t("onboarding.history.title")}</h3>
        {historyError ? (
          <p role="alert" className="text-sm text-red-600">{apiErrorMessage(t, historyError)}</p>
        ) : history === null ? (
          <p className="text-sm text-zinc-500">{t("onboarding.loading")}</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-zinc-500">{t("onboarding.history.empty")}</p>
        ) : (
          <ul className="grid gap-2">
            {history.map((item) => (
              <HistoryItem key={item.version} item={item} locale={locale} />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function HistoryItem({ item, locale }: { item: FinalAcceptanceVersion; locale: Locale }) {
  const { t } = useI18n()
  const state = versionOutcome(item)
  const commission = commissionLines(item.commission, undefined, locale)
  const date = (value: string) => (locale === "pt" ? formatDateBR(value.slice(0, 10)) : value.slice(0, 10))
  return (
    <li data-version={item.version} data-outcome={state} className="grid gap-1 rounded-md border px-3 py-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-zinc-900">{t("onboarding.history.version", { version: item.version })}</span>
        <Badge variant={state === "declined" || state === "expired" ? "destructive" : "outline"}>{t(`onboarding.outcome.${state}` as MessageKey)}</Badge>
      </div>
      <p className="text-zinc-500">
        {t("onboarding.history.sentAt", { date: date(item.sentAt) })} · {t("onboarding.history.expiresAt", { date: date(item.expiresAt) })}
      </p>
      <p className="text-zinc-500">
        {t("onboarding.history.sentBy", { who: item.sentBy })} · {item.hasContract ? t("onboarding.history.withContract") : t("onboarding.history.noContract")}
        {item.hasContract && ` · ${t(`onboarding.signature.${item.signatureStatus}` as MessageKey)}`}
      </p>
      {commission.lines.map(({ labelKey, valueKey, vars }) => (
        <p key={labelKey} className="text-zinc-500">
          {t(labelKey)}: {t(valueKey, vars)}
        </p>
      ))}
      {state === "declined" && (
        <p className="text-zinc-700">
          {item.declineReason ? t("onboarding.history.reason", { reason: item.declineReason }) : t("onboarding.history.noReason")}
        </p>
      )}
    </li>
  )
}

function DeadlineSetting() {
  const { t } = useI18n()
  const { request } = useApi()
  const [value, setValue] = useState("")
  const [saving, setSaving] = useState(false)
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    let cancelled = false
    getFinalAcceptanceSettings(request).then(
      (settings) => {
        if (!cancelled) setValue(String(settings.deadlineDays))
      },
      () => undefined
    )
    return () => {
      cancelled = true
    }
  }, [request])

  const days = Number(value)
  const invalid = value.trim() === "" || deadlineInvalid(days)
  const save = async () => {
    setTouched(true)
    if (invalid || saving) return
    setSaving(true)
    try {
      const saved = await updateFinalAcceptanceSettings(request, days)
      setValue(String(saved.deadlineDays))
      toast.add({ type: "success", title: t("onboarding.deadline.saved") })
    } catch (err) {
      toast.add({ type: "error", title: apiErrorMessage(t, err) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="grid gap-1.5">
      <Label htmlFor="deadline-days">{t("onboarding.deadline.label")}</Label>
      <p className="text-sm text-zinc-500">{t("onboarding.deadline.help")}</p>
      <div className="flex items-center gap-2">
        <Input id="deadline-days" type="number" min={7} max={30} className="w-24" value={value} onChange={(event) => setValue(event.target.value)} />
        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => void save()}>
          {t("onboarding.deadline.save")}
        </Button>
      </div>
      {touched && invalid && <p role="alert" className="text-sm text-red-600">{t("onboarding.deadline.invalid")}</p>}
    </section>
  )
}
