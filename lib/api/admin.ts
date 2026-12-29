// The admin class of the gateway: global routes for the Platform Admin, who
// creates Marcas, publishes the terms and sets up the coin offers. Pure
// functions, so they run under `node --test` without Next.
//
// The gateway lists the Marcas and the Marca leads for the Admin, not the
// offers, so the panel keeps what it created in the browser
// (lib/stores/admin.ts).
import { ApiError, apiFetch, type ApiContext } from "./client"
import type { DemoRequest } from "./demo-request"
import type { Branding } from "./me"
import { cnpjCharacters, isBrandCnpj } from "../validation/cnpj"

export const MODULE_KEYS = ["finance", "gamification", "materials", "sales", "social_listening"] as const
export type ModuleKey = (typeof MODULE_KEYS)[number]

export const SUSPENSION_REASONS = ["fraud", "contract", "other"] as const
export type SuspensionReason = (typeof SUSPENSION_REASONS)[number]

export type MemberRole = "owner" | "manager"

export interface CreateBrandInput {
  name: string
  address: string
  primaryColor: string
  ownerEmail: string
  // Sent only on creation: the gateway never returns it.
  cnpj: string
  plan?: string
}

export interface AdminBrand {
  id: string
  name: string
  address: string
  branding: Branding
  plan: string
  modules: ModuleKey[]
  ownerInvitationId: string
}

// A Marca in the Admin's picker: any Marca on the platform. No CNPJ,
// WhatsApp nor Owner e-mail.
export interface AdminBrandItem {
  id: string
  name: string
  address: string
  branding: Branding
  // "" when the Marca has no Plan.
  plan: string
  // Enabled Modules, sorted.
  modules: ModuleKey[]
  suspended: boolean
  // Absent on a released Marca the Admin created.
  leadStatus?: BrandStatus
  createdAt: string
}

export interface AdminBrandPage {
  brands: AdminBrandItem[]
  // Absent on the last page.
  nextCursor?: string
}

export interface AdminBrandQuery {
  // Matches the name or the current address, case-insensitive.
  q?: string
  cursor?: string
  limit?: number
}

export const ADMIN_BRAND_SEARCH_MAX = 100

export interface BrandModules {
  plan: string
  modules: { key: ModuleKey; enabled: boolean; source: "plan" | "manual" }[]
}

export interface PlanPreview {
  plan: string
  turnOn: ModuleKey[]
  turnOff: ModuleKey[]
  manualOverridesLost: ModuleKey[]
}

export interface BrandSuspension {
  suspended: boolean
  activeLocks: ("financial" | "manual")[]
}

export interface Agency {
  id: string
  name: string
  memberInvitationId: string
}

export interface TermsVersionInput {
  version: string
  termsUrl: string
  privacyUrl: string
}

export interface TermsVersion extends TermsVersionInput {
  publishedAt: string
}

export interface MemberInvitation {
  id: string
  email: string
  role: MemberRole
}

// A coin plan (monthly) or pack (one-off). The offerId stays across versions.
export type CoinOfferKind = "plan" | "pack"

export interface CoinOfferInput {
  name: string
  priceCents: number
  coins: number
}

export interface CoinOffer extends CoinOfferInput {
  id: string
  offerId: string
  version: number
  active: boolean
}

export interface CoinPrice {
  action: string
  priceCoins: number
}

export interface CoinAdjustmentInput {
  amountCoins: number
  reason: string
  // Required on a credit, absent on a debit.
  expiresAt?: string
}

export interface CoinEntryResult {
  entryId: string
  amountCoins: number
  balanceCoins: number
  walletVersion: number
}

// --- Marca leads: the Marcas that signed themselves up. Brands the Admin
// created are not leads. The lead holds CNPJ, WhatsApp and e-mail: it stays in
// the panel's memory, never in the registry nor localStorage.

export const LEAD_STATUSES = ["lead", "demo_requested", "released", "not_released"] as const
export type LeadStatus = (typeof LEAD_STATUSES)[number]
// A Marca the Admin created waits for the release without being a lead.
export type BrandStatus = LeadStatus | "awaiting_release"

