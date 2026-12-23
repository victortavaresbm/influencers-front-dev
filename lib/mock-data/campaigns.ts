export type CampaignStatus =
  | "rascunho"
  | "aberta"
  | "em_execucao"
  | "concluida"
  | "cancelada"
  | "arquivada"

export type CampaignVisibility = "publica" | "privada" | "secreta"

export type CampaignType =
  | "awareness"
  | "conversao"
  | "engajamento"
  | "ugc"
  | "seeding"
  | "embaixador"
  | "live"
  | "afiliado"

export type ContentFormat = "reels" | "stories" | "feed" | "tiktok" | "youtube" | "shorts" | "live"

export type SocialNetwork = "instagram" | "tiktok" | "youtube"

export type CampaignStrategy = "alcance" | "engajamento" | "vendas"

export type CampaignTactic = "publipost" | "live" | "link" | "cupom"

export type CommercialTerm = "fixo" | "permuta" | "comissao"

export type CommissionMode = "percent" | "fixed" | "contract"

export type CreatorRequirementKey =
  | "niches"
  | "followers"
  | "engagement"
  | "location"
  | "audience"
  | "language"
  | "networks"

export interface FormatQuantity {
  format: ContentFormat
  /** The older form: exactly this many. */
  quantity?: number
  minQuantity?: number
  maxQuantity?: number
}

export interface CampaignCommission {
  mode: CommissionMode
  value?: number
  notes?: string
}

export interface CampaignMention {
  network: SocialNetwork
  handle: string
}

export const SOCIAL_NETWORK_LABEL: Record<SocialNetwork, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
}

export function isSocialNetwork(value: string): value is SocialNetwork {
  return value === "instagram" || value === "tiktok" || value === "youtube"
}

export function normalizeMentions(value: unknown): CampaignMention[] {
  if (!Array.isArray(value)) return []
  const mentions: CampaignMention[] = []
  for (const item of value) {
    if (typeof item === "string") {
      const handle = item.startsWith("@") ? item : `@${item}`
      if (handle.length > 1) mentions.push({ network: "instagram", handle })
      continue
    }
    if (!item || typeof item !== "object" || !("network" in item) || !("handle" in item)) continue
    const network = String((item as { network: unknown }).network)
    const handleRaw = (item as { handle: unknown }).handle
    if (!isSocialNetwork(network) || typeof handleRaw !== "string") continue
    const handle = handleRaw.startsWith("@") ? handleRaw : `@${handleRaw}`
    if (handle.length > 1) mentions.push({ network, handle })
  }
  return mentions
}

export interface Deliverable {
  type: "post_feed" | "stories" | "reels" | "video_youtube" | "tiktok"
  quantity: number
}

export interface Participant {
  creatorId: string
  creatorName: string
  creatorHandle: string
  avatar: string
  tier: "nano" | "micro" | "mid" | "macro" | "mega"
  status: "convidado" | "candidato" | "selecionado" | "recusado" | "entregue"
  fee: number
  deliverables: Deliverable[]
  couponCode?: string
  trackingLink?: string
  revenue?: number
  clicks?: number
  orders?: number
  postsDelivered?: number
  postsApproved?: number
  totalReach?: number
  totalEngagement?: number
  roi?: number
  level?: "bronze" | "silver" | "gold" | "platinum"
  memberType?: "standard" | "vip" | "ambassador"
  lastPost?: string
}

export interface Campaign {
  id: string
  organizationId: string
  organizationName: string
  name: string
  description: string
  objective: string
  type: CampaignType
  status: CampaignStatus
  startDate: string
  endDate: string
  budget: number
  budgetSpent: number
  targetNiches: string[]
  targetNetworks: string[]
  minFollowers: number
  maxFollowers: number
  minEngagement: number
  mandatoryHashtags: string[]
  mandatoryMentions: CampaignMention[]
  contentFormats?: ContentFormat[]
  doList?: string[]
  dontList?: string[]
  participants: Participant[]
  formId?: string
  createdAt: string
  updatedAt: string
  coverImage?: string
  totalReach?: number
  totalEngagement?: number
  totalClicks?: number
  totalRevenue?: number
  roi?: number
  visibility: CampaignVisibility
  successTargets?: { metric: string; target: number }[]
  brandWebsite?: string
  niche?: string
  applicationStart?: string
  applicationEnd?: string
  recommendToMatching?: boolean
  applicationCap?: number
  communityLink?: string
  strategy?: CampaignStrategy
  tactics?: CampaignTactic[]
  productCategories?: string[]
  formatQuantities?: FormatQuantity[]
  creatorLocation?: string
  creatorLanguage?: string
  audienceNotes?: string
  audienceCountry?: string
  audienceAges?: string[]
  requiredCreatorFields?: CreatorRequirementKey[]
  commercialTerms?: CommercialTerm[]
  fixedFeePerPost?: number
  commission?: CampaignCommission
  maxInfluencers?: number
  perInfluencerFee?: number | "contact"
  /** Banner do marketplace: contato ou oferta visível. */
  bannerOffer?: "contact" | "show"
  /**
   * Itens da oferta no banner.
   * `commissionPercent` e `commissionFixed` são mutuamente exclusivos;
   * `fixedFee` pode coexistir com uma das comissões.
   */
  bannerShowItems?: Array<"fixedFee" | "commissionPercent" | "commissionFixed">
  termsAccepted?: boolean
}

// Campaigns come from the API; there are no demo campaigns.
export const CAMPAIGNS: Campaign[] = []
