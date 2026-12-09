"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { Section, formatDate, useAdminAction, useAdminError } from "@/components/admin/admin-ui"
import {
  LEAD_STATUSES,
  adminApi,
  joinFreeQuotas,
  leadSeals,
  type BrandLead,
  type BrandLeadDetail,
  type LeadSeal,
  type LeadStatus,
} from "@/lib/api/admin"
import { meContext } from "@/lib/api/client"
import type { DemoRequest } from "@/lib/api/demo-request"
import { useI18n, type MessageKey } from "@/lib/i18n"

const STATUS_LABELS: Record<LeadStatus, string> = {
  lead: "Lead",
  demo_requested: "Demo pedida",
  released: "Liberada",
  not_released: "Não liberada",
}

const SEAL_LABELS: Record<LeadSeal, string> = {
  free_email: "E-mail gratuito",
  agency: "Agência",
}

const ALL = "all"
type Filter = LeadStatus | typeof ALL
type LeadRow = ReturnType<typeof joinFreeQuotas>[number]

// The demo answers in the form's order; choices take the form's labels.
const ANSWER_FIELDS: [keyof DemoRequest, string, "text" | "option" | "range"][] = [
  ["role", "Cargo", "text"],
  ["segment", "Segmento", "text"],
  ["salesChannel", "Onde vende", "option"],
  ["salesChannelOther", "Outro canal", "text"],
  ["worksWithCreators", "Trabalha com creators", "option"],
  ["creatorsRange", "Quantos creators", "range"],
  ["currentManagement", "Como gerencia hoje", "text"],
  ["mainChallenge", "Maior desafio", "text"],
  ["goal", "Objetivo", "text"],
  ["startWithin", "Quando quer começar", "option"],
  ["revenueRange", "Faturamento online por mês (R$)", "range"],
  ["ordersRange", "Pedidos por mês", "range"],
  ["averageTicketRange", "Ticket médio (R$)", "range"],
  ["creatorBudgetRange", "Verba mensal para creators (R$)", "range"],
  ["referralSource", "Como conheceu", "option"],
]

// "11222333000181" → "11.222.333/0001-81"
function formatCnpj(cnpj: string) {
  return cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
}

function statusVariant(status: LeadStatus) {
  if (status === "released") return "default"
  if (status === "not_released") return "destructive"
  return status === "demo_requested" ? "secondary" : "outline"
}

function origin(lead: BrandLead) {
  const utm = [lead.utm.source, lead.utm.medium, lead.utm.campaign].filter(Boolean).join(" / ")
  return utm || lead.source || "Direto"
}