// A Marca added to the panel by id: its situation comes from the identity, so
// one awaiting the release does not look released. The CNPJ is left out.
export function knownBrand(record: AdminBrandRecord, typed: { name: string; address: string }) {
  return { id: record.id, name: typed.name.trim() || record.name, address: typed.address.trim() || record.address, leadStatus: record.status }
}

export function isUnreleased(status: BrandStatus | undefined) {
  return status !== undefined && status !== "released"
}

// The Admin's read of any Marca. The CNPJ is "" when it has none and stays in
// component state only.
export interface AdminBrandRecord {
  id: string
  name: string
  address: string
  status: BrandStatus
  cnpj: string
}

export interface BrandLead {
  id: string
  name: string
  // 14 digits, unmasked.
  cnpj: string
  status: LeadStatus
  whatsapp: string
  website: string
  kind: "brand" | "agency"
  source: string
  utm: { source: string; medium: string; campaign: string; term: string; content: string }
  landingPage: string
  createdAt: string
  owner: { name: string; email: string }
  // A flag only: nothing is blocked.
  freeEmail: boolean
  termsVersion: string
  termsAcceptedAt?: string
  marketingOptIn: boolean
  // The demo request; absent until the lead asks.
  answers?: DemoRequest & { requestedAt: string }
}

export interface LeadDecision {
  action: "released" | "not_released"
  // Empty on a release.
  reason: string
  decidedBy: string
  decidedAt: string
}

export interface BrandLeadDetail extends BrandLead {
  // Oldest first.
  decisions: LeadDecision[]
}

export interface BrandLeadPage {
  leads: BrandLead[]
  // Absent on the last page.
  nextCursor?: string
}

export interface BrandLeadQuery {
  status?: LeadStatus
  cursor?: string
}

export interface MarcaFreeQuota {
  marcaId: string
  searchesUsed: number
  profilesUsed: number
  searchesLeft: number
  profilesLeft: number
}

// The Admin's decision on a lead. A release sets the Plan ("" for none) and
// the Modules: absent takes the Plan's, [] enables none. A refusal carries a
// reason only the Admin ever sees.
export interface ReleaseBrandInput {
  plan: string
  modules?: ModuleKey[]
}

export interface BrandRelease {
  id: string
  status: "released"
  plan: string
  // Enabled Modules, sorted.
  modules: ModuleKey[]
}

export interface BrandRefusal {
  id: string
  status: "not_released"
}

// What the release window knows beyond the release itself.
export type ReleaseOptions = ReleaseBrandInput & {
  // The CNPJ the identity holds: a different one in the billing is saved
  // there first. Absent leaves the identity alone.
  savedCnpj?: string
  // Each part saved before the release, so a failure can say what is missing.
  onSaved?: (part: "cnpj" | "billing") => void
}

// A release saves how the Marca pays before releasing it.
export type LeadDecisionInput =
  | ({ action: "released"; billing: BillingSetupInput } & ReleaseOptions)
  | { action: "not_released"; reason: string }

// --- Billing setup: the Assinatura, the Taxa da Plataforma and the billing
// data, kept by the finance. CNPJ and e-mail live in the screen state only.

export const BILLING_FIELDS = ["amountCents", "platformFeeRate", "billingStartsOn", "cnpj", "legalName", "billingEmail"] as const
export type BillingField = (typeof BILLING_FIELDS)[number]

export interface BillingSetupInput {
  amountCents: number
  // A fraction: 0.105 is 10.5%.
  platformFeeRate: number
  // "2027-01-16"
  billingStartsOn: string
  cnpj: string
  legalName: string
  billingEmail: string
}

// What is stored; null is not sent yet.
export type BillingSetup = { [K in keyof BillingSetupInput]: BillingSetupInput[K] | null } & {
  configured: boolean
  missingFields: BillingField[]
  // Where the Assinatura is, null without one; absent on an older finance.
  state?: Subscription["state"] | null
  // The last day billed, set only while ended.
  endedOn?: string | null
}

// What the Admin types about the billing. The CNPJ is apart: the release window
// reads it from the Brand record and lets the Admin fix it.
export interface BillingForm {
  amount: string
  feePercent: string
  billingStartsOn: string
  legalName: string
  billingEmail: string
}

