"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useBillingError, useCreatorNames } from "@/components/financial/closing-detail"
import { monthLabel } from "@/lib/api/billing"
import { creatorLabel, listBrandCreators, type BrandCreator } from "@/lib/api/brand-creators"
import { formatRate } from "@/lib/api/commission-terms"
import {
  COMMISSION_STATUSES,
  commissionAmount,
  commissionStatusKey,
  getCommissions,
  isCommissionList,
  type BrandCommission,
  type CommissionFilters,
  type CommissionList,
  type CommissionStatus,
  type CommissionSummary,
} from "@/lib/api/commissions"
import { useActiveBrand } from "@/lib/api/marca"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"
import { formatCents } from "@/lib/sales/sales"

const ALL = "all"

interface Loaded {
  // The filters it answers.
  key: string
  answer: CommissionList | CommissionSummary | null
  error: unknown
}

// The Marca's Comissões. The Dono gets totals and sales; the Gestor, totals
// only. `onDefineRate` is absent when the Marca cannot set a rate.
export function Commissions({ owner, onDefineRate }: { owner: boolean; onDefineRate?: () => void }) {
  const { t } = useI18n()
  const { request } = useApi()
  const errorMessage = useBillingError()
  const [filters, setFilters] = useState<CommissionFilters>({})
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const key = JSON.stringify([owner, filters])

  useEffect(() => {
    let current = true
    getCommissions(request, owner, filters).then(
      (answer) => current && setLoaded({ key, answer, error: null }),
      (error: unknown) => current && setLoaded({ key, answer: null, error }),
    )
    return () => {
      current = false
    }
  }, [request, owner, filters, key])

  // Nothing of other filters on screen: totals and list change together.
  const current = loaded?.key === key ? loaded : null
  const answer = current?.answer
  const list = owner && answer && isCommissionList(answer) ? answer : null

  const loadMore = async () => {
    if (!current || !list?.nextCursor) return
    const from = current
    setLoadingMore(true)
    try {
      const page = await getCommissions(request, owner, filters, list.nextCursor)
      if (!isCommissionList(page)) return
      const merged = { ...page, commissions: [...list.commissions, ...page.commissions] }
      setLoaded((prev) => (prev === from ? { ...from, answer: merged, error: null } : prev))
    } catch (error) {
      setLoaded((prev) => (prev === from ? { ...from, error } : prev))
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <>
      {answer?.rateMissing && onDefineRate && (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {t("brandCommissions.rateMissing")}{" "}
          <Link href="/financial?tab=commission" onClick={onDefineRate} className="font-medium underline underline-offset-2">
            {t("brandCommissions.defineRate")}
          </Link>
        </p>
      )}
      <Filters owner={owner} filters={filters} onChange={setFilters} />
      {current?.error != null && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMessage(current.error)}</p>
      )}
      {!current && <p className="text-sm text-zinc-500">{t("billing.loading")}</p>}
      {answer && <Totals totals={answer.totals} />}
      {list && (list.commissions.length === 0 ? (
        <p className="text-sm text-zinc-500">{t("brandCommissions.empty")}</p>
      ) : (
        <Sales commissions={list.commissions} />
      ))}
      {list?.nextCursor && (
        <Button size="sm" variant="outline" disabled={loadingMore} onClick={loadMore}>{t("brandCommissions.loadMore")}</Button>
      )}
    </>
  )
}

