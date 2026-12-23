// Market references that guide the minimum engagement and the targets. They
// are not the platform's own history, and nothing here blocks the Marca.
// Pure, for `node --test`.
//
// Engagement: likes + comments over followers, percentiles 25/50/75/90 by
// size and network. IQFluence, September 2026:
// https://iqfluence.io/public/industry-reports/influencer-engagement-rate-benchmarks-2026-what-good-looks-like-across-different-creators
// Its micro goes up to 100 thousand followers and ours up to 50 thousand.
// Reach: average per post over followers on Instagram. Socialinsider, December 2026:
// https://www.socialinsider.io/blog/instagram-reels-statistics/
import { TIERS, type AudienceTierId } from "../audience-tiers"
import type { SocialNetwork } from "../mock-data/campaigns"
import type { SuccessMetricId } from "../success-metrics"

type Percentiles = readonly [p25: number, median: number, p75: number, p90: number]

const ENGAGEMENT: Record<SocialNetwork, Record<AudienceTierId, Percentiles>> = {
  instagram: {
    nano: [1.03, 2.79, 6.62, 13.5],
    micro: [0.28, 0.97, 3.2, 9.58],
    mid: [0.24, 0.87, 2.72, 7.35],
    macro: [0.27, 0.89, 2.55, 6.21],
    mega: [0.28, 0.83, 2.24, 5.27],
  },
  tiktok: {
    nano: [1.1, 2.29, 4.78, 9.38],
    micro: [0.22, 0.62, 2.07, 7.09],
    mid: [0.11, 0.5, 1.93, 5.95],
    macro: [0.14, 0.56, 1.81, 4.69],
    mega: [0.16, 0.54, 1.55, 3.67],
  },
  youtube: {
    nano: [0.23, 0.64, 1.92, 5.59],
    micro: [0.07, 0.29, 1.19, 4.01],
    mid: [0.05, 0.19, 0.76, 2.47],
    macro: [0.04, 0.15, 0.55, 1.62],
    mega: [0.03, 0.11, 0.39, 1.1],
  },
}

export interface EngagementRow {
  tier: AudienceTierId
  tierLabel: string
  network: SocialNetwork
  low: number
  median: number
  high: number
}

function engagementCells(tiers: string[], networks: SocialNetwork[]) {
  const chosen = TIERS.filter((tier) => tiers.includes(tier.id))
  return chosen.flatMap((tier) => networks.map((network) => ({ tier, network, percentiles: ENGAGEMENT[network][tier.id] })))
}

export function engagementRows(tiers: string[], networks: SocialNetwork[]): EngagementRow[] {
  return engagementCells(tiers, networks).map(({ tier, network, percentiles: [low, median, high] }) => ({
    tier: tier.id,
    tierLabel: tier.label,
    network,
    low,
    median,
    high,
  }))
}

export interface EngagementWarning {
  tierLabel: string
  network: SocialNetwork
  // How many of ten profiles stay out, at least.
  outOfTen: 7 | 9
}

// The combinations where the minimum leaves most profiles out, worst first.
export function engagementWarnings(minimum: number | undefined, tiers: string[], networks: SocialNetwork[]): EngagementWarning[] {
  if (!minimum) return []
  return engagementCells(tiers, networks)
    .flatMap(({ tier, network, percentiles: [, , p75, p90] }): EngagementWarning[] => {
      if (minimum > p90) return [{ tierLabel: tier.label, network, outOfTen: 9 }]
      if (minimum > p75) return [{ tierLabel: tier.label, network, outOfTen: 7 }]
      return []
    })
    .sort((a, b) => b.outOfTen - a.outOfTen)
}

// The highest option that at least half the profiles reach in every combination.
export function suggestedMinimum(options: readonly number[], tiers: string[], networks: SocialNetwork[]): number | null {
  const medians = engagementCells(tiers, networks).map(({ percentiles }) => percentiles[1])
  if (medians.length === 0) return null
  const ceiling = Math.min(...medians)
  return Math.max(0, ...options.filter((option) => option <= ceiling))
}