export const LEGAL_NAME_MAX = 200

// The Assinatura as the finance answers a change or an end. It is "configured"
// until the release starts it.
export interface Subscription {
  subscriptionId: string
  state: "configured" | "active" | "ended"
  amountCents: number
  platformFeeRate: number
  billingStartsOn: string
  // The last day billed; null while it goes on.
  endedOn: string | null
}

export type SubscriptionValues = Pick<Subscription, "amountCents" | "platformFeeRate">

// What the screen shows of an Assinatura, from the billing setup or from the
// answer of a change or an end.
export type SubscriptionSnapshot = SubscriptionValues & Pick<Subscription, "billingStartsOn"> & Partial<Pick<Subscription, "state" | "endedOn">>

// The finance's event reaches the identity a moment after the save.
export const RELEASE_RETRY_DELAYS_MS = [500, 1000, 2000, 3000]

export const REFUSAL_REASON_MAX = 500

// The social-listening reads at most this many Marcas per call.
export const FREE_QUOTA_BATCH = 200

const IDENTITY = "/v1/identity/admin"
const FINANCE = "/v1/finance/admin"
const enc = encodeURIComponent

export const adminPaths = {
  // v2 asks the CNPJ; v1 leaves the identity once the panel moves off it.
  brands: "/v2/identity/admin/brands",
  brandList: ({ q, cursor, limit }: AdminBrandQuery) => {
    const query = new URLSearchParams()
    if (q?.trim()) query.set("q", q.trim())
    if (cursor) query.set("cursor", cursor)
    if (limit) query.set("limit", String(limit))
    const search = query.toString()
    return search ? `${IDENTITY}/brands?${search}` : `${IDENTITY}/brands`
  },
  release: (brandId: string) => `${IDENTITY}/brands/${enc(brandId)}/release`,
  refuse: (brandId: string) => `${IDENTITY}/brands/${enc(brandId)}/refuse`,
  brandAddress: (brandId: string) => `${IDENTITY}/brands/${enc(brandId)}/address`,
  brandRecord: (brandId: string) => `${IDENTITY}/brands/${enc(brandId)}`,
  brandCnpj: (brandId: string) => `${IDENTITY}/brands/${enc(brandId)}/cnpj`,
  planPreview: (brandId: string, plan: string) => `${IDENTITY}/brands/${enc(brandId)}/plan/preview?plan=${enc(plan)}`,
  plan: (brandId: string) => `${IDENTITY}/brands/${enc(brandId)}/plan`,
  module: (brandId: string, module: ModuleKey) => `${IDENTITY}/brands/${enc(brandId)}/modules/${enc(module)}`,
  suspension: (brandId: string) => `${IDENTITY}/brands/${enc(brandId)}/suspension`,
  agencies: `${IDENTITY}/agencies`,
  agencyMember: (agencyId: string, memberId: string) => `${IDENTITY}/agencies/${enc(agencyId)}/members/${enc(memberId)}`,
  termsVersions: `${IDENTITY}/terms-versions`,
  brandLeads: ({ status, cursor }: BrandLeadQuery) => {
    const query = new URLSearchParams()
    if (status) query.set("status", status)
    if (cursor) query.set("cursor", cursor)
    const search = query.toString()
    return search ? `${IDENTITY}/brand-leads?${search}` : `${IDENTITY}/brand-leads`
  },
  brandLead: (brandId: string) => `${IDENTITY}/brand-leads/${enc(brandId)}`,
  freeQuotas: (marcaIds: string[]) => `/v1/social-listening/admin/free-quotas?marcaIds=${marcaIds.map(enc).join(",")}`,
  discoveryLimit: (brandId: string) => `/v1/social-listening/admin/marcas/${enc(brandId)}/discovery-limit`,
  billingSetup: (brandId: string) => `${FINANCE}/brands/${enc(brandId)}/billing-setup`,
  subscription: (brandId: string) => `${FINANCE}/brands/${enc(brandId)}/subscription`,
  subscriptionEnd: (brandId: string) => `${FINANCE}/brands/${enc(brandId)}/subscription/end`,
  coinPrice: (action: string) => `${FINANCE}/coin-prices/${enc(action)}`,
  coinOffers: (kind: CoinOfferKind) => `${FINANCE}/coin-${kind}s`,
  coinOffer: (kind: CoinOfferKind, offerId: string) => `${FINANCE}/coin-${kind}s/${enc(offerId)}`,
  coinAdjustments: (brandId: string) => `${FINANCE}/brands/${enc(brandId)}/coin-adjustments`,
  creatorCpf: (creatorId: string) => `${FINANCE}/creators/${enc(creatorId)}/cpf`,
}

