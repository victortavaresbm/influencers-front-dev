// The Brand's entry funnel and the permanent block (identity api/openapi.yaml:
// getEntryFunnel, blockCreator). Pure, so it runs under `node --test`.
import { ApiError, type HttpMethod } from "./client"
import { blockReasonProblem } from "../crm/entry-funnel"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

// Counts of rows (invitations, applications, onboardings, Links), not distinct
// Creators, and the sections overlap: never add them up.
export interface EntryFunnel {
  invitations: { sent: number; accepted: number; declined: number; expired: number; cancelled: number }
  applications: { submitted: number; rejected: number; approved: number }
  onboardings: {
    awaitingOnboarding: number
    awaitingFinalAcceptance: number
    finalAcceptanceDeclined: number
    finalAcceptanceExpired: number
    linked: number
    // Left out by an identity without the cancellation.
    cancelled?: number
  }
  links: { active: number; ended: number }
}

export function getEntryFunnel(request: Request) {
  return request<EntryFunnel>("GET", "/v1/identity/marca/entry-funnel")
}

// 204. 404 creator_not_found (never applied), 422 block_reason_required. The
// reason is the Brand's own: never logged. A blank one never leaves the screen.
export async function blockCreator(request: Request, creatorId: string, reason: string) {
  const problem = blockReasonProblem(reason)
  if (problem) throw new ApiError(422, problem)
  await request<void>("POST", `/v1/identity/marca/creators/${encodeURIComponent(creatorId)}/block`, { reason: reason.trim() })
}
