// Pure rules of the Marca's list of signalled Entregas (Configurações →
// Pontuação). The Creator's comment and link are personal data: they stay in
// the screen's state, never in logs nor analytics.
import type { DeliveryClaim, DeliveryClaimStatus } from "../api/delivery-claims"

export const CLAIM_FILTERS: readonly DeliveryClaimStatus[] = ["PENDING", "CONFIRMED", "REJECTED"]

export type ClaimDecision = "confirm" | "reject"

// What the claim becomes once decided, to the Marca's list: it leaves the
// filter it was in, because every filter is one status.
export function withoutClaim(claims: DeliveryClaim[], id: string): DeliveryClaim[] {
  return claims.filter((claim) => claim.id !== id)
}

// The decision was made by another Member (or the claim is gone): warn and
// reload instead of showing a raw code.
const STALE_CODES = new Set(["delivery_claim_already_decided", "delivery_claim_not_found"])

export function isStaleClaim(code: string): boolean {
  return STALE_CODES.has(code)
}

// What to say about the claim's Campaign: "none" only when the Creator chose
// none; "unknown" when it chose one whose name is not loaded (still loading,
// failed, beyond the list), so a Campaign is never shown as no Campaign.
export type CampaignLabel = { kind: "none" } | { kind: "unknown" } | { kind: "named"; name: string }

export function campaignLabel(names: ReadonlyMap<string, string>, campaignId: string | null): CampaignLabel {
  if (campaignId === null) return { kind: "none" }
  const name = names.get(campaignId)
  return name ? { kind: "named", name } : { kind: "unknown" }
}

// A Campaign that already ended (FINISHED, CANCELLED or ARCHIVED): a Entrega
// confirmada depois disso conta Pontos para a Marca, não para a Campanha.
// Unknown Campaign (not loaded, beyond the list) is never reported as ended,
// so no false warning.
const ENDED_CAMPAIGN = new Set(["FINISHED", "CANCELLED", "ARCHIVED"])

export function isEndedCampaign(statuses: ReadonlyMap<string, string>, campaignId: string | null): boolean {
  const status = campaignId === null ? undefined : statuses.get(campaignId)
  return status !== undefined && ENDED_CAMPAIGN.has(status)
}

// The day the Creator signalled, as the Marca lives it (Brasília), not the UTC
// day of the timestamp: a signal at 22:00 Brasília is still that day.
const DAY = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" })

export function claimDay(claimedAt: string): string {
  const date = new Date(claimedAt)
  return Number.isNaN(date.getTime()) ? "" : DAY.format(date)
}

// Name of a Creator without public profile or erased.
export function creatorInitial(name: string | null): string {
  return (name?.trim().charAt(0) || "?").toUpperCase()
}
