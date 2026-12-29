"use client"

import { useState, type FormEvent } from "react"
import { PayablesList, PayablesOverview, useCreatorPayables } from "@/components/creator/payables"
import { TopBar } from "@/components/layout/top-bar"
import { useAuthStore } from "@/lib/stores/auth"
import { creatorFor } from "@/lib/mock-data/creators"
import { membershipRoleOf, useMembershipStore } from "@/lib/stores/membership"
import { CAMPAIGNS } from "@/lib/mock-data/campaigns"
import { useCreatorPayoutStore, type PixType, type PayoutAccount } from "@/lib/stores/creator-payout"
import { useCreatorSalesStore } from "@/lib/stores/creator-sales"
import { ALL_PERIOD, type PeriodValue } from "@/lib/period"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { toast } from "@/components/ui/toast"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PeriodFilter } from "@/components/ui/period-filter"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AreaChart, BarChart, type CustomTooltipProps } from "@tremor/react"

type Section = "overview" | "sales" | "payments" | "payout"

const SECTIONS: { id: Section; label: MessageKey }[] = [
  { id: "overview", label: "creatorFinancial.overview" },
  { id: "sales", label: "creatorFinancial.sales" },
  { id: "payments", label: "creatorFinancial.payments" },
  { id: "payout", label: "creatorFinancial.payout" },
]

// CPF and CNPJ are names of Brazilian documents: they read the same in every language.
const PIX_TYPES: { value: PixType; label: "CPF" | "CNPJ" | MessageKey }[] = [
  { value: "cpf", label: "CPF" },
  { value: "cnpj", label: "CNPJ" },
  { value: "email", label: "creatorFinancial.email" },
  { value: "phone", label: "creatorFinancial.cellphone" },
  { value: "random", label: "creatorFinancial.randomKey" },
]

const chartClass =
  "h-56 text-xs [&_.recharts-cartesian-axis-tick_text]:fill-zinc-700 dark:[&_.recharts-cartesian-axis-tick_text]:fill-zinc-100 [&_.recharts-tooltip-cursor]:!fill-transparent"

function money(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(value)
}

function maskKey(value: string) {
  if (value.length <= 4) return value
  return `•••• ${value.slice(-4)}`
}

