// The Brand sign-up form: a signed-in User creates its own lead Marca and
// becomes the Owner. CNPJ and WhatsApp live only in this form and in the
// request: never in localStorage, sessionStorage or logs. Pure, so it runs
// under `node --test`.
import { cnpjCharacters, isBrandCnpj } from "../validation/cnpj"
import { ApiError, type ApiContext } from "./client"
import { signUpLeadBrand, type BrandKind, type LeadBrand, type SignUpLeadBrand, type VisitOrigin } from "./me"

export interface LeadBrandForm {
  brandName: string
  whatsapp: string
  website: string
  // "" until the User picks one.
  kind: "" | BrandKind
  cnpj: string
  termsAccepted: boolean
  // Separate opt-in, unchecked until the User ticks it.
  marketing: boolean
}

export type LeadBrandField = "brandName" | "whatsapp" | "website" | "kind" | "cnpj" | "terms"

export function emptyLeadBrandForm(): LeadBrandForm {
  return { brandName: "", whatsapp: "", website: "", kind: "", cnpj: "", termsAccepted: false, marketing: false }
}

// Fields that keep the User from sending, in screen order. The CNPJ must be
// the 14 digits the identity takes.
export function leadBrandMissing(form: LeadBrandForm) {
  const missing: LeadBrandField[] = []
  if (!form.brandName.trim()) missing.push("brandName")
  if (!form.whatsapp.trim()) missing.push("whatsapp")
  if (!form.website.trim()) missing.push("website")
  if (!form.kind) missing.push("kind")
  if (!isBrandCnpj(form.cnpj)) missing.push("cnpj")
  if (!form.termsAccepted) missing.push("terms")
  return missing
}

export function toSignUpLeadBrand(form: LeadBrandForm, termsVersion: string, origin: VisitOrigin | null): SignUpLeadBrand {
  return {
    brandName: form.brandName.trim(),
    whatsapp: form.whatsapp.trim(),
    website: form.website.trim(),
    kind: form.kind || "brand",
    cnpj: cnpjCharacters(form.cnpj),
    termsVersion,
    marketing: form.marketing === true,
    ...origin,
  }
}

export interface RegisterDeps {
  // Reloads the account's Marcas, so the new one is in the list.
  refresh: () => Promise<void>
  select: (id: string) => boolean
  wait?: (ms: number) => Promise<void>
  fetchImpl?: typeof fetch
  // The User just confirmed the e-mail in Clerk: the identity may still say
  // email_not_verified until Clerk's webhook arrives, so the call goes again.
  emailJustVerified?: boolean
}

// The identity stores the User from Clerk's webhook: right after the sign-up
// it may not be there yet (user_not_registered), so the call goes again.
const USER_NOT_REGISTERED = "user_not_registered"
const EMAIL_NOT_VERIFIED = "email_not_verified"
const ATTEMPTS = 3
const RETRY_DELAY_MS = 1500

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

// Creates the lead Marca, then reloads the Marcas and makes it the active one.
export async function registerLeadBrand(ctx: ApiContext, body: SignUpLeadBrand, deps: RegisterDeps) {
  const { wait = sleep, fetchImpl = fetch, emailJustVerified = false } = deps
  const transient = (code: string) => code === USER_NOT_REGISTERED || (emailJustVerified && code === EMAIL_NOT_VERIFIED)
  let brand: LeadBrand | undefined
  for (let attempt = 1; !brand; attempt++) {
    try {
      brand = await signUpLeadBrand(ctx, body, fetchImpl)
    } catch (err) {
      if (!(err instanceof ApiError) || !transient(err.code) || attempt >= ATTEMPTS) throw err
      await wait(RETRY_DELAY_MS * attempt)
    }
  }
  await deps.refresh()
  deps.select(brand.id.toLowerCase())
  return brand
}

// The field to point at for a sign-up error; null for errors not about one.
// cnpj_taken points at the CNPJ too: the message says to ask the Owner.
const FIELD_ERRORS: Record<string, LeadBrandField> = {
  invalid_brand_name: "brandName",
  invalid_cnpj: "cnpj",
  cnpj_taken: "cnpj",
}

export function leadBrandFieldError(err: unknown) {
  return (err instanceof ApiError && FIELD_ERRORS[err.code]) || null
}

// The terms changed while the form was open: load the current ones and ask again.
export function termsChanged(err: unknown) {
  return err instanceof ApiError && err.code === "terms_version_outdated"
}

// What the sign-up asks after 403 email_not_verified, from the e-mail's
// status in Clerk: "confirm" sends a code and asks for it; "wait" means Clerk
// already has it confirmed but the identity has not heard yet (it learns from
// Clerk's user.updated webhook), so only trying again later helps.
export type EmailVerificationPrompt = "confirm" | "wait"

export function emailVerificationPrompt(err: unknown, clerkStatus: string | null | undefined): EmailVerificationPrompt | null {
  if (!(err instanceof ApiError) || err.code !== EMAIL_NOT_VERIFIED) return null
  return clerkStatus === "verified" ? "wait" : "confirm"
}