// Member invitations are a marca route: the Admin acts there with the Owner's
// powers, inside the Marca named by X-Marca-Id.
export const MEMBER_INVITATIONS = "/v1/identity/marca/members/invitations"

// The admin class is global: it never sends X-Marca-Id.
function global(ctx: ApiContext): ApiContext {
  return { ...ctx, marcaId: null }
}

type Fetch = typeof fetch

export const adminApi = {
  createBrand: (ctx: ApiContext, input: CreateBrandInput, f: Fetch = fetch) =>
    apiFetch<AdminBrand>(global(ctx), "POST", adminPaths.brands, brandBody(input), f),
  changeAddress: (ctx: ApiContext, brandId: string, address: string, f: Fetch = fetch) =>
    apiFetch<{ id: string; address: string }>(global(ctx), "PUT", adminPaths.brandAddress(brandId), { address }, f),
  getBrandRecord: (ctx: ApiContext, brandId: string, f: Fetch = fetch) =>
    apiFetch<AdminBrandRecord>(global(ctx), "GET", adminPaths.brandRecord(brandId), undefined, f),
  // Changes the identity only: the finance gets the CNPJ with the billing setup.
  changeCnpj: (ctx: ApiContext, brandId: string, cnpj: string, f: Fetch = fetch) =>
    apiFetch<{ id: string; cnpj: string }>(global(ctx), "PUT", adminPaths.brandCnpj(brandId), { cnpj }, f),
  previewPlan: (ctx: ApiContext, brandId: string, plan: string, f: Fetch = fetch) =>
    apiFetch<PlanPreview>(global(ctx), "GET", adminPaths.planPreview(brandId, plan), undefined, f),
  changePlan: (ctx: ApiContext, brandId: string, plan: string, confirmOverrides: boolean, f: Fetch = fetch) =>
    apiFetch<BrandModules>(global(ctx), "PUT", adminPaths.plan(brandId), { plan, confirmOverrides }, f),
  setModule: (ctx: ApiContext, brandId: string, module: ModuleKey, enabled: boolean, f: Fetch = fetch) =>
    apiFetch<BrandModules>(global(ctx), "PUT", adminPaths.module(brandId, module), { enabled }, f),
  suspend: (ctx: ApiContext, brandId: string, reason: SuspensionReason, f: Fetch = fetch) =>
    apiFetch<BrandSuspension>(global(ctx), "POST", adminPaths.suspension(brandId), { reason }, f),
  liftSuspension: (ctx: ApiContext, brandId: string, f: Fetch = fetch) =>
    apiFetch<BrandSuspension>(global(ctx), "DELETE", adminPaths.suspension(brandId), undefined, f),
  createAgency: (ctx: ApiContext, input: { name: string; memberEmail: string }, f: Fetch = fetch) =>
    apiFetch<Agency>(global(ctx), "POST", adminPaths.agencies, input, f),
  removeAgencyMember: (ctx: ApiContext, agencyId: string, memberId: string, f: Fetch = fetch) =>
    apiFetch<void>(global(ctx), "DELETE", adminPaths.agencyMember(agencyId, memberId), undefined, f),
  publishTerms: (ctx: ApiContext, input: TermsVersionInput, f: Fetch = fetch) =>
    apiFetch<TermsVersion>(global(ctx), "POST", adminPaths.termsVersions, input, f),
  inviteMember: (ctx: ApiContext, brandId: string, input: { email: string; role: MemberRole }, f: Fetch = fetch) =>
    apiFetch<MemberInvitation>({ ...ctx, marcaId: brandId }, "POST", MEMBER_INVITATIONS, input, f),
  setDiscoveryLimit: (ctx: ApiContext, brandId: string, hourlyLimit: number, f: Fetch = fetch) =>
    apiFetch<unknown>(global(ctx), "PUT", adminPaths.discoveryLimit(brandId), { hourlyLimit }, f),
  setCoinPrice: (ctx: ApiContext, price: CoinPrice, f: Fetch = fetch) =>
    apiFetch<CoinPrice>(global(ctx), "PUT", adminPaths.coinPrice(price.action), { priceCoins: price.priceCoins }, f),
  createOffer: (ctx: ApiContext, kind: CoinOfferKind, input: CoinOfferInput, f: Fetch = fetch) =>
    apiFetch<CoinOffer>(global(ctx), "POST", adminPaths.coinOffers(kind), input, f),
  editOffer: (ctx: ApiContext, kind: CoinOfferKind, offerId: string, input: CoinOfferInput, f: Fetch = fetch) =>
    apiFetch<CoinOffer>(global(ctx), "PUT", adminPaths.coinOffer(kind, offerId), input, f),
  deactivateOffer: (ctx: ApiContext, kind: CoinOfferKind, offerId: string, f: Fetch = fetch) =>
    apiFetch<CoinOffer>(global(ctx), "DELETE", adminPaths.coinOffer(kind, offerId), undefined, f),
  adjustCoins: (ctx: ApiContext, brandId: string, input: CoinAdjustmentInput, f: Fetch = fetch) =>
    apiFetch<CoinEntryResult>(global(ctx), "POST", adminPaths.coinAdjustments(brandId), input, f),
  correctCpf: (ctx: ApiContext, creatorId: string, cpf: string, f: Fetch = fetch) =>
    apiFetch<void>(global(ctx), "PUT", adminPaths.creatorCpf(creatorId), { cpf }, f),
  listBrands: (ctx: ApiContext, query: AdminBrandQuery, f: Fetch = fetch) =>
    apiFetch<AdminBrandPage>(global(ctx), "GET", adminPaths.brandList(query), undefined, f),
  listBrandLeads: (ctx: ApiContext, query: BrandLeadQuery, f: Fetch = fetch) =>
    apiFetch<BrandLeadPage>(global(ctx), "GET", adminPaths.brandLeads(query), undefined, f),
  getBrandLead: (ctx: ApiContext, brandId: string, f: Fetch = fetch) =>
    apiFetch<BrandLeadDetail>(global(ctx), "GET", adminPaths.brandLead(brandId), undefined, f),
  releaseBrand: (ctx: ApiContext, brandId: string, { plan, modules }: ReleaseBrandInput, f: Fetch = fetch) =>
    apiFetch<BrandRelease>(global(ctx), "POST", adminPaths.release(brandId), modules ? { plan: plan.trim(), modules } : { plan: plan.trim() }, f),
  getBillingSetup: (ctx: ApiContext, brandId: string, f: Fetch = fetch) =>
    apiFetch<BillingSetup>(global(ctx), "GET", adminPaths.billingSetup(brandId), undefined, f),
  saveBillingSetup: (ctx: ApiContext, brandId: string, input: BillingSetupInput, f: Fetch = fetch) =>
    apiFetch<BillingSetup>(global(ctx), "PUT", adminPaths.billingSetup(brandId), input, f),
  changeSubscription: (ctx: ApiContext, brandId: string, values: SubscriptionValues, f: Fetch = fetch) =>
    apiFetch<Subscription>(global(ctx), "PUT", adminPaths.subscription(brandId), values, f),
  endSubscription: (ctx: ApiContext, brandId: string, endedOn: string, f: Fetch = fetch) =>
    apiFetch<Subscription>(global(ctx), "POST", adminPaths.subscriptionEnd(brandId), { endedOn }, f),
  refuseBrand: (ctx: ApiContext, brandId: string, reason: string, f: Fetch = fetch) =>
    apiFetch<BrandRefusal>(global(ctx), "POST", adminPaths.refuse(brandId), { reason: reason.trim() }, f),
  listFreeQuotas: async (ctx: ApiContext, marcaIds: string[], f: Fetch = fetch) => {
    const quotas: MarcaFreeQuota[] = []
    for (let i = 0; i < marcaIds.length; i += FREE_QUOTA_BATCH) {
      const path = adminPaths.freeQuotas(marcaIds.slice(i, i + FREE_QUOTA_BATCH))
      const page = await apiFetch<{ freeQuotas: MarcaFreeQuota[] }>(global(ctx), "GET", path, undefined, f)
      quotas.push(...page.freeQuotas)
    }
    return quotas
  },
}

