// The Marca's Campaigns as the gamification service answers them
// (gamification campaign/dto/CampaignContent.java and CampaignView.java; the
// contract is the service's OpenAPI at /v3/api-docs). Pure, so it runs under
// `node --test` without Next. Money is in cents; dates are civil days.
import type { HttpMethod } from "./client"

export type ApiStrategy = "REACH" | "ENGAGEMENT" | "SALES"
export type ApiTactic = "SPONSORED_POST" | "LIVE" | "LINK" | "COUPON"
export type ApiSocialNetwork = "INSTAGRAM" | "TIKTOK" | "YOUTUBE"
export type ApiContentFormat = "REELS" | "STORIES" | "FEED" | "TIKTOK" | "YOUTUBE" | "SHORTS" | "LIVE"
export type ApiSeedingMode = "OPEN" | "CLOSED"
export type ApiCreatorRequirement = "NICHES" | "FOLLOWERS" | "ENGAGEMENT" | "LOCATION" | "AUDIENCE" | "LANGUAGE" | "NETWORKS"
export type ApiVisibility = "PUBLIC" | "PRIVATE" | "SECRET"
export type ApiCommercialTerm = "FIXED_FEE" | "BARTER" | "COMMISSION"
export type ApiCommissionMode = "PERCENT" | "FIXED" | "CONTRACT"
export type ApiBannerOffer = "CONTACT" | "SHOW"
export type ApiBannerItem = "FIXED_FEE" | "COMMISSION_PERCENT" | "COMMISSION_FIXED"
export type ApiPrizeKind = "CASH" | "PHYSICAL" | "DIGITAL"
export type ApiScoringMode = "PER_UNIT" | "PER_BLOCK"
export type ApiCampaignStatus = "DRAFT" | "OPEN" | "RUNNING" | "FINISHED" | "CANCELLED" | "ARCHIVED"

export interface ApiStoreProduct {
  connectionId: string
  externalProductId: string
  name: string
  imageUrl?: string | null
  priceLabel?: string | null
}

// Regra de pontuação of a Tipo de fato in the Campaign (CampaignScoringRule.java).
// every only with PER_BLOCK.
export interface ApiScoringRule {
  factTypeKey: string
  mode: ApiScoringMode
  points: number
  every?: number | null
}

// Prêmio of a Pódio position (PodiumPrize.java): money in cents with CASH,
// a description with PHYSICAL and DIGITAL.
export interface ApiPodiumPrize {
  kind: ApiPrizeKind
  amountCents?: number | null
  description?: string | null
}

export interface ApiPodiumPosition {
  position: number
  prizes: ApiPodiumPrize[]
}

export interface ApiSeedingProduct {
  name: string
  variants?: string[]
  imageUrl?: string | null
  unitCostCents?: number | null
  stockForSeeding?: number | null
}

// What the API receives. Every field is optional in a draft; the server
// answers 422 for what it requires. A field it does not know is ignored.
export interface CampaignBody {
  version?: number
  name?: string
  brandWebsite?: string
  strategy?: ApiStrategy
  tactics?: ApiTactic[]
  niches?: string[]
  audienceCountry?: string
  audienceAges?: string[]
  audienceNotes?: string
  targetNetworks?: ApiSocialNetwork[]
  targetNiches?: string[]
  minFollowers?: number
  maxFollowers?: number
  minEngagement?: number
  creatorLocation?: string
  creatorLanguage?: string
  audienceTiers?: string[]
  requiredCreatorFields?: ApiCreatorRequirement[]
  startDate?: string
  endDate?: string
  endDateNotApplicable?: boolean
  applicationStart?: string
  applicationEnd?: string
  applicationEndNotApplicable?: boolean
  visibility?: ApiVisibility
  recommendToMatching?: boolean
  applicationCap?: number
  commercialTerms?: ApiCommercialTerm[]
  fixedFeePerPostCents?: number
  commissionModes?: ApiCommissionMode[]
  commissionPercent?: number
  commissionFixedCents?: number
  budgetCents?: number
  budgetNotApplicable?: boolean
  maxCreators?: number
  bannerOffer?: ApiBannerOffer
  bannerShowItems?: ApiBannerItem[]
  aiAccompaniment?: boolean
  description?: string
  doList?: string[]
  dontList?: string[]
  productCategories?: string[]
  contentFormats?: ApiContentFormat[]
  mandatoryHashtags?: string[]
  // A format of contentFormats without an item here is free.
  formatQuantities?: { format: ApiContentFormat; quantity?: number | null; minQuantity?: number | null; maxQuantity?: number | null }[]
  successTargets?: { metric: string; target: number }[]
  mandatoryMentions?: { network: ApiSocialNetwork; handle: string }[]
  seedingMode?: ApiSeedingMode
  daysToPost?: number
  storeProducts?: ApiStoreProduct[]
  seedingProducts?: ApiSeedingProduct[]
  // Creators the Brand picked, for the Brand's eyes only.
  invitedCreatorIds?: string[]
  // The whole list: what is left out is removed, and none = all inherited.
  scoringRules?: ApiScoringRule[]
  // The whole list, like scoringRules: absent = none, so a PUT without it
  // erases the Pódio.
  podium?: ApiPodiumPosition[]
}

