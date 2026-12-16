"use client"

import { useEffect, useState } from "react"
import { Ban, Check, Download, X } from "lucide-react"
import { ActionsMenu } from "@/components/ui/actions-menu"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import {
  applicationAnswers,
  decideApplication,
  exportApplications,
  listApplications,
  type ApplicationAnswers,
  type ReviewedApplication,
  type ReviewFilters,
} from "@/lib/api/application-forms"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { OnboardingSheet } from "@/components/crm/approve-creator-dialog"
import { BlockCreatorDialog } from "@/components/crm/block-creator-dialog"
import { useApi } from "@/lib/api/use-api"
import { formatDateBR } from "@/lib/dates"
import { answerRows, exportColumns, REVIEW_COLUMNS, reviewDecision } from "@/lib/forms/application-review"
import { useI18n, type MessageKey } from "@/lib/i18n"
import type { ApplicationForm, LeadDecision } from "@/lib/mock-data/forms"
import { useCampaignStore } from "@/lib/stores/campaigns"

const DECISION: Record<LeadDecision, { key: MessageKey; variant: "secondary" | "default" | "destructive" }> = {
  pendente: { key: "forms.leads.pending", variant: "secondary" },
  aceito: { key: "forms.leads.accepted", variant: "default" },
  rejeitado: { key: "forms.leads.rejected", variant: "destructive" },
}

const STATUSES = [
  { id: "submitted", key: "forms.leads.pending" },
  { id: "approved", key: "forms.leads.accepted" },
  { id: "rejected", key: "forms.leads.rejected" },
] as const

const COLUMN_LABEL: Record<(typeof REVIEW_COLUMNS)[number], string> = {
  email: "E-mail",
  phone: "Telefone",
  stage: "Etapa",
  origin: "Origem",
  campaignIds: "Campanhas de interesse",
}

// Which columns are hidden is the Member's preference on this browser.
const HIDDEN_KEY = "forms.leads.hiddenColumns"

function storedHidden(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]")
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []
  } catch {
    return []
  }
}

const handleOf = (app: ReviewedApplication) => Object.values(app.handles)[0] ?? app.email