// "Fev 26", "Feb 26": the short month of the language, without the Portuguese dot.
function monthName(key: string, locale: string) {
  const [year, month] = key.split("-").map(Number)
  const name = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" })
    .format(Date.UTC(year, month - 1, 1))
    .replace(".", "")
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${String(year).slice(2)}`
}

function monthBucket(iso?: string) {
  if (!iso) return null
  const [year, month] = iso.split("-")
  const index = Number(month) - 1
  if (!year || index < 0 || index > 11) return null
  return `${year}-${month}`
}

function RequiredMark() {
  const { t } = useI18n()
  return (
    <>
      <span className="text-red-600" aria-hidden="true">*</span>
      <span className="sr-only">{t("creatorFinancial.required")}</span>
    </>
  )
}

function MoneyTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2 shadow-md">
      <p className="text-xs font-medium text-zinc-700">{label}</p>
      <div className="mt-1.5 space-y-1">
        {payload.map((item) => {
          const value = typeof item.value === "number" ? item.value : Number(item.value)
          if (!Number.isFinite(value)) return null
          const name = String(item.name ?? item.dataKey ?? "")
          return (
            <div key={name} className="flex items-center justify-between gap-6">
              <span className="text-xs text-zinc-600">{name}</span>
              <span className="text-xs font-semibold tabular-nums text-zinc-900">{money(value)}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function emptyDraft(holder: string): PayoutAccount {
  return { pixType: "cpf", pixKey: "", holder, document: "" }
}

export default function CreatorFinancialPage() {
  const { t, locale } = useI18n()
  const user = useAuthStore((state) => state.user)
  const creator = creatorFor(user)
  const roles = useMembershipStore((state) => state.roles)
  const affiliate = membershipRoleOf(creator.id, roles) === "affiliate"
  const account = useCreatorPayoutStore((state) => state.accounts[creator.id])
  const saveAccount = useCreatorPayoutStore((state) => state.saveAccount)

  const [period, setPeriod] = useState<PeriodValue>(ALL_PERIOD)
  const [section, setSection] = useState<Section>("overview")
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<PayoutAccount>(() => emptyDraft(creator.name))
  const payables = useCreatorPayables()

  const commissionRate = creator.totalSales ? (creator.totalCommission ?? 0) / creator.totalSales : 0
  const sales = CAMPAIGNS.flatMap((campaign) => {
    const participant = campaign.participants.find((item) => item.creatorId === creator.id)
    if (!participant || ((participant.revenue ?? 0) <= 0 && (participant.orders ?? 0) <= 0)) return []
    if (affiliate && !participant.couponCode) return []
    const revenue = participant.revenue ?? 0
    return [{
      id: campaign.id,
      campaign: campaign.name,
      brand: campaign.organizationName,
      orders: participant.orders ?? 0,
      revenue,
      commission: Math.round(revenue * commissionRate),
      coupon: participant.couponCode,
      date: participant.lastPost,
    }]
  }).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
  const liveSales = useCreatorSalesStore((state) => state.sales).filter((sale) => sale.creatorId === creator.id)
  const salesWithLive = sales.map((item) => {
    const extra = liveSales.filter((sale) => sale.campaignId === item.id)
    if (extra.length === 0) return item
    return {
      ...item,
      orders: item.orders + extra.length,
      revenue: item.revenue + extra.reduce((sum, sale) => sum + sale.revenue, 0),
      commission: item.commission + extra.reduce((sum, sale) => sum + sale.commission, 0),
    }
  })

  const salesTotal = salesWithLive.reduce((sum, item) => sum + item.revenue, 0)
  const commissionTotal = salesWithLive.reduce((sum, item) => sum + item.commission, 0)
  const totals = new Map<string, { sales: number; commission: number }>()
  const addMonth = (key: string | null, revenue: number, commission: number) => {
    if (!key) return
    const current = totals.get(key) ?? { sales: 0, commission: 0 }
    totals.set(key, { sales: current.sales + revenue, commission: current.commission + commission })
  }
  for (const item of sales) addMonth(monthBucket(item.date), item.revenue, item.commission)
  for (const sale of liveSales) addMonth(monthBucket(sale.at.slice(0, 10)), sale.revenue, sale.commission)

  // The charts name their series after the data keys, so those are translated.
  const monthLabel = t("creatorFinancial.month")
  const brandName = t("creatorFinancial.brand")
  const salesLabel = t("creatorFinancial.sales")
  const commissionLabel = t("creatorFinancial.commission")
  const monthly = [...totals]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, total]) => ({
      [monthLabel]: monthName(key, locale),
      [salesLabel]: total.sales,
      [commissionLabel]: total.commission,
    }))

  const byBrand = [...salesWithLive.reduce((map, item) => {
    const current = map.get(item.brand) ?? { sales: 0, commission: 0 }
    map.set(item.brand, { sales: current.sales + item.revenue, commission: current.commission + item.commission })
    return map
  }, new Map<string, { sales: number; commission: number }>())].map(([brand, total]) => ({
    [brandName]: brand,
    [salesLabel]: total.sales,
    [commissionLabel]: total.commission,
  }))
  const rate = commissionRate > 0 ? ` (${Math.round(commissionRate * 100)}%)` : ""
  const pixLabel = (value: PixType) => {
    const label = PIX_TYPES.find((item) => item.value === value)?.label
    if (!label) return "PIX"
    return label === "CPF" || label === "CNPJ" ? label : t(label)
  }

  const payoutReady = Boolean(draft.pixKey.trim() && draft.holder.trim() && draft.document.trim())
  const showPayoutForm = !account || editing

  const savePayout = (event: FormEvent) => {
    event.preventDefault()
    if (!payoutReady) return
    saveAccount(creator.id, {
      pixType: draft.pixType,
      pixKey: draft.pixKey.trim(),
      holder: draft.holder.trim(),
      document: draft.document.trim(),
    })
    setEditing(false)
    toast.add({
      type: "success",
      title: t("creatorFinancial.pixSaved"),
      description: t("creatorFinancial.pixSavedHelp"),
    })
  }

  return (
    <div className="flex flex-1 flex-col">
      <TopBar
        title={t("pages.financial")}
        subtitle={t(affiliate ? "creatorFinancial.affiliateSubtitle" : "creatorFinancial.subtitle")}
        actions={
          account ? undefined : (
            <Button type="button" size="sm" onClick={() => setSection("payout")}>
              {t("creatorFinancial.addPix")}
            </Button>
          )
        }
      />

      <div className="w-full p-6 xl:px-[200px]">
        <Tabs
          value={section}
          onValueChange={(value) => {
            if (value === "overview" || value === "sales" || value === "payments" || value === "payout") {
              setSection(value)
            }
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <TabsList>
              {SECTIONS.map((item) => (
                <TabsTrigger key={item.id} value={item.id}>
                  {t(item.label)}
                </TabsTrigger>
              ))}
            </TabsList>
            <PeriodFilter value={period} onChange={setPeriod} />
          </div>

          <TabsContent value="overview" className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: t("creatorFinancial.trackedSales"), value: money(salesTotal) },
                  { label: commissionLabel, value: money(commissionTotal) },
                ].map((item) => (
                  <Card key={item.label} className="p-4">
                    <p className="text-xl font-semibold text-zinc-900">{item.value}</p>
                    <p className="mt-0.5 text-xs text-zinc-600">{item.label}</p>
                  </Card>
                ))}
              </div>

              {liveSales.length > 0 && (
                <Card className="p-4">
                  <h2 className="text-sm font-semibold text-zinc-900">{t("creatorFinancial.incoming")}</h2>
                  <p className="mt-1 text-xs text-zinc-600">{t("creatorFinancial.incomingHelp")}</p>
                  <ul className="mt-3 divide-y divide-zinc-200">
                    {liveSales.slice(0, 5).map((sale) => (
                      <li key={sale.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-zinc-900">{sale.product}</p>
                          <p className="text-xs text-zinc-600">
                            {sale.brand} · {t("creatorFinancial.coupon").toLowerCase()} <span className="font-mono font-medium text-zinc-900">{sale.coupon}</span>
                          </p>
                        </div>
                        <p className="shrink-0 text-base font-semibold tabular-nums text-emerald-700">{money(sale.commission)}</p>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              <Card className="p-4">
                <p className="text-sm font-semibold text-zinc-900">{t("creatorFinancial.whereMoneyGoes")}</p>
                <p className="mt-1 text-sm text-zinc-600">
                  {account
                    ? t("creatorFinancial.transferTo", { type: pixLabel(account.pixType), key: maskKey(account.pixKey), holder: account.holder })
                    : t("payables.payoutMissing")}
                </p>
              </Card>

              <Card className="p-4">
                <h2 className="text-sm font-semibold text-zinc-900">{t("creatorFinancial.salesAndCommission")}</h2>
                <p className="mt-1 text-xs text-zinc-600">{t("creatorFinancial.byMonth", { rate })}</p>
                <span className="hidden fill-emerald-500 fill-sky-500 stroke-emerald-500 stroke-sky-500 text-emerald-500 text-sky-500" />
                {monthly.length === 0 ? (
                  <p className="py-16 text-center text-sm text-zinc-600">{t("creatorFinancial.noSales")}</p>
                ) : (
                  <AreaChart
                    className={`mt-4 ${chartClass}`}
                    data={monthly}
                    index={monthLabel}
                    categories={[salesLabel, commissionLabel]}
                    colors={["emerald", "sky"]}
                    valueFormatter={(value) => money(value)}
                    showLegend
                    showGridLines={false}
                    yAxisWidth={72}
                    customTooltip={MoneyTooltip}
                  />
                )}
              </Card>

              <PayablesOverview payables={payables} onSeeAll={() => setSection("payments")} />

              <Card className="p-4">
                <h2 className="text-sm font-semibold text-zinc-900">{t("creatorFinancial.byBrand")}</h2>
                <p className="mt-1 text-xs text-zinc-600">{t("creatorFinancial.byBrandHelp")}</p>
                {byBrand.length === 0 ? (
                  <p className="py-12 text-center text-sm text-zinc-600">{t("creatorFinancial.noCampaignSales")}</p>
                ) : (
                  <BarChart
                    className={`mt-4 ${chartClass}`}
                    data={byBrand}
                    index={brandName}
                    categories={[salesLabel, commissionLabel]}
                    colors={["emerald", "sky"]}
                    valueFormatter={(value) => money(value)}
                    showLegend
                    showGridLines={false}
                    yAxisWidth={72}
                    customTooltip={MoneyTooltip}
                  />
                )}
              </Card>
          </TabsContent>

          <TabsContent value="sales" className="mt-4">
            <Card className="gap-0 p-0">
              <div className="px-4 py-4">
                <h2 className="text-sm font-semibold text-zinc-900">{t("creatorFinancial.history")}</h2>
                <p className="mt-1 text-xs text-zinc-600">
                  {t("creatorFinancial.historyHelp", { rate })}
                </p>
              </div>
              {salesWithLive.length === 0 ? (
                <p className="border-t border-zinc-200 px-4 py-8 text-center text-sm text-zinc-600">
                  {t("creatorFinancial.noSales")}
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("creatorFinancial.campaign")}</TableHead>
                      <TableHead>{t("creatorFinancial.brand")}</TableHead>
                      <TableHead>{t("creatorFinancial.orders")}</TableHead>
                      <TableHead>{t("creatorFinancial.sales")}</TableHead>
                      <TableHead>{t("creatorFinancial.commission")}</TableHead>
                      <TableHead>{t("creatorFinancial.coupon")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {salesWithLive.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-medium text-zinc-900">{item.campaign}</TableCell>
                        <TableCell>{item.brand}</TableCell>
                        <TableCell>{item.orders}</TableCell>
                        <TableCell>{money(item.revenue)}</TableCell>
                        <TableCell>{money(item.commission)}</TableCell>
                        <TableCell>{item.coupon ?? "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>
          </TabsContent>

          <TabsContent value="payments" className="mt-4">
            <PayablesList payables={payables} period={period} />
          </TabsContent>

          <TabsContent value="payout" className="mt-4">
            <Card className="p-5">
              {showPayoutForm ? (
                <form className="space-y-4" onSubmit={savePayout}>
                  <div>
                    <h2 className="text-sm font-semibold text-zinc-900">{t("creatorFinancial.payoutTitle")}</h2>
                    <p className="mt-1 text-sm text-zinc-600">
                      {t("creatorFinancial.payoutHelp")}
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="gap-1">
                        {t("creatorFinancial.keyType")}
                        <RequiredMark />
                      </Label>
                      <Select
                        value={draft.pixType}
                        onValueChange={(value) => {
                          if (value === "cpf" || value === "cnpj" || value === "email" || value === "phone" || value === "random") {
                            setDraft((current) => ({ ...current, pixType: value }))
                          }
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {(value) => pixLabel((value as PixType | null) ?? "cpf")}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {PIX_TYPES.map((item) => (
                            <SelectItem key={item.value} value={item.value}>{pixLabel(item.value)}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="gap-1" htmlFor="pix-key">
                        {t("creatorFinancial.pixKey")}
                        <RequiredMark />
                      </Label>
                      <Input
                        id="pix-key"
                        value={draft.pixKey}
                        onChange={(event) => setDraft((current) => ({ ...current, pixKey: event.target.value }))}
                        placeholder={t("creatorFinancial.pixKeyPlaceholder")}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="gap-1" htmlFor="pix-holder">
                        {t("creatorFinancial.holder")}
                        <RequiredMark />
                      </Label>
                      <Input
                        id="pix-holder"
                        value={draft.holder}
                        onChange={(event) => setDraft((current) => ({ ...current, holder: event.target.value }))}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="gap-1" htmlFor="pix-document">
                        {t("creatorFinancial.taxId")}
                        <RequiredMark />
                      </Label>
                      <Input
                        id="pix-document"
                        value={draft.document}
                        onChange={(event) => setDraft((current) => ({ ...current, document: event.target.value }))}
                        placeholder={t("creatorFinancial.taxIdPlaceholder")}
                        required
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    {account && (
                      <Button type="button" variant="outline" onClick={() => setEditing(false)}>
                        {t("creatorFinancial.cancel")}
                      </Button>
                    )}
                    <Button type="submit" disabled={!payoutReady}>{t("creatorFinancial.save")}</Button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-zinc-900">{t("creatorFinancial.pixRegistered")}</h2>
                      <p className="mt-1 text-sm text-zinc-600">{t("creatorFinancial.pixRegisteredHelp")}</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setDraft(account)
                        setEditing(true)
                      }}
                    >
                      {t("creatorFinancial.change")}
                    </Button>
                  </div>
                  <dl className="grid gap-3 sm:grid-cols-2">
                    {[
                      [t("creatorFinancial.type"), pixLabel(account.pixType)],
                      [t("creatorFinancial.key"), account.pixKey],
                      [t("creatorFinancial.holder"), account.holder],
                      [t("creatorFinancial.document"), account.document],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-xs text-zinc-600">{label}</dt>
                        <dd className="text-sm font-medium text-zinc-900">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
