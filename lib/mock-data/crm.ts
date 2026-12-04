import type { SocialNetwork } from "./campaigns"

export interface CRMList {
  id: string
  organizationId: string
  name: string
  description: string
  creatorIds: string[]
  createdAt: string
  color: string
}

export type RelationshipEventType =
  | "convite"
  | "candidatura"
  | "proposta"
  | "pagamento"
  | "mensagem"
  | "nota"
  | "post"
  | "reel"
  | "video"
  | "short"
  | "story"
  | "live"
  | "mencao"
  | "clique"
  | "cupom"

export interface RelationshipEvent {
  id: string
  creatorId: string
  organizationId: string
  type: RelationshipEventType
  description: string
  campaignId?: string
  campaignName?: string
  amount?: number
  date: string
  network?: SocialNetwork
  reach?: number
  engagement?: number
  clicks?: number
  orders?: number
  couponCode?: string
}

// CRM lists and relationship history have no backend yet.
export const CRM_LISTS: CRMList[] = []

export const RELATIONSHIP_HISTORY: RelationshipEvent[] = []
