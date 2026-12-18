// Network choice of the Creators Search: one network per search, each with its
// own filters, price action and problems. Pure, so it runs under `node --test`.
import { ApiError } from "../api/client"
import type { CreatorFilters } from "./api"

export type SearchNetwork = "instagram" | "youtube"
export const NETWORKS: { id: SearchNetwork; label: string }[] = [
  { id: "instagram", label: "Instagram" },
  { id: "youtube", label: "YouTube" },
]

type Key = keyof CreatorFilters

const SHARED: Key[] = ["text", "countries", "minFollowers", "maxFollowers", "interests"]
const META_ONLY: Key[] = ["states", "gender", "ageBucket", "audienceCountries", "audienceAgeBucket", "audienceGender", "minEngagedAccounts", "maxEngagedAccounts", "verifiedOnly"]
const YOUTUBE_ONLY: Key[] = ["minAvgViews", "minEngagement", "language"]

const ALLOWED: Record<SearchNetwork, Key[]> = {
  instagram: [...SHARED, ...META_ONLY],
  youtube: [...SHARED, ...YOUTUBE_ONLY],
}

export function filtersFor(network: SearchNetwork, filters: CreatorFilters): CreatorFilters {
  const out: Record<string, unknown> = {}
  for (const key of ALLOWED[network]) if (filters[key] !== undefined) out[key] = filters[key]
  return out as CreatorFilters
}

export interface SearchState<C> {
  network: SearchNetwork
  filters: CreatorFilters
  creators: C[]
}

// Switching clears the results and the filters the other network lacks; the
// text, country and follower range stay.
export function switchNetwork<C>(state: SearchState<C>, to: SearchNetwork): SearchState<C> {
  if (state.network === to) return state
  return { network: to, filters: filtersFor(to, state.filters), creators: [] }
}

export function searchBody(network: SearchNetwork, filters: CreatorFilters, cursor?: string) {
  const body: { network: SearchNetwork; filters: CreatorFilters; cursor?: string } = { network, filters: filtersFor(network, filters) }
  if (cursor) body.cursor = cursor
  return body
}

// YouTube cannot apply these itself: the Platform filters after the search.
export type Notice = "countries" | "followers" | "interests"
export function youtubeNotices(filters: CreatorFilters): Notice[] {
  const out: Notice[] = []
  if (filters.countries?.length) out.push("countries")
  if (filters.minFollowers !== undefined || filters.maxFollowers !== undefined) out.push("followers")
  if (filters.interests?.length) out.push("interests")
  return out
}

export const NOTICE_TEXT = "aplicado depois da busca"

// Finance's price catalog (GET /v1/finance/marca/coin-prices) names each action.
export const PRICE_ACTION: Record<SearchNetwork, string> = {
  instagram: "creator_search_page",
  youtube: "youtube_creator_search_page",
}

export function priceLabel(prices: Record<string, number>, network: SearchNetwork): string | null {
  const price = prices[PRICE_ACTION[network]]
  return price === undefined ? null : `${price} coins`
}

export function formatClock(iso: string, timeZone?: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone })
}

export interface SearchProblem {
  message: string
  // "settings": offer the shortcut to Settings → Integrations.
  action?: "settings"
}

// Message of the problems the YouTube search adds; null falls back to the
// generic one.
export function searchProblem(err: unknown, timeZone?: string): SearchProblem | null {
  if (!(err instanceof ApiError)) return null
  const at = typeof err.problem?.retryAt === "string" ? formatClock(err.problem.retryAt, timeZone) : null
  switch (err.code) {
    case "youtube_not_connected":
      return { message: "Conecte o canal do YouTube da Marca para buscar no YouTube.", action: "settings" }
    case "youtube_reconnect_required":
      return { message: "O Google recusou o acesso e o canal foi desconectado. Conecte de novo.", action: "settings" }
    case "youtube_quota_exhausted":
      return { message: at ? `A cota diária do YouTube acabou. A busca volta às ${at}.` : "A cota diária do YouTube acabou. Tente amanhã." }
    case "discovery_rate_limited":
      return { message: at ? `Limite de buscas da Marca atingido. Tente depois de ${at}.` : "Limite de buscas da Marca atingido. Tente mais tarde." }
    case "invalid_filter":
      return { message: "Algum filtro não vale nesta rede. Remova-o e busque de novo." }
    default:
      return null
  }
}
