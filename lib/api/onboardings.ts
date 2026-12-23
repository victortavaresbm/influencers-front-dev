// The Marca's onboardings as the identity answers them (OnboardingController,
// api/openapi.yaml: Onboarding, OnboardingDetails). Pure, so it runs under
// `node --test` without Next.
import type { HttpMethod } from "./client"

export type OnboardingStatus = "awaiting_onboarding" | "awaiting_final_acceptance" | "final_acceptance_declined" | "linked" | "closed"
// Who cancelled; only a closed onboarding has it.
export type CancelledBy = "brand" | "creator"
export type BenefitKind = "voucher" | "shipping" | "not_applicable"
export type NoticeChannel = "email" | "platform" | "not_applicable"
// "external" only comes in Final Acceptances sent when the Brand still chose it.
export type PaymentMode = "platform" | "external"
export type ContractMode = "has_contract" | "not_applicable"

// The server's own list: the screen never works out "complete" itself (rule 1).
export type MissingCode =
  | "manager"
  | "coupon_code"
  | "benefit"
  | "notice_channel"
  | "contract"
  | "contract_file"
  | "coupon"
  | "coupon_manual_pending"
  | "store_not_connected"
  | "creator_payment_data"
  | "delivery_address"

// Fields not filled are left out of the answer.
export interface Onboarding {
  id: string
  creatorId: string
  applicationId: string
  status: OnboardingStatus
  cancelledBy?: CancelledBy
  version: number
  openedAt: string
  updatedAt: string
  managerMemberId?: string
  couponCode?: string
  benefitKind?: BenefitKind
  benefitNote?: string
  noticeChannel?: NoticeChannel
  // The server's: always the Platform, never the Brand's choice.
  paymentMode?: PaymentMode
  contractMode?: ContractMode
  hasContractFile: boolean
  missing: string[]
}

// PUT replaces everything the Brand fills: a missing or null field is "not filled".
export interface OnboardingDetails {
  managerMemberId: string | null
  couponCode: string | null
  benefitKind: BenefitKind | null
  benefitNote: string | null
  noticeChannel: NoticeChannel | null
  contractMode: ContractMode | null
}

export const MARCA_ONBOARDINGS = "/v1/identity/marca/onboardings"

// What a cancellation answers, on the Brand's and on the Creator's route.
export interface OnboardingCancelled {
  onboardingId: string
  status: "closed"
  cancelledBy: CancelledBy
  cancelledAt: string
}

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export function onboardingPath(id: string) {
  return `${MARCA_ONBOARDINGS}/${encodeURIComponent(id)}`
}

// For good, at any point before the Creator accepts. 409 onboarding_linked or
// onboarding_cancelled, 404 onboarding_not_found.
export function cancelOnboarding(request: Request, id: string) {
  return request<OnboardingCancelled>("POST", `${onboardingPath(id)}/cancel`)
}

function normalize(onboarding: Onboarding): Onboarding {
  return { ...onboarding, missing: onboarding.missing ?? [] }
}

export async function listOnboardings(request: Request, status?: OnboardingStatus): Promise<Onboarding[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : ""
  const page = await request<{ onboardings?: Onboarding[] }>("GET", `${MARCA_ONBOARDINGS}${query}`)
  return (page?.onboardings ?? []).map(normalize)
}

// 404 onboarding_not_found.
export async function getOnboarding(request: Request, id: string): Promise<Onboarding> {
  return normalize(await request<Onboarding>("GET", onboardingPath(id)))
}

// 422 invalid_coupon_code, manager_not_member; 409 onboarding_linked. An edit
// supersedes a pending Final Acceptance: nothing here blocks it.
export async function updateOnboarding(request: Request, id: string, details: OnboardingDetails): Promise<Onboarding> {
  return normalize(await request<Onboarding>("PUT", onboardingPath(id), details))
}
