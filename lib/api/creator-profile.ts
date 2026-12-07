// The Creator's own profile screen: identity's profile and photo, finance's
// legal data (address, CNPJ, read-only CPF), identity's personal data (phone)
// and social-listening's metrics. All me routes: only the Creator reads them,
// and the metrics come with the Creator's token, never on a Brand screen
// (Meta Platform Terms 5.b.ii). Pure functions, so they run under `node --test`.
import { ApiError, apiFetch, type ApiContext } from "./client"
import type { CreatorRegistration } from "./creator-registration"

export const CREATOR_NICHES = [
  "beauty", "education", "entertainment", "fashion", "finance", "fitness", "food", "gaming", "health",
  "home_decor", "lifestyle", "music", "parenting", "pets", "sports", "tech", "travel", "other",
] as const
export type CreatorNiche = (typeof CREATOR_NICHES)[number]

export const CREATOR_FORMATS = ["short_video", "long_video", "photo", "stories", "live", "text"] as const
export type CreatorFormat = (typeof CREATOR_FORMATS)[number]

export const CREATOR_GENDERS = ["female", "male", "non_binary", "other", "prefer_not_to_say"] as const
export type CreatorGender = (typeof CREATOR_GENDERS)[number]

export const MAX_INTERESTS = 3

export interface CreatorProfileInput {
  creatorName: string
  mainNiche: CreatorNiche
  interests: CreatorNiche[]
  formats: CreatorFormat[]
  bio?: string
  mediaKitUrl?: string
  gender?: CreatorGender
  city?: string
  state?: string
  country?: string
}

export interface CreatorProfile extends Partial<CreatorProfileInput> {
  valid: boolean
  interests: CreatorNiche[]
  formats: CreatorFormat[]
  photoUrl?: string
}

// What the profile form holds: every text field as a string, "" when unset.
export interface ProfileForm {
  creatorName: string
  mainNiche: CreatorNiche | ""
  interests: CreatorNiche[]
  formats: CreatorFormat[]
  bio: string
  mediaKitUrl: string
  gender: CreatorGender | ""
  city: string
  state: string
  country: string
}

export interface CreatorAddress {
  postalCode: string
  street: string
  number: string
  complement?: string | null
  district: string
  city: string
  state: string
  country: string
}

export interface CreatorLegalData {
  cpf: string
  address: CreatorAddress | null
  cnpj: string | null
  noCnpj: boolean
}

export interface MetricCount {
  value: number
  estimated: boolean
}

export interface AudienceShare {
  key: string
  accounts: number
}

export interface CreatorMetrics {
  instagram: {
    username: string
    followers: MetricCount
    reach: MetricCount
    accountsEngaged: MetricCount
    interactions: MetricCount
    views: MetricCount
    windowDays: number
    audience: { byAge: AudienceShare[]; byGender: AudienceShare[]; byCountry: AudienceShare[]; byCity: AudienceShare[] }
    fetchedAt: string
  }
}

export const CREATOR_PROFILE = "/v1/identity/me/creator/profile"
export const CREATOR_PROFILE_PHOTO = `${CREATOR_PROFILE}/photo`
export const REGISTRATION_PERSONAL = "/v1/identity/me/creator/registration/personal"
export const CREATOR_LEGAL_DATA = "/v1/finance/me/creator/legal-data"
export const CREATOR_METRICS = "/v1/social-listening/me/creator/metrics"

const me = (ctx: ApiContext): ApiContext => ({ ...ctx, marcaId: null })

