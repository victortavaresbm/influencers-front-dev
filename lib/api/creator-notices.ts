// Notices of an active Creator: the Social account opt-in lost (reconnect
// within the deadline, then blocked) and terms changed (accept the new
// version). The backend blocks Opportunities; the front only informs. Pure
// functions, so they run under `node --test` without Next.
import { apiFetch, type ApiContext } from "./client"
import type { CreatorRegistration, TermsVersion } from "./creator-registration"

export const TERMS_ACCEPTANCE = "/v1/identity/me/terms/acceptance"

export type OptInNotice = { kind: "reconnect"; lapsesAt?: string } | { kind: "blocked" } | null

// Past lapsesAt reads as blocked even before identity's job marks it lapsed.
export function optInNotice(optIn: CreatorRegistration["optIn"] | undefined, now = new Date()): OptInNotice {
  if (!optIn || optIn.status === "valid") return null
  if (optIn.status === "lapsed") return { kind: "blocked" }
  if (optIn.lapsesAt && Date.parse(optIn.lapsesAt) <= now.getTime()) return { kind: "blocked" }
  return { kind: "reconnect", lapsesAt: optIn.lapsesAt }
}

export function termsAcceptanceRequired(registration: CreatorRegistration | null | undefined) {
  return registration?.termsAcceptance?.required === true
}

// Send the version shown to the Creator: a stale one answers 409
// terms_version_outdated and the screen reloads the terms.
export function acceptTerms(ctx: ApiContext, version: string, fetchImpl: typeof fetch = fetch) {
  return apiFetch<TermsVersion>({ ...ctx, marcaId: null }, "POST", TERMS_ACCEPTANCE, { version }, fetchImpl)
}
