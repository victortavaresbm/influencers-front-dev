// The Final Acceptance as the identity answers it (api/openapi.yaml:
// sendFinalAcceptance, listFinalAcceptances, the contract upload and the
// settings). Pure, so it runs under `node --test` without Next.
import { ApiError, type HttpMethod } from "./client"
import { MARCA_ONBOARDINGS, onboardingPath, type Onboarding } from "./onboardings"
import { contractFileProblem } from "../onboardings/final-acceptance"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export type SignatureStatus = "not_required" | "pending" | "signed" | "cancelled"
export type FinalAcceptanceOutcome = "accepted" | "declined" | "superseded" | "expired" | "cancelled"

// The Creator's Commission: 1500 = 15% and 0 is a rate. No rate without the
// Platform, nor in the current one while the Brand has none.
export interface FinalAcceptanceCommission {
  platform: boolean
  rateBps?: number
}

// A version in the Brand's history: what the Creator was shown, as it was.
export interface FinalAcceptanceVersion {
  version: number
  sentAt: string
  expiresAt: string
  signatureStatus: SignatureStatus
  // Left out while the version waits for the Creator.
  outcome?: FinalAcceptanceOutcome
  outcomeAt?: string
  couponCode: string
  couponStatus: string
  benefitKind?: string
  noticeChannel?: string
  paymentMode?: string
  hasContract: boolean
  paymentDataComplete: boolean
  sentBy: string
  outcomeBy?: string
  declineReason?: string
  // Left out in a version sent before it was kept: unknown, not "none".
  commission?: FinalAcceptanceCommission
}

export interface FinalAcceptanceSent {
  onboardingId: string
  version: number
  sentAt: string
  expiresAt: string
  hasContract: boolean
}

export interface FinalAcceptanceSettings {
  deadlineDays: number
}

export const FINAL_ACCEPTANCE_SETTINGS = "/v1/identity/marca/final-acceptance-settings"

// 409 onboarding_incomplete (with `missing`), final_acceptance_already_sent,
// onboarding_linked, onboarding_changed (send again); 503
// signature_provider_unavailable, contract_storage_unavailable: nothing stored.
export function sendFinalAcceptance(request: Request, onboardingId: string) {
  return request<FinalAcceptanceSent>("POST", `${onboardingPath(onboardingId)}/final-acceptance`)
}

// Newest first, as the server sends it.
export async function listFinalAcceptances(request: Request, onboardingId: string): Promise<FinalAcceptanceVersion[]> {
  const page = await request<{ finalAcceptances?: FinalAcceptanceVersion[] }>("GET", `${onboardingPath(onboardingId)}/final-acceptances`)
  return page?.finalAcceptances ?? []
}

export function getFinalAcceptanceSettings(request: Request) {
  return request<FinalAcceptanceSettings>("GET", FINAL_ACCEPTANCE_SETTINGS)
}

// 7 to 30 days; only the versions sent afterwards use it.
export function updateFinalAcceptanceSettings(request: Request, deadlineDays: number) {
  return request<FinalAcceptanceSettings>("PUT", FINAL_ACCEPTANCE_SETTINGS, { deadlineDays })
}

interface SignedUpload {
  uploadId: string
  uploadUrl: string
  expiresAt: string
}

// The PDF goes straight to R2 with the signed URL, never through the gateway:
// the PUT carries no Clerk token and no X-Marca-Id. The screen refuses a file
// that is not a PDF or is too big before asking for a URL (the server checks
// again: 413 contract_too_large, 415 contract_not_pdf, 404
// contract_upload_not_found). The signed URL is a credential: never logged.
export async function uploadContract(
  request: Request,
  onboardingId: string,
  file: File,
  fetchImpl: typeof fetch = fetch
): Promise<Onboarding> {
  const problem = contractFileProblem(file)
  if (problem) throw new ApiError(0, problem)
  const signed = await request<SignedUpload>("POST", `${onboardingPath(onboardingId)}/contract/upload-url`, { size: file.size })
  let res: Response
  try {
    res = await fetchImpl(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: file })
  } catch {
    // Without the bucket's CORS the browser fails here, with no status.
    throw new ApiError(0, "contract_upload_failed")
  }
  if (!res.ok) throw new ApiError(res.status, "contract_upload_failed")
  const attached = await request<Onboarding>("POST", `${MARCA_ONBOARDINGS}/${encodeURIComponent(onboardingId)}/contract`, {
    uploadId: signed.uploadId,
  })
  return { ...attached, missing: attached.missing ?? [] }
}