// The quota usage lives in the social-listening, the lead in the identity:
// the list joins them by the Marca id. A lead without an answer has none.
export function joinFreeQuotas(leads: BrandLead[], quotas: MarcaFreeQuota[]) {
  const byMarca = new Map(quotas.map((quota) => [quota.marcaId, quota]))
  return leads.map((lead) => ({ ...lead, freeQuota: byMarca.get(lead.id) }))
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

// The billing setup goes first: a failed save releases nothing. Until the
// identity hears of it, the release answers billing_setup_required.
export async function configureAndRelease(ctx: ApiContext, brandId: string, billing: BillingSetupInput, release: ReleaseOptions, f: Fetch = fetch, wait = sleep) {
  if (release.savedCnpj !== undefined && release.savedCnpj !== billing.cnpj) {
    await adminApi.changeCnpj(ctx, brandId, billing.cnpj, f)
    release.onSaved?.("cnpj")
  }
  await adminApi.saveBillingSetup(ctx, brandId, billing, f)
  release.onSaved?.("billing")
  for (let attempt = 0; ; attempt++) {
    try {
      return await adminApi.releaseBrand(ctx, brandId, release, f)
    } catch (err) {
      const pending = err instanceof ApiError && err.code === "billing_setup_required"
      if (!pending || attempt === RELEASE_RETRY_DELAYS_MS.length) throw err
      await wait(RELEASE_RETRY_DELAYS_MS[attempt])
    }
  }
}

// Releases or turns the lead down, then reads it again so the detail shows
// the new status and decision. A failed action reads nothing.
export async function decideBrandLead(ctx: ApiContext, brandId: string, decision: LeadDecisionInput, f: Fetch = fetch, wait = sleep) {
  if (decision.action === "released") await configureAndRelease(ctx, brandId, decision.billing, decision, f, wait)
  else await adminApi.refuseBrand(ctx, brandId, decision.reason, f)
  return adminApi.getBrandLead(ctx, brandId, f)
}

export type SavedParts = { cnpj: boolean; billing: boolean }

// What one release attempt saved. A CNPJ saved before counts only when `sent`
// is the one the identity holds; the billing, only when this attempt saved it.
export function releaseAttempt(previous?: SavedParts, sent?: string, held?: string) {
  const saved: SavedParts = { cnpj: Boolean(previous?.cnpj) && sent === held, billing: false }
  return { saved, onSaved: (part: keyof SavedParts) => void (saved[part] = true) }
}

// The error of a release that stopped halfway, naming what is still missing.
export function releasePending(saved: SavedParts, message: string) {
  if (saved.billing) return `Cobrança salva no finance, mas a liberação não foi confirmada. ${message}`
  if (saved.cnpj) return `CNPJ salvo no cadastro (identity); falta a cobrança no finance. ${message}`
  return message
}

export function isRefusalReason(reason: string) {
  const text = reason.trim()
  return text.length > 0 && text.length <= REFUSAL_REASON_MAX
}

export type LeadSeal = "free_email" | "agency"

// What the list flags on a lead. Flags only: nothing is blocked.
export function leadSeals(lead: BrandLead) {
  const seals: LeadSeal[] = []
  if (lead.freeEmail) seals.push("free_email")
  if (lead.kind === "agency") seals.push("agency")
  return seals
}

// The CNPJ goes without punctuation; a blank plan is left out.
function brandBody({ plan, ...input }: CreateBrandInput): CreateBrandInput {
  const body = { ...input, cnpj: cnpjCharacters(input.cnpj) }
  return plan?.trim() ? { ...body, plan: plan.trim() } : body
}

// --- Who is an Admin

// "second_factor_required": the gateway asks a verified second factor before
// telling whether the account is an Admin. "unknown": the check itself failed.
export type AdminAccess = "admin" | "not_admin" | "second_factor_required" | "unknown"

// No route answers "am I an Admin?" yet, so the panel asks a harmless admin
// read: the plan preview of a Marca that cannot exist. Only an Admin gets past
// the gateway and reaches the identity, which answers brand_not_found.
export const ADMIN_PROBE_BRAND = "00000000-0000-0000-0000-000000000000"
const PROBE_PLAN = "admin-probe"
const ADMIN_ONLY_ANSWERS = new Set(["brand_not_found", "unknown_plan"])

export async function probeAdmin(ctx: ApiContext, f: Fetch = fetch): Promise<AdminAccess> {
  try {
    await adminApi.previewPlan(ctx, ADMIN_PROBE_BRAND, PROBE_PLAN, f)
    return "admin"
  } catch (err) {
    if (!(err instanceof ApiError)) return "unknown"
    if (err.code === "admin_required") return "not_admin"
    if (err.code === "second_factor_required") return "second_factor_required"
    return ADMIN_ONLY_ANSWERS.has(err.code) ? "admin" : "unknown"
  }
}

// --- Validation shared by the forms and the base data

const ADDRESS = /^[a-zA-Z0-9]+(-[a-zA-Z0-9]+)*$/
const COLOR = /^#[0-9A-Fa-f]{6}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const COIN_ACTION = /^[a-z][a-z0-9_]{0,63}$/

export function isBrandAddress(value: string) {
  return value.length >= 3 && value.length <= 63 && ADDRESS.test(value)
}

export function isColor(value: string) {
  return COLOR.test(value)
}

export function isEmail(value: string) {
  return value.length <= 254 && EMAIL.test(value)
}

export function isHttpsUrl(value: string) {
  try {
    return new URL(value).protocol === "https:"
  } catch {
    return false
  }
}

export function isCoinAction(value: string) {
  return COIN_ACTION.test(value)
}

// "Marca Demo Ltda." → "marca-demo-ltda"
export function toBrandAddress(name: string) {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63)
    .replace(/-+$/, "")
}

