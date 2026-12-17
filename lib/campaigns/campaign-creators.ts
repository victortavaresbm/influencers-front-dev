// The Creators tab of a server Campaign: its requests and participants from
// gamification, named by identity, with the seats taken. Pure, so it runs
// under `node --test` without Next. Names are personal data: screen state only.
import type { BrandCreator } from "../api/brand-creators"
import type { CampaignParticipations, CampaignSeats, MarcaParticipation, ParticipationStatus } from "../api/participations"

// Who asked, is in, or was turned away. Who withdrew, left, lost the Vínculo
// or whose request closed with the Campaign is history, not this list.
const SHOWN: ParticipationStatus[] = ["PENDING", "AWAITING_LINK", "SELECTED", "PARTICIPATING", "REJECTED", "REMOVED"]

// What takes a seat (ParticipationState.SEATED in gamification).
const SEATED: ParticipationStatus[] = ["AWAITING_LINK", "SELECTED", "PARTICIPATING"]

export const STATUS_LABEL: Record<ParticipationStatus, string> = {
  PENDING: "Aguardando aprovação",
  AWAITING_LINK: "Aguardando o Vínculo",
  SELECTED: "Selecionado",
  PARTICIPATING: "Participando",
  REJECTED: "Recusado",
  WITHDRAWN: "Desistiu",
  LEFT: "Saiu",
  REMOVED: "Removido",
  LINK_ENDED: "Vínculo encerrado",
  CLOSED: "Encerrado",
}

export type CreatorAction = "approve" | "reject" | "remove"

export const CREATOR_ACTION: Record<CreatorAction, { label: string; confirm: boolean }> = {
  approve: { label: "Aprovar na Campanha", confirm: false },
  reject: { label: "Recusar na Campanha", confirm: false },
  remove: { label: "Remover da Campanha", confirm: true },
}

export interface CampaignCreatorRow {
  id: string
  creatorId: string
  name: string
  handle: string
  status: ParticipationStatus
  statusLabel: string
  // Approving waits for the entry in the Marca (409 entry_not_approved).
  entryApproved: boolean
  updatedAt: string
}

export interface CampaignCreators {
  rows: CampaignCreatorRow[]
  seats: CampaignSeats
}

const firstHandle = (handles: Record<string, string> | undefined) => Object.values(handles ?? {})[0] ?? ""

// Most recently changed first, as the server sends them.
export function buildCampaignCreators(
  campaignId: string,
  loaded: CampaignParticipations,
  creators: BrandCreator[],
): CampaignCreators {
  const byId = new Map(creators.map((creator) => [creator.id, creator]))
  const rows = loaded.items
    .filter((item: MarcaParticipation) => item.campaignId === campaignId && SHOWN.includes(item.status))
    .map((item) => ({
      id: item.id,
      creatorId: item.creatorId,
      name: byId.get(item.creatorId)?.name ?? "",
      handle: firstHandle(byId.get(item.creatorId)?.handles),
      status: item.status,
      statusLabel: STATUS_LABEL[item.status],
      entryApproved: item.entryApproved,
      updatedAt: item.updatedAt,
    }))
  return { rows, seats: loaded.seats }
}

// A finished, cancelled or archived Campaign is read-only (409 campaign_read_only).
export function creatorActions(row: CampaignCreatorRow, options: { readOnly?: boolean } = {}): CreatorAction[] {
  if (options.readOnly) return []
  if (row.status === "PENDING") return row.entryApproved ? ["approve", "reject"] : ["reject"]
  if (row.status === "REJECTED" || row.status === "REMOVED") return ["approve"]
  if (SEATED.includes(row.status)) return ["remove"]
  return []
}

// The status the server answered, and the seat it took or freed, without
// reloading the list.
export function applyStatus(view: CampaignCreators, id: string, status: ParticipationStatus): CampaignCreators {
  const before = view.rows.find((row) => row.id === id)
  if (!before) return view
  const delta = Number(SEATED.includes(status)) - Number(SEATED.includes(before.status))
  return {
    rows: view.rows.map((row) => (row.id === id ? { ...row, status, statusLabel: STATUS_LABEL[status] } : row)),
    seats: { ...view.seats, taken: Math.max(0, view.seats.taken + delta) },
  }
}

export function seatsLabel(seats: CampaignSeats) {
  const taken = seats.taken === 1 ? "1 vaga ocupada" : `${seats.taken} vagas ocupadas`
  if (seats.max === null) return `${taken}, sem limite`
  return `${seats.taken} de ${seats.max} ${seats.max === 1 ? "vaga ocupada" : "vagas ocupadas"}`
}