function Filters({ owner, filters, onChange }: { owner: boolean; filters: CommissionFilters; onChange: (next: CommissionFilters) => void }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-wrap items-end gap-3">
      {owner && <CreatorFilter value={filters.creatorId} onChange={(creatorId) => onChange({ ...filters, creatorId })} />}
      <div className="space-y-1">
        <Label>{t("brandCommissions.statusLabel")}</Label>
        <Select
          value={filters.status ?? ALL}
          onValueChange={(value) => onChange({ ...filters, status: value === ALL ? undefined : (value as CommissionStatus) })}
        >
          <SelectTrigger aria-label={t("brandCommissions.statusLabel")} className="w-44">
            <SelectValue>
              {(value: string) => (value === ALL ? t("brandCommissions.allStatuses") : t(commissionStatusKey(value)))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("brandCommissions.allStatuses")}</SelectItem>
            {COMMISSION_STATUSES.map((status) => (
              <SelectItem key={status} value={status}>{t(commissionStatusKey(status))}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="commissions-month">{t("brandCommissions.month")}</Label>
        {/* Browsers without a month picker show a text field: hence the placeholder. */}
        <Input
          id="commissions-month"
          type="month"
          placeholder="2027-03"
          className="w-44"
          value={filters.month ?? ""}
          onChange={(e) => onChange({ ...filters, month: e.target.value || undefined })}
        />
      </div>
    </div>
  )
}

function CreatorFilter({ value, onChange }: { value?: string; onChange: (creatorId?: string) => void }) {
  const { t } = useI18n()
  const { request } = useApi()
  // A suspended Marca is refused its Creators.
  const suspended = useActiveBrand()?.suspended
  const [page, setPage] = useState<{ creators: BrandCreator[]; complete: boolean } | null>(null)

  useEffect(() => {
    if (suspended) return
    let current = true
    // Without the names only the filter is lost.
    listBrandCreators(request)
      .then((found) => current && setPage(found))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [request, suspended])

  // Who only applied never had a Vínculo, so never a Comissão.
  const creators = page?.creators.filter((creator) => creator.linkStatus) ?? []
  const label = (id: string) => {
    const creator = creators.find((item) => item.id === id)
    return creator ? creatorLabel(creator) : t("brandCommissions.allCreators")
  }
  return (
    <div className="space-y-1">
      <Label>{t("brandCommissions.creator")}</Label>
      <Select value={value ?? ALL} onValueChange={(next) => onChange(!next || next === ALL ? undefined : String(next))}>
        <SelectTrigger aria-label={t("brandCommissions.creator")} className="w-56">
          <SelectValue>{(selected: string) => label(selected)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{t("brandCommissions.allCreators")}</SelectItem>
          {creators.map((creator) => (
            <SelectItem key={creator.id} value={creator.id}>{creatorLabel(creator)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {page && !page.complete && <p className="text-xs text-amber-700">{t("brandCommissions.creatorsIncomplete")}</p>}
    </div>
  )
}

function Totals({ totals }: { totals: CommissionSummary["totals"] }) {
  const { t } = useI18n()
  const status = (value: CommissionStatus, count: number, amountCents?: number) => ({
    id: value,
    label: t(commissionStatusKey(value)),
    amountCents,
    sales: count === 1 ? t("brandCommissions.oneSale") : t("brandCommissions.sales", { count }),
  })
  // What was taken back, from sales of any status: the reversed ones are worth zero.
  const { takenBack } = totals
  const cards = [
    status("CALCULATING", totals.calculating.count),
    status("PENDING", totals.pending.count, totals.pending.amountCents),
    status("DUE", totals.due.count, totals.due.amountCents),
    takenBack
      ? {
          id: "TAKEN_BACK",
          label: t("brandCommissions.takenBack"),
          amountCents: takenBack.amountCents,
          sales:
            takenBack.count === 1
              ? t("brandCommissions.oneTakenBackSale")
              : t("brandCommissions.takenBackSales", { count: takenBack.count }),
        }
      : status("REVERSED", totals.reversed.count, totals.reversed.amountCents),
  ]
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map(({ id, label, amountCents, sales }) => (
        <Card key={id} className="gap-1 p-4">
          <p className="text-xs text-zinc-500">{label}</p>
          {amountCents !== undefined && <p className="text-xl font-semibold tabular-nums text-zinc-900">{formatCents(amountCents)}</p>}
          <p className={amountCents === undefined ? "text-xl font-semibold text-zinc-900" : "text-xs text-zinc-500"}>{sales}</p>
        </Card>
      ))}
    </div>
  )
}

function Sales({ commissions }: { commissions: BrandCommission[] }) {
  const { t, locale } = useI18n()
  const name = useCreatorNames(commissions)
  const paidOn = new Intl.DateTimeFormat(locale, { timeZone: "America/Sao_Paulo" })
  return (
    <div className="rounded-xl border border-zinc-200 bg-white">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("brandCommissions.paidAt")}</TableHead>
            <TableHead>{t("brandCommissions.creator")}</TableHead>
            <TableHead>{t("brandCommissions.order")}</TableHead>
            <TableHead className="text-right">{t("brandCommissions.rate")}</TableHead>
            <TableHead className="text-right">{t("brandCommissions.amount")}</TableHead>
            <TableHead>{t("brandCommissions.statusLabel")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {commissions.map((commission) => {
            const amount = commissionAmount(commission)
            return (
              <TableRow key={commission.id}>
                <TableCell>{paidOn.format(new Date(commission.paidAt))}</TableCell>
                <TableCell>{name(commission.creatorId)}</TableCell>
                <TableCell className="whitespace-normal">
                  <p>{commission.orderId}</p>
                  <p className="text-xs capitalize text-zinc-500">{commission.platform}</p>
                  {commission.nativeAffiliate && <Badge variant="outline">{t("brandCommissions.affiliate")}</Badge>}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatRate(commission.rate, locale)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {amount === null ? "—" : formatCents(amount)}
                  {!!commission.takenBackCents && (
                    <p className="text-xs text-red-700">{t("commissions.takenBack", { value: formatCents(commission.takenBackCents) })}</p>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">{t(commissionStatusKey(commission.status))}</Badge>
                  <p className="text-xs text-zinc-500">{monthLabel(commission.month, locale)}</p>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
