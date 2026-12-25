// The Ranking as the Creator reaches it: by the id of the own participation
// (gamification me route), never by the Campaign detail, which needs a Vínculo
// the Ranking does not. The server decides who is in the list; the client only
// finds the participation and hides the section on a 404. Pure, so it runs
// under `node --test` without Next.
import { getOwnRanking } from "../api/campaign-ranking"
import { ApiError } from "../api/client"
import { listMyParticipations, type OwnParticipation, type ParticipationStatus, type Request } from "../api/creator-campaigns"
import { formatDeadlineBR } from "../dates"
import { buildRankingView, type RankingRowView, type RankingView } from "./campaign-ranking"

// Who can be in the server's list. Pending, rejected, withdrawn, left, removed
// and closed (a request still open when the Campaign ended) are not (the server answers 404); not asking for them saves a call.
const RANKED: ParticipationStatus[] = ["SELECTED", "PARTICIPATING", "LINK_ENDED"]

export function hasOwnRanking(participation: Pick<OwnParticipation, "status">): boolean {
  return RANKED.includes(participation.status)
}

export function ownRankingHref(participationId: string): string {
  return `/creator/participations/${encodeURIComponent(participationId)}/ranking`
}

// The participation of one Campaign that has a Ranking, from the Creator's own
// list (the Campaign detail may not carry its id). A running one wins over history.
export function findRankedParticipation(
  lists: { current: OwnParticipation[]; history: OwnParticipation[] },
  campaignId: string,
): OwnParticipation | null {
  const mine = [...lists.current, ...lists.history].filter((p) => p.campaignId === campaignId && hasOwnRanking(p))
  return mine[0] ?? null
}

// The server closes the Ranking at the midnight after the last day (Brasília).
function closingInstant(endDate: string | null | undefined): number | null {
  const match = endDate?.trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return null
  const next = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1, 3)
  return Number.isNaN(next) ? null : next
}

// When the Ranking of a Campaign closes, for whoever is not in it yet. Null
// without an end date or once it closed: there is nothing to announce.
export function closingDeadline(endDate: string | null | undefined, now: Date = new Date()): string | null {
  const instant = closingInstant(endDate)
  if (instant === null || now.getTime() >= instant) return null
  return formatDeadlineBR(new Date(instant).toISOString()) || null
}

export type OwnRankingLoad = { kind: "ready"; participationId: string; view: RankingView; me: RankingRowView | null } | { kind: "hidden" }

// 404 is "not in the list": the section goes away without an error.
export async function loadOwnRanking(request: Request, participationId: string, campaignStatus?: string): Promise<OwnRankingLoad> {
  try {
    const ranking = await getOwnRanking(request, participationId)
    // The server's own word wins over a caller's guess; absent, behave as before.
    const view = buildRankingView(ranking, ranking.campaignStatus ?? campaignStatus)
    return { kind: "ready", participationId, view, me: view.rows.find((row) => row.isMe) ?? null }
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { kind: "hidden" }
    throw error
  }
}

// From a Campaign page: find the participation in the own list, then its Ranking.
export async function loadCampaignRanking(request: Request, campaignId: string): Promise<OwnRankingLoad> {
  const participation = findRankedParticipation(await listMyParticipations(request), campaignId)
  return participation ? loadOwnRanking(request, participation.id) : { kind: "hidden" }
}