export function brandProblems(input: CreateBrandInput) {
  const problems: string[] = []
  if (!input.name.trim()) problems.push("name")
  if (!isBrandAddress(input.address)) problems.push("address")
  if (!isColor(input.primaryColor)) problems.push("primaryColor")
  if (!isEmail(input.ownerEmail.trim())) problems.push("ownerEmail")
  if (!isBrandCnpj(input.cnpj)) problems.push("cnpj")
  return problems
}

export function termsProblems(input: TermsVersionInput) {
  const problems: string[] = []
  if (!input.version.trim() || input.version.length > 50) problems.push("version")
  if (!isHttpsUrl(input.termsUrl)) problems.push("termsUrl")
  if (!isHttpsUrl(input.privacyUrl)) problems.push("privacyUrl")
  return problems
}

export function offerProblems(input: CoinOfferInput) {
  const problems: string[] = []
  const name = input.name.trim()
  if (!name || name.length > 80) problems.push("name")
  if (!Number.isInteger(input.priceCents) || input.priceCents < 1) problems.push("priceCents")
  if (!Number.isInteger(input.coins) || input.coins < 1) problems.push("coins")
  return problems
}

// Turns "1.299,90", "99,90" or "99.90" into cents; NaN when it is not a price.
export function reaisToCents(value: string) {
  const text = value.trim()
  const normalized = text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text
  const amount = Number(normalized)
  return text && Number.isFinite(amount) ? Math.round(amount * 100) : NaN
}

