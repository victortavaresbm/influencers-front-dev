// The Creator's own Coupons in one Brand (sales CreatorCouponController,
// coupon/dto/CreatorCouponView.java). The creator class acts inside a Marca,
// so the request must carry that Brand's id. Pure, for `node --test`.
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

// One Coupon per store of the Brand.
export interface CreatorCoupon {
  id: string
  code: string
  state: string
  discountPercent: number
  connectionId: string
  platform: string
  createdAt: string
}

export const CREATOR_COUPONS = "/v1/sales/creator/coupons"

export async function listMyCoupons(request: Request): Promise<CreatorCoupon[]> {
  const page = await request<{ items?: CreatorCoupon[] } | null>("GET", `${CREATOR_COUPONS}?limit=100`)
  return page?.items ?? []
}

// The ones a buyer can use: `unsupported` is a store the Brand checks by hand.
export function usableCoupons(coupons: CreatorCoupon[]) {
  return coupons.filter((coupon) => coupon.state === "active" || coupon.state === "unsupported")
}
