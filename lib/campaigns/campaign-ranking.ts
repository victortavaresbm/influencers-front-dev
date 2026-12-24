// What the Ranking tab shows, from what the server answered. The server sums,
// orders and closes the Ranking: nothing here sorts or adds up. Pure, so it
// runs under `node --test` without Next.
import type { Ranking, RankingEntry, RankingStatus } from "../api/campaign-ranking"
import { formatDeadlineBR } from "../dates"

export const REMOVED_CREATOR = "Creator removido"

export const RANKING_STATUS_LABEL: Record<RankingStatus, string> = {
  LIVE: "Aberto",
  COUNTING: "Em apuração",
  CLOSED: "Fechado",
}

export interface RankingRowView {
  key: string
  position: number
  name: string
  // false when the server has no name: the row shows a neutral avatar.
  named: boolean
  photoUrl: string | null
  points: number
  isMe: boolean
}

export interface RankingView {
  status: RankingStatus
  statusLabel: string
  // null when there is nothing to warn about.
  notice: string | null
  rows: RankingRowView[]
}

// The tab is for a Campaign that is, or was, published.
export function showsRankingTab(status: string): boolean {
  return status !== "DRAFT"
}

function noticeOf(status: RankingStatus, closesAt: string | null): string | null {
  if (status === "COUNTING") return "A Campanha terminou. O resultado fecha em breve e não muda depois."
  if (status === "CLOSED") return "Resultado final: a classificação não muda mais."
  const deadline = formatDeadlineBR(closesAt)
  if (!deadline) return null
  return `O Ranking fecha em ${deadline}. Estornos depois disso não mudam a classificação.`
}

export function buildRankingView(ranking: Ranking<RankingEntry & { creatorId?: string; isMe?: boolean }>): RankingView {
  return {
    status: ranking.status,
    statusLabel: RANKING_STATUS_LABEL[ranking.status] ?? ranking.status,
    notice: noticeOf(ranking.status, ranking.closesAt),
    rows: ranking.entries.map((entry) => {
      const name = entry.name?.trim() ?? ""
      return {
        key: entry.creatorId ?? `${entry.position}`,
        position: entry.position,
        name: name || REMOVED_CREATOR,
        named: name !== "",
        photoUrl: entry.photoUrl || null,
        points: entry.points,
        isMe: entry.isMe === true,
      }
    }),
  }
}
