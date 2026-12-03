"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ChevronDown, CircleDot, LayoutGrid, List, Plus, Search, X } from "lucide-react"
import { TopBar } from "@/components/layout/top-bar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { PeriodFilter } from "@/components/ui/period-filter"
import { listCampaigns } from "@/lib/api/campaigns"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import {
  STATUS_OPTIONS,
  campaignListQuery,
  emptyKind,
  rowFromApi,
  type CampaignRow,
  type StatusFilter,
} from "@/lib/campaigns/list"
import { formatDateRangeBR } from "@/lib/dates"
import { ALL_PERIOD, rangeOverlapsPeriod, type PeriodValue } from "@/lib/period"
import { campaignStatusKey, useI18n } from "@/lib/i18n"
import type { Campaign, CampaignStatus } from "@/lib/mock-data/campaigns"
import { useAuthStore } from "@/lib/stores/auth"
import { useCampaignStore } from "@/lib/stores/campaigns"

type CampaignView = "grid" | "list"

const STATUS_VARIANT: Record<CampaignStatus, "default" | "secondary" | "destructive"> = {
  em_execucao: "default",
  aberta: "default",
  rascunho: "secondary",
  concluida: "secondary",
  cancelada: "destructive",
  arquivada: "secondary",
}

// Demo logins list the local campaigns of their organization, filtered here.
function demoRow(campaign: Campaign): CampaignRow {
  return {
    id: campaign.id,
    name: campaign.name,
    coverUrl: campaign.coverImage,
    status: campaign.status,
    startDate: campaign.startDate,
    endDate: campaign.endDate,
    href: `/campaigns/${campaign.id}`,
  }
}

function matchesQuery(row: CampaignRow, query: string) {
  const term = query.trim().toLowerCase()
  if (!term) return true
  return row.name.toLowerCase().includes(term)
}

interface Loaded {
  key: string
  rows: CampaignRow[]
  page: number
  hasNext: boolean
  error: string | null
}