// Average reach per post, % of followers. The study stops at 1 million, so mega
// repeats macro; the range is half to one and a half times the average.
const REACH: Record<AudienceTierId, number> = { nano: 8, micro: 7.1, mid: 5.3, macro: 5, mega: 5 }
const REACH_SPREAD = [0.5, 1.5] as const
// Working assumptions: no public study covers them well.
const VIEWS_PER_REACH = [1, 1.5] as const
const CLICK_RATE = [0.01, 0.025] as const
const ORDER_RATE = [0.01, 0.03] as const

export interface EstimateInput {
  tiers: string[]
  networks: SocialNetwork[]
  creators?: number
  // Posts per creator; free quantity counts as one.
  posts: { min: number; max: number }
  averageTicket?: number
}

export interface Range {
  low: number
  high: number
}

export type Estimate =
  | { status: "range"; range: Range; basis: "study" | "assumption" }
  | { status: "missing"; missing: "tiers" | "creators" | "ticket" }
  | { status: "none" }

// A tier is ten times wide: its geometric middle stands for a typical profile.
const typicalFollowers = (id: AudienceTierId) => {
  const tier = TIERS.find((item) => item.id === id)!
  return Math.sqrt(tier.min * tier.max)
}

const times = (range: Range, [low, high]: readonly [number, number]): Range => ({ low: range.low * low, high: range.high * high })

// Two significant digits: more would look like a promise.
export function roundEstimate(value: number) {
  if (value < 10) return Math.round(value)
  const step = 10 ** (Math.floor(Math.log10(value)) - 1)
  return Math.round(value / step) * step
}

const rounded = ({ low, high }: Range): Range => ({ low: roundEstimate(low), high: Math.max(1, roundEstimate(high)) })

export function estimateMetric(metric: SuccessMetricId, input: EstimateInput): Estimate {
  if (metric === "skip_rate") return { status: "range", range: { low: 60, high: 66 }, basis: "study" }

  const followersNeeded = ["reach", "views", "likes", "interactions", "tracked_link_clicks", "bio_link_clicks", "story_link_clicks", "coupon_uses", "orders", "revenue"]
  if (!followersNeeded.includes(metric)) return { status: "none" }
  const tiers = TIERS.filter((tier) => input.tiers.includes(tier.id)).map((tier) => tier.id)
  if (tiers.length === 0) return { status: "missing", missing: "tiers" }
  if (!input.creators || input.creators < 1) return { status: "missing", missing: "creators" }

  const posts: Range = { low: input.posts.min * input.creators, high: input.posts.max * input.creators }

  if (metric === "likes" || metric === "interactions") {
    const networks = input.networks.length ? input.networks : (["instagram"] as SocialNetwork[])
    const perPost = tiers.flatMap((tier) => networks.map((network) => {
      const [low, , high] = ENGAGEMENT[network][tier]
      return { low: (typicalFollowers(tier) * low) / 100, high: (typicalFollowers(tier) * high) / 100 }
    }))
    return {
      status: "range",
      basis: "study",
      range: rounded({
        low: Math.min(...perPost.map((item) => item.low)) * posts.low,
        high: Math.max(...perPost.map((item) => item.high)) * posts.high,
      }),
    }
  }

  const reached = tiers.map((tier) => (typicalFollowers(tier) * REACH[tier]) / 100)
  const reach = times({ low: Math.min(...reached) * posts.low, high: Math.max(...reached) * posts.high }, REACH_SPREAD)
  if (metric === "reach") return { status: "range", range: rounded(reach), basis: "study" }
  if (metric === "views") return { status: "range", range: rounded(times(reach, VIEWS_PER_REACH)), basis: "assumption" }

  const clicks = times(reach, CLICK_RATE)
  if (metric === "tracked_link_clicks" || metric === "bio_link_clicks" || metric === "story_link_clicks") {
    return { status: "range", range: rounded(clicks), basis: "assumption" }
  }
  const orders = times(clicks, ORDER_RATE)
  if (metric !== "revenue") return { status: "range", range: rounded(orders), basis: "assumption" }
  if (!input.averageTicket || input.averageTicket <= 0) return { status: "missing", missing: "ticket" }
  return { status: "range", range: rounded(times(orders, [input.averageTicket, input.averageTicket])), basis: "assumption" }
}

export function targetPosition(target: number, range: Range): "above" | "below" | "inside" {
  if (target > range.high) return "above"
  return target < range.low ? "below" : "inside"
}
