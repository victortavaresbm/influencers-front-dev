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

// Campaign names by id; an unknown id stays null so the screen says "no Campaign".
export function campaignName(names: ReadonlyMap<string, string>, campaignId: string | null): string | null {
  return campaignId === null ? null : (names.get(campaignId) ?? null)
}

// Name of a Creator without public profile or erased.
export function creatorInitial(name: string | null): string {
  return (name?.trim().charAt(0) || "?").toUpperCase()
}
