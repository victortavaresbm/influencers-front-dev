// What the Pódio section shows, from the Prêmios the server answered. The
// Pódio is whatever the server gave, grouped by position: it is never deduced
// from the Ranking. Pure, so it runs under `node --test` without Next.
import { ApiError } from "../api/client"
import {
  getOwnPrizes,
  listBrandPrizes,
  type BrandPrize,
  type OwnPrize,
  type PrizeDelivery,
  type PrizeKind,
  type PrizeStatus,
} from "../api/prizes"
import type { RankingStatus } from "../api/campaign-ranking"
import type { Request } from "../api/creator-campaigns"
import { REMOVED_CREATOR } from "./campaign-ranking"
import type { MessageKey } from "../i18n"

export const PRIZE_KIND_KEY: Record<PrizeKind, MessageKey> = {
  CASH: "prizes.kind.cash",
  PHYSICAL: "prizes.kind.physical",
  DIGITAL: "prizes.kind.digital",
}

export const PRIZE_STATUS_KEY: Record<PrizeStatus, MessageKey> = {
  OWED: "prizes.status.owed",
  PENDING_DELIVERY: "prizes.status.pending",
  DELIVERED: "prizes.status.delivered",
}

// The Pódio only exists once the Ranking is closed. A Campaign still counting
// (Em apuração) has no Prêmio yet, and a cancelled one stays LIVE.
export function showsPodium(rankingStatus: RankingStatus): boolean {
  return rankingStatus === "CLOSED"
}

export interface PrizeItemView {
  id: string
  kind: PrizeKind
  // Money in cents (CASH) or the text of the Prêmio (PHYSICAL, DIGITAL).
  amountCents: number | null
  description: string | null
  status: PrizeStatus
  deliveredAt: string | null
  // Only physical and digital ones, not yet delivered. Money is owed by the
  // Marca and has no delivery to confirm.
  canDeliver: boolean
}

export interface BrandPrizeItemView extends PrizeItemView {
  creatorName: string
  named: boolean
  photoUrl: string | null
}

export interface PodiumPositionView<I extends PrizeItemView> {
  position: number
  items: I[]
}

function groupByPosition<P extends { position: number }, I extends PrizeItemView>(
  prizes: P[],
  toItem: (prize: P) => I,
  order: (a: P, b: P) => number,
): PodiumPositionView<I>[] {
  const positions = new Map<number, P[]>()
  for (const prize of prizes) positions.set(prize.position, [...(positions.get(prize.position) ?? []), prize])
  return [...positions.entries()]
    .sort(([a], [b]) => a - b)
    .map(([position, list]) => ({ position, items: [...list].sort(order).map(toItem) }))
}

function itemOf(prize: OwnPrize): PrizeItemView {
  return {
    id: prize.id,
    kind: prize.kind,
    amountCents: prize.amountCents,
    description: prize.description,
    status: prize.status,
    deliveredAt: prize.deliveredAt,
    canDeliver: prize.kind !== "CASH" && prize.status === "PENDING_DELIVERY",
  }
}

export function buildBrandPodium(prizes: BrandPrize[]): PodiumPositionView<BrandPrizeItemView>[] {
  return groupByPosition(
    prizes,
    (prize) => {
      const name = prize.creator.name?.trim() ?? ""
      return { ...itemOf(prize), creatorName: name || REMOVED_CREATOR, named: name !== "", photoUrl: prize.creator.photoUrl || null }
    },
    (a, b) => a.slot - b.slot,
  )
}

export function buildOwnPodium(prizes: OwnPrize[]): PodiumPositionView<PrizeItemView>[] {
  return groupByPosition(prizes, itemOf, () => 0)
}

// The Marca's Pódio of a Campaign; an empty list means nothing to show.
export async function loadBrandPodium(request: Request, campaignId: string) {
  return buildBrandPodium(await listBrandPrizes(request, campaignId))
}

// 404 is "not in the list": the section goes away without an error.
export async function loadOwnPodium(request: Request, participationId: string) {
  try {
    return buildOwnPodium(await getOwnPrizes(request, participationId))
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return []
    throw error
  }
}

// What the server answered to the confirmation, applied to the shown Pódio: the
// Prêmio changes situation without loading it all again.
export function markDelivered<I extends PrizeItemView>(
  podium: PodiumPositionView<I>[],
  delivery: PrizeDelivery,
): PodiumPositionView<I>[] {
  return podium.map((entry) => ({
    ...entry,
    items: entry.items.map((item) =>
      item.id === delivery.id
        ? { ...item, status: delivery.status, deliveredAt: delivery.deliveredAt, canDeliver: false }
        : item,
    ),
  }))
}
