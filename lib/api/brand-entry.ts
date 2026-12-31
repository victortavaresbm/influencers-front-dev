// The Creator's own entry into a Brand and the Final Acceptance answer
// (identity api: getMyBrandEntry, acceptFinalAcceptance, declineFinalAcceptance
// on the me class: no X-Marca-Id). Pure, so it runs under `node --test`.
import type { MessageKey } from "../i18n"
import type { HttpMethod } from "./client"
import type { FinalAcceptanceCommission, FinalAcceptanceOutcome, SignatureStatus } from "./final-acceptance"
import type { BenefitKind, CancelledBy, NoticeChannel, OnboardingCancelled, OnboardingStatus, PaymentMode } from "./onboardings"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

// What the Creator is shown: the version's snapshot, never a CPF, address or Pix.
export interface EntryFinalAcceptance {
  version: number
  sentAt: string
  expiresAt: string
  signatureStatus: SignatureStatus
  outcome?: FinalAcceptanceOutcome
  outcomeAt?: string
  couponCode: string
  couponStatus: string
  benefitKind?: BenefitKind
  benefitNote?: string
  noticeChannel?: NoticeChannel
  paymentMode?: PaymentMode
  hasContract: boolean
  paymentDataComplete: boolean
  // ClickSign e-mails the signing link; the API returns none to show.
  signerId?: string
  // As sent; left out in a version sent before it was kept.
  commission?: FinalAcceptanceCommission
  // Now, only while the version waits for the answer.
  currentCommission?: FinalAcceptanceCommission
}

export interface BrandEntry {
  onboardingId: string
  applicationId: string
  status: OnboardingStatus
  cancelledBy?: CancelledBy
  openedAt: string
  finalAcceptance: EntryFinalAcceptance | null
  // The server's own list of what is still the Creator's to fill; empty when
  // nothing is. The browser never works out "complete" itself.
  missing: EntryMissing[]
}

export type EntryMissing = "creator_payment_data" | "delivery_address"

export type EntryApplicationStatus = "submitted" | "rejected" | "approved"

// One Brand where the Creator applied or has an onboarding (listMyEntries).
export interface MyEntry {
  brandId: string
  name: string
  address: string
  applicationStatus: EntryApplicationStatus | null
  onboardingStatus: OnboardingStatus | null
}

export type EntryStage = "preparing" | "pending" | "declined" | "expired" | "linked" | "cancelled"

export function entryPath(address: string) {
  return `/v1/identity/me/brands/${encodeURIComponent(address)}`
}

export function getBrandEntry(request: Request, address: string) {
  return request<BrandEntry>("GET", `${entryPath(address)}/entry`)
}

export async function listMyEntries(request: Request) {
  const body = await request<{ entries?: MyEntry[] } | null>("GET", "/v1/identity/me/entries")
  return body?.entries ?? []
}

export function entryHref(address: string) {
  return `/creator/brands/${encodeURIComponent(address)}/entry`
}

// The id of the Brand at this address, from the Creator's own entries: the page
// knows the Brand by its address, and the creator routes need the id. Null for
// an old address, which the entries do not list.
export function entryBrandId(entries: Pick<MyEntry, "brandId" | "address">[], address: string) {
  const wanted = address.trim().toLowerCase()
  return entries.find((entry) => entry.address.trim().toLowerCase() === wanted)?.brandId ?? null
}

// The identity answers the last onboarding. A cancelled one is over once the
// Creator applied again: the application in review is what counts.
export function currentOnboarding(entry: Pick<MyEntry, "applicationStatus" | "onboardingStatus">) {
  return entry.onboardingStatus === "closed" && entry.applicationStatus === "submitted" ? null : entry.onboardingStatus
}

// Only an entry with an onboarding has a page to open; an application alone
// (or a blank address) is shown without a link.
export function entryLink(entry: Pick<MyEntry, "address" | "applicationStatus" | "onboardingStatus">) {
  return currentOnboarding(entry) && entry.address.trim() ? entryHref(entry.address) : null
}

const MISSING_KEY = {
  creator_payment_data: "onboarding.missing.creator_payment_data",
  delivery_address: "onboarding.missing.delivery_address",
} as const satisfies Record<EntryMissing, MessageKey>

