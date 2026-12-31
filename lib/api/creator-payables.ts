// What the Creator has to receive, per Marca and month, as the finance answers
// it (openapi.yaml, listCreatorPayables). Values are in cents and the net of a
// month comes from the server. A negative month comes back as a carry_over line
// of a later one, so the nets of different months are never added up. Pure, so
// it runs under `node --test` without Next.
import type { MessageKey } from "../i18n"
import { rangeOverlapsPeriod, type PeriodValue } from "../period"
import { listMyEntries } from "./brand-entry"
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export const CREATOR_PAYABLES = "/v1/finance/me/creator/payables"

export interface PayableLine {
  // Open list: commission, prize, adjustment, correction, carry_over.
  type: string
  originMonth: string
  amountCents: number
  // Only on an adjustment.
  reason?: string
}

export interface CreatorPayable {
  marcaId: string
  referenceMonth: string
  // released, pending, to_deduct or nothing_due.
  status: string
  amountsMayChange: boolean
  netCents: number
  lines: PayableLine[]
}

export interface PayablePage {
  payables: CreatorPayable[]
  nextCursor: string | null
}

// Newest month first. The me class takes no Marca.
export async function listCreatorPayables(request: Request, cursor?: string | null): Promise<PayablePage> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""
  const answer = await request<Partial<PayablePage> | null>("GET", `${CREATOR_PAYABLES}${query}`)
  return { payables: answer?.payables ?? [], nextCursor: answer?.nextCursor ?? null }
}

const payableKey = (payable: CreatorPayable) => `${payable.marcaId}:${payable.referenceMonth}`

export function appendPage(loaded: CreatorPayable[], next: CreatorPayable[]) {
  const seen = new Set(loaded.map(payableKey))
  return [...loaded, ...next.filter((payable) => !seen.has(payableKey(payable)))]
}

export type PayableSituation = "released" | "pending" | "to_deduct" | "nothing_due" | "unknown"

// Released is not paid. A month still open comes as pending even when negative:
// the balance is what tells the Creator it will be abated.
export function payableSituation(payable: Pick<CreatorPayable, "status" | "netCents">): PayableSituation {
  const { status, netCents } = payable
  if (status === "released" || status === "nothing_due" || status === "to_deduct") return status
  if (status !== "pending") return "unknown"
  return netCents < 0 ? "to_deduct" : "pending"
}

const LINE_KEY: Record<string, MessageKey> = {
  commission: "billing.type.commission",
  prize: "billing.type.prize",
  adjustment: "billing.type.adjustment",
  correction: "billing.type.correction",
  carry_over: "billing.type.carry_over",
}

export function amountLines(lines: PayableLine[]) {
  return lines.map((line) => ({ ...line, labelKey: LINE_KEY[line.type] ?? ("billing.type.other" as const) }))
}

// The Marca names come from the Creator's own entries (identity listMyEntries).
export function brandNames(entries: { brandId: string; name: string }[]) {
  return new Map(entries.map((entry) => [entry.brandId.toLowerCase(), entry.name.trim()]))
}

// The end of the id: the start of a time-ordered id repeats among neighbors.
export function brandLabel(names: ReadonlyMap<string, string>, marcaId: string) {
  return names.get(marcaId.toLowerCase()) || `Marca ${marcaId.slice(-6)}`
}

// A month stays when any of its days falls in the period.
export function payableInPeriod(payable: Pick<CreatorPayable, "referenceMonth">, period: PeriodValue, today?: Date) {
  const [year, month] = payable.referenceMonth.split("-").map(Number)
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return rangeOverlapsPeriod(`${payable.referenceMonth}-01`, `${payable.referenceMonth}-${lastDay}`, period, today)
}

export interface PayablesState {
  page: PayablePage | null
  names: ReadonlyMap<string, string>
  error: unknown
  // A next page is on its way.
  busy: boolean
}

export const NO_PAYABLES: PayablesState = { page: null, names: new Map(), error: null, busy: false }

// The reads behind the screen. onChange gets every new state.
export function createPayablesReader(request: Request, onChange: (state: PayablesState) => void) {
  let state = NO_PAYABLES
  // A late answer of an earlier read is dropped.
  let generation = 0
  const set = (change: Partial<PayablesState>) => {
    state = { ...state, ...change }
    onChange(state)
  }

  const read = () => {
    const current = ++generation
    set({ page: null, error: null, busy: false })
    listCreatorPayables(request).then(
      (page) => current === generation && set({ page }),
      (error: unknown) => current === generation && set({ error }),
    )
    // Names are a courtesy: without them the amounts still show.
    listMyEntries(request).then(
      (entries) => current === generation && set({ names: brandNames(entries) }),
      () => {},
    )
  }

  const loadMore = () => {
    const { page, busy } = state
    if (!page?.nextCursor || busy) return
    const current = generation
    set({ busy: true, error: null })
    listCreatorPayables(request, page.nextCursor).then(
      (next) =>
        current === generation &&
        set({ page: { payables: appendPage(page.payables, next.payables), nextCursor: next.nextCursor }, busy: false }),
      (error: unknown) => current === generation && set({ error, busy: false }),
    )
  }

  // Retries what failed: with a page on screen, only a next page can have.
  const retry = () => (state.page ? loadMore() : read())

  const stop = () => {
    generation++
  }

  return { read, loadMore, retry, stop }
}

// What takes the place of the list; null when there is one to show.
export function payablesNotice(signedIn: boolean, { page, error }: PayablesState) {
  if (!signedIn) return "sign_in"
  if (!page) return error ? "failed" : "loading"
  return page.payables.length === 0 && !page.nextCursor ? "empty" : null
}

// The period filters only the loaded pages: with more to load, no match does
// not mean there is nothing in the period.
export function periodView(page: PayablePage, period: PeriodValue, today?: Date) {
  const visible = page.payables.filter((payable) => payableInPeriod(payable, period, today))
  const empty = visible.length > 0 ? null : page.nextCursor ? ("not_loaded" as const) : ("none" as const)
  return { visible, empty }
}
