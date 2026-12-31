"use client"
import { useEffect, useRef, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { monthLabel } from "@/lib/api/billing"
import { formatRate } from "@/lib/api/commission-terms"
import {
  brandOptions,
  commissionSituation,
  commissionsNotice,
  createCommissionsReader,
  NO_COMMISSIONS,
  showsNormalRate,
  type CommissionTone,
  type CommissionsState,
  type CreatorCommission,
} from "@/lib/api/creator-commissions"
import { brandLabel } from "@/lib/api/creator-payables"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { formatCents } from "@/lib/sales/sales"

const TONE: Record<CommissionTone, string> = {
  calculating: "bg-sky-50 text-sky-700",
  pending: "bg-amber-100 text-amber-800",
  due: "bg-emerald-50 text-emerald-700",
  reversed: "bg-red-50 text-red-700",
  unknown: "bg-zinc-100 text-zinc-700",
}

// Select has no null option: this stands for every Marca.
const ALL = "all"

function useCreatorCommissions() {
  const { request, signedIn } = useApi()
  const [state, setState] = useState(NO_COMMISSIONS)
  const reader = useRef<ReturnType<typeof createCommissionsReader> | null>(null)

  useEffect(() => {
    if (!signedIn) return
    const current = createCommissionsReader(request, setState)
    reader.current = current
    current.start()
    return current.stop
  }, [signedIn, request])

  return {
    state,
    signedIn,
    filter: (marcaId: string | null) => reader.current?.filter(marcaId),
    loadMore: () => reader.current?.loadMore(),
    retry: () => reader.current?.retry(),
  }
}

function Failure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <div className="grid justify-items-start gap-2">
      <p role="alert" className="text-sm text-red-700">
        {t("commissions.failed")} {apiErrorMessage(t, error)}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>{t("marca.retry")}</Button>
    </div>
  )
}

function Commission({ commission, names, campaigns }: { commission: CreatorCommission } & Pick<CommissionsState, "names" | "campaigns">) {
  const { t, locale } = useI18n()
  const situation = commissionSituation(commission.status)
  return (
    <Card className="gap-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-zinc-900">{brandLabel(names, commission.marcaId)}</p>
          <p className="text-xs break-words text-zinc-600">
            {t("commissions.order", { order: commission.orderId })} · {t("commissions.paidOn", { date: new Date(commission.paidAt).toLocaleDateString(locale) })}
          </p>
          {showsNormalRate(commission) && (
            <p className="text-xs text-zinc-600">{t("commissions.rate", { rate: formatRate(commission.rate, locale) })}</p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="outline" className={TONE[situation.tone]}>{t(situation.labelKey)}</Badge>
          {commission.amountCents !== undefined && (
            <p className="text-base font-semibold tabular-nums text-zinc-900">{formatCents(commission.amountCents)}</p>
          )}
        </div>
      </div>
      {!!commission.takenBackCents && (
        <p className="text-xs text-red-700">{t("commissions.takenBack", { value: formatCents(commission.takenBackCents) })}</p>
      )}
      <p className="text-xs text-zinc-600">
        {commission.dueMonth && `${t("commissions.dueMonth", { month: monthLabel(commission.dueMonth, locale) })}. `}
        {t(situation.helpKey)}
      </p>
      {commission.parts.length > 0 && (
        <ul className="divide-y divide-zinc-200 border-t border-zinc-200">
          {commission.parts.map((part, index) => {
            const values = { rate: formatRate(part.rate, locale), base: formatCents(part.baseCents) }
            return (
              <li key={index} className="flex items-start justify-between gap-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="break-words text-zinc-900">
                    {part.campaignId
                      ? t("commissions.campaign", { name: campaigns.get(part.campaignId.toLowerCase()) || part.campaignId.slice(-6) })
                      : t("commissions.outside")}
                  </p>
                  <p className="text-xs text-zinc-600">
                    {part.fixedCents > 0
                      ? t("commissions.calcFixed", { ...values, fixed: formatCents(part.fixedCents) })
                      : t("commissions.calc", values)}
                  </p>
                </div>
                <p className="shrink-0 tabular-nums text-zinc-900">{formatCents(part.amountCents)}</p>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

// The Creator's Comissões of every Marca, or of the one picked.
export function CreatorCommissions() {
  const { t } = useI18n()
  const { state, signedIn, filter, loadMore, retry } = useCreatorCommissions()
  const { page, marcaId, names, campaigns, error, busy } = state
  const notice = commissionsNotice(signedIn, state)
  const brands = brandOptions(state)
  const picked = (value: string) => (value === ALL ? t("commissions.allBrands") : brandLabel(names, value))
  const text = (key: MessageKey) => <p className="py-6 text-center text-sm text-zinc-600">{t(key)}</p>

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">{t("commissions.title")}</h2>
          <p className="mt-1 text-xs text-zinc-600">{t("commissions.description")}</p>
        </div>
        {signedIn && (
          <Select value={marcaId ?? ALL} onValueChange={(value) => filter(!value || value === ALL ? null : String(value))}>
            <SelectTrigger className="w-56" aria-label={t("commissions.brandFilter")}>
              <SelectValue>{(value) => picked(String(value ?? ALL))}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("commissions.allBrands")}</SelectItem>
              {brands.map((brand) => (
                <SelectItem key={brand.id} value={brand.id}>{brand.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      {notice === "sign_in" && text("commissions.signIn")}
      {notice === "loading" && text("billing.loading")}
      {notice === "failed" && <Failure error={error} onRetry={retry} />}
      {notice === "empty" && text("commissions.empty")}
      {notice === "empty_brand" && text("commissions.emptyBrand")}
      {notice === null && (
        <>
          {page?.commissions.map((commission) => (
            <Commission key={commission.commissionId} commission={commission} names={names} campaigns={campaigns} />
          ))}
          {error ? (
            <Failure error={error} onRetry={retry} />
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
