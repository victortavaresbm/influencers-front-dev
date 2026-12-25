// The Ranking of a Campaign (gamification ranking/controller/RankingController.java
// and OwnRankingController.java). The server sums, orders and closes it: the
// client only shows the list as it came. Pure, so it runs under `node --test`
// without Next.
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

// LIVE runs with the Campaign; COUNTING is the hour after the end (Em
// apuração); CLOSED is written once and never changes (Fechado).
export type RankingStatus = "LIVE" | "COUNTING" | "CLOSED"

// name and photoUrl are null without a projected profile or after the Creator
// was deleted.
export interface RankingEntry {
  position: number
  name: string | null
  photoUrl: string | null
  points: number
}

// The Marca sees the Creator's id.
export interface BrandRankingEntry extends RankingEntry {
  creatorId: string
}

// The Creator does not see anyone's id; the own line comes flagged.
export interface OwnRankingEntry extends RankingEntry {
  isMe: boolean
}

// The Campaign's own status. The Creator's Ranking carries it (a cancelled
// Campaign that was later archived comes as CANCELLED); optional because a
// server that does not send it yet must keep working.
export type RankingCampaignStatus = "DRAFT" | "OPEN" | "RUNNING" | "FINISHED" | "CANCELLED" | "ARCHIVED"

// closesAt is the midnight after the last day; null when the Campaign has no
// end date.
export interface Ranking<E extends RankingEntry = RankingEntry> {
  status: RankingStatus
  closesAt: string | null
  campaignStatus?: RankingCampaignStatus
  entries: E[]
}

export const MARCA_CAMPAIGNS_PATH = "/v1/gamification/marca/campaigns"
export const ME_PARTICIPATIONS_PATH = "/v1/gamification/me/participations"

// 404 campaign_not_found when the Campaign is not this Marca's.
export function getBrandRanking(request: Request, campaignId: string) {
  return request<Ranking<BrandRankingEntry>>("GET", `${MARCA_CAMPAIGNS_PATH}/${encodeURIComponent(campaignId)}/ranking`)
}

// 404 participation_not_found when the Creator is not in the list (pending
// request, gave up, left before the end).
export function getOwnRanking(request: Request, participationId: string) {
  return request<Ranking<OwnRankingEntry>>("GET", `${ME_PARTICIPATIONS_PATH}/${encodeURIComponent(participationId)}/ranking`)
}
