// Pure rules of the Marca's Coupons screen: state badges, the store's
// discount and the coupon errors.
import type { BrandCouponRow, StoreDiscount } from "../api/coupons"

export const COUPON_STATES = [
  "pending",
  "active",
  "pending_update",
  "pending_deactivation",
  "deactivated",
  "unsupported",
  "failed",
] as const
export type CouponState = (typeof COUPON_STATES)[number]

export type BadgeTone = "neutral" | "muted" | "warning" | "success" | "danger"

export interface CouponStateBadge {
  labelKey: `coupons.state.${CouponState}` | "coupons.state.unknown"
  tone: BadgeTone
}

const TONE: Record<CouponState, BadgeTone> = {
  pending: "warning",
  active: "success",
  pending_update: "warning",
  pending_deactivation: "muted",
  deactivated: "muted",
  unsupported: "neutral",
  failed: "danger",
}

function isCouponState(value: unknown): value is CouponState {
  return typeof value === "string" && (COUPON_STATES as readonly string[]).includes(value)
}

// A state the screen does not know yet shows as a neutral "other".
export function couponStateBadge(state: string | null | undefined): CouponStateBadge {
  if (!isCouponState(state)) return { labelKey: "coupons.state.unknown", tone: "neutral" }
  return { labelKey: `coupons.state.${state}`, tone: TONE[state] }
}

export type StoreAlertKey = "coupons.alert.notFound" | "coupons.alert.disabled"

// An active coupon that stopped working in its store. Anything else, a status
// this screen does not know included, shows no alert.
export function storeAlertKey(coupon: Pick<BrandCouponRow, "state" | "storeStatus">): StoreAlertKey | null {
  if (coupon.state !== "active") return null
  if (coupon.storeStatus === "not_found") return "coupons.alert.notFound"
  if (coupon.storeStatus === "disabled") return "coupons.alert.disabled"
  return null
}

// The store did not have the code of a Creator still in the Marca.
export function canSearchAgain(coupon: Pick<BrandCouponRow, "state" | "linkEndedAt">, role: string | null | undefined): boolean {
  return coupon.state === "failed" && !coupon.linkEndedAt && (role === "owner" || role === "manager")
}

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const PERCENT = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 })

export function formatCents(cents: number): string {
  return BRL.format(cents / 100)
}

// Either ready text or a message key the screen translates.
export type DiscountLabel = { text: string } | { labelKey: "coupons.store.freeShipping" }

export function formatStoreDiscount(discount: StoreDiscount | null | undefined): DiscountLabel {
  const value = discount?.value
  switch (discount?.type) {
    case "percentage":
      return typeof value === "number" ? { text: `${PERCENT.format(value)}%` } : { text: "—" }
    case "fixed":
      return typeof value === "number" ? { text: formatCents(value) } : { text: "—" }
    case "free_shipping":
      return { labelKey: "coupons.store.freeShipping" }
    default:
      return { text: "—" }
  }
}

const ERROR_KEY = {
  coupon_not_found: "coupons.error.notFound",
  coupon_not_recheckable: "coupons.error.notRecheckable",
  connection_not_found: "coupons.error.connectionNotFound",
  store_unavailable: "coupons.error.storeUnavailable",
  invalid_page_cursor: "coupons.error.badCursor",
  forbidden_role: "coupons.error.forbiddenRole",
} as const

export type CouponErrorKey = (typeof ERROR_KEY)[keyof typeof ERROR_KEY]

// The coupon-specific error codes; null leaves the code to the generic API
// messages.
export function couponErrorKey(code: string): CouponErrorKey | null {
  return Object.hasOwn(ERROR_KEY, code) ? ERROR_KEY[code as keyof typeof ERROR_KEY] : null
}

// The API returns only the Creator's id; the short form stays readable.
export function shortId(id: string) {
  return id.length > 8 ? id.slice(0, 8) : id
}
