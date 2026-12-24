// The Marca's Entregas personalizadas as the Creator sees them (gamification
// CreatorDeliveryController, delivery/dto/CreatorDeliveryView.java). Pure, so
// it runs under `node --test` without Next. The creator class acts inside one
// Marca: the request must carry it (X-Marca-Id). Which Entregas exist, the
// situation of a signal and the Campaigns on offer are the server's: nothing
// here computes them.
import type { HttpMethod } from "./client"
import type { MessageKey } from "../i18n"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export type ClaimStatus = "PENDING" | "CONFIRMED" | "REJECTED"

// The Creator's last signal for an Entrega. The comment and the link are never
// echoed back.
export interface DeliveryClaim {
  id: string
  campaignId: string | null
  status: ClaimStatus
  claimedAt: string
  decidedAt: string | null
}

// A Campaign the Creator takes part in that has a Regra for the Entrega.
export interface CampaignChoice {
  id: string
  name: string
  // What this Campaign's Regra gives for the Entrega.
  points: number
}

export interface CustomDelivery {
  factTypeKey: string
  name: string
  // What the Marca gives for it when no Campaign is chosen.
  points: number
  // Null while the Creator never signaled it.
  lastClaim: DeliveryClaim | null
  campaigns: CampaignChoice[]
}

export const CREATOR_CUSTOM_DELIVERIES = "/v1/gamification/creator/custom-deliveries"

// Same limits as the service (DeliveryClaimService).
export const CLAIM_NOTE_MAX = 500
export const CLAIM_LINK_MAX = 2000

export async function listCustomDeliveries(request: Request): Promise<CustomDelivery[]> {
  return (await request<CustomDelivery[] | null>("GET", CREATOR_CUSTOM_DELIVERIES)) ?? []
}

export interface ClaimForm {
  note: string
  link: string
  // Empty or null: no Campaign.
  campaignId: string | null
}

export interface ClaimInput {
  note?: string
  linkUrl?: string
  campaignId?: string
}

// Blank fields are left out: comment, link and Campaign are all optional.
export function claimBody(form: ClaimForm): ClaimInput {
  const note = form.note.trim()
  const linkUrl = form.link.trim()
  return {
    ...(note ? { note } : {}),
    ...(linkUrl ? { linkUrl } : {}),
    ...(form.campaignId ? { campaignId: form.campaignId } : {}),
  }
}

export function claimCustomDelivery(request: Request, factTypeKey: string, form: ClaimForm) {
  return request<DeliveryClaim>("POST", `${CREATOR_CUSTOM_DELIVERIES}/${encodeURIComponent(factTypeKey)}/claims`, claimBody(form))
}

// Waiting for the Marca's decision or already confirmed: no new signal. A
// refused one may be signaled again.
export function canClaim(delivery: Pick<CustomDelivery, "lastClaim">) {
  const status = delivery.lastClaim?.status
  return status === undefined || status === "REJECTED"
}

// The points the Creator gets for signaling with the chosen Campaign: the Regra
// of that Campaign's, or the Entrega's own without one (or one not on offer).
export function pointsFor(delivery: Pick<CustomDelivery, "points" | "campaigns">, campaignId: string | null) {
  return delivery.campaigns.find((campaign) => campaign.id === campaignId)?.points ?? delivery.points
}

export function withClaim(rows: CustomDelivery[], factTypeKey: string, lastClaim: DeliveryClaim) {
  return rows.map((row) => (row.factTypeKey === factTypeKey ? { ...row, lastClaim } : row))
}

const ERROR_KEY = {
  delivery_not_found: "creatorDeliveries.error.notFound",
  delivery_claim_pending: "creatorDeliveries.error.pending",
  delivery_already_confirmed: "creatorDeliveries.error.confirmed",
  link_required: "creatorDeliveries.error.linkRequired",
  opt_in_lapsed: "creatorDeliveries.error.optInLapsed",
  invalid_delivery_claim: "creatorDeliveries.error.invalidClaim",
  invalid_delivery_campaign: "creatorDeliveries.error.invalidCampaign",
} as const satisfies Record<string, MessageKey>

export function deliveryErrorKey(code: string): MessageKey | null {
  return Object.hasOwn(ERROR_KEY, code) ? ERROR_KEY[code as keyof typeof ERROR_KEY] : null
}