// 404 means "nothing there yet" on the me routes below.
async function orNull<T>(request: Promise<T>) {
  try {
    return await request
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

export function loadCreatorProfile(ctx: ApiContext, fetchImpl: typeof fetch = fetch) {
  return apiFetch<CreatorProfile>(me(ctx), "GET", CREATOR_PROFILE, undefined, fetchImpl)
}

export function saveCreatorProfile(ctx: ApiContext, input: CreatorProfileInput, fetchImpl: typeof fetch = fetch) {
  return apiFetch<CreatorProfile>(me(ctx), "PUT", CREATOR_PROFILE, input, fetchImpl)
}

// The photo goes as the request body itself; the gateway allows up to 5 MiB here.
export function uploadCreatorPhoto(ctx: ApiContext, photo: Blob, fetchImpl: typeof fetch = fetch) {
  return apiFetch<CreatorProfile>(me(ctx), "PUT", CREATOR_PROFILE_PHOTO, photo, fetchImpl)
}

// null: no Instagram connected (creator_social_account_not_connected).
export function loadCreatorMetrics(ctx: ApiContext, fetchImpl: typeof fetch = fetch) {
  return orNull(apiFetch<CreatorMetrics>(me(ctx), "GET", CREATOR_METRICS, undefined, fetchImpl))
}

// null: nothing stored yet (creator_legal_data_not_found).
export function loadCreatorLegalData(ctx: ApiContext, fetchImpl: typeof fetch = fetch) {
  return orNull(apiFetch<CreatorLegalData>(me(ctx), "GET", CREATOR_LEGAL_DATA, undefined, fetchImpl))
}

export function saveCreatorLegalData(ctx: ApiContext, body: LegalDataInput, fetchImpl: typeof fetch = fetch) {
  return apiFetch<void>(me(ctx), "PUT", CREATOR_LEGAL_DATA, body, fetchImpl)
}

export function recordPersonal(
  ctx: ApiContext,
  personal: { fullName: string; phone: string; whatsapp?: boolean },
  fetchImpl: typeof fetch = fetch
) {
  return apiFetch<CreatorRegistration>(me(ctx), "PUT", REGISTRATION_PERSONAL, personal, fetchImpl)
}

// City, state and country come from the registration address when the
// profile has none of its own; the Creator may change them after.
export function toProfileForm(profile: CreatorProfile | null, address: CreatorAddress | null): ProfileForm {
  return {
    creatorName: profile?.creatorName ?? "",
    mainNiche: profile?.mainNiche ?? "",
    interests: profile?.interests ?? [],
    formats: profile?.formats ?? [],
    bio: profile?.bio ?? "",
    mediaKitUrl: profile?.mediaKitUrl ?? "",
    gender: profile?.gender ?? "",
    city: profile?.city || address?.city || "",
    state: profile?.state || address?.state || "",
    country: profile?.country || address?.country || "",
  }
}

export function profileMissing(form: ProfileForm) {
  const missing: ("creatorName" | "mainNiche")[] = []
  if (!form.creatorName.trim()) missing.push("creatorName")
  if (!form.mainNiche) missing.push("mainNiche")
  return missing
}

// Adds or removes an interest; a fourth one is ignored.
export function toggleInterest(interests: CreatorNiche[], niche: CreatorNiche) {
  if (interests.includes(niche)) return interests.filter((n) => n !== niche)
  return interests.length >= MAX_INTERESTS ? interests : [...interests, niche]
}

export function toProfileInput(form: ProfileForm): CreatorProfileInput {
  const text = (value: string) => value.trim() || undefined
  return {
    creatorName: form.creatorName.trim(),
    mainNiche: form.mainNiche as CreatorNiche,
    interests: form.interests.slice(0, MAX_INTERESTS),
    formats: form.formats,
    bio: text(form.bio),
    mediaKitUrl: text(form.mediaKitUrl),
    gender: form.gender || undefined,
    city: text(form.city),
    state: text(form.state),
    country: text(form.country),
  }
}

// The CPF is read only here: the stored one goes back unchanged, which the
// finance treats as no change. Address and CNPJ choice are the edit.
export interface LegalDataInput {
  cpf: string
  address: Omit<CreatorAddress, "complement"> & { complement?: string }
  cnpj?: string
  noCnpj?: boolean
}

export function toLegalDataInput(legal: CreatorLegalData, address: CreatorAddress, cnpj: string): LegalDataInput {
  const { complement, ...rest } = address
  return {
    cpf: legal.cpf,
    address: { ...rest, ...(complement?.trim() ? { complement: complement.trim() } : {}) },
    ...(cnpj.trim() ? { cnpj: cnpj.trim() } : { noCnpj: true }),
  }
}

export function formatCpf(cpf: string) {
  const digits = cpf.replace(/\D/g, "")
  return digits.length === 11 ? digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : cpf
}

export type MetricKey = "followers" | "reach" | "accountsEngaged" | "interactions" | "views"
const METRIC_KEYS: MetricKey[] = ["followers", "reach", "accountsEngaged", "interactions", "views"]

export function metricTiles(metrics: CreatorMetrics) {
  return METRIC_KEYS.map((key) => ({ key, ...metrics.instagram[key] }))
}
