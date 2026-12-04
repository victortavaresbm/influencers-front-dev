import type { Campaign } from "../mock-data/campaigns"
import type { CampaignMetric, MonthlyOverview } from "../mock-data/metrics"
import type { Creator } from "../mock-data/creators"
import type { MembershipRole } from "../membership"
import { membershipRoleOf, memberTracksContent, trackedSale } from "../stores/membership"
import { portfolioRoi } from "../roi"

export type RankedInfluencer = {
  id: string
  name: string
  photo: string
  avatar: string
  coupon: string | null
  revenue: number
  audience: number
  contentTracked: boolean
  instagramVerified: boolean
}

export type SalesMember = {
  id: string
  name: string
  handle: string
  sales: number
}

export type SeriesLabels = {
  revenue: string
  spend: string
  reach: string
  engagement: string
  clicks: string
}

// KPI numbers are undefined when the Marca has no campaign to measure: the
// dashboard has no source yet, so they show "—", never "0".
export type DashboardData = {
  orgCampaigns: Campaign[]
  activeCampaigns: Campaign[]
  activeCampaign: Campaign | undefined
  activeCount: number | undefined
  creatorsCount: number | undefined
  totalSpend: number | undefined
  totalRevenue: number | undefined
  totalReach: number | undefined
  totalEngagement: number | undefined
  totalClicks: number | undefined
  roi: number | undefined
  roles: Record<string, MembershipRole>
  ranking: RankedInfluencer[]
  salesRanking: SalesMember[]
  creatorPerformance: { creator: string; reach: number }[]
  monthly: MonthlyOverview[]
  activeSeries: { date: string; reach: number; engagement: number; clicks: number }[]
  series: SeriesLabels
}

export interface DashboardSource {
  organizationId: string | undefined
  campaigns: Campaign[]
  creators: Creator[]
  metrics: CampaignMetric[]
  monthly: MonthlyOverview[]
  roles: Record<string, MembershipRole>
  series: SeriesLabels
}

function buildRanking(campaigns: Campaign[], creators: Creator[], roles: Record<string, MembershipRole>): RankedInfluencer[] {
  const byId = new Map<
    string,
    { revenue: number; coupon: string | null; couponRevenue: number; name: string; avatar: string }
  >()

  for (const campaign of campaigns) {
    for (const participant of campaign.participants) {
      const current = byId.get(participant.creatorId) ?? {
        revenue: 0,
        coupon: participant.couponCode ?? null,
        couponRevenue: participant.couponCode ? (participant.revenue ?? 0) : -1,
        name: participant.creatorName,
        avatar: participant.avatar,
      }
      const revenue = trackedSale(participant.creatorId, participant.revenue, participant.couponCode, roles)
      current.revenue += revenue
      if (participant.couponCode && revenue >= current.couponRevenue) {
        current.coupon = participant.couponCode
        current.couponRevenue = revenue
      }
      byId.set(participant.creatorId, current)
    }
  }

  return [...byId.entries()].map(([id, aggregate]) => {
    const creator = creators.find((item) => item.id === id)
    return {
      id,
      name: creator?.name ?? aggregate.name,
      photo: creator?.photo ?? "",
      avatar: creator?.avatar ?? aggregate.avatar,
      coupon: aggregate.coupon,
      revenue: aggregate.revenue,
      audience: creator?.totalFollowers ?? 0,
      contentTracked: membershipRoleOf(id, roles) !== "affiliate",
      instagramVerified:
        creator?.networks.some((network) => network.network === "instagram" && network.verified) ?? false,
    }
  })
}

export function buildDashboardData(source: DashboardSource): DashboardData {
  const { roles } = source
  const orgCampaigns = source.organizationId
    ? source.campaigns.filter((campaign) => campaign.organizationId === source.organizationId)
    : []
  const activeCampaigns = orgCampaigns.filter((campaign) => campaign.status === "em_execucao")
  const activeCampaign = activeCampaigns[0]
  const metrics = activeCampaign ? source.metrics.find((item) => item.campaignId === activeCampaign.id) : undefined
  const measured = orgCampaigns.length > 0
  const total = (pick: (campaign: Campaign) => number | undefined) =>
    measured ? orgCampaigns.reduce((sum, campaign) => sum + (pick(campaign) ?? 0), 0) : undefined

  const salesByMember = new Map<string, SalesMember>()
  for (const campaign of orgCampaigns) {
    for (const participant of campaign.participants) {
      const sales = trackedSale(participant.creatorId, participant.revenue, participant.couponCode, roles)
      if (!sales) continue
      const current = salesByMember.get(participant.creatorId) ?? {
        id: participant.creatorId,
        name: participant.creatorName,
        handle: participant.creatorHandle,
        sales: 0,
      }
      current.sales += sales
      salesByMember.set(participant.creatorId, current)
    }
  }

  return {
    orgCampaigns,
    activeCampaigns,
    activeCampaign,
    activeCount: measured ? activeCampaigns.length : undefined,
    creatorsCount: source.creators.length || undefined,
    totalSpend: total((campaign) => campaign.budgetSpent),
    totalRevenue: total((campaign) => campaign.totalRevenue),
    totalReach: total((campaign) => campaign.totalReach),
    totalEngagement: total((campaign) => campaign.totalEngagement),
    totalClicks: total((campaign) => campaign.totalClicks),
    roi: portfolioRoi(orgCampaigns),
    roles,
    ranking: buildRanking(orgCampaigns, source.creators, roles),
    salesRanking: [...salesByMember.values()].sort((a, b) => b.sales - a.sales).slice(0, 5),
    creatorPerformance: orgCampaigns
      .flatMap((campaign) =>
        campaign.participants.filter(
          (participant) => memberTracksContent(participant.creatorId, roles) && participant.totalReach,
        ),
      )
      .sort((a, b) => (b.totalReach ?? 0) - (a.totalReach ?? 0))
      .slice(0, 5)
      .map((participant) => ({ creator: participant.creatorHandle, reach: participant.totalReach ?? 0 })),
    monthly: source.monthly,
    activeSeries: metrics?.series ?? [],
    series: source.series,
  }
}