export function missingLabelKey(code: string): MessageKey | null {
  return Object.hasOwn(MISSING_KEY, code) ? MISSING_KEY[code as EntryMissing] : null
}

export function applicationStatusKey(status: EntryApplicationStatus | null) {
  return `applications.status.${status ?? "none"}` as const satisfies MessageKey
}

// 409 contract_not_signed, onboarding_incomplete (with `missing`),
// final_acceptance_expired, final_acceptance_not_pending, brand_suspended,
// brand_not_released, already_linked.
export function acceptFinalAcceptance(request: Request, address: string) {
  return request<{ onboardingId: string; status: "linked"; version: number; linkId: string }>(
    "POST",
    `${entryPath(address)}/final-acceptance/accept`
  )
}

// The reason is optional and trimmed; blank sends no body. Never logged.
export function declineFinalAcceptance(request: Request, address: string, reason?: string) {
  const text = reason?.trim()
  return request<{ onboardingId: string; status: "final_acceptance_declined"; version: number; declinedAt: string }>(
    "POST",
    `${entryPath(address)}/final-acceptance/decline`,
    text ? { reason: text } : undefined
  )
}

// For good. 409 onboarding_linked (accepted already) or onboarding_cancelled,
// 404 entry_not_found.
export function cancelBrandEntry(request: Request, address: string) {
  return request<OnboardingCancelled>("POST", `${entryPath(address)}/entry/cancel`)
}

// The same codes reach the Brand with other words: these speak to the Creator.
const CANCEL_ERROR_KEY = {
  onboarding_linked: "entry.error.accepted",
  onboarding_cancelled: "entry.error.cancelled",
} as const satisfies Record<string, MessageKey>

export function entryCancelErrorKey(code: string): MessageKey | null {
  return Object.hasOwn(CANCEL_ERROR_KEY, code) ? CANCEL_ERROR_KEY[code as keyof typeof CANCEL_ERROR_KEY] : null
}

export function entryStage(entry: BrandEntry): EntryStage {
  if (entry.status === "linked") return "linked"
  if (entry.status === "closed") return "cancelled"
  const sent = entry.finalAcceptance
  if (!sent) return "preparing"
  if (sent.outcome === "accepted") return "linked"
  if (sent.outcome === "declined") return "declined"
  if (sent.outcome === "expired") return "expired"
  // superseded: the Brand is editing it again.
  if (sent.outcome) return "preparing"
  return entry.status === "awaiting_final_acceptance" ? "pending" : "preparing"
}

// The buttons exist only while a sent version waits for the Creator; the
// server still decides on each answer.
export function canAnswer(entry: BrandEntry) {
  return entryStage(entry) === "pending"
}

// The Creator may give the entry up until the acceptance.
export function canCancel(entry: BrandEntry) {
  const stage = entryStage(entry)
  return stage !== "linked" && stage !== "cancelled"
}

export function needsSignature(entry: BrandEntry) {
  const sent = entry.finalAcceptance
  return !!sent && !sent.outcome && sent.hasContract && sent.signatureStatus === "pending"
}

const ERROR_KEY = {
  contract_not_signed: "entry.error.contractNotSigned",
  onboarding_incomplete: "entry.error.incomplete",
  final_acceptance_expired: "entry.error.expired",
  final_acceptance_not_pending: "entry.error.notPending",
  brand_suspended: "entry.error.brandSuspended",
  brand_not_released: "entry.error.brandNotReleased",
  already_linked: "entry.error.alreadyLinked",
  entry_not_found: "entry.error.notFound",
} as const satisfies Record<string, MessageKey>

export function entryErrorKey(code: string): MessageKey | null {
  return Object.hasOwn(ERROR_KEY, code) ? ERROR_KEY[code as keyof typeof ERROR_KEY] : null
}

// After one of these the screen reads the entry again: it moved on.
export function entryMoved(code: string) {
  return ["final_acceptance_expired", "final_acceptance_not_pending", "already_linked", "onboarding_incomplete", "onboarding_linked", "onboarding_cancelled"].includes(code)
}
