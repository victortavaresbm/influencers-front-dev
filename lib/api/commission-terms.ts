// The Marca's default Comissão rate and base, as the finance answers them
// (openapi.yaml, /v1/finance/marca/commission-terms). The rate is a percentage
// kept as decimal text: it never becomes a floating point number. Pure, so it
// runs under `node --test` without Next.
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export const COMMISSION_TERMS_PATH = "/v1/finance/marca/commission-terms"

export type CommissionBase = "PROGRAM_ITEMS" | "COUPON_ITEMS"

export interface CommissionTerms {
  // Both null while no rate was saved.
  defaultRate: string | null
  base: CommissionBase
  effectiveAt: string | null
}

// The PUT replaces both: without the base it goes back to PROGRAM_ITEMS.
export interface CommissionTermsInput {
  defaultRate: string
  base: CommissionBase
}

export function getCommissionTerms(request: Request) {
  return request<CommissionTerms>("GET", COMMISSION_TERMS_PATH)
}

export function saveCommissionTerms(request: Request, input: CommissionTermsInput) {
  return request<CommissionTerms>("PUT", COMMISSION_TERMS_PATH, input)
}

// "12,5" or "12.5" as "12.5"; null outside 0 to 100, with more than 2 decimals
// or when it is not a number.
export function parseRate(typed: string) {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(typed.trim())
  if (!match) return null
  const whole = match[1].replace(/^0+(?=\d)/, "")
  const decimals = (match[2] ?? "").replace(/0+$/, "")
  if (whole.length > 3 || Number(whole) > 100 || (whole === "100" && decimals)) return null
  return decimals ? `${whole}.${decimals}` : whole
}

export function rateText(rate: string, locale: string) {
  return locale === "en" ? rate : rate.replace(".", ",")
}

export function formatRate(rate: string, locale: string) {
  return `${rateText(rate, locale)}%`
}

// What was changed on screen; null follows the terms in force.
export interface CommissionForm {
  rate: string | null
  base: CommissionBase | null
}

export interface CommissionChange {
  input: CommissionTermsInput
  // Each is null when it stays as it is.
  rate: { from: string | null; to: string } | null
  base: { from: CommissionBase; to: CommissionBase } | null
}

export function commissionChange(current: CommissionTerms, form: CommissionForm): CommissionChange | { invalid: true } {
  const from = current.defaultRate === null ? null : parseRate(current.defaultRate)
  const to = form.rate === null ? from : parseRate(form.rate)
  if (to === null) return { invalid: true }
  const base = form.base ?? current.base
  return {
    input: { defaultRate: to, base },
    rate: to === from ? null : { from, to },
    base: base === current.base ? null : { from: current.base, to: base },
  }
}