// "1.234,56" → 123456. Only the Brazilian format: "99.90" would be ambiguous,
// and reaisToCents alone reads "1.000" as one real.
function subscriptionCents(value: string) {
  const text = value.trim()
  return /^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(text) ? reaisToCents(text.replace(/\./g, "")) : NaN
}

export function centsToReais(cents: number) {
  const digits = String(cents).padStart(3, "0")
  return `${digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ".")},${digits.slice(-2)}`
}

// "10,5" → 0.105. The decimal point moves in the text: no float division.
export function percentToRate(value: string) {
  const match = /^(\d{1,3})(?:[,.](\d{1,4}))?$/.exec(value.trim())
  if (!match) return NaN
  const digits = match[1].padStart(3, "0") + (match[2] ?? "").padEnd(4, "0")
  const rate = Number(`${digits[0]}.${digits.slice(1)}`)
  return rate <= 1 ? rate : NaN
}

// 0.105 → "10,5"
export function rateToPercent(rate: number) {
  const digits = rate.toFixed(6).replace(".", "")
  const decimals = digits.slice(3).replace(/0+$/, "")
  return `${Number(digits.slice(0, 3))}${decimals && `,${decimals}`}`
}

export function billingForm(setup?: BillingSetup): BillingForm {
  return {
    amount: setup?.amountCents == null ? "" : centsToReais(setup.amountCents),
    feePercent: setup?.platformFeeRate == null ? "" : rateToPercent(setup.platformFeeRate),
    billingStartsOn: setup?.billingStartsOn ?? "",
    legalName: setup?.legalName ?? "",
    billingEmail: setup?.billingEmail ?? "",
  }
}

