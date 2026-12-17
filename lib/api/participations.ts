// The Marca's decisions on who is in its Campaigns (gamification
// participation/controller/ParticipationDecisionController.java). Pure, so it
// runs under `node --test` without Next.
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export type ParticipationStatus =
  | "PENDING"
  | "AWAITING_LINK"
  | "SELECTED"
  | "PARTICIPATING"
  | "REJECTED"
  | "WITHDRAWN"
  | "LEFT"
  | "REMOVED"
  | "LINK_ENDED"
  | "CLOSED"

// CAMPAIGN_FULL: approved with no seat left, still PENDING.
export type ParticipationReason = "CAMPAIGN_FULL" | "APPLICATION_CAP" | "APPLICATION_REJECTED"

// One request or participant (ParticipationListItem.java). The Creator's name
// is not here: identity has it.
export interface MarcaParticipation {
  id: string
  campaignId: string
  campaignName: string
  creatorId: string
  status: ParticipationStatus
  reason: ParticipationReason | null
  // APPLICATION: through an Application to the Marca; LINK: with an active Vínculo.
  origin: "APPLICATION" | "LINK"
  // null when origin is LINK.
  applicationId: string | null
  // Entry approved or Vínculo active: without it approving answers 409 entry_not_approved.
  entryApproved: boolean
  createdAt: string
  updatedAt: string
}

interface ParticipationPage {
  items: MarcaParticipation[]
  page: number
  size: number
  hasNext: boolean
}

export const MARCA_PARTICIPATIONS = "/v1/gamification/marca/participations"

// Guards the loop: 20 pages of 100 are far beyond a Marca's open requests.
const MAX_PAGES = 20

// Every PENDING request of every Campaign, most recently changed first.
export async function listPendingParticipations(request: Request): Promise<MarcaParticipation[]> {
  const items: MarcaParticipation[] = []
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await request<ParticipationPage>("GET", `${MARCA_PARTICIPATIONS}?status=PENDING&page=${page}&size=100`)
    items.push(...(result?.items ?? []))
    if (!result?.hasNext) break
  }
  return items
}

const decisionPath = (id: string, action: "approve" | "reject") => `${MARCA_PARTICIPATIONS}/${encodeURIComponent(id)}/${action}`

// 409 entry_not_approved, campaign_full, campaign_read_only or
// participation_invalid_transition.
export function approveParticipation(request: Request, id: string) {
  return request<{ id: string; campaignId: string; status: ParticipationStatus }>("POST", decisionPath(id, "approve"))
}

// Only this Campaign; the Marca may approve it later.
export function rejectParticipation(request: Request, id: string) {
  return request<{ id: string; campaignId: string; status: ParticipationStatus }>("POST", decisionPath(id, "reject"))
}

// Seats taken (participating or waiting for the Vínculo) and the maximum,
// null when the Campaign has none (CampaignSeats.java).
export interface CampaignSeats {
  taken: number
  max: number | null
}

export interface CampaignParticipations {
  items: MarcaParticipation[]
  seats: CampaignSeats
}

// Every request and participant of one Campaign, with its seats. 404
// campaign_not_found when the Campaign is not this Marca's.
export async function listCampaignParticipations(request: Request, campaignId: string): Promise<CampaignParticipations> {
  const items: MarcaParticipation[] = []
  let seats: CampaignSeats = { taken: 0, max: null }
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await request<ParticipationPage & { seats?: CampaignSeats | null }>(
      "GET",
      `${MARCA_PARTICIPATIONS}?campaignId=${encodeURIComponent(campaignId)}&page=${page}&size=100`,
    )
    items.push(...(result?.items ?? []))
    if (result?.seats) seats = result.seats
    if (!result?.hasNext) break
  }
  return { items, seats }
}

// Frees the seat; the Vínculo with the Marca stays. 409
// participation_invalid_transition outside AWAITING_LINK, SELECTED, PARTICIPATING.
export function removeParticipation(request: Request, id: string) {
  return request<{ id: string; campaignId: string; status: ParticipationStatus }>("POST", `${MARCA_PARTICIPATIONS}/${encodeURIComponent(id)}/remove`)
}
