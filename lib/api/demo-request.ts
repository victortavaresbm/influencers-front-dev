// The lead's demo request: the Owner answers the qualification questions
// once and the Marca moves to demo_requested. The answers live only in the
// form and in the request: never in storage nor logs. Pure, so it runs under
// `node --test`.
import { ApiError, apiFetch, type ApiContext } from "./client"
import { loadLeadStatus, type BrandLeadStatus } from "./lead-status"
import type { MyBrand } from "./me"

export const DEMO_REQUEST_PATH = "/v1/identity/marca/demo-request"

// Options from the identity's OpenAPI (DemoRequest).
export const SALES_CHANNELS = ["shopify", "nuvemshop", "hotmart", "other"] as const
export const YES_NO = ["yes", "no"] as const
export const CREATORS_RANGES = ["1-10", "11-50", "51-200", "200+"] as const
export const START_WITHIN = ["now", "30d", "90d", "later"] as const

// Optional answers: each takes "undisclosed" ("prefer not to say").
export const DEMO_RANGES = {
  revenueRange: ["undisclosed", "0-10k", "10k-50k", "50k-200k", "200k-1m", "1m+"],
  ordersRange: ["undisclosed", "0-100", "100-500", "500-2k", "2k-10k", "10k+"],
  averageTicketRange: ["undisclosed", "0-50", "50-150", "150-300", "300+"],
  creatorBudgetRange: ["undisclosed", "0-1k", "1k-5k", "5k-20k", "20k+"],
  referralSource: ["undisclosed", "instagram", "google", "referral", "event", "other"],
} as const

export type SalesChannel = (typeof SALES_CHANNELS)[number]
export type CreatorsRange = (typeof CREATORS_RANGES)[number]
export type StartWithin = (typeof START_WITHIN)[number]
export type DemoRangeField = keyof typeof DEMO_RANGES
type Ranges = { [F in DemoRangeField]: (typeof DEMO_RANGES)[F][number] }

// Free text: trimmed, required, at most DEMO_TEXT_MAX characters.
export const DEMO_TEXT_MAX = 500
export type DemoTextField = "role" | "segment" | "currentManagement" | "mainChallenge" | "goal"

export type DemoRequest = Record<DemoTextField, string> &
  Partial<Ranges> & {
    salesChannel: SalesChannel
    salesChannelOther?: string
    worksWithCreators: (typeof YES_NO)[number]
    creatorsRange?: CreatorsRange
    startWithin: StartWithin
  }

// "" until the Owner picks an option.
export type DemoRequestForm = Record<DemoTextField | "salesChannelOther", string> &
  Ranges & {
    salesChannel: "" | SalesChannel
    worksWithCreators: "" | (typeof YES_NO)[number]
    creatorsRange: "" | CreatorsRange
    startWithin: "" | StartWithin
  }

export type DemoRequestField = keyof DemoRequestForm

export function emptyDemoRequestForm(): DemoRequestForm {
  return {
    role: "",
    segment: "",
    salesChannel: "",
    salesChannelOther: "",
    worksWithCreators: "",
    creatorsRange: "",
    currentManagement: "",
    mainChallenge: "",
    goal: "",
    startWithin: "",
    revenueRange: "undisclosed",
    ordersRange: "undisclosed",
    averageTicketRange: "undisclosed",
    creatorBudgetRange: "undisclosed",
    referralSource: "undisclosed",
  }
}

const textOk = (value: string) => value.trim() !== "" && value.trim().length <= DEMO_TEXT_MAX

// Fields that keep the Owner from sending, in screen order.
export function demoRequestMissing(form: DemoRequestForm) {
  const missing: DemoRequestField[] = []
  const text = (field: DemoTextField | "salesChannelOther") => !textOk(form[field]) && missing.push(field)
  text("role")
  text("segment")
  if (!form.salesChannel) missing.push("salesChannel")
  else if (form.salesChannel === "other") text("salesChannelOther")
  if (!form.worksWithCreators) missing.push("worksWithCreators")
  else if (form.worksWithCreators === "yes" && !form.creatorsRange) missing.push("creatorsRange")
  text("currentManagement")
  text("mainChallenge")
  text("goal")
  if (!form.startWithin) missing.push("startWithin")
  return missing
}

// The body for a form with nothing missing. The follow-up answers go only
// with the choice that asks for them.
export function toDemoRequest(form: DemoRequestForm): DemoRequest {
  const { salesChannel, worksWithCreators, startWithin, creatorsRange, salesChannelOther, ...rest } = form
  return {
    role: rest.role.trim(),
    segment: rest.segment.trim(),
    salesChannel: salesChannel || "other",
    ...(salesChannel === "other" && { salesChannelOther: salesChannelOther.trim() }),
    worksWithCreators: worksWithCreators || "no",
    ...(worksWithCreators === "yes" && creatorsRange && { creatorsRange }),
    currentManagement: rest.currentManagement.trim(),
    mainChallenge: rest.mainChallenge.trim(),
    goal: rest.goal.trim(),
    startWithin: startWithin || "later",
    revenueRange: rest.revenueRange,
    ordersRange: rest.ordersRange,
    averageTicketRange: rest.averageTicketRange,
    creatorBudgetRange: rest.creatorBudgetRange,
    referralSource: rest.referralSource,
  }
}

const DEMO_ALREADY_REQUESTED = "demo_already_requested"
const OWNER_REQUIRED = "owner_required"

// Sends the request and answers the Marca's new lead status. A Marca that
// already asked (409 demo_already_requested) answers its current status, so
// the screen shows "request sent" instead of an error.
export async function requestDemo(ctx: ApiContext, body: DemoRequest, fetchImpl: typeof fetch = fetch): Promise<BrandLeadStatus> {
  try {
    const { status, canRequestDemo } = await apiFetch<BrandLeadStatus>(ctx, "POST", DEMO_REQUEST_PATH, body, fetchImpl)
    return { status, canRequestDemo }
  } catch (err) {
    if (err instanceof ApiError && err.code === DEMO_ALREADY_REQUESTED) return loadLeadStatus(ctx, fetchImpl)
    throw err
  }
}

const FORM_FIELDS = new Set<string>(Object.keys(emptyDemoRequestForm()))

// The field to point at for a 400 invalid_body; null when the gateway names
// none the form has.
export function demoRequestFieldError(err: unknown): DemoRequestField | null {
  if (!(err instanceof ApiError) || !err.field || !FORM_FIELDS.has(err.field)) return null
  return err.field as DemoRequestField
}

// What the screen shows: the form to the Owner of a lead that can still ask,
// "request sent" to any Member once it did, the Owner notice to a Manager,
// and nothing to a released or turned-down Marca. A null lead (load failed)
// shows the form: the gateway still refuses what it must.
export type DemoRequestView = "form" | "sent" | "owner_required" | "closed"

export function demoRequestView(role: MyBrand["role"] | undefined, lead: BrandLeadStatus | null, err: unknown): DemoRequestView {
  if (lead?.status === "demo_requested") return "sent"
  if (role === "manager" || (err instanceof ApiError && err.code === OWNER_REQUIRED)) return "owner_required"
  if (lead && !lead.canRequestDemo) return "closed"
  return "form"
}