// Applications stay in this screen's state only: they carry personal data.
export function RemoteLeads({ form }: { form: ApplicationForm }) {
  const { t } = useI18n()
  const api = useApi()
  const campaigns = useCampaignStore((state) => state.campaigns)
  const [onboarding, setOnboarding] = useState<{ id: string; name: string } | null>(null)
  const [search, setSearch] = useState("")
  const [filters, setFilters] = useState<ReviewFilters>({ status: "", stage: "", q: "" })
  const [page, setPage] = useState<{ rows: ReviewedApplication[]; cursor?: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hidden, setHidden] = useState<string[]>(storedHidden)
  const [detail, setDetail] = useState<ApplicationAnswers | null>(null)
  const [busy, setBusy] = useState(false)
  const [blocking, setBlocking] = useState<{ id: string; name: string } | null>(null)
  const pages = form.site?.pages ?? []
  const visible = REVIEW_COLUMNS.filter((column) => !hidden.includes(column))
  const labels = { yes: t("forms.yes"), no: t("forms.no"), empty: t("forms.emptyAnswer") }
  const statusLabel = (value: unknown) => {
    const status = STATUSES.find((item) => item.id === value)
    return status ? t(status.key) : "Todos os status"
  }

  useEffect(() => {
    const timer = setTimeout(() => setFilters((current) => (current.q === search ? current : { ...current, q: search })), 300)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    let cancelled = false
    listApplications(api.request, form.id, filters)
      .then((result) => {
        if (cancelled) return
        setPage({ rows: result.applications ?? [], cursor: result.nextCursor })
        setError(null)
      })
      .catch((err) => !cancelled && setError(apiErrorMessage(t, err)))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.request, form.id, filters])

  const loadMore = async () => {
    if (!page?.cursor) return
    try {
      const result = await listApplications(api.request, form.id, filters, page.cursor)
      setPage({ rows: [...page.rows, ...(result.applications ?? [])], cursor: result.nextCursor })
    } catch (err) {
      toast.add({ type: "error", title: apiErrorMessage(t, err) })
    }
  }

  const toggleColumn = (column: string, show: boolean) => {
    const next = show ? hidden.filter((id) => id !== column) : [...hidden, column]
    setHidden(next)
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next))
  }

  const cell = (app: ReviewedApplication, column: (typeof REVIEW_COLUMNS)[number]) => {
    if (column === "stage") return pages.find((item) => item.id === app.stage)?.name ?? app.stage ?? ""
    if (column === "origin") return app.origin === "opportunities" ? "Oportunidades" : app.origin ? "Link público" : ""
    if (column === "campaignIds") return app.campaignIds.map((id) => campaigns.find((item) => item.id === id)?.name ?? "Campanha").join(", ")
    return app[column]
  }

  const openDetail = async (app: ReviewedApplication) => {
    try {
      setDetail(await applicationAnswers(api.request, app.id))
    } catch (err) {
      toast.add({ type: "error", title: apiErrorMessage(t, err) })
    }
  }

  const decide = async (app: ReviewedApplication, decision: "approve" | "reject") => {
    if (busy) return
    setBusy(true)
    try {
      const { status, onboardingId } = await decideApplication(api.request, app.id, decision)
      setPage((current) => current && { ...current, rows: current.rows.map((row) => (row.id === app.id ? { ...row, status } : row)) })
      setDetail((current) => (current?.id === app.id ? { ...current, status } : current))
      toast.add({ type: "success", title: t(decision === "approve" ? "forms.leads.accepted" : "forms.leads.rejected"), description: app.name })
      // Approving opens the onboarding: the Marca fills it in right away.
      if (decision === "approve" && onboardingId) setOnboarding({ id: onboardingId, name: app.name })
    } catch (err) {
      const decided = apiErrorCode(err) === "application_not_pending"
      toast.add({ type: "error", title: decided ? "Esta candidatura já foi decidida. Recarregue a lista." : apiErrorMessage(t, err) })
    } finally {
      setBusy(false)
    }
  }

  const exportCsv = async () => {
    try {
      const csv = await exportApplications(api.request, form.id, filters, exportColumns(REVIEW_COLUMNS, hidden))
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
      const link = document.createElement("a")
      link.href = url
      link.download = `${form.title || "formulario"}-candidaturas.csv`
      link.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      toast.add({ type: "error", title: apiErrorMessage(t, err) })
    }
  }

  const actions = (app: ReviewedApplication) => [
    { label: t("forms.leads.accept"), icon: Check, disabled: busy || app.status !== "submitted", onSelect: () => void decide(app, "approve") },
    { label: t("forms.leads.reject"), icon: X, destructive: true, disabled: busy || app.status !== "submitted", onSelect: () => void decide(app, "reject") },
    { label: t("crm.block.action"), icon: Ban, destructive: true, disabled: busy, onSelect: () => setBlocking({ id: app.creatorId, name: app.name }) },
  ]

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar por nome ou e-mail"
          className="w-full sm:w-64"
          aria-label="Buscar por nome ou e-mail"
        />
        <Select value={filters.stage || "all"} onValueChange={(value) => value && setFilters({ ...filters, stage: value === "all" ? "" : value })}>
          <SelectTrigger className="w-44" aria-label={t("forms.leads.stage")}>
            <SelectValue>{(value) => pages.find((item) => item.id === value)?.name ?? t("forms.leads.allStages")}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("forms.leads.allStages")}</SelectItem>
            {pages.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filters.status || "all"} onValueChange={(value) => value && setFilters({ ...filters, status: value === "all" ? "" : value })}>
          <SelectTrigger className="w-40" aria-label={t("forms.leads.status")}>
            <SelectValue>{(value) => statusLabel(value)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os status</SelectItem>
            {STATUSES.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {t(item.key)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" aria-label={t("forms.leads.columns")} />}>
            {t("forms.leads.columns")}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            {REVIEW_COLUMNS.map((column) => (
              <DropdownMenuCheckboxItem key={column} checked={!hidden.includes(column)} onCheckedChange={(checked) => toggleColumn(column, checked === true)}>
                {COLUMN_LABEL[column]}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={() => void exportCsv()}>
          <Download />
          {t("forms.leads.export")}
        </Button>
      </div>

      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : !page ? null : page.rows.length === 0 ? (
        <p className="py-16 text-center text-sm text-zinc-500">{t("forms.leads.empty")}</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("forms.leads.lead")}</TableHead>
                <TableHead>Nota</TableHead>
                <TableHead>{t("forms.leads.status")}</TableHead>
                <TableHead>{t("forms.leads.date")}</TableHead>
                {visible.map((column) => (
                  <TableHead key={column}>{COLUMN_LABEL[column]}</TableHead>
                ))}
                <TableHead className="w-12">
                  <span className="sr-only">{t("actions.menu")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {page.rows.map((app) => (
                <TableRow
                  key={app.id}
                  className="cursor-pointer"
                  tabIndex={0}
                  onClick={() => void openDetail(app)}
                  onKeyDown={(event) => event.key === "Enter" && void openDetail(app)}
                >
                  <TableCell>
                    <span className="block text-sm font-medium text-zinc-900">{app.name}</span>
                    <span className="block text-xs text-zinc-400">{handleOf(app)}</span>
                  </TableCell>
                  <TableCell className="tabular-nums">{app.score ?? "—"}</TableCell>
                  <TableCell>
                    <StatusBadge status={app.status} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-zinc-500">{formatDateBR(app.createdAt)}</TableCell>
                  {visible.map((column) => (
                    <TableCell key={column} className="max-w-56">
                      <span className="line-clamp-2">{cell(app, column) || "—"}</span>
                    </TableCell>
                  ))}
                  <TableCell onClick={(event) => event.stopPropagation()}>
                    <ActionsMenu items={actions(app)} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {page?.cursor ? (
        <div className="flex justify-center">
          <Button type="button" variant="outline" size="sm" onClick={() => void loadMore()}>
            Carregar mais
          </Button>
        </div>
      ) : null}

      <BlockCreatorDialog creator={blocking} onClose={() => setBlocking(null)} />
      <Sheet open={!!detail} onOpenChange={(next) => !next && setDetail(null)}>
        <SheetContent className="w-full gap-0 p-0">
          {detail ? (
            <>
              <SheetHeader className="border-b border-zinc-200 pr-12">
                <SheetTitle>{detail.name}</SheetTitle>
                <SheetDescription>{handleOf(detail)}</SheetDescription>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusBadge status={detail.status} />
                  <span className="text-xs text-zinc-400">{formatDateBR(detail.createdAt)}</span>
                </div>
              </SheetHeader>
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 text-sm">
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                  <dt className="text-zinc-400">Nota</dt>
                  <dd>{detail.score ?? "—"}</dd>
                  <dt className="text-zinc-400">E-mail</dt>
                  <dd>{detail.email}</dd>
                  <dt className="text-zinc-400">Telefone</dt>
                  <dd>{detail.phone}</dd>
                  {Object.entries(detail.handles).map(([network, handle]) => (
                    <div key={network} className="contents">
                      <dt className="text-zinc-400 capitalize">{network}</dt>
                      <dd>{handle}</dd>
                    </div>
                  ))}
                  <dt className="text-zinc-400">Termos aceitos</dt>
                  <dd>{detail.termsVersion == null ? "Nenhum" : `Versão ${detail.termsVersion}`}</dd>
                  <dt className="text-zinc-400">{COLUMN_LABEL.campaignIds}</dt>
                  <dd>{cell(detail, "campaignIds") || "—"}</dd>
                </dl>
                {answerRows(detail, labels).map((row) => (
                  <div key={row.id}>
                    <p className="text-xs text-zinc-400">{row.title}</p>
                    {row.options.length > 0 ? (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {row.options.map((option) => (
                          <Badge key={option.label} variant={option.chosen ? "default" : "outline"}>
                            {option.label}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-1 text-zinc-800">{row.text}</p>
                    )}
                  </div>
                ))}
              </div>
              <SheetFooter className="flex-row justify-end gap-2 border-t border-zinc-200">
                {actions(detail).map((action) => (
                  <Button
                    key={action.label}
                    type="button"
                    size="sm"
                    variant={action.destructive ? "destructive" : "outline"}
                    disabled={action.disabled}
                    onClick={action.onSelect}
                  >
                    <action.icon />
                    {action.label}
                  </Button>
                ))}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
      <OnboardingSheet
        onboardingId={onboarding?.id ?? null}
        creatorName={onboarding?.name}
        onOpenChange={(open) => {
          if (!open) setOnboarding(null)
        }}
      />
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n()
  const decision = DECISION[reviewDecision(status)]
  return <Badge variant={decision.variant}>{t(decision.key)}</Badge>
}
