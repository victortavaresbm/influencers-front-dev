// The Campaigns list: filters as the API takes them and rows as the page
// shows them. Demo logins build the same rows from the local campaigns.
// Pure, for `node --test`.
import type { ApiCampaignStatus, CampaignListItem, CampaignListQuery } from "../api/campaigns"
import type { CampaignStatus } from "../mock-data/campaigns"

export type StatusFilter = "all" | CampaignStatus

export const STATUS_OPTIONS: { key: StatusFilter; label: string }[] = [
  { key: "all", label: "Todas" },
  { key: "em_execucao", label: "Em execução" },
  { key: "aberta", label: "Abertas" },
  { key: "rascunho", label: "Rascunhos" },
  { key: "concluida", label: "Concluídas" },
  { key: "cancelada", label: "Canceladas" },
  { key: "arquivada", label: "Arquivadas" },
]

const TO_API: Record<CampaignStatus, ApiCampaignStatus> = {
  rascunho: "DRAFT",
  aberta: "OPEN",
  em_execucao: "RUNNING",
  concluida: "FINISHED",
  cancelada: "CANCELLED",
  arquivada: "ARCHIVED",
}

const FROM_API: Record<string, CampaignStatus> = Object.fromEntries(
  Object.entries(TO_API).map(([key, value]) => [value, key as CampaignStatus])
)

// What a card and a table row show. The list has no Creators count nor result
// numbers (spend, reach, ROI).
export interface CampaignRow {
  id: string
  name: string
  coverUrl?: string
  status: CampaignStatus
  startDate: string
  endDate: string
  href: string
}

// One page holds what a Marca has today; "Carregar mais" asks for the next.
export const PAGE_SIZE = 100

export function campaignListQuery(input: { query: string; status: StatusFilter; page?: number }): CampaignListQuery {
  const query: CampaignListQuery = {}
  const q = input.query.trim()
  if (q) query.q = q
  if (input.status !== "all") query.status = TO_API[input.status]
  if (input.page) query.page = input.page
  query.size = PAGE_SIZE
  return query
}

// A draft opens in the wizard, which loads it by id; a published Campaign
// opens in its page, with the Creators who asked or are in. Without the
// status, the wizard, which opens any Campaign.
export function campaignHref(id: string, status = "DRAFT") {
  if (status === "DRAFT") return `/campaigns/create?id=${encodeURIComponent(id)}`
  return `/campaigns/${encodeURIComponent(id)}`
}

export function rowFromApi(item: CampaignListItem): CampaignRow {
  return {
    id: item.id,
    name: item.name?.trim() || "Campanha sem nome",
    coverUrl: item.coverUrl ?? undefined,
    status: FROM_API[item.status] ?? "rascunho",
    startDate: item.startDate ?? "",
    endDate: item.endDate ?? "",
    href: campaignHref(item.id, item.status),
  }
}

export type EmptyKind = "none-yet" | "search" | "period" | "status"

export function emptyKind(filters: { search: boolean; period: boolean; status: boolean }): EmptyKind {
  if (filters.search) return "search"
  if (filters.period) return "period"
  if (filters.status) return "status"
  return "none-yet"
}