// What the API answers: the content flat, next to id and status. Absent
// lists come back empty, absent flags false and absent values null; enum
// values are strings so a value added on the server does not break the read.
export type CampaignView = {
  [K in keyof CampaignBody]?: CampaignBody[K] extends (infer U)[] | undefined
    ? (U extends string ? string : U)[]
    : CampaignBody[K] extends string | undefined
      ? string | null
      : CampaignBody[K] | null
} & {
  id: string
  status: ApiCampaignStatus | string
  updatedAt: string
  version: number
  coverUrl?: string | null
}

export const MARCA_CAMPAIGNS = "/v1/gamification/marca/campaigns"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export function campaignPath(id: string) {
  return `${MARCA_CAMPAIGNS}/${encodeURIComponent(id)}`
}

export function createCampaign(request: Request, body: CampaignBody) {
  return request<CampaignView>("POST", MARCA_CAMPAIGNS, body)
}

// The version is the one the Member opened; a stale one answers 409
// campaign_version_conflict.
export function updateCampaign(request: Request, id: string, version: number, body: CampaignBody) {
  return request<CampaignView>("PUT", campaignPath(id), { ...body, version })
}

// Publishing needs the terms accepted; the status then follows the dates.
export function publishCampaign(request: Request, id: string, version: number) {
  return request<CampaignView>("POST", `${campaignPath(id)}/publish`, { version, termsAccepted: true })
}

// Cancel from OPEN or RUNNING; archive from DRAFT, FINISHED or CANCELLED.
// Anything else answers 409 campaign_invalid_transition.
export function changeCampaignState(request: Request, id: string, version: number, action: "cancel" | "archive") {
  return request<CampaignView>("POST", `${campaignPath(id)}/${action}`, { version })
}

// The cover and the version the next save must send (CoverView.java).
export interface CoverView {
  coverUrl: string
  version: number
}

// The body is the image itself (JPEG, PNG or WebP, up to 5 MB). The version
// changes with the cover: a stale one answers 409 campaign_version_conflict.
export function uploadCover(request: Request, id: string, version: number, image: Blob) {
  return request<CoverView>("PUT", `${campaignPath(id)}/cover?version=${version}`, image)
}

export function getCampaign(request: Request, id: string) {
  return request<CampaignView>("GET", campaignPath(id))
}

// One row of the list (CampaignListItem.java). coverUrl is null without a
// cover, endDate null for a Campaign with no end.
export interface CampaignListItem {
  id: string
  // null in a draft saved before the name.
  name: string | null
  coverUrl: string | null
  status: ApiCampaignStatus | string
  startDate: string | null
  endDate: string | null
}

// Latest start first, those without a start before. No total: hasNext says
// whether another page exists.
export interface CampaignListPage {
  items: CampaignListItem[]
  page: number
  size: number
  hasNext: boolean
}

export interface CampaignListQuery {
  // Part of the name, ignoring case and accents.
  q?: string
  // Without it the list brings every status, cancelled and archived included.
  status?: ApiCampaignStatus
  page?: number
  // 1 to 100.
  size?: number
}

export function campaignListPath(query: CampaignListQuery) {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(name, String(value))
  }
  const search = params.toString()
  return search ? `${MARCA_CAMPAIGNS}?${search}` : MARCA_CAMPAIGNS
}

export async function listCampaigns(request: Request, query: CampaignListQuery): Promise<CampaignListPage> {
  const page = await request<CampaignListPage>("GET", campaignListPath(query))
  return { items: page?.items ?? [], page: page?.page ?? 0, size: page?.size ?? 0, hasNext: Boolean(page?.hasNext) }
}