// null when the Marca has no Assinatura: the finance holds no price for it.
export function subscriptionFromSetup({ amountCents, platformFeeRate, billingStartsOn, state, endedOn }: BillingSetup): SubscriptionSnapshot | null {
  if (amountCents == null || platformFeeRate == null || billingStartsOn == null) return null
  return { amountCents, platformFeeRate, billingStartsOn, ...(state && { state, endedOn }) }
}

// The new price and Taxa of an Assinatura, typed as in the billing setup.
export function parseSubscriptionForm(form: Pick<BillingForm, "amount" | "feePercent">): { input?: SubscriptionValues; invalid: BillingField[] } {
  const input: SubscriptionValues = { amountCents: subscriptionCents(form.amount), platformFeeRate: percentToRate(form.feePercent) }
  const invalid: BillingField[] = []
  if (!Number.isSafeInteger(input.amountCents)) invalid.push("amountCents")
  if (Number.isNaN(input.platformFeeRate)) invalid.push("platformFeeRate")
  return invalid.length ? { invalid } : { input, invalid }
}

// The request body, or the fields to mark when something is missing or invalid.
export function parseBillingForm(form: BillingForm, cnpj: string): { input?: BillingSetupInput; invalid: BillingField[] } {
  const input: BillingSetupInput = {
    amountCents: subscriptionCents(form.amount),
    platformFeeRate: percentToRate(form.feePercent),
    billingStartsOn: form.billingStartsOn,
    cnpj: cnpjCharacters(cnpj),
    legalName: form.legalName.trim(),
    billingEmail: form.billingEmail.trim(),
  }
  const year = Number(input.billingStartsOn.slice(0, 4))
  const ok: Record<BillingField, boolean> = {
    amountCents: Number.isSafeInteger(input.amountCents),
    platformFeeRate: !Number.isNaN(input.platformFeeRate),
    billingStartsOn: /^\d{4}-\d{2}-\d{2}$/.test(input.billingStartsOn) && year >= 2000 && year <= 2100,
    cnpj: isBrandCnpj(cnpj),
    legalName: input.legalName !== "" && input.legalName.length <= LEGAL_NAME_MAX,
    billingEmail: isEmail(input.billingEmail),
  }
  const invalid = BILLING_FIELDS.filter((field) => !ok[field])
  return invalid.length ? { invalid } : { input, invalid }
}

// The fields the finance refused: its missingFields, or the one it names.
export function billingErrorFields(err: unknown): BillingField[] {
  if (!(err instanceof ApiError)) return []
  if (err.code === "invalid_cnpj" || err.code === "cnpj_taken") return ["cnpj"]
  const missing = err.problem?.missingFields
  const named: unknown[] = Array.isArray(missing) ? missing : [err.field]
  return BILLING_FIELDS.filter((field) => named.includes(field))
}
