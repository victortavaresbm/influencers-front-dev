"use client"
import { useEffect, useRef, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { monthLabel } from "@/lib/api/billing"
import {
  amountLines,
  brandLabel,
  createPayablesReader,
  NO_PAYABLES,
  payableSituation,
  payablesNotice,
  periodView,
  type CreatorPayable,
  type PayableSituation,
} from "@/lib/api/creator-payables"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n, type MessageKey } from "@/lib/i18n"
import type { PeriodValue } from "@/lib/period"
import { formatCents } from "@/lib/sales/sales"

const SITUATION: Record<PayableSituation, { key: MessageKey; className: string }> = {
  released: { key: "payables.released", className: "bg-emerald-50 text-emerald-700" },
  pending: { key: "payables.pending", className: "bg-amber-100 text-amber-800" },
  to_deduct: { key: "payables.toDeduct", className: "bg-red-50 text-red-700" },
  nothing_due: { key: "payables.nothingDue", className: "bg-zinc-100 text-zinc-700" },
  unknown: { key: "payables.unknown", className: "bg-zinc-100 text-zinc-700" },
}

// The Creator's amounts, read once for the two places of the screen that show them.
export function useCreatorPayables() {
  const { request, signedIn } = useApi()
  const [state, setState] = useState(NO_PAYABLES)
  const reader = useRef<ReturnType<typeof createPayablesReader> | null>(null)

  useEffect(() => {
    if (!signedIn) return
    const current = createPayablesReader(request, setState)
    reader.current = current
    current.read()
    return current.stop
  }, [signedIn, request])

  return { ...state, signedIn, loadMore: () => reader.current?.loadMore(), retry: () => reader.current?.retry() }
}

export type CreatorPayables = ReturnType<typeof useCreatorPayables>

function Failure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <div className="grid justify-items-start gap-2">
      <p role="alert" className="text-sm text-red-700">
        {t("payables.failed")} {apiErrorMessage(t, error)}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>{t("marca.retry")}</Button>
    </div>
  )
}

// What shows while there is no amount to list; null once there is.
function usePending(payables: CreatorPayables) {
  const { t } = useI18n()
  const text = (key: MessageKey) => <p className="py-6 text-center text-sm text-zinc-600">{t(key)}</p>
  const notice = payablesNotice(payables.signedIn, payables)
  if (notice === "sign_in") return text("payables.signIn")
  if (notice === "loading") return text("billing.loading")
  if (notice === "failed") return <Failure error={payables.error} onRetry={payables.retry} />
  return notice === "empty" ? text("payables.empty") : null
}

function Heading({ payable, names }: { payable: CreatorPayable; names: CreatorPayables["names"] }) {
  const { t, locale } = useI18n()
  const situation = SITUATION[payableSituation(payable)]
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-zinc-900">{brandLabel(names, payable.marcaId)}</p>
        <p className="text-xs text-zinc-600">{monthLabel(payable.referenceMonth, locale)}</p>
      </div>
      <div className="flex items-center gap-3">
        <Badge variant="outline" className={situation.className}>{t(situation.key)}</Badge>
        <p className="text-base font-semibold tabular-nums text-zinc-900">{formatCents(payable.netCents)}</p>
      </div>
    </div>
  )
}

// The newest months, for the overview. No sum: a negative month comes back
// inside a later one.
export function PayablesOverview({ payables, onSeeAll }: { payables: CreatorPayables; onSeeAll: () => void }) {
  const { t } = useI18n()
  const pending = usePending(payables)
  return (
    <Card className="p-4">
      <h2 className="text-sm font-semibold text-zinc-900">{t("payables.title")}</h2>
      <p className="mt-1 text-xs text-zinc-600">{t("payables.description")}</p>
      {pending ?? (
        <>
          <ul className="divide-y divide-zinc-200">
            {payables.page?.payables.slice(0, 5).map((payable) => (
              <li key={`${payable.marcaId}:${payable.referenceMonth}`} className="py-3">
                <Heading payable={payable} names={payables.names} />
              </li>
            ))}
          </ul>
          <Button type="button" variant="outline" size="sm" className="self-start" onClick={onSeeAll}>
            {t("payables.seeAll")}
          </Button>
        </>
      )}
    </Card>
  )
}

// Every month with its lines and the reason of each adjustment.
export function PayablesList({ payables, period }: { payables: CreatorPayables; period: PeriodValue }) {
  const { t, locale } = useI18n()
  const pending = usePending(payables)
  const { page, names, error, busy, loadMore } = payables
  const { visible, empty } = page ? periodView(page, period) : { visible: [], empty: null }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-zinc-900">{t("payables.title")}</h2>
        <p className="mt-1 text-xs text-zinc-600">{t("payables.description")}</p>
      </div>
      {pending ?? (
        <>
          {empty && (
            <p className="py-6 text-center text-sm text-zinc-600">
              {t(empty === "none" ? "payables.emptyPeriod" : "payables.olderNotLoaded")}
            </p>
          )}
          {visible.map((payable) => (
            <Card key={`${payable.marcaId}:${payable.referenceMonth}`} className="gap-3 p-4">
              <Heading payable={payable} names={names} />
              <ul className="divide-y divide-zinc-200 border-t border-zinc-200">
                {amountLines(payable.lines).map((line, index) => (
                  <li key={index} className="flex items-start justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="text-zinc-900">{t(line.labelKey)}</p>
                      {line.originMonth !== payable.referenceMonth && (
                        <p className="text-xs text-zinc-600">{t("billing.origin", { month: monthLabel(line.originMonth, locale) })}</p>
                      )}
                      {line.reason && <p className="text-xs break-words text-zinc-600">{t("payables.reason", { reason: line.reason })}</p>}
                    </div>
                    <p className="shrink-0 tabular-nums text-zinc-900">{formatCents(line.amountCents)}</p>
                  </li>
                ))}
              </ul>
              {payable.amountsMayChange && <p className="text-xs text-zinc-600">{t("payables.mayChange")}</p>}
              {payableSituation(payable) === "to_deduct" && <p className="text-xs text-zinc-600">{t("payables.toDeductNote")}</p>}
            </Card>
          ))}
          {error ? (
            <Failure error={error} onRetry={payables.retry} />
          ) : (
            page?.nextCursor && (
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={loadMore}>
                {t(busy ? "billing.loading" : "sales.loadMore")}
              </Button>
            )
          )}
        </>
      )}
    </div>
  )
}