// The Marca leads (flow 4 of the self sign-up): situation, sign-up data,
// demo answers, origin and free quota usage. The rows hold CNPJ, WhatsApp
// and e-mail, so they live in this component's state only: never in the
// admin registry nor localStorage.
export function LeadsPanel() {
  const { run, busy, getToken } = useAdminAction()
  const errorMessage = useAdminError()
  const [filter, setFilter] = useState<Filter>(ALL)
  const [rows, setRows] = useState<LeadRow[]>([])
  const [nextCursor, setNextCursor] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [detail, setDetail] = useState<BrandLeadDetail | null>(null)
  // Only the latest request lands: a slow page never overwrites a newer filter.
  const latest = useRef(0)

  // Reads one page and its quota usage; null when the page failed (toasted).
  const fetchPage = useCallback(
    async (status: Filter, cursor?: string) => {
      try {
        const ctx = await meContext(getToken)
        const page = await adminApi.listBrandLeads(ctx, { status: status === ALL ? undefined : status, cursor })
        // Without the quota the list still shows; the toast tells what failed.
        const quotas = await adminApi.listFreeQuotas(ctx, page.leads.map((lead) => lead.id)).catch((err: unknown) => {
          toast.add({ type: "error", title: errorMessage(err) })
          return []
        })
        return { rows: joinFreeQuotas(page.leads, quotas), nextCursor: page.nextCursor }
      } catch (err) {
        toast.add({ type: "error", title: errorMessage(err) })
        return null
      }
    },
    [errorMessage, getToken]
  )

  const land = useCallback((request: number, append: boolean, page: Awaited<ReturnType<typeof fetchPage>>) => {
    if (request !== latest.current) return
    setLoading(false)
    if (!page) return
    setRows((current) => (append ? [...current, ...page.rows] : page.rows))
    setNextCursor(page.nextCursor)
  }, [])

  useEffect(() => {
    const request = ++latest.current
    void fetchPage(ALL).then((page) => land(request, false, page))
  }, [fetchPage, land])

  const load = (status: Filter, cursor?: string) => {
    const request = ++latest.current
    setLoading(true)
    void fetchPage(status, cursor).then((page) => land(request, cursor !== undefined, page))
  }

  const changeFilter = (status: Filter) => {
    setFilter(status)
    setRows([])
    setNextCursor(undefined)
    load(status)
  }

  const open = async (id: string) => {
    const lead = await run("detail", (ctx) => adminApi.getBrandLead(ctx, id))
    if (lead) setDetail(lead)
  }

  return (
    <Section
      title="Marcas lead"
      description="Marcas que se cadastraram sozinhas, da mais recente para a mais antiga. Marcas criadas pelo Admin não aparecem aqui."
    >
      <div className="flex flex-wrap items-center gap-2">
        <Select value={filter} onValueChange={(next) => changeFilter((next as Filter | null) ?? ALL)}>
          <SelectTrigger className="w-48">
            <SelectValue>{(value: Filter) => (value === ALL ? "Todas as situações" : STATUS_LABELS[value])}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as situações</SelectItem>
            {LEAD_STATUSES.map((status) => (
              <SelectItem key={status} value={status}>
                {STATUS_LABELS[status]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" disabled={loading} onClick={() => load(filter)}>
          Recarregar
        </Button>
      </div>

      {!loading && rows.length === 0 ? (
        <p className="text-sm text-zinc-500">Nenhuma Marca lead nesta situação.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Marca</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Dono</TableHead>
              <TableHead>Origem</TableHead>
              <TableHead>Cota usada</TableHead>
              <TableHead>Cadastro</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>
                  <div className="font-medium">{row.name}</div>
                  <div className="text-xs text-zinc-500">{formatCnpj(row.cnpj)}</div>
                </TableCell>
                <TableCell>
                  <Badge variant={statusVariant(row.status)}>{STATUS_LABELS[row.status]}</Badge>
                </TableCell>
                <TableCell>
                  <div>{row.owner.name}</div>
                  <div className="text-xs text-zinc-500">{row.owner.email}</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {leadSeals(row).map((seal) => (
                      <Badge key={seal} variant="outline">
                        {SEAL_LABELS[seal]}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
                <TableCell className="text-xs">{origin(row)}</TableCell>
                <TableCell className="text-xs">
                  {row.freeQuota ? (
                    <>
                      <div>{row.freeQuota.searchesUsed} de {row.freeQuota.searchesUsed + row.freeQuota.searchesLeft} pesquisas</div>
                      <div>{row.freeQuota.profilesUsed} de {row.freeQuota.profilesUsed + row.freeQuota.profilesLeft} perfis</div>
                    </>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell className="text-xs">{formatDate(row.createdAt)}</TableCell>
                <TableCell>
                  <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void open(row.id)}>
                    Ver
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {nextCursor && (
        <Button variant="outline" disabled={loading} onClick={() => load(filter, nextCursor)}>
          Carregar mais
        </Button>
      )}

      <Sheet open={detail !== null} onOpenChange={(isOpen) => !isOpen && setDetail(null)}>
        <SheetContent className="overflow-y-auto">{detail && <LeadDetail lead={detail} />}</SheetContent>
      </Sheet>
    </Section>
  )
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[180px_1fr] gap-2 text-sm">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="break-words">{children || "—"}</dd>
    </div>
  )
}

function LeadDetail({ lead }: { lead: BrandLeadDetail }) {
  const { t } = useI18n()
  const answer = (value: string, kind: "text" | "option" | "range") => {
    if (kind === "text" || !value) return value
    if (kind === "range" && value !== "undisclosed") return value.replace("-", "–")
    return t(`demo.option.${value}` as MessageKey)
  }

  return (
    <>
      <SheetHeader>
        <SheetTitle>{lead.name}</SheetTitle>
        <SheetDescription>
          {STATUS_LABELS[lead.status]} · cadastro em {formatDate(lead.createdAt)}
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-6 px-4 pb-6">
        <section className="space-y-2">
          <h3 className="font-medium">Cadastro</h3>
          <dl className="space-y-1.5">
            <Item label="CNPJ">{formatCnpj(lead.cnpj)}</Item>
            <Item label="Tipo">{lead.kind === "agency" ? "Agência" : "Marca"}</Item>
            <Item label="Site, loja ou Instagram">{lead.website}</Item>
            <Item label="Dono">{lead.owner.name}</Item>
            <Item label="E-mail">
              {lead.owner.email} {lead.freeEmail && <Badge variant="outline">{SEAL_LABELS.free_email}</Badge>}
            </Item>
            <Item label="WhatsApp">{lead.whatsapp}</Item>
            <Item label="Termos">
              {lead.termsVersion}
              {lead.termsAcceptedAt ? `, aceitos em ${formatDate(lead.termsAcceptedAt)}` : ", sem aceite registrado"}
            </Item>
            <Item label="Opt-in de marketing">{lead.marketingOptIn ? "Sim" : "Não"}</Item>
          </dl>
        </section>

        <section className="space-y-2">
          <h3 className="font-medium">Origem</h3>
          <dl className="space-y-1.5">
            <Item label="Referência">{lead.source}</Item>
            <Item label="Página de entrada">{lead.landingPage}</Item>
            <Item label="utm_source">{lead.utm.source}</Item>
            <Item label="utm_medium">{lead.utm.medium}</Item>
            <Item label="utm_campaign">{lead.utm.campaign}</Item>
            <Item label="utm_term">{lead.utm.term}</Item>
            <Item label="utm_content">{lead.utm.content}</Item>
          </dl>
        </section>

        <section className="space-y-2">
          <h3 className="font-medium">Pedido de demonstração</h3>
          {lead.answers ? (
            <dl className="space-y-1.5">
              <Item label="Pedido em">{formatDate(lead.answers.requestedAt)}</Item>
              {ANSWER_FIELDS.map(([field, label, kind]) => {
                const value = lead.answers?.[field]
                return value ? (
                  <Item key={field} label={label}>
                    {answer(value, kind)}
                  </Item>
                ) : null
              })}
            </dl>
          ) : (
            <p className="text-sm text-zinc-500">Ainda não pediu.</p>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="font-medium">Decisões do Admin</h3>
          {lead.decisions.length === 0 ? (
            <p className="text-sm text-zinc-500">Nenhuma ainda.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {lead.decisions.map((decision) => (
                <li key={`${decision.decidedAt}-${decision.action}`}>
                  {formatDate(decision.decidedAt)}: {STATUS_LABELS[decision.action]}
                  {decision.reason && ` (${decision.reason})`}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
