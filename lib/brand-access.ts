// What a Marca lead, or a suspended Marca, may open in the brand panel. The
// gateway is the real barrier (module_disabled, brand_not_released,
// brand_suspended); these rules only keep the Members off screens that would
// fail or show mock data. Pure, so it runs under
// `node --test` without Next.
import { daysOverdue, type ChargeSummary } from "./api/billing"
import type { BrandLeadStatus, LeadStatus } from "./api/lead-status"

export const LEAD_HOME_HREF = "/dashboard"
// The demo request form (card #80).
export const DEMO_REQUEST_HREF = "/demo-request"
// The billing area, the only one a suspended Marca reaches.
export const BILLING_HREF = "/financial"

// Open to a lead whatever its Módulos: its home, Branding and account
// settings (Instagram included, which the Creators Search needs), and the
// demo request.
const LEAD_OPEN = [LEAD_HOME_HREF, "/settings", "/profile", DEMO_REQUEST_HREF]

// Open to a Marca awaiting the release: the notice on its home, and settings.
const AWAITING_OPEN = [LEAD_HOME_HREF, "/settings", "/profile"]

// The Módulo behind each brand route that calls a service. Any other route is
// core panel: open to a released Marca, closed to a lead.
const ROUTE_MODULES: [string, string][] = [
  ["/discovery", "social_listening"],
  ["/campaigns", "gamification"],
  ["/coupons", "sales"],
  ["/sales", "sales"],
  ["/financial", "finance"],
  ["/materials", "materials"],
]

export interface BrandAccess {
  // The Marca is not released yet: lead, demo_requested or not_released.
  lead: boolean
  modules: readonly string[]
  // Created by the Admin and waiting for the release.
  awaiting?: boolean
  // Any active suspension lock, by late payment or by hand.
  suspended?: boolean
}

export function isLeadStatus(status: LeadStatus | null | undefined) {
  return status === "lead" || status === "demo_requested" || status === "not_released"
}

// What the active Marca may open, from its lead status, Módulos and suspension. A status
// not loaded yet locks nothing: the gateway still refuses.
export function brandAccess(status: LeadStatus | null | undefined, modules: readonly string[], suspended = false): BrandAccess {
  return {
    lead: isLeadStatus(status),
    modules,
    ...(status === "awaiting_release" && { awaiting: true }),
    ...(suspended && { suspended: true }),
  }
}

function under(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/")
}

// routeLocked tells whether the path shows the lock instead of the screen.
// A released Marca that is not suspended never sees a lock.
export function routeLocked(pathname: string, access: BrandAccess) {
  if (access.suspended) return !under(pathname, BILLING_HREF)
  if (access.awaiting) return !AWAITING_OPEN.some((href) => under(pathname, href))
  if (!access.lead) return false
  if (LEAD_OPEN.some((href) => under(pathname, href))) return false
  const route = ROUTE_MODULES.find(([href]) => under(pathname, href))
  return !route || !access.modules.includes(route[1])
}

// A suspended Marca entering on the home goes to the billing area; any other
// address shows the lock there, with the link.
export function suspendedRedirect(pathname: string, access: BrandAccess) {
  return access.suspended && under(pathname, LEAD_HOME_HREF) ? BILLING_HREF : null
}

// What the suspension notice may ask for. The charges do not say why the Marca
// is suspended: only an overdue one is something to pay. null: not read.
export function suspensionReason(charges: readonly Pick<ChargeSummary, "state" | "dueOn">[] | null, now = new Date()) {
  if (!charges) return "unknown"
  return charges.some((charge) => daysOverdue(charge, now) > 0) ? "overdue" : "noOverdue"
}

// What the lead's home and lock screen offer about the demo: the request
// button, the "request sent" notice, or nothing (released or turned down).
export function demoCall(lead: BrandLeadStatus | null): "request" | "sent" | null {
  if (lead?.canRequestDemo) return "request"
  if (lead?.status === "demo_requested") return "sent"
  return null
}

// The last lead status seen in this browser, one key per Marca. Only the
// status is kept: nothing about the Owner or the Marca.
export const SEEN_LEAD_STATUS_KEY = "wesell-lead-status"

// releaseNoticeDue records the status seen and tells whether the Marca was
// just released: released now, lead or awaiting before. A Marca seen released
// first gets no notice, and a notice shows once.
export function releaseNoticeDue(storage: Pick<Storage, "getItem" | "setItem">, marcaId: string, status: LeadStatus) {
  const key = `${SEEN_LEAD_STATUS_KEY}:${marcaId}`
  const seen = storage.getItem(key) as LeadStatus | null
  if (seen !== status) storage.setItem(key, status)
  return status === "released" && (isLeadStatus(seen) || seen === "awaiting_release")
}
