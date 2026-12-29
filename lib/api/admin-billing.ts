// The accounting's Fechamentos as the finance answers them (openapi.yaml,
// /v1/finance/admin/closings): every Marca, values in cents, totals from the
// server. The rows hold CNPJ and billing e-mail: keep them in the screen's
// state only. Pure, so it runs under `node --test` without Next.
import type { ClosingLine, ClosingState } from "./billing"
import { apiDownload, apiFetch, type ApiContext } from "./client"

type Fetch = typeof fetch

export const ADMIN_CLOSINGS_PATH = "/v1/finance/admin/closings"

export const CLOSING_STATES: ClosingState[] = ["approved", "open", "settled_empty", "paid"]

export interface AdminInvoice {
  id: string
  contentType: "application/pdf" | "application/xml"
  sizeBytes: number
  revision: number
  attachedAt: string
}

export type AdminChargeState = "pending_confirmation" | "open" | "rejected" | "paid" | "cancelling" | "cancelled"

export interface AdminCharge {
  id: string
  amountCents: number
  dueOn: string
  state: AdminChargeState
  // Money entered besides what was expected, or removed outside the Platform.
  needsAttention: boolean
}

export interface AdminClosing {
  id: string
  marcaId: string
  referenceMonth: string
  state: ClosingState
  totalCents: number
  revision: number
  approvalDueOn: string
  // The three are null without a billing profile.
  legalName: string | null
  cnpj: string | null
  billingEmail: string | null
  lines: ClosingLine[]
  invoices: AdminInvoice[]
  charges: AdminCharge[]
}

export interface AdminClosingPage {
  closings: AdminClosing[]
  nextCursor?: string
}

export function closingStateParam(value: unknown): ClosingState {
  return CLOSING_STATES.find((state) => state === value) ?? "approved"
}

export async function listAdminClosings(
  ctx: ApiContext,
  { state, cursor }: { state: ClosingState; cursor?: string },
  f: Fetch = fetch
): Promise<AdminClosingPage> {
  const query = new URLSearchParams({ state, ...(cursor && { cursor }) })
  const page = await apiFetch<{ closings: AdminClosing[]; nextCursor?: string | null }>(
    ctx, "GET", `${ADMIN_CLOSINGS_PATH}?${query}`, undefined, f
  )
  return { closings: page.closings, nextCursor: page.nextCursor ?? undefined }
}

export function mergePage(current: AdminClosing[], next: AdminClosing[]) {
  const seen = new Set(current.map((closing) => closing.id))
  return [...current, ...next.filter((closing) => !seen.has(closing.id))]
}

const invoicesPath = (closingId: string) => `${ADMIN_CLOSINGS_PATH}/${encodeURIComponent(closingId)}/invoices`

export function downloadInvoice(ctx: ApiContext, closingId: string, invoiceId: string, f: Fetch = fetch) {
  return apiDownload(ctx, `${invoicesPath(closingId)}/${encodeURIComponent(invoiceId)}`, f)
}
