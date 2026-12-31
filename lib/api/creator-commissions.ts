// The Creator's Comissões, sale by sale, as the finance answers them
// (openapi.yaml, listCreatorCommissions). Values are in cents and come from the
// server: in calculation there is none, which is not zero. Pure, so it runs
// under `node --test` without Next.
import type { MessageKey } from "../i18n"
import { listMyEntries } from "./brand-entry"
import type { HttpMethod } from "./client"
import { listMyParticipations } from "./creator-campaigns"
import { brandLabel, brandNames } from "./creator-payables"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export const CREATOR_COMMISSIONS = "/v1/finance/me/creator/commissions"

export interface CommissionPart {
  // Absent for the items outside a Campanha.
  campaignId?: string
  baseCents: number
  rate: string
  fixedCents: number
  amountCents: number
}

export interface CreatorCommission {
  commissionId: string
  marcaId: string
  saleId: string
  orderId: string
  paidAt: string
  // calculating, pending, due or reversed.
  status: string
  rate: string
  amountCents?: number
  // What Estornos took back; absent when nothing.
  takenBackCents?: number
  // yyyy-MM, only once something became owed.
  dueMonth?: string
  parts: CommissionPart[]
}

export interface CommissionPage {
  commissions: CreatorCommission[]
  nextCursor: string | null
}

// Newest payment first. The me class takes no Marca: the filter is a parameter.
export async function listCreatorCommissions(
  request: Request,
  { marcaId, cursor }: { marcaId?: string | null; cursor?: string | null } = {},
): Promise<CommissionPage> {
  const params = new URLSearchParams()
  if (marcaId) params.set("marcaId", marcaId)
  if (cursor) params.set("cursor", cursor)
  const query = params.size ? `?${params}` : ""
  const answer = await request<Partial<CommissionPage> | null>("GET", `${CREATOR_COMMISSIONS}${query}`)
  return { commissions: answer?.commissions ?? [], nextCursor: answer?.nextCursor ?? null }
}

export type CommissionTone = "calculating" | "pending" | "due" | "reversed" | "unknown"

const SITUATION: Record<CommissionTone, { labelKey: MessageKey; helpKey: MessageKey }> = {
  calculating: { labelKey: "commissions.calculating", helpKey: "commissions.calculatingHelp" },
  pending: { labelKey: "commissions.pending", helpKey: "commissions.pendingHelp" },
  // Due is not paid.
  due: { labelKey: "commissions.due", helpKey: "commissions.dueHelp" },
  reversed: { labelKey: "commissions.reversed", helpKey: "commissions.reversedHelp" },
  unknown: { labelKey: "payables.unknown", helpKey: "commissions.unknownHelp" },
}

export function commissionSituation(status: string) {
  const tone = Object.hasOwn(SITUATION, status) ? (status as CommissionTone) : "unknown"
  return { ...SITUATION[tone], tone }
}

// In a Campanha the parts carry the rates that paid: the normal one, alone
// above them, would read as the one of the sale. A sale reversed in full comes
// without parts, so what paid it is unknown.
export function showsNormalRate({ status, parts }: Pick<CreatorCommission, "status" | "parts">) {
  return status !== "reversed" && !parts.some((part) => part.campaignId)
}

export interface CommissionsState {
  page: CommissionPage | null
  // The Marca filtered by; null is every Marca.
  marcaId: string | null
  // Marca and Campanha names, by id.
  names: ReadonlyMap<string, string>
  campaigns: ReadonlyMap<string, string>
  // Marcas seen in any page read, so the filter keeps offering them.
  seen: readonly string[]
  error: unknown
  // A next page is on its way.
  busy: boolean
}

export const NO_COMMISSIONS: CommissionsState = {
  page: null,
  marcaId: null,
  names: new Map(),
  campaigns: new Map(),
  seen: [],
  error: null,
  busy: false,
}

// The reads behind the section. onChange gets every new state.
export function createCommissionsReader(request: Request, onChange: (state: CommissionsState) => void) {
  let state = NO_COMMISSIONS
  // A late answer of an earlier read is dropped.
  let generation = 0
  let stopped = false
  const set = (change: Partial<CommissionsState>) => {
    state = { ...state, ...change }
    onChange(state)
  }
  const seenWith = (commissions: CreatorCommission[]) => [
    ...new Set([...state.seen, ...commissions.map((item) => item.marcaId.toLowerCase())]),
  ]

  const filter = (marcaId: string | null) => {
    const current = ++generation
    set({ page: null, marcaId, error: null, busy: false })
    listCreatorCommissions(request, { marcaId }).then(
      (page) => current === generation && set({ page, seen: seenWith(page.commissions) }),
      (error: unknown) => current === generation && set({ error }),
    )
  }

  const start = () => {
    stopped = false
    filter(null)
    // Names are a courtesy: without them the Comissões still show.
    listMyEntries(request).then(
      (entries) => !stopped && set({ names: brandNames(entries) }),
      () => {},
    )
    listMyParticipations(request).then(
      ({ current, history }) =>
        !stopped &&
        set({ campaigns: new Map([...current, ...history].map((item) => [item.campaignId.toLowerCase(), item.campaignName])) }),
      () => {},
    )
  }

  const loadMore = () => {
    const { page, marcaId, busy } = state
    if (!page?.nextCursor || busy) return
    const current = generation
    set({ busy: true, error: null })
    listCreatorCommissions(request, { marcaId, cursor: page.nextCursor }).then(
      (next) => {
        if (current !== generation) return
        const loaded = new Set(page.commissions.map((item) => item.commissionId))
        const commissions = [...page.commissions, ...next.commissions.filter((item) => !loaded.has(item.commissionId))]
        set({ page: { commissions, nextCursor: next.nextCursor }, seen: seenWith(next.commissions), busy: false })
      },
      (error: unknown) => current === generation && set({ error, busy: false }),
    )
  }

  // Retries what failed: with a page on screen, only a next page can have.
  const retry = () => (state.page ? loadMore() : filter(state.marcaId))

  const stop = () => {
    stopped = true
    generation++
  }

  return { start, filter, loadMore, retry, stop }
}

export function brandOptions({ names, seen }: Pick<CommissionsState, "names" | "seen">) {
  return [...new Set([...names.keys(), ...seen])]
    .map((id) => ({ id, label: brandLabel(names, id) }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
}

// What takes the place of the list; null when there is one to show.
export function commissionsNotice(signedIn: boolean, { page, error, marcaId }: CommissionsState) {
  if (!signedIn) return "sign_in"
  if (!page) return error ? "failed" : "loading"
  if (page.commissions.length > 0 || page.nextCursor) return null
  return marcaId ? "empty_brand" : "empty"
}
