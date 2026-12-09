// Where the active Marca stands between sign-up and release, from the
// identity's marca class. Pure, so it runs under `node --test` without Next.
import { apiFetch, type ApiContext } from "./client"

export const BRAND_LEAD_PATH = "/v1/identity/marca/lead"

// A Marca created by the Admin is always released.
export type LeadStatus = "lead" | "demo_requested" | "released" | "not_released"

export interface BrandLeadStatus {
  status: LeadStatus
  // True only for a lead that has not asked for the demo yet.
  canRequestDemo: boolean
}

export async function loadLeadStatus(ctx: ApiContext, fetchImpl: typeof fetch = fetch): Promise<BrandLeadStatus> {
  const { status, canRequestDemo } = await apiFetch<BrandLeadStatus>(ctx, "GET", BRAND_LEAD_PATH, undefined, fetchImpl)
  return { status, canRequestDemo }
}
