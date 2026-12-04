export type Network = "instagram" | "tiktok" | "youtube"
export type Niche =
  | "beleza"
  | "saude-bem-estar"
  | "moda"
  | "fitness"
  | "gastronomia"
  | "tecnologia"
  | "lifestyle"
  | "casa-decoracao"
  | "maternidade-familia"
  | "pets"
  | "games"
  | "financas-negocios"
  | "educacao"
  | "viagem"
  | "automotivo"
  | "cultura-entretenimento"
  // legados (mocks / dados antigos)
  | "humor"
  | "finanças"
  | "maternidade"
  | "sustentabilidade"
  | "decoração"
  | "esportes"

export interface CreatorNetwork {
  network: Network
  handle: string
  followers: number
  avgViews: number
  engagementRate: number
  verified: boolean
}

export interface Creator {
  id: string
  name: string
  handle: string
  avatar: string
  photo: string
  bio: string
  location: string
  niche: Niche[]
  networks: CreatorNetwork[]
  totalFollowers: number
  avgEngagement: number
  audienceAge: { range: string; pct: number }[]
  audienceGender: { label: string; pct: number }[]
  audienceLocation: { city: string; pct: number }[]
  score: number
  tier: "nano" | "micro" | "mid" | "macro" | "mega"
  tags: string[]
  status: "available" | "in_campaign" | "blocked"
  approvalStatus: "approved" | "pending" | "rejected"
  mediaValue: number
  email: string
  phone: string
  joined: string
  lastActivity: string
  lastPost: string
  fraudScore: number
  pastCampaigns: number
  totalSales?: number
  totalCommission?: number
  totalPosts?: number
  memberType: "standard" | "vip" | "ambassador"
  membershipRole?: "affiliate" | "creator"
  level: "bronze" | "silver" | "gold" | "platinum"
  origin: "organic" | "invite" | "brand_page"
  /** Assessoria que o influencer informou no cadastro. Ausente quando ele não preencheu. */
  agencyId?: string
}

// Creators come from the backend; there are no demo creators.
export const CREATORS: Creator[] = []
