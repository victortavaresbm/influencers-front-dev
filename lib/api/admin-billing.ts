// The accounting's Fechamentos as the finance answers them (openapi.yaml,
// /v1/finance/admin/closings): every Marca, values in cents, totals from the
// server. The rows hold CNPJ and billing e-mail: keep them in the screen's
// state only. Pure, so it runs under `node --test` without Next.
import { adminErrorMessage } from "../admin/errors"
import type { ClosingLine, ClosingState } from "./billing"
import { ApiError, apiDownload, apiFetch, type ApiContext } from "./client"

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
  { state, cursor, limit }: { state: ClosingState; cursor?: string; limit?: number },
  f: Fetch = fetch
): Promise<AdminClosingPage> {
  const query = new URLSearchParams({ state, ...(cursor && { cursor }), ...(limit && { limit: String(limit) }) })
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

// The finance has no read of one Fechamento for the Admin: walk the pages.
export async function findAdminClosing(ctx: ApiContext, state: ClosingState, closingId: string, f: Fetch = fetch) {
  let cursor: string | undefined
  do {
    const page = await listAdminClosings(ctx, { state, cursor, limit: 100 }, f)
    const found = page.closings.find((closing) => closing.id === closingId)
    if (found) return found
    cursor = page.nextCursor
  } while (cursor)
}

export type Reread = { status: "found"; closing: AdminClosing } | { status: "gone" } | { status: "failed"; error: unknown }

// Reads one Fechamento again after a write. "gone" left the filter; "failed"
// means what is on the screen may miss the write.
export async function rereadClosing(
  connect: () => Promise<ApiContext>,
  state: ClosingState,
  closingId: string,
  f: Fetch = fetch
): Promise<Reread> {
  try {
    const closing = await findAdminClosing(await connect(), state, closingId, f)
    return closing ? { status: "found", closing } : { status: "gone" }
  } catch (error) {
    return { status: "failed", error }
  }
}

// The body is the file itself. Not idempotent: sending twice attaches twice.
export function attachInvoice(ctx: ApiContext, closingId: string, file: Blob, f: Fetch = fetch) {
  return apiFetch<AdminInvoice>(ctx, "POST", invoicesPath(closingId), file, f)
}

export type LaunchedCharge = Omit<AdminCharge, "needsAttention">

// Never charges twice: repeating answers the charge the Fechamento already has.
export function launchCharge(ctx: ApiContext, closingId: string, f: Fetch = fetch) {
  return apiFetch<LaunchedCharge>(ctx, "POST", `${ADMIN_CLOSINGS_PATH}/${encodeURIComponent(closingId)}/charge`, undefined, f)
}

// A 4xx wrote nothing, but for a timeout. Without an answer it may have.
export function mayHaveWritten(err: unknown) {
  return !(err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 408)
}

// The file itself was refused: nothing changed, so there is nothing to read again.
export function fileRefused(err: unknown) {
  return err instanceof ApiError && (err.status === 400 || err.status === 413)
}

// A refused repeat leaves the charge as it was, pending_confirmation.
export function chargeErrorMessage(err: unknown, repeating = false) {
  if (err instanceof ApiError && err.code === "billing_provider_rejected") {
    return repeating
      ? "O Asaas recusou a nova tentativa. A cobrança segue aguardando confirmação."
      : "O Asaas recusou a cobrança. O Fechamento segue aprovado."
  }
  return adminErrorMessage(err)
}

const has = (closing: AdminClosing, ...states: AdminChargeState[]) => closing.charges.some((charge) => states.includes(charge.state))

export interface ChargeStep {
  action: "launch" | "repeat"
  // Why the action is off.
  blocked?: string
}

// What the accounting can do about the charge; the API has the last word.
export function chargeStep(closing: AdminClosing): ChargeStep | null {
  // Also on a paid Fechamento: the finance then only looks the charge up.
  if (has(closing, "pending_confirmation")) return { action: "repeat" }
  if (closing.state !== "approved" || has(closing, "open", "paid")) return null
  if (has(closing, "cancelling")) return { action: "launch", blocked: "Há um cancelamento em curso: espere o Asaas confirmar." }
  if (!closing.invoices.some((invoice) => invoice.revision === closing.revision)) {
    return { action: "launch", blocked: "Anexe a nota fiscal desta revisão para lançar." }
  }
  return { action: "launch" }
}

// A charge takes the invoices attached before it, so a later one would be left out.
export function canAttachInvoice(closing: AdminClosing) {
  return closing.state === "approved" && !has(closing, "pending_confirmation", "open", "paid")
}

const DAYS_TO_PAY = 5

// The finance counts from the day in the Platform's time zone and has the last word.
export function chargeDueOn(now = new Date()) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now)
  return new Date(Date.parse(today) + DAYS_TO_PAY * 86_400_000).toISOString().slice(0, 10)
}

// Ignores a call while the previous one runs: a double click sends once.
export function singleFlight<A extends unknown[]>(call: (...args: A) => Promise<void>) {
  let running = false
  return async (...args: A) => {
    if (running) return
    running = true
    try {
      await call(...args)
    } finally {
      running = false
    }
  }
}

export function withInvoice(closing: AdminClosing, invoice: AdminInvoice): AdminClosing {
  return { ...closing, invoices: [...closing.invoices.filter((item) => item.id !== invoice.id), invoice] }
}

export function withCharge(closing: AdminClosing, { id, amountCents, dueOn, state }: LaunchedCharge): AdminClosing {
  const known = closing.charges.find((charge) => charge.id === id)
  const charge = { id, amountCents, dueOn, state, needsAttention: known?.needsAttention ?? false }
  return {
    ...closing,
    charges: known ? closing.charges.map((item) => (item.id === id ? charge : item)) : [...closing.charges, charge],
  }
}
