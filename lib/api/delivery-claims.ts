// The Marca's decisions on the Entregas its Creators signalled (gamification
// delivery/controller/DeliveryClaimDecisionController.java). Pure, so it runs
// under `node --test` without Next.
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export type DeliveryClaimStatus = "PENDING" | "CONFIRMED" | "REJECTED"

// One signalled Entrega (DeliveryClaimItem.java). note and linkUrl are the
// Creator's own text: null when empty or erased with the Creator.
export interface DeliveryClaim {
  id: string
  creatorId: string
  creatorName: string | null
  creatorPhotoUrl: string | null
  factTypeKey: string
  deliveryName: string
  campaignId: string | null
  note: string | null
  linkUrl: string | null
  status: DeliveryClaimStatus
  claimedAt: string
  decidedAt: string | null
}

interface DeliveryClaimPage {
  items: DeliveryClaim[]
  page: number
  size: number
  hasNext: boolean
}

export const MARCA_DELIVERY_CLAIMS = "/v1/gamification/marca/delivery-claims"

// Guards the loop: 20 pages of 100 are far beyond what a Marca has to decide.
const MAX_PAGES = 20

// Most recent first, one status at a time.
export async function listDeliveryClaims(request: Request, status: DeliveryClaimStatus): Promise<DeliveryClaim[]> {
  const items: DeliveryClaim[] = []
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await request<DeliveryClaimPage>("GET", `${MARCA_DELIVERY_CLAIMS}?status=${status}&page=${page}&size=100`)
    items.push(...(result?.items ?? []))
    if (!result?.hasNext) break
  }
  return items
}

export interface DeliveryClaimDecision {
  id: string
  campaignId: string | null
  status: DeliveryClaimStatus
  claimedAt: string
  decidedAt: string | null
}

const decisionPath = (id: string, action: "confirm" | "reject") => `${MARCA_DELIVERY_CLAIMS}/${encodeURIComponent(id)}/${action}`

// Only this scores Pontos. Repeating the same decision answers the same, with
// no second entry; 409 delivery_claim_already_decided for the opposite one,
// 404 delivery_claim_not_found for another Marca's or a missing one.
export function confirmDeliveryClaim(request: Request, id: string) {
  return request<DeliveryClaimDecision>("POST", decisionPath(id, "confirm"))
}

export function rejectDeliveryClaim(request: Request, id: string) {
  return request<DeliveryClaimDecision>("POST", decisionPath(id, "reject"))
}

// The Creator's link opens only when it is https; anything else is dropped.
export function safeHttpsUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === "https:" ? url.href : null
  } catch {
    return null
  }
}
