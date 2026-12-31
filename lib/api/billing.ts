// The Marca's Fechamentos and charges as the finance answers them (openapi.yaml,
// /v1/finance/marca/billing). Values are in cents and every total and
// Taxa comes from the server: the screen never adds them up. Pure, so it runs
// under `node --test` without Next.
import { ApiError, type HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export const CLOSINGS_PATH = "/v1/finance/marca/billing/closings"

export type ClosingState = "open" | "approved" | "settled_empty" | "paid"

export interface ClosingSummary {
  id: string
  referenceMonth: string
  state: ClosingState
  totalCents: number
}

export interface ClosingLine {
  // Open list: commission, prize, adjustment, correction, carry_over, platform_fee, subscription.
  type: string
  // null on the Assinatura.
  creatorId: string | null
  originMonth: string
  amountCents: number
  // Only on an adjustment.
  reason?: string
}

export interface ClosingDetail extends ClosingSummary {
  revision: number
  approvalDueOn: string
  lines: ClosingLine[]
}

export async function listClosings(request: Request): Promise<ClosingSummary[]> {
  const answer = await request<{ closings?: ClosingSummary[] } | null>("GET", CLOSINGS_PATH)
  return answer?.closings ?? []
}

// The Dono gets the lines; the Gestor gets the summary only.
export function getClosing(request: Request, closingId: string) {
  return request<ClosingDetail | ClosingSummary>("GET", `${CLOSINGS_PATH}/${encodeURIComponent(closingId)}`)
}

export function isClosingDetail(closing: ClosingDetail | ClosingSummary): closing is ClosingDetail {
  return Array.isArray((closing as ClosingDetail).lines)
}

export function groupLines(lines: ClosingLine[]) {
  const byCreator = new Map<string, ClosingLine[]>()
  const fees: ClosingLine[] = []
  const others: ClosingLine[] = []
  for (const line of lines) {
    if (line.type === "platform_fee") fees.push(line)
    else if (!line.creatorId) others.push(line)
    else byCreator.set(line.creatorId, [...(byCreator.get(line.creatorId) ?? []), line])
  }
  const creators = [...byCreator].map(([creatorId, own]) => ({ creatorId, lines: own }))
  return { creators, fees, others }
}

export function isLateLine(line: ClosingLine, referenceMonth: string) {
  return line.originMonth !== referenceMonth
}

// The list comes latest month first: the oldest open one has the nearest deadline.
export function defaultClosingId(closings: ClosingSummary[]) {
  const open = closings.filter((closing) => closing.state === "open")
  return (open[open.length - 1] ?? closings[0])?.id ?? null
}

export function monthLabel(month: string, locale: string) {
  const [year, number] = month.split("-").map(Number)
  return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(Date.UTC(year, number - 1, 1))
}

// The end of the id: the start of a time-ordered id repeats among neighbors.
export function creatorFallback(creatorId: string) {
  return `Creator ${creatorId.slice(-6)}`
}

export interface AdjustmentInput {
  creatorId: string
  // Signed, never zero; negative abates.
  amountCents: number
  reason: string
}

export interface AdjustmentForm {
  direction: "add" | "abate"
  // Reais, as typed.
  amount: string
  reason: string
}

// Not idempotent: sending twice adjusts twice.
export function adjustClosing(request: Request, closingId: string, input: AdjustmentInput) {
  return request<ClosingDetail>("POST", `${CLOSINGS_PATH}/${encodeURIComponent(closingId)}/adjustments`, input)
}

export function approveClosing(request: Request, closingId: string) {
  return request("POST", `${CLOSINGS_PATH}/${encodeURIComponent(closingId)}/approval`)
}

// "1.234,56", "1234,56" or "10.5"; NaN for anything that could be read two ways.
function amountCents(value: string) {
  const text = value.trim()
  if (!/^(([1-9]\d{0,2}(\.\d{3})+|\d+)(,\d{1,2})?|\d+\.\d{1,2})$/.test(text)) return NaN
  return Math.round(Number(text.includes(",") || /\.\d{3}$/.test(text) ? text.replace(/\./g, "").replace(",", ".") : text) * 100)
}

export function adjustmentInput(creatorId: string, form: AdjustmentForm): { input?: AdjustmentInput; invalid?: "amount" | "reason" } {
  const cents = amountCents(form.amount)
  if (!(cents > 0) || !Number.isSafeInteger(cents)) return { invalid: "amount" }
  const reason = form.reason.trim()
  if (!reason) return { invalid: "reason" }
  return { input: { creatorId, amountCents: form.direction === "abate" ? -cents : cents, reason } }
}

// A 4xx wrote nothing. Without an answer, or on a 5xx, the line may be there.
export function adjustmentRefused(err: unknown) {
  return err instanceof ApiError && err.status >= 400 && err.status < 500
}

export const CHARGES_PATH = "/v1/finance/marca/billing/charges"

export type ChargeState = "pending_confirmation" | "open" | "paid"

export interface ChargeSummary {
  id: string
  closingId: string
  amountCents: number
  dueOn: string
  state: ChargeState
}

export interface ChargeInvoice {
  id: string
  contentType: "application/pdf" | "application/xml"
  sizeBytes: number
  revision: number
}

export interface ChargeDetail extends ChargeSummary {
  referenceMonth: string
  // The Asaas page; only while the charge is open.
  paymentUrl?: string
  // Days as YYYY-MM-DD. Null once it does not apply; absent from an older finance.
  paidOn?: string | null
  // dueOn + 15 while the charge can suspend the Marca: a forecast.
  suspensionDueOn?: string | null
  // Of the Marca, so it may come from another charge.
  suspendedOn?: string | null
  lines: ClosingLine[]
  invoices: ChargeInvoice[]
}

export async function listCharges(request: Request): Promise<ChargeSummary[]> {
  const answer = await request<{ charges?: ChargeSummary[] } | null>("GET", CHARGES_PATH)
  return answer?.charges ?? []
}

// The Dono gets the composition; the Gestor gets the summary only.
export function getCharge(request: Request, chargeId: string) {
  return request<ChargeDetail | ChargeSummary>("GET", `${CHARGES_PATH}/${encodeURIComponent(chargeId)}`)
}

export function isChargeDetail(charge: ChargeDetail | ChargeSummary): charge is ChargeDetail {
  return Array.isArray((charge as ChargeDetail).lines)
}

// The list comes newest first: the oldest open one is due first.
export function defaultChargeId(charges: ChargeSummary[]) {
  const open = charges.filter((charge) => charge.state === "open")
  return (open[open.length - 1] ?? charges[0])?.id ?? null
}

// List and detail are read apart: one may already know of the payment while the
// other does not, or could not be read.
export function mergedChargeState(listed: ChargeState | undefined, detail: ChargeState) {
  return listed === "paid" ? listed : detail
}

export function payableUrl(listed: ChargeState | undefined, detail: Pick<ChargeDetail, "state" | "paymentUrl">) {
  return listed === "open" && detail.state === "open" ? (detail.paymentUrl ?? null) : null
}

interface ChargeReads {
  charges: ChargeSummary[]
  chosen: string | null
  // The charge whose payment page was opened from here.
  paying: string | null
  // The last detail read.
  detail: { id: string; state: ChargeState } | null
}

export function chargeNeedsReread({ charges, chosen, paying, detail }: ChargeReads) {
  const listed = (id: string | null) => charges.find((charge) => charge.id === id)?.state
  if (listed(paying) === "open") return true
  const state = listed(chosen)
  if (!state) return false
  // A detail that disagrees is stale on one side; one never read may still offer to pay.
  return detail?.id === chosen ? detail.state !== state : paying === chosen
}

function brasiliaDay(instant: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(instant)
}

// Whole days past the due day in Brasília; zero unless the charge is open.
export function daysOverdue(charge: Pick<ChargeSummary, "state" | "dueOn">, now = new Date()) {
  if (charge.state !== "open") return 0
  const today = brasiliaDay(now)
  return Math.max(0, Math.round((Date.parse(today) - Date.parse(charge.dueOn)) / 86_400_000))
}

type ChargeDates = Pick<ChargeDetail, "state" | "dueOn" | "paidOn" | "suspensionDueOn" | "suspendedOn">

// The one date to tell besides the due day: when it was paid or, once overdue,
// what the delay leads to. A forecast already gone is not promised as future.
export function chargeDateNote(charge: ChargeDates, now = new Date()) {
  const note = (kind: "paidOn" | "suspendedOn" | "suspensionForecast" | "suspensionPast", date?: string | null) =>
    date ? { kind, date } : null
  if (charge.state === "paid") return note("paidOn", charge.paidOn)
  if (daysOverdue(charge, now) === 0) return null
  if (charge.suspendedOn) return note("suspendedOn", charge.suspendedOn)
  const gone = (charge.suspensionDueOn ?? "") < brasiliaDay(now)
  return note(gone ? "suspensionPast" : "suspensionForecast", charge.suspensionDueOn)
}

export function invoicePath(chargeId: string, invoiceId: string) {
  return `${CHARGES_PATH}/${encodeURIComponent(chargeId)}/invoices/${encodeURIComponent(invoiceId)}`
}

// The fallback is the name finance itself gives the file.
export function invoiceFileName(invoice: Pick<ChargeInvoice, "id" | "contentType">, fromApi: string | null) {
  return fromApi ?? `invoice-${invoice.id}.${invoice.contentType === "application/xml" ? "xml" : "pdf"}`
}

export const BILLING_PROFILE_PATH = "/v1/finance/marca/billing-profile"

export interface BillingProfile {
  cnpj: string
  legalName: string
  billingEmail: string
  // pending_confirmation: Asaas did not confirm the last save.
  state: "synced" | "pending_confirmation"
}

// null until the Platform Admin configures it.
export async function getBillingProfile(request: Request) {
  try {
    return await request<BillingProfile>("GET", BILLING_PROFILE_PATH)
  } catch (err) {
    if (err instanceof ApiError && err.code === "billing_profile_not_found") return null
    throw err
  }
}

// The CNPJ is the Platform Admin's to set: it is not sent.
export function saveBillingProfile(request: Request, input: Pick<BillingProfile, "legalName" | "billingEmail">) {
  const body = { legalName: input.legalName.trim(), billingEmail: input.billingEmail.trim() }
  return request<BillingProfile>("PUT", BILLING_PROFILE_PATH, body)
}

export function formatCnpj(cnpj: string) {
  return cnpj.replace(/^(\w{2})(\w{3})(\w{3})(\w{4})(\w{2})$/, "$1.$2.$3/$4-$5")
}
