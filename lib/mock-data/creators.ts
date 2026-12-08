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

interface SignedInUser {
  id: string
  name: string
  email: string
  avatar: string
}

// The signed-in user's creator, or an empty one built from their account so
// creator pages render instead of crashing on an empty CREATORS list.
export function creatorFor(user: SignedInUser | null | undefined): Creator {
  const match = user && CREATORS.find((creator) => creator.email === user.email)
  if (match) return match
  return {
    id: user?.id ?? "",
    name: user?.name ?? "",
    handle: "",
    avatar: user?.avatar ?? "",
    photo: "",
    bio: "",
    location: "",
    niche: [],
    networks: [],
    totalFollowers: 0,
    avgEngagement: 0,
    audienceAge: [],
    audienceGender: [],
    audienceLocation: [],
    score: 0,
    tier: "nano",
    tags: [],
    status: "available",
    approvalStatus: "approved",
    mediaValue: 0,
    email: user?.email ?? "",
    phone: "",
    joined: "",
    lastActivity: "",
    lastPost: "",
    fraudScore: 0,
    pastCampaigns: 0,
    memberType: "standard",
    level: "bronze",
    origin: "organic",
  }
}
