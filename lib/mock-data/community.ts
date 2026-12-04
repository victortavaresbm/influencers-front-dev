import type { Campaign, CampaignStatus, Participant } from "@/lib/mock-data/campaigns"
import { CREATORS } from "./creators"
import type { MockUser } from "@/lib/mock-data/users"

export interface CommunityAuthor {
  id: string
  name: string
  avatar: string
  photo?: string
  handle: string
}

export interface CommunityMember extends CommunityAuthor {
  level: string
}

export interface CommunityCategory {
  id: string
  name: string
  emoji: string
}

export type CommunityMedia =
  | { type: "image"; url: string; alt: string }
  | { type: "gif"; url: string; alt: string }
  | { type: "youtube"; youtubeId: string; alt: string }

export interface CommunityComment {
  id: string
  postId: string
  parentId?: string
  author: CommunityAuthor
  body: string
  createdAt: string
  likeCount: number
  likedByMe: boolean
  media?: CommunityMedia
}

export interface CommunityPost {
  id: string
  title: string
  body: string
  categoryId: string
  author: CommunityAuthor
  createdAt: string
  likeCount: number
  likedByMe: boolean
  isPinned: boolean
  campaignId?: string
  media?: CommunityMedia
}

const CHANNEL_STATUSES = new Set<CampaignStatus>(["aberta", "em_execucao", "concluida"])
const IN_CAMPAIGN = new Set<Participant["status"]>(["convidado", "selecionado", "entregue"])

export function campaignAudience(campaign: Campaign) {
  return campaign.participants.filter((participant) => IN_CAMPAIGN.has(participant.status))
}

export function visibleCampaignChannels(campaigns: Campaign[], user: MockUser | null) {
  if (!user) return []
  const creator = user.role === "creator"
    ? CREATORS.find((item) => item.email.toLowerCase() === user.email.toLowerCase())
    : undefined

  return campaigns
    .filter((campaign) => {
      if (!CHANNEL_STATUSES.has(campaign.status)) return false
      if (user.role === "brand") return campaign.organizationId === user.organizationId
      return creator ? campaignAudience(campaign).some((participant) => participant.creatorId === creator.id) : false
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
}

export interface PartnerCommunity {
  id: string
  name: string
  logo?: string
}

export function partnerCommunities(campaigns: Campaign[], user: MockUser | null): PartnerCommunity[] {
  const seen = new Map<string, PartnerCommunity>()
  for (const campaign of visibleCampaignChannels(campaigns, user)) {
    if (seen.has(campaign.organizationId)) continue
    seen.set(campaign.organizationId, {
      id: campaign.organizationId,
      name: campaign.organizationName,
    })
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
}

export const COMMUNITY_CATEGORIES: CommunityCategory[] = [
  { id: "avisos", name: "Avisos", emoji: "📌" },
  { id: "duvidas", name: "Dúvidas", emoji: "💬" },
  { id: "bastidores", name: "Bastidores", emoji: "🎬" },
  { id: "resultados", name: "Resultados", emoji: "📈" },
  { id: "tutoriais", name: "Tutoriais", emoji: "🎓" },
]

// Community members, posts and comments have no backend yet.
export const COMMUNITY_MEMBERS: CommunityMember[] = []

export const COMMUNITY_POSTS: CommunityPost[] = []

export const COMMUNITY_COMMENTS: CommunityComment[] = []
