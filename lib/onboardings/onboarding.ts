// Pure rules of the onboarding screen (CRM). What is "missing" comes from the
// server (identity, with what sales and finance report): nothing here decides
// that the onboarding is complete.
import { ApiError } from "../api/client"
import type { OnboardingCoupon } from "../api/coupons"
import type {
  BenefitKind,
  ContractMode,
  NoticeChannel,
  Onboarding,
  OnboardingDetails,
  OnboardingStatus,
} from "../api/onboardings"

// The items the Brand fills, in fill order. There is no Creator type and no
// agency here (rules 4 and 15): the Creator is a Creator.
export const FILL_ITEMS = ["manager", "coupon_code", "benefit", "notice_channel"] as const
export type FillItem = (typeof FILL_ITEMS)[number]

// What sales and finance report; the Brand acts on them elsewhere.
export const REPORTED_ITEMS = ["coupon", "coupon_manual_pending", "store_not_connected", "creator_payment_data", "delivery_address", "commission_rate"] as const

export interface OnboardingForm {
  managerMemberId: string
  couponCode: string
  benefitKind: BenefitKind | ""
  benefitNote: string
  noticeChannel: NoticeChannel | ""
  contractMode: ContractMode | ""
}

export function formFromOnboarding(onboarding: Onboarding): OnboardingForm {
  return {
    managerMemberId: onboarding.managerMemberId ?? "",
    couponCode: onboarding.couponCode ?? "",
    benefitKind: onboarding.benefitKind ?? "",
    benefitNote: onboarding.benefitNote ?? "",
    // Nothing to announce without a benefit, and the field is not on the screen.
    noticeChannel: onboarding.noticeChannel ?? (onboarding.benefitKind === "not_applicable" ? "not_applicable" : ""),
    contractMode: onboarding.contractMode ?? "",
  }
}

// Without a benefit there is nothing to describe nor to announce, so the
// answer fills both; with one, the Brand still says where it tells the Creator.
export function chooseBenefit(form: OnboardingForm, benefitKind: BenefitKind | ""): OnboardingForm {
  if (benefitKind === "not_applicable") return { ...form, benefitKind, benefitNote: "", noticeChannel: "not_applicable" }
  return { ...form, benefitKind, noticeChannel: form.noticeChannel === "not_applicable" ? "" : form.noticeChannel }
}

export function hasBenefit(form: OnboardingForm) {
  return form.benefitKind === "voucher" || form.benefitKind === "shipping"
}

const orNull = <T extends string>(value: T | ""): T | null => (value === "" ? null : value)

// An empty field is "not filled" (null); the coupon code goes as the server
// keeps it, trimmed and in capitals.
export function detailsFromForm(form: OnboardingForm): OnboardingDetails {
  const text = (value: string) => (value.trim() === "" ? null : value.trim())
  return {
    managerMemberId: text(form.managerMemberId),
    couponCode: text(form.couponCode)?.toUpperCase() ?? null,
    benefitKind: orNull(form.benefitKind),
    benefitNote: text(form.benefitNote),
    noticeChannel: orNull(form.noticeChannel),
    contractMode: orNull(form.contractMode),
  }
}

// The identity's rule (2 to 25 letters and digits); it is the one that really
// validates and answers invalid_coupon_code.
export function isCouponCode(text: string) {
  return /^[A-Z0-9]{2,25}$/.test(text.trim().toUpperCase())
}

// A blank code is "not filled", not an error: the server lists it as missing.
export function couponCodeInvalid(text: string) {
  return text.trim() !== "" && !isCouponCode(text)
}

export function isMissing(item: string, missing: string[]) {
  return missing.includes(item)
}

// The reported items the Brand sees as notices, in the server's order.
export function reportedItems(missing: string[]) {
  return missing.filter((code): code is (typeof REPORTED_ITEMS)[number] => (REPORTED_ITEMS as readonly string[]).includes(code))
}

// The Coupons waiting for the Brand to say they exist in the store.
export function awaitingManualConfirmation(coupons: OnboardingCoupon[]) {
  return coupons.filter((coupon) => coupon.state === "unsupported")
}

// Only shows the confirmation when the server says a store waits for it.
export function manualConfirmationFor(missing: string[], coupons: OnboardingCoupon[]) {
  return isMissing("coupon_manual_pending", missing) ? awaitingManualConfirmation(coupons) : []
}

