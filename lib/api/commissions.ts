// The Marca's Comissões as the finance answers them (openapi.yaml,
// /v1/finance/marca/commissions). Values are in cents and the totals come from
// the server: the screen never adds them up. Pure, so it runs under
// `node --test` without Next.
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export const COMMISSIONS_PATH = "/v1/finance/marca/commissions"

// Upper case on this route, unlike the Creator's.
export const COMMISSION_STATUSES = ["CALCULATING", "PENDING", "DUE", "REVERSED"] as const

export type CommissionStatus = (typeof COMMISSION_STATUSES)[number]

export interface BrandCommission {
  id: string
  saleId: string
  orderId: string
  platform: string
  creatorId: string
  paidAt: string
  status: CommissionStatus
  // The Creator's normal rate at the payment, as decimal text.
  rate: string
  // null while calculating, which is not zero.
  amountCents: number | null
  // The sale also went through an affiliate of the store platform.
  nativeAffiliate: boolean
  // What Estornos took back, partial ones included. Older finance omits it.
  takenBackCents?: number
  month: string
}

interface Total {
  count: number
  amountCents: number
}

// What the Gestor gets: never an individual value.
export interface CommissionSummary {
  totals: { calculating: { count: number }; pending: Total; due: Total; reversed: Total; takenBack?: Total }
  rateMissing: boolean
}

export interface CommissionList extends CommissionSummary {
  commissions: BrandCommission[]
  nextCursor: string | null
}

export interface CommissionFilters {
  // The Dono's only.
  creatorId?: string
  status?: CommissionStatus
  // YYYY-MM; anything else is left out.
  month?: string
}

// The Gestor is refused `creatorId` and `cursor` (403), so they are not sent.
export function getCommissions(request: Request, owner: boolean, filters: CommissionFilters, cursor?: string) {
  const query = new URLSearchParams()
  if (filters.status) query.set("status", filters.status)
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(filters.month ?? "")) query.set("month", filters.month!)
  if (owner && filters.creatorId) query.set("creatorId", filters.creatorId)
  if (owner && cursor) query.set("cursor", cursor)
  const search = query.toString()
  return request<CommissionList | CommissionSummary>("GET", search ? `${COMMISSIONS_PATH}?${search}` : COMMISSIONS_PATH)
}

export function isCommissionList(answer: CommissionList | CommissionSummary): answer is CommissionList {
  return Array.isArray((answer as CommissionList).commissions)
}

// null shows no value at all.
export function commissionAmount({ status, amountCents }: Pick<BrandCommission, "status" | "amountCents">) {
  return status === "CALCULATING" ? null : amountCents
}

export function commissionStatusKey(status: string) {
  return (COMMISSION_STATUSES as readonly string[]).includes(status)
    ? (`brandCommissions.status.${status as CommissionStatus}` as const)
    : ("brandCommissions.status.unknown" as const)
}
