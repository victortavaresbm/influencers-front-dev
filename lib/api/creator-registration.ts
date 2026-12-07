// The identity's Creator registration, on the me class: the state and the
// steps left, the consents step and the terms in force. Pure functions, so
// they run under `node --test` without Next.
import { ApiError, apiFetch, type ApiContext } from "./client"

export type RegistrationStep = "personal" | "legalData" | "socialAccount"

export interface CreatorRegistration {
  creatorId: string
  status: "incomplete" | "active"
  // Steps left, next one first; empty once active.
  pendingSteps: RegistrationStep[]
  birthDate?: string
  marketing: boolean
  fullName?: string
  phone?: string
  whatsapp?: boolean
  optIn: { status: "valid" | "lost" | "lapsed"; lapsesAt?: string }
  termsAcceptance?: { required: boolean; version?: string }
}

export interface TermsVersion {
  version: string
  termsUrl: string
  privacyUrl: string
  publishedAt: string
}

export interface Consents {
  birthDate: string
  termsVersion: string
  marketing: boolean
}

// What the consents screen holds: the marketing box starts unchecked.
export interface ConsentsForm {
  birthDate: string
  termsAccepted: boolean
  marketing: boolean
}

export const CREATOR_REGISTRATION = "/v1/identity/me/creator/registration"
export const REGISTRATION_CONSENTS = `${CREATOR_REGISTRATION}/consents`
export const CURRENT_TERMS = "/v1/identity/me/terms/current"

// null means the caller has not done the consents step yet.
export async function loadCreatorRegistration(ctx: ApiContext, fetchImpl: typeof fetch = fetch) {
  try {
    return await apiFetch<CreatorRegistration>({ ...ctx, marcaId: null }, "GET", CREATOR_REGISTRATION, undefined, fetchImpl)
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

export function loadCurrentTerms(ctx: ApiContext, fetchImpl: typeof fetch = fetch) {
  return apiFetch<TermsVersion>({ ...ctx, marcaId: null }, "GET", CURRENT_TERMS, undefined, fetchImpl)
}

export function recordConsents(ctx: ApiContext, consents: Consents, fetchImpl: typeof fetch = fetch) {
  return apiFetch<CreatorRegistration>({ ...ctx, marcaId: null }, "PUT", REGISTRATION_CONSENTS, consents, fetchImpl)
}

// The birth date and the terms are required; age is never checked, so under
// 18 follows the same flow.
export function consentsMissing(form: ConsentsForm) {
  const missing: ("birthDate" | "terms")[] = []
  if (!form.birthDate.trim()) missing.push("birthDate")
  if (!form.termsAccepted) missing.push("terms")
  return missing
}

export function toConsents(form: ConsentsForm, termsVersion: string): Consents {
  return { birthDate: form.birthDate.trim(), termsVersion, marketing: form.marketing === true }
}
