// The Prêmios of the Pódio as the gamification service answers them
// (prize/controller/PrizeDeliveryController.java and OwnPrizeController.java,
// prize/dto/*). The server decides who won what and in which situation: the
// client only shows it and confirms a delivery. Pure, so it runs under
// `node --test` without Next. Money is in cents.
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export type PrizeKind = "CASH" | "PHYSICAL" | "DIGITAL"

// OWED is money the Marca owes, with no payment date (finance owns it);
// PENDING_DELIVERY and DELIVERED are physical and digital Prêmios.
export type PrizeStatus = "OWED" | "PENDING_DELIVERY" | "DELIVERED"

// amountCents comes with CASH, description with PHYSICAL and DIGITAL.
interface PrizeBase {
  id: string
  position: number
  kind: PrizeKind
  amountCents: number | null
  description: string | null
  status: PrizeStatus
  deliveredAt: string | null
}

// name and photoUrl are null without a public profile.
export interface BrandPrize extends PrizeBase {
  // Which item of the position, when it has more than one.
  slot: number
  creator: { id: string; name: string | null; photoUrl: string | null }
  // The id of the Usuário that confirmed; null until the delivery.
  deliveredBy: string | null
}

export type OwnPrize = PrizeBase

export interface PrizeDelivery {
  id: string
  status: PrizeStatus
  deliveredAt: string | null
  deliveredBy: string | null
}

export const MARCA_CAMPAIGNS_PATH = "/v1/gamification/marca/campaigns"
export const MARCA_PRIZES_PATH = "/v1/gamification/marca/prizes"
export const ME_PARTICIPATIONS_PATH = "/v1/gamification/me/participations"

// Empty until the Campaign closes. 404 campaign_not_found when it is not this
// Marca's.
export async function listBrandPrizes(request: Request, campaignId: string): Promise<BrandPrize[]> {
  const answer = await request<{ prizes?: BrandPrize[] | null } | null>(
    "GET",
    `${MARCA_CAMPAIGNS_PATH}/${encodeURIComponent(campaignId)}/prizes`,
  )
  return answer?.prizes ?? []
}

// Physical and digital only: 409 prize_cash_not_deliverable for money, 404
// prize_not_found outside this Marca. Repeating answers the first instant.
export function deliverPrize(request: Request, prizeId: string) {
  return request<PrizeDelivery>("POST", `${MARCA_PRIZES_PATH}/${encodeURIComponent(prizeId)}/deliver`)
}

// Only the own ones; empty when nothing was won or before the closing. 404
// participation_not_found when it is not this Creator's.
export async function getOwnPrizes(request: Request, participationId: string): Promise<OwnPrize[]> {
  const answer = await request<{ prizes?: OwnPrize[] | null } | null>(
    "GET",
    `${ME_PARTICIPATIONS_PATH}/${encodeURIComponent(participationId)}/prizes`,
  )
  return answer?.prizes ?? []
}