export default function CampaignsPage() {
  const { t } = useI18n()
  const api = useApi()
  const campaigns = useCampaignStore((s) => s.campaigns)
  const user = useAuthStore((s) => s.user)
  const [view, setView] = useState<CampaignView>("grid")
  const [query, setQuery] = useState("")
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState<StatusFilter>("all")
  const [period, setPeriod] = useState<PeriodValue>(ALL_PERIOD)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  // The search goes to the server once the Member stops typing.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), 300)
    return () => clearTimeout(timer)
  }, [query])

  const key = `${search.trim()}|${status}`
  useEffect(() => {
    if (!api.signedIn) return
    let cancelled = false
    listCampaigns(api.request, campaignListQuery({ query: search, status }))
      .then((page) => {
        if (!cancelled) setLoaded({ key, rows: page.items.map(rowFromApi), page: 0, hasNext: page.hasNext, error: null })
      })
      .catch((err) => {
        if (!cancelled) setLoaded({ key, rows: [], page: 0, hasNext: false, error: apiErrorMessage(t, err) })
      })
    return () => {
      cancelled = true
    }
    // key holds search and status; t only formats the error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.signedIn, api.request, key])

  const loadMore = async () => {
    if (!loaded || loadingMore) return
    setLoadingMore(true)
    try {
      const page = await listCampaigns(api.request, campaignListQuery({ query: search, status, page: loaded.page + 1 }))
      setLoaded({ ...loaded, rows: [...loaded.rows, ...page.items.map(rowFromApi)], page: loaded.page + 1, hasNext: page.hasNext })
    } catch (err) {
      setLoaded({ ...loaded, error: apiErrorMessage(t, err) })
    } finally {
      setLoadingMore(false)
    }
  }

  const real = api.signedIn
  const loading = real && loaded?.key !== key
  const sourceRows = real
    ? loaded?.key === key
      ? loaded.rows
      : []
    : campaigns
        .filter((c) => c.organizationId === user?.organizationId)
        .map(demoRow)
        .filter((row) => status === "all" || row.status === status)
        .filter((row) => matchesQuery(row, search))
  const items = sourceRows.filter((row) => rangeOverlapsPeriod(row.startDate, row.endDate, period))
  const statusLabel = STATUS_OPTIONS.find((option) => option.key === status)?.label ?? "Status"
  const error = real && loaded?.key === key ? loaded.error : null

  return (
    <div className="flex flex-1 flex-col">
      <TopBar
        title={t("nav.campaigns")}
        subtitle={loading ? undefined : t("pages.campaignsCount", { count: items.length })}
        actions={
          <Link href="/campaigns/create">
            <Button size="sm">
              <Plus />
              {t("pages.newCampaign")}
            </Button>
          </Link>
        }
      />
      <div className="p-6">
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="outline"
                      className="px-3 font-normal"
                      aria-pressed={status !== "all"}
                      aria-label="Status da campanha"
                    />
                  }
                >
                  <CircleDot data-icon="inline-start" />
                  {status === "all" ? "Status" : statusLabel}
                  <ChevronDown data-icon="inline-end" className="text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="min-w-52">
                  <DropdownMenuRadioGroup value={status} onValueChange={(value) => setStatus(value as StatusFilter)}>
                    {STATUS_OPTIONS.map((option) => (
                      <DropdownMenuRadioItem key={option.key} value={option.key}>
                        {option.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <PeriodFilter value={period} onChange={setPeriod} />
            </div>
            <div className="flex items-center gap-2">
              <InputGroup className="w-full sm:w-60">
                <InputGroupAddon>
                  <Search />
                </InputGroupAddon>
                <InputGroupInput
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Buscar campanha"
                  aria-label="Buscar campanha"
                />
                {query && (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton size="icon-xs" aria-label="Limpar busca" onClick={() => setQuery("")}>
                      <X />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>
              <div className="flex h-8 shrink-0 items-center overflow-hidden rounded-lg border border-border" role="group" aria-label="Visualização">
                <Button
                  type="button"
                  variant={view === "grid" ? "default" : "ghost"}
                  className="h-full rounded-none px-2.5"
                  aria-label="Ver em grade"
                  aria-pressed={view === "grid"}
                  onClick={() => setView("grid")}
                >
                  <LayoutGrid />
                  Grade
                </Button>
                <Button
                  type="button"
                  variant={view === "list" ? "default" : "ghost"}
                  className="h-full rounded-none border-l border-border px-2.5"
                  aria-label="Ver em lista"
                  aria-pressed={view === "list"}
                  onClick={() => setView("list")}
                >
                  <List />
                  Lista
                </Button>
              </div>
            </div>
          </div>

          {error ? (
            <p className="mb-4 text-sm text-destructive" role="alert">{error}</p>
          ) : null}
          {loading ? (
            <p className="py-16 text-center text-sm text-muted-foreground">Carregando campanhas…</p>
          ) : items.length === 0 ? (
            error ? null : <EmptyCampaigns search={search.trim().length > 0} period={period.preset !== "all"} status={status !== "all"} />
          ) : view === "grid" ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((campaign) => (
                <CampaignCard key={campaign.id} campaign={campaign} />
              ))}
            </div>
          ) : (
            <CampaignTable items={items} />
          )}
          {real && !loading && loaded?.hasNext ? (
            <div className="mt-4 flex justify-center">
              <Button type="button" variant="outline" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? "Carregando…" : "Carregar mais"}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function initials(name: string) {
  return name.trim().slice(0, 2).toUpperCase() || "—"
}

function CampaignCard({ campaign }: { campaign: CampaignRow }) {
  const { t } = useI18n()

  return (
    <Link
      href={campaign.href}
      className="group block h-full rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Card className="h-full gap-0 py-0 transition-shadow group-hover:shadow-md">
        <div className="relative aspect-[16/10] overflow-hidden bg-muted">
          {campaign.coverUrl ? (
            <img
              src={campaign.coverUrl}
              alt=""
              className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-2xl font-semibold text-muted-foreground">
              {initials(campaign.name)}
            </div>
          )}
          <Badge variant={STATUS_VARIANT[campaign.status]} className="absolute top-3 right-3 shadow-sm ring-1 ring-background/70">
            {t(campaignStatusKey(campaign.status))}
          </Badge>
        </div>
        <CardHeader className="py-4">
          <CardTitle className="line-clamp-2 min-h-12 leading-snug">{campaign.name}</CardTitle>
          <CardDescription className="line-clamp-1 text-xs">
            {formatDateRangeBR(campaign.startDate, campaign.endDate, "Datas a definir")}
          </CardDescription>
        </CardHeader>
      </Card>
    </Link>
  )
}

function CampaignTable({ items }: { items: CampaignRow[] }) {
  const { t } = useI18n()

  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <Table className="min-w-[560px]">
        <TableHeader>
          <TableRow>
            {["Campanha", "Período", "Status"].map((label) => (
              <TableHead key={label}>{label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((campaign) => (
            <TableRow key={campaign.id} className="relative">
              <TableCell className="py-3">
                <Link
                  href={campaign.href}
                  className="flex items-center gap-3 after:absolute after:inset-0 focus-visible:outline-none"
                >
                  <div className="h-10 w-16 shrink-0 overflow-hidden rounded-lg bg-muted">
                    {campaign.coverUrl ? (
                      <img src={campaign.coverUrl} alt="" className="size-full object-cover" />
                    ) : (
                      <div className="flex size-full items-center justify-center text-xs font-semibold text-muted-foreground">
                        {initials(campaign.name)}
                      </div>
                    )}
                  </div>
                  <p className="min-w-0 truncate text-sm font-medium">{campaign.name}</p>
                </Link>
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {formatDateRangeBR(campaign.startDate, campaign.endDate, "Datas a definir")}
              </TableCell>
              <TableCell>
                <Badge variant={STATUS_VARIANT[campaign.status]}>{t(campaignStatusKey(campaign.status))}</Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function EmptyCampaigns({ search, period, status }: { search: boolean; period: boolean; status: boolean }) {
  const kind = emptyKind({ search, period, status })
  const text = {
    "none-yet": ["Nenhuma campanha ainda", "Crie a primeira em Nova campanha."],
    search: ["Nenhuma campanha encontrada", "Tente outro nome ou limpe a busca."],
    period: ["Nenhuma campanha encontrada", "Nenhuma campanha cobre este período."],
    status: ["Nenhuma campanha neste status", "As campanhas deste status aparecem aqui."],
  }[kind]
  return (
    <div className="rounded-xl bg-card px-6 py-16 text-center ring-1 ring-foreground/10">
      <p className="text-sm font-medium">{text[0]}</p>
      <p className="mt-1 text-sm text-muted-foreground">{text[1]}</p>
    </div>
  )
}