export function replaceCoupon(coupons: OnboardingCoupon[], id: string, state: string) {
  return coupons.map((coupon) => (coupon.id === id ? { ...coupon, state } : coupon))
}

// What the store said about the chosen code.
export function couponNoticeKey(coupon: OnboardingCoupon) {
  if (coupon.reason === "coupon_not_found") return "onboarding.coupon.state.notFound" as const
  if (coupon.reason === "coupon_disabled") return "onboarding.coupon.state.disabled" as const
  if (coupon.reason === "coupon_code_taken") return "onboarding.coupon.state.taken" as const
  if (coupon.reason === "store_unavailable") return "onboarding.coupon.state.unavailable" as const
  if (coupon.state === "inactive" || coupon.state === "active" || coupon.state === "manual_confirmed") return "onboarding.coupon.state.found" as const
  if (coupon.state === "unsupported") return "onboarding.coupon.state.manual" as const
  if (coupon.state === "failed") return "onboarding.coupon.state.notFound" as const
  if (coupon.state === "deactivated") return "coupons.state.deactivated" as const
  return "onboarding.coupon.state.checking" as const
}

// Worth asking the store again: it had no valid Coupon or did not answer. A
// code of another Coupon stays taken however often the store is asked.
export function canRecheck(coupon: OnboardingCoupon) {
  return coupon.reason === "store_unavailable" || (coupon.state === "failed" && coupon.reason !== "coupon_code_taken")
}

// Linked and closed are final: nothing changes, and nothing is left to cancel.
export function isFinal(status: OnboardingStatus) {
  return status === "linked" || status === "closed"
}

// The unfilled items keep the order the server gave.
export function firstMissingFill(missing: string[]): FillItem | null {
  return (missing.find((code) => (FILL_ITEMS as readonly string[]).includes(code)) as FillItem | undefined) ?? null
}

const ERROR_KEY = {
  invalid_coupon_code: "onboarding.error.invalidCouponCode",
  manager_not_member: "onboarding.error.managerNotMember",
  onboarding_linked: "onboarding.error.linked",
  onboarding_cancelled: "onboarding.error.cancelled",
  // Only the Brand gets this one, when it sends the Final Acceptance.
  creator_blocked: "onboarding.error.creatorBlocked",
  onboarding_not_found: "onboarding.error.notFound",
  coupon_not_found: "onboarding.error.couponNotFound",
  coupon_not_confirmable: "onboarding.error.couponNotConfirmable",
  coupon_not_recheckable: "onboarding.error.couponNotRecheckable",
  application_not_pending: "onboarding.error.applicationNotPending",
  onboarding_open: "onboarding.error.onboardingOpen",
  brand_suspended: "onboarding.error.brandSuspended",
  member_cannot_be_creator: "onboarding.error.memberCannotBeCreator",
  already_linked: "onboarding.error.alreadyLinked",
  onboarding_incomplete: "onboarding.error.incomplete",
  final_acceptance_already_sent: "onboarding.error.alreadySent",
  onboarding_changed: "onboarding.error.changed",
  signature_provider_unavailable: "onboarding.error.signatureUnavailable",
  contract_storage_unavailable: "onboarding.error.contractStorage",
  contract_not_pdf: "onboarding.error.contractNotPdf",
  contract_empty: "onboarding.error.contractEmpty",
  contract_too_large: "onboarding.error.contractTooLarge",
  contract_upload_not_found: "onboarding.error.contractUploadNotFound",
  contract_upload_failed: "onboarding.error.contractUploadFailed",
} as const

export type OnboardingErrorKey = (typeof ERROR_KEY)[keyof typeof ERROR_KEY]

export function onboardingErrorKey(code: string): OnboardingErrorKey | null {
  return Object.hasOwn(ERROR_KEY, code) ? ERROR_KEY[code as keyof typeof ERROR_KEY] : null
}

// After a failed save the screen reloads when the onboarding moved on.
export function shouldReload(err: unknown) {
  return err instanceof ApiError && (err.code === "onboarding_linked" || err.code === "onboarding_cancelled" || err.code === "onboarding_changed" || err.code === "final_acceptance_already_sent" || err.code === "coupon_not_found" || err.code === "coupon_not_confirmable" || err.code === "coupon_not_recheckable")
}
