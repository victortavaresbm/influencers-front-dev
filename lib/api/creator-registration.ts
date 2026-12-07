// The identity's Creator registration, on the me class: the state and the
// steps left, the consents step and the terms in force. Pure functions, so
// they run under `node --test` without Next.
import type { MessageKey } from "../i18n"
import { cnpjCharacters, isValidCnpj } from "../validation/cnpj"
import { cpfDigits, isValidCpf } from "../validation/cpf"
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

// Personal data step: full name and phone go to identity; CPF, address and
// CNPJ (or "no CNPJ") go to finance. The legal data lives only in this form
// and in the request: never in localStorage, logs or Clerk.
export const REGISTRATION_PERSONAL = `${CREATOR_REGISTRATION}/personal`
export const CREATOR_LEGAL_DATA = "/v1/finance/me/creator/legal-data"

export interface AddressForm {
  postalCode: string
  street: string
  number: string
  complement: string
  district: string
  city: string
  state: string
}

export interface PersonalForm {
  fullName: string
  phone: string
  cpf: string
  address: AddressForm
  // "" until the Creator picks one.
  cnpjChoice: "" | "has" | "none"
  cnpj: string
}

export type PersonalField = "fullName" | "phone" | "cpf" | "address" | "cnpjChoice" | "cnpj"

interface CreatorLegalData {
  cpf: string
  address: (Omit<AddressForm, "complement"> & { complement?: string | null; country: string }) | null
  cnpj: string | null
  noCnpj: boolean
}

const REQUIRED_ADDRESS: (keyof AddressForm)[] = ["postalCode", "street", "number", "district", "city", "state"]

export function emptyPersonalForm(): PersonalForm {
  return {
    fullName: "",
    phone: "",
    cpf: "",
    address: { postalCode: "", street: "", number: "", complement: "", district: "", city: "", state: "" },
    cnpjChoice: "",
    cnpj: "",
  }
}

// Fields that keep the Creator from continuing, in screen order. CPF and CNPJ
// are checked by their digits; the complement is optional.
export function personalMissing(form: PersonalForm) {
  const missing: PersonalField[] = []
  if (!form.fullName.trim()) missing.push("fullName")
  if (!form.phone.trim()) missing.push("phone")
  if (!isValidCpf(form.cpf)) missing.push("cpf")
  if (REQUIRED_ADDRESS.some((key) => !form.address[key].trim())) missing.push("address")
  if (!form.cnpjChoice) missing.push("cnpjChoice")
  else if (form.cnpjChoice === "has" && !isValidCnpj(form.cnpj)) missing.push("cnpj")
  return missing
}

function toLegalData(form: PersonalForm) {
  const { complement, ...address } = form.address
  const trimmed = Object.fromEntries(Object.entries(address).map(([key, value]) => [key, value.trim()]))
  return {
    cpf: cpfDigits(form.cpf),
    address: {
      ...trimmed,
      postalCode: form.address.postalCode.replace(/\D/g, ""),
      state: form.address.state.trim().toUpperCase(),
      ...(complement.trim() ? { complement: complement.trim() } : {}),
      country: "BR",
    },
    ...(form.cnpjChoice === "has" ? { cnpj: cnpjCharacters(form.cnpj) } : { noCnpj: true }),
  }
}

// Finance first: a CPF held by another account stops the step before
// identity records anything.
export async function savePersonalStep(ctx: ApiContext, form: PersonalForm, fetchImpl: typeof fetch = fetch) {
  const me = { ...ctx, marcaId: null }
  await apiFetch<void>(me, "PUT", CREATOR_LEGAL_DATA, toLegalData(form), fetchImpl)
  return apiFetch<CreatorRegistration>(
    me,
    "PUT",
    REGISTRATION_PERSONAL,
    { fullName: form.fullName.trim(), phone: form.phone.trim(), whatsapp: true },
    fetchImpl
  )
}

// Resuming: name and phone come from the identity registration, the rest
// from finance (404 before the first save).
export async function loadPersonalStep(ctx: ApiContext, registration: CreatorRegistration | null, fetchImpl: typeof fetch = fetch) {
  const form = { ...emptyPersonalForm(), fullName: registration?.fullName ?? "", phone: registration?.phone ?? "" }
  let legal: CreatorLegalData
  try {
    legal = await apiFetch<CreatorLegalData>({ ...ctx, marcaId: null }, "GET", CREATOR_LEGAL_DATA, undefined, fetchImpl)
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return form
    throw err
  }
  const address = legal.address
  return {
    ...form,
    cpf: legal.cpf,
    address: address
      ? {
          postalCode: address.postalCode,
          street: address.street,
          number: address.number,
          complement: address.complement ?? "",
          district: address.district,
          city: address.city,
          state: address.state,
        }
      : form.address,
    cnpjChoice: legal.cnpj ? "has" : legal.noCnpj ? "none" : "",
    cnpj: legal.cnpj ?? "",
  } satisfies PersonalForm
}

const PERSONAL_ERRORS: Record<string, { field: PersonalField; key: MessageKey }> = {
  full_name_required: { field: "fullName", key: "creatorRegister.personal.fullNameRequired" },
  phone_required: { field: "phone", key: "creatorRegister.personal.phoneInvalid" },
  invalid_phone: { field: "phone", key: "creatorRegister.personal.phoneInvalid" },
  invalid_cpf: { field: "cpf", key: "creatorRegister.personal.cpfInvalid" },
  // Never names the other account (nor its email): points to access recovery.
  cpf_already_registered: { field: "cpf", key: "creatorRegister.personal.cpfTaken" },
  cpf_immutable: { field: "cpf", key: "creatorRegister.personal.cpfImmutable" },
  address_incomplete: { field: "address", key: "creatorRegister.personal.addressIncomplete" },
  cnpj_choice_required: { field: "cnpjChoice", key: "creatorRegister.personal.cnpjChoiceRequired" },
  invalid_cnpj: { field: "cnpj", key: "creatorRegister.personal.cnpjInvalid" },
}

// The field and message for a save error by its code; null for errors not
// about a field (network, session), shown by apiErrorMessage.
export function personalStepError(err: unknown) {
  return (err instanceof ApiError && PERSONAL_ERRORS[err.code]) || null
}
