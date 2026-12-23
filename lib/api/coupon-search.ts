// The coupons the stores already have, searched by code across all of them
// (sales coupon/dto/StoreCouponSearch.java). The Brand picks one for the
// Creator; the platform never creates or changes a coupon in a store.
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export interface CouponStore {
  connectionId: string
  platform: string
  storeName: string | null
}

export interface CouponMatch {
  code: string
  stores: CouponStore[]
  // The Creator that already has this code.
  assignedCreatorId: string | null
}

export interface CouponSearch {
  items: CouponMatch[]
  // Stores that cannot list coupons (Hotmart): the code is typed by hand.
  unsupported: CouponStore[]
  // Stores that did not answer now: the items say nothing about them.
  unavailable: CouponStore[]
}

export async function searchStoreCoupons(request: Request, query: string): Promise<CouponSearch> {
  const q = query.trim()
  const found = await request<Partial<CouponSearch> | null>("GET", `/v1/sales/marca/store-coupons${q ? `?q=${encodeURIComponent(q)}` : ""}`)
  return { items: found?.items ?? [], unsupported: found?.unsupported ?? [], unavailable: found?.unavailable ?? [] }
}

export type CouponChoice = "free" | "own" | "taken" | "invalid"

// The onboarding keeps codes of 2 to 25 letters and digits only.
export function couponChoice(match: CouponMatch, creatorId: string): CouponChoice {
  if (match.assignedCreatorId) return match.assignedCreatorId === creatorId ? "own" : "taken"
  return /^[A-Z0-9]{2,25}$/i.test(match.code) ? "free" : "invalid"
}

export function findCode(search: CouponSearch | null, code: string) {
  const wanted = code.trim().toUpperCase()
  return search?.items.find((item) => item.code.toUpperCase() === wanted) ?? null
}
