// No metric has a backend yet: every list here is empty until one does.

export interface MetricPoint {
  date: string
  reach: number
  engagement: number
  clicks: number
  revenue: number
}

export interface CampaignMetric {
  campaignId: string
  series: MetricPoint[]
}

export const CAMPAIGN_METRICS: CampaignMetric[] = []

export interface NetworkShare {
  network: string
  creators: number
  reach: number
  engagement: number
}

export const NETWORK_DISTRIBUTION: NetworkShare[] = []

export interface MonthlyOverview {
  month: string
  campaigns: number
  reach: number
  spend: number
  revenue: number
}

export const MONTHLY_OVERVIEW: MonthlyOverview[] = []

export type PostAiStatus = "aprovado" | "alerta" | "reprovado"

export interface MonitorPost {
  id: string
  campaignId: string
  campaignName: string
  creatorId: string
  creatorName: string
  creatorHandle: string
  avatar: string
  image?: string
  network: "instagram" | "tiktok" | "youtube"
  type: "reels" | "post_feed" | "tiktok" | "video_youtube" | "stories"
  publishedAt: string
  reach: number
  likes: number
  comments: number
  shares: number
  saves: number
  views?: number
  engagement: number
  url: string
  caption: string
  aiStatus: PostAiStatus
  aiScore: number
  aiVerdict: string
  aiIssues?: string[]
  humanRating?: number
}

export const MONITOR_POSTS: MonitorPost[] = []
