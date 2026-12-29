// The accounting's Fechamentos as the finance answers them (openapi.yaml,
// /v1/finance/admin/closings): every Marca, values in cents, totals from the
// server. The rows hold CNPJ and billing e-mail: keep them in the screen's
// state only. Pure, so it runs under `node --test` without Next.
import { adminErrorMessage } from "../admin/errors"
import { adjustmentInput, type AdjustmentForm, type ClosingLine, type ClosingState } from "./billing"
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

export interface AdminChargeDispute {
  state: "requested" | "in_dispute" | "awaiting_reversal"
  // As Asaas names it; null when it told none.
  reason: string | null
  // Last day to send the defence documents; null when Asaas told none.
  deadline: string | null
}

export const DISPUTE_STAGE_LABELS: Record<AdminChargeDispute["state"], string> = {
  requested: "Contestação recebida",
  in_dispute: "Defesa em análise",
  awaiting_reversal: "Disputa ganha, aguardando o repasse",
}

export interface AdminCharge {
  id: string
  amountCents: number
  dueOn: string
  state: AdminChargeState
  // Money entered besides what was expected, or removed outside the Platform.
  needsAttention: boolean
  // Card chargeback; absent when the payment was never contested.
  dispute?: AdminChargeDispute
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

// "disputed" is not a state: it asks for the contested ones in every state.
export type ClosingFilter = ClosingState | "disputed"

export const CLOSING_FILTERS: ClosingFilter[] = [...CLOSING_STATES, "disputed"]

export function closingStateParam(value: unknown): ClosingFilter {
  return CLOSING_FILTERS.find((filter) => filter === value) ?? "approved"
}

export async function listAdminClosings(
  ctx: ApiContext,
  { state, cursor, limit }: { state: ClosingFilter; cursor?: string; limit?: number },
  f: Fetch = fetch
): Promise<AdminClosingPage> {
  const query = new URLSearchParams({ ...(state === "disputed" ? { disputed: "true" } : { state }), ...(cursor && { cursor }), ...(limit && { limit: String(limit) }) })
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
export async function findAdminClosing(ctx: ApiContext, state: ClosingFilter, closingId: string, f: Fetch = fetch) {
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
  state: ClosingFilter,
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
  if (closing.state !== "approved" || takesTheClosing(closing, "open", "paid")) return null
  if (has(closing, "cancelling")) return { action: "launch", blocked: "Há um cancelamento em curso: espere o Asaas confirmar." }
  if (needsNewInvoice(closing)) {
    return { action: "launch", blocked: "A cobrança anterior foi cancelada: anexe uma nota nova para lançar." }
  }
  if (!closing.invoices.some((invoice) => invoice.revision === closing.revision)) {
    return { action: "launch", blocked: "Anexe a nota fiscal desta revisão para lançar." }
  }
  return { action: "launch" }
}

// Money that entered a charge of an earlier revision stays under attention and
// no longer holds the returned Fechamento.
const takesTheClosing = (closing: AdminClosing, ...states: AdminChargeState[]) =>
  closing.charges.some(
    (charge) => states.includes(charge.state) && !(charge.state === "paid" && charge.needsAttention && closing.revision > 1)
  )

// A charge id is a UUIDv7: its first 48 bits are when it was launched. 0 when it is not one.
function launchedAt(chargeId: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-7/i.test(chargeId) ? parseInt(chargeId.replace(/-/g, "").slice(0, 12), 16) : 0
}

// A cancelled charge keeps the invoices attached before it was launched. The
// read does not say which, so their time is compared; the API has the last word.
export function needsNewInvoice(closing: AdminClosing) {
  const used = Math.max(0, ...closing.charges.filter((charge) => charge.state === "cancelled").map((charge) => launchedAt(charge.id)))
  return used > 0 && !closing.invoices.some((invoice) => invoice.revision === closing.revision && Date.parse(invoice.attachedAt) > used)
}

// A charge takes the invoices attached before it, so a later one would be left out.
export function canAttachInvoice(closing: AdminClosing) {
  return closing.state === "approved" && !takesTheClosing(closing, "pending_confirmation", "open", "paid")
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
  const charge = { ...known, id, amountCents, dueOn, state, needsAttention: known?.needsAttention ?? false }
  return {
    ...closing,
    charges: known ? closing.charges.map((item) => (item.id === id ? charge : item)) : [...closing.charges, charge],
  }
}

// The one charge the accounting can cancel. A cancelling one is still payable
// until Asaas confirms, and asking again is safe.
export function cancellableCharge(closing: AdminClosing) {
  return closing.charges.find((charge) => charge.state === "open" || charge.state === "cancelling")
}

// Before payment, and with nothing left to pay.
export function canReturn(closing: AdminClosing) {
  return closing.state === "approved" && closing.charges.every((charge) => charge.state === "cancelled" || (charge.state === "paid" && charge.needsAttention))
}

export const canCorrect = (closing: AdminClosing) => closing.state === "paid"

const MAX_REASON_CHARS = 500

// The finance counts code points.
const tooLong = (reason: string) => [...reason].length > MAX_REASON_CHARS

export function reasonInput(typed: string): { reason?: string; invalid?: string } {
  const reason = typed.trim()
  if (!reason) return { invalid: "Informe o motivo." }
  if (tooLong(reason)) return { invalid: "O motivo passa de 500 caracteres." }
  return { reason }
}

export function cancelCharge(ctx: ApiContext, chargeId: string, reason: string, f: Fetch = fetch) {
  const path = `/v1/finance/admin/charges/${encodeURIComponent(chargeId)}/cancellation`
  return apiFetch<LaunchedCharge>(ctx, "POST", path, { reason }, f)
}

export function cancelErrorMessage(err: unknown) {
  if (err instanceof ApiError && err.code === "billing_provider_rejected") {
    return "O Asaas não removeu a cobrança. Ela segue em cancelamento e ainda pode ser paga: repita o cancelamento depois."
  }
  return adminErrorMessage(err)
}

export function returnClosing(ctx: ApiContext, closingId: string, reason: string, f: Fetch = fetch) {
  return apiFetch<AdminClosing>(ctx, "POST", `${ADMIN_CLOSINGS_PATH}/${encodeURIComponent(closingId)}/return`, { reason }, f)
}

export type CorrectionInput = ({ creatorId: string } | { subscription: true }) & { amountCents: number; reason: string }

// One key per difference the person means to record: sending it again with the
// same key answers the recorded one, a new key records a second difference.
export type CorrectionRequest = CorrectionInput & { idempotencyKey: string }

export interface Correction {
  id: string
  closingId: string
  originMonth: string
  // Absent on the Assinatura.
  creatorId?: string
  amountCents: number
  reason: string
  authorUserId?: string
  createdAt?: string
  // Absent on a difference sent without a key.
  idempotencyKey?: string
}

export const SUBSCRIPTION_TARGET = "subscription"

export interface CorrectionForm extends AdjustmentForm {
  // A Creator id, SUBSCRIPTION_TARGET, or nothing chosen yet.
  target: string
}

export function correctionForm({ target, ...form }: CorrectionForm): { input?: CorrectionInput; invalid?: "target" | "amount" | "reason" } {
  if (!target) return { invalid: "target" }
  const { input, invalid } = adjustmentInput(target, form)
  if (!input) return { invalid }
  if (tooLong(input.reason)) return { invalid: "reason" }
  const { amountCents, reason } = input
  return { input: target === SUBSCRIPTION_TARGET ? { subscription: true, amountCents, reason } : { creatorId: target, amountCents, reason } }
}

const correctionsPath = (closingId: string) => `${ADMIN_CLOSINGS_PATH}/${encodeURIComponent(closingId)}/corrections`

export function recordCorrection(ctx: ApiContext, closingId: string, request: CorrectionRequest, f: Fetch = fetch) {
  return apiFetch<Correction>(ctx, "POST", correctionsPath(closingId), request, f)
}

// The differences already recorded for a Fechamento, oldest first.
export async function listCorrections(ctx: ApiContext, closingId: string, f: Fetch = fetch) {
  const uncached: Fetch = (url, init) => f(url, { ...init, cache: "no-store" })
  return (await apiFetch<{ corrections: Correction[] }>(ctx, "GET", correctionsPath(closingId), undefined, uncached)).corrections
}

// The dossier of a Fechamento (/closings/{id}/dossier): what is kept for good to
// support its charges. Fiscal data: never cached.
export interface DossierLine extends ClosingLine {
  // Only on a prize.
  campaignId?: string
  // Only on an adjustment or a correction.
  authorUserId?: string
}

export interface DossierApproval {
  mode: "owner" | "automatic"
  approvedBy?: string
  // Only on the automatic one.
  termsVersion?: string
  approvedAt: string
  creatorsCents: number
  platformFeeCents: number
  subscriptionCents: number
  totalCents: number
}

export interface DossierRevision {
  revision: number
  lines: DossierLine[]
  // Absent while the revision waits.
  approval?: DossierApproval
  returned?: { reason: string; authorUserId: string; returnedAt: string }
}

export interface DossierInvoice extends AdminInvoice {
  sha256: string
  authorUserId: string
  // Absent when no charge was launched with it.
  chargeId?: string
}

export interface DossierEvent {
  // Open list.
  type: string
  at: string
  // A Clerk id, "asaas" or the name of a job.
  userId: string
  amountCents: number
  dueOn: string
  asaasPaymentId?: string
  reason?: string
  billingType?: string
  paidCents?: number
  confirmedDate?: string
  paymentDate?: string
  disputeDeadline?: string
}

export interface DossierCharge {
  id: string
  revision: number
  amountCents: number
  dueOn: string
  state: AdminChargeState | "rejected"
  needsAttention: boolean
  createdAt: string
  events: DossierEvent[]
  // What the finance asked to be sent; delivery is not confirmed there.
  reminders: { daysOverdue: number; dueOn: string; requestedAt: string }[]
}

export interface Dossier {
  // Absent from a finance that does not list them yet.
  corrections?: Correction[]
  marcaId: string
  closingId: string
  referenceMonth: string
  state: ClosingState
  revision: number
  revisions: DossierRevision[]
  invoices: DossierInvoice[]
  charges: DossierCharge[]
}

export function getDossier(ctx: ApiContext, closingId: string, f: Fetch = fetch) {
  const uncached: Fetch = (url, init) => f(url, { ...init, cache: "no-store" })
  return apiFetch<Dossier>(ctx, "GET", `${ADMIN_CLOSINGS_PATH}/${encodeURIComponent(closingId)}/dossier`, undefined, uncached)
}

const isAdjustment = (line: DossierLine) => line.type === "adjustment" || line.type === "correction"

// The composition of a revision apart from what was adjusted by hand.
export function splitLines(lines: DossierLine[]) {
  return { composition: lines.filter((line) => !isAdjustment(line)), adjustments: lines.filter(isAdjustment) }
}

const LAUNCH_EVENTS = ["requested", "retried", "unconfirmed", "opened", "rejected", "retry_refused"]

// Launch apart from what happened after. A type not known here stays with the latter.
export function splitEvents(events: DossierEvent[]) {
  return {
    launch: events.filter((event) => LAUNCH_EVENTS.includes(event.type)),
    after: events.filter((event) => !LAUNCH_EVENTS.includes(event.type)),
  }
}

export const DOSSIER_EVENT_LABELS: Record<string, string> = {
  requested: "Lançamento pedido",
  retried: "Nova tentativa de lançamento",
  unconfirmed: "Asaas não respondeu",
  opened: "Cobrança aberta no Asaas",
  rejected: "Recusada pelo Asaas",
  retry_refused: "Asaas recusou a nova tentativa",
  confirmed: "Pagamento confirmado",
  received: "Dinheiro recebido",
  cancel_requested: "Cancelamento pedido",
  cancelled: "Cancelamento confirmado",
  removed: "Removida no Asaas",
  chargeback_requested: "Contestação no cartão",
  chargeback_dispute: "Defesa em análise",
  chargeback_awaiting_reversal: "Disputa ganha, aguardando o repasse",
  defaulted: "Inadimplência declarada (D+15)",
}

// Who did it: a Clerk id or the name of a job, but for these.
export const actorName = (userId: string) => (userId === "asaas" ? "Asaas" : userId === "system" ? "Sistema" : userId)

// Stages in the order they advance: a notice may arrive out of order.
const DISPUTE_EVENTS = [
  ["chargeback_requested", "requested"],
  ["chargeback_dispute", "in_dispute"],
  ["chargeback_awaiting_reversal", "awaiting_reversal"],
] as const

// The dossier answers the chargeback as events only. An earlier stage fills what
// the later one does not tell, as the finance does for the list.
export function disputeOf(events: DossierEvent[]): AdminChargeDispute | undefined {
  let dispute: AdminChargeDispute | undefined
  for (const [type, state] of DISPUTE_EVENTS) {
    for (const event of events.filter((item) => item.type === type)) {
      dispute = { state, reason: event.reason ?? dispute?.reason ?? null, deadline: event.disputeDeadline ?? dispute?.deadline ?? null }
    }
  }
  return dispute
}
