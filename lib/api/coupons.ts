// The Marca's coupons as the sales service answers them: the Creators' coupons
// (sales coupon/dto/BrandCouponRow.java, BrandCouponPage.java) and the coupons already in a store
// (coupon/dto/StoreCouponListing.java, StoreCouponView.java). Pure, so it runs
// under `node --test` without Next.
import { ApiError, type HttpMethod } from "./client"

// One coupon per Creator in each store; newest first, ended ones included.
export interface BrandCouponRow {
  id: string
  code: string
  // pending, active, pending_update, pending_deactivation, deactivated,
  // unsupported or failed.
  state: string
  discountPercent: number
  connectionId: string
  platform: string
  linkId: string
  creatorId: string
  linkEndedAt: string | null
  createdAt: string
  // Active coupons only, checked once a day: ok, not_found or disabled. Null or
  // missing: not checked yet, a platform that cannot tell or an older sales.
  storeStatus?: string | null
  storeCheckedAt?: string | null
}

export interface BrandCouponPage {
  items: BrandCouponRow[]
  nextCursor: string | null
}

export type StoreDiscountType = "percentage" | "fixed" | "free_shipping" | "other"

// percentage: value in % (may be decimal); fixed: value in cents;
// free_shipping and other: value null.
export interface StoreDiscount {
  type: StoreDiscountType | string
  value: number | null
}

export interface StoreCouponView {
  code: string
  externalId: string
  discount: StoreDiscount
  active: boolean
  startsAt: string | null
  endsAt: string | null
  usageCount: number | null
  // The platform coupon (GET /coupons) with this code in this store.
  managedCouponId: string | null
}

// supported false: the platform cannot list coupons; items is empty.
export interface StoreCouponListing {
  supported: boolean
  items: StoreCouponView[]
  nextCursor: string | null
}

export const MARCA_COUPONS = "/v1/sales/marca/coupons"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

function withPage(path: string, cursor?: string | null, limit?: number) {
  const params = new URLSearchParams()
  if (cursor) params.set("cursor", cursor)
  if (limit !== undefined) params.set("limit", String(limit))
  const search = params.toString()
  return search ? `${path}?${search}` : path
}

export function couponsPath(cursor?: string | null, limit?: number) {
  return withPage(MARCA_COUPONS, cursor, limit)
}

export function storeCouponsPath(connectionId: string, cursor?: string | null, limit?: number) {
  return withPage(`/v1/sales/marca/connections/${encodeURIComponent(connectionId)}/store-coupons`, cursor, limit)
}

export async function listCoupons(request: Request, cursor?: string | null): Promise<BrandCouponPage> {
  const page = await request<BrandCouponPage>("GET", couponsPath(cursor))
  return { items: page?.items ?? [], nextCursor: page?.nextCursor ?? null }
}

export async function listStoreCoupons(request: Request, connectionId: string, cursor?: string | null): Promise<StoreCouponListing> {
  const page = await request<StoreCouponListing>("GET", storeCouponsPath(connectionId, cursor))
  return { supported: page?.supported ?? false, items: page?.items ?? [], nextCursor: page?.nextCursor ?? null }
}

// Looks a `failed` coupon of an active Creator up again, after the Marca created
// the code in that store. 202: the answer comes later, in the list. 404
// coupon_not_found and 409 coupon_not_recheckable: reload the list.
export function searchCouponAgain(request: Request, couponId: string) {
  return request<{ couponId: string; state: string }>("POST", `${MARCA_COUPONS}/${encodeURIComponent(couponId)}/recheck`)
}

// A coupon of an onboarding in one store (sales coupon/dto/OnboardingCoupon.java).
// `unsupported`: the store has no coupon API and waits for the Marca to check
// it by hand and confirm; `manual_confirmed` once it did.
export interface OnboardingCoupon {
  id: string
  connectionId: string
  code: string
  state: string
  // Why the store has no valid coupon: coupon_not_found, coupon_disabled (it is
  // there, but disabled or expired), coupon_code_taken or store_unavailable
  // (tried again by itself).
  reason?: string | null
}

export const ONBOARDING_COUPONS = "/v1/sales/marca/onboarding-coupons"

// 404 coupon_not_found (reload the list), 409 coupon_not_confirmable (the
// store is checked by API or it is not waiting yet). Confirming again
// changes nothing.
export function confirmManualCoupon(request: Request, couponId: string) {
  return request<{ couponId: string; state: string }>("POST", `${ONBOARDING_COUPONS}/${encodeURIComponent(couponId)}/confirm-manual`)
}

// Looks the Coupon up in the store again, after the Marca fixed it there. 202:
// the answer comes later, in the list. 404 coupon_not_found (reload the list),
// 409 coupon_not_recheckable (found already, or not checked by API).
export function recheckCoupon(request: Request, couponId: string) {
  return request<{ couponId: string; state: string }>("POST", `${ONBOARDING_COUPONS}/${encodeURIComponent(couponId)}/recheck`)
}

// GET /v1/sales/marca/onboarding-coupons?onboardingId= → {items} (sales
// coupon/dto/OnboardingCoupon.java). Only a 404 means "no list" (an older
// deploy without the route): then the screen still shows the identity's
// `coupon_manual_pending`, without a button to press. 401, 500 and the rest
// surface as errors.
export async function listOnboardingCoupons(request: Request, onboardingId: string): Promise<OnboardingCoupon[]> {
  try {
    const page = await request<{ items?: OnboardingCoupon[] }>("GET", `${ONBOARDING_COUPONS}?onboardingId=${encodeURIComponent(onboardingId)}`)
    return page?.items ?? []
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return []
    throw err
  }
}
