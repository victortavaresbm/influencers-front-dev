// Where the active Marca stands between sign-up and release, from the
// identity's marca class. Pure, so it runs under `node --test` without Next.
import { apiFetch, type ApiContext } from "./client"

export const BRAND_LEAD_PATH = "/v1/identity/marca/lead"

// awaiting_release: created by the Admin and not released yet. It is not a lead.
export type LeadStatus = "lead" | "demo_requested" | "released" | "not_released" | "awaiting_release"

export interface BrandLeadStatus {
  status: LeadStatus
  // True only for a lead that has not asked for the demo yet.
  canRequestDemo: boolean
}

export async function loadLeadStatus(ctx: ApiContext, fetchImpl: typeof fetch = fetch): Promise<BrandLeadStatus> {
  const { status, canRequestDemo } = await apiFetch<BrandLeadStatus>(ctx, "GET", BRAND_LEAD_PATH, undefined, fetchImpl)
  return { status, canRequestDemo }
}
