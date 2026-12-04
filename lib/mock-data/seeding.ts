export type SeedingStatus = "rascunho" | "ativa" | "encerrada" | "pausada"
export type SeedingMode = "fechado" | "aberto"
export type CreatorSeedingStatus =
  | "convidado"
  | "endereco_coletado"
  | "enviado"
  | "entregue"
  | "postou"
  | "nao_postou"

export interface SeedingProduct {
  id: string
  name: string
  variants: string[]
  imageUrl?: string
  unitCost: number
  stockForSeeding: number
  stockUsed: number
}

export interface SeedingAddress {
  street: string
  number: string
  complement?: string
  neighborhood: string
  city: string
  state: string
  zipCode: string
}

export interface SeedingCreatorEntry {
  id: string
  creatorId: string
  creatorName: string
  creatorHandle: string
  creatorAvatar: string
  creatorPhoto?: string
  status: CreatorSeedingStatus
  selectedProductId?: string
  selectedVariant?: string
  address?: SeedingAddress
  trackingCode?: string
  shippedAt?: string
  deliveredAt?: string
  postUrl?: string
  postViews?: number
  postLikes?: number
  postComments?: number
  couponCode?: string
  couponSales?: number
  invitedAt: string
}

export interface SeedingCampaign {
  id: string
  campaignId?: string
  organizationId: string
  name: string
  status: SeedingStatus
  mode: SeedingMode
  objective: string
  expectedHashtag?: string
  expectedMention?: string
  expectedFormats: string[]
  daysToPost: number
  products: SeedingProduct[]
  creators: SeedingCreatorEntry[]
  createdAt: string
  startDate?: string
  endDate?: string
  totalBudget?: number
}

// Seeding has no backend yet.
export const SEEDING_CAMPAIGNS: SeedingCampaign[] = []
