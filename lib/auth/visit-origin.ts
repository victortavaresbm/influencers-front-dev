// Where a visit came from (referrer, UTM, landing page), kept from the first
// public page until the Brand sign-up sends it. sessionStorage, so it outlives
// the Clerk sign-up and the e-mail confirmation in the same tab and ends with
// it. Pure, so it runs under `node --test`.
import type { UtmKey, VisitOrigin } from "../api/me"

export const VISIT_ORIGIN_KEY = "wesell-visit-origin"
const MAX_LENGTH = 500
const UTM_KEYS: UtmKey[] = ["source", "medium", "campaign", "term", "content"]

type OriginStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">

export interface VisitPage {
  referrer: string
  pathname: string
  search: string
}

// Blank values stay out; the identity takes at most 500 characters each.
function cut(value: string | null | undefined) {
  const text = value?.trim()
  return text ? text.slice(0, MAX_LENGTH) : undefined
}

function originOf(source: unknown, landingPage: unknown, utmValue: (key: UtmKey) => unknown): VisitOrigin {
  const text = (value: unknown) => cut(typeof value === "string" ? value : null)
  const utm: VisitOrigin["utm"] = {}
  for (const key of UTM_KEYS) {
    const value = text(utmValue(key))
    if (value) utm[key] = value
  }
  const origin: VisitOrigin = { source: text(source), utm, landingPage: text(landingPage) }
  if (!origin.source) delete origin.source
  if (Object.keys(utm).length === 0) delete origin.utm
  if (!origin.landingPage) delete origin.landingPage
  return origin
}

export function visitOriginFrom({ referrer, pathname, search }: VisitPage) {
  const params = new URLSearchParams(search)
  return originOf(referrer, pathname, (key) => params.get(`utm_${key}`))
}

// The first page of the visit wins: later pages never overwrite it.
export function keepVisitOrigin(page: VisitPage, storage: OriginStorage) {
  if (storage.getItem(VISIT_ORIGIN_KEY) !== null) return
  storage.setItem(VISIT_ORIGIN_KEY, JSON.stringify(visitOriginFrom(page)))
}

// null when nothing was kept or what was kept is unreadable.
export function visitOrigin(storage: OriginStorage): VisitOrigin | null {
  const raw = storage.getItem(VISIT_ORIGIN_KEY)
  if (!raw) return null
  try {
    const kept = JSON.parse(raw) as { source?: unknown; landingPage?: unknown; utm?: Record<string, unknown> } | null
    if (!kept || typeof kept !== "object") return null
    return originOf(kept.source, kept.landingPage, (key) => kept.utm?.[key])
  } catch {
    return null
  }
}

export function forgetVisitOrigin(storage: OriginStorage) {
  storage.removeItem(VISIT_ORIGIN_KEY)
}
