// The Campaigns a Creator sees, as the gamification service answers them
// (showcase/dto and participation/controller; the contract is the service's
// OpenAPI at /v3/api-docs). Public ones of every Marca come from the me class;
// those of a Marca the Creator is linked to, Private included, from the
// creator class with that Marca (architecture#65, rule 9). Budget and internal
// goals never come back. Pure, so it runs under `node --test` without Next.
import type { CampaignMaterial } from "./campaign-materials"
import { ApiError, type HttpMethod } from "./client"
import { isFree, quantityRange, quantityText } from "../campaigns/format-quantity"
import type { MessageKey } from "../i18n"

export type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>
// A request sent inside that Marca (X-Marca-Id), or with none for the me class.
export type RequestIn = (marcaId: string | null) => Request

export type ParticipationStatus =
  | "PENDING" | "AWAITING_LINK" | "SELECTED" | "PARTICIPATING" | "REJECTED"
  | "WITHDRAWN" | "LEFT" | "REMOVED" | "LINK_ENDED" | "CLOSED"

export interface CampaignBrand {
  id: string
  name: string
  addressSlug?: string | null
  logoUrl?: string | null
}

// CONTACT: no values. SHOW: only the items the Marca chose to show.
export interface CampaignOffer {
  type: "CONTACT" | "SHOW" | string
  fixedFeePerPostCents?: number | null
  commissionPercent?: number | null
  commissionFixedCents?: number | null
}

// Informative only: the Platform does not check them (rule 16).
export interface CampaignRequirements {
  networks?: string[]
  niches?: string[]
  minFollowers?: number | null
  maxFollowers?: number | null
  minEngagement?: number | null
  location?: string | null
  language?: string | null
}

export interface OpportunityItem {
  id: string
  name: string
  coverUrl: string | null
  brand: CampaignBrand
  visibility: "PUBLIC" | "PRIVATE" | string
  startDate: string | null
  endDate: string | null
  applicationEnd: string | null
  networks: string[]
  offer: CampaignOffer | null
  // Came through a Marca the Creator is linked to: open it inside that Marca.
  linked: boolean
}

// What the Marca asks of who takes part (CreatorCampaignDetail.Briefing).
export interface CampaignBriefing {
  doList?: string[] | null
  dontList?: string[] | null
  productCategories?: string[] | null
  mandatoryHashtags?: string[] | null
  mandatoryMentions?: { handle?: string | null; network?: string | null }[] | null
  contentFormats?: string[] | null
  // A format without an item here is free.
  formatQuantities?: { format: string; quantity?: number | null; minQuantity?: number | null; maxQuantity?: number | null }[] | null
}

// ShowcaseDetail or CreatorCampaignDetail; the second also brings the
// briefing, only to who takes part (SELECTED or PARTICIPATING).
export interface CampaignDetail {
  id: string
  name: string
  coverUrl: string | null
  brand: CampaignBrand
  visibility: "PUBLIC" | "PRIVATE" | string
  description: string | null
  startDate: string | null
  endDate: string | null
  applicationStart: string | null
  applicationEnd: string | null
  requirements: CampaignRequirements | null
  offer: CampaignOffer | null
  participationStatus: ParticipationStatus | null
  // APPLY: apply to the Marca through the Campaign. JOIN: linked, join or ask.
  // null: nothing to ask now.
  nextStep: "APPLY" | "JOIN" | null
  briefing?: CampaignBriefing | null
  materials?: CampaignMaterial[] | null
}

const FORMAT_LABEL: Record<string, string> = {
  REELS: "Reels",
  STORIES: "Stories",
  FEED: "Feed",
  TIKTOK: "TikTok",
  YOUTUBE: "Vídeo no YouTube",
  SHORTS: "Shorts",
  LIVE: "Live",
}

const ME = "/v1/gamification/me/campaigns"
const CREATOR = "/v1/gamification/creator/campaigns"

type Page<T> = { items?: T[] | null }
type RawItem = Omit<OpportunityItem, "brand" | "visibility" | "linked"> & { brand?: CampaignBrand; visibility?: string }

// One page of up to 100 per source is enough for the MVP. A Marca that fails
// (link ended, opt-in lapsed, network) is named and the rest still shows.
export async function listOpportunities(requestIn: RequestIn, linked: { brandId: string; name: string }[]) {
  const sources = [
    requestIn(null)<Page<RawItem>>("GET", `${ME}?size=100`).then((page) =>
      // Opened from the showcase unless its Marca answers below.
      (page?.items ?? []).map((raw) => toItem(raw, raw.brand!, false)),
    ),
    ...linked.map((brand) =>
      requestIn(brand.brandId)<Page<RawItem>>("GET", `${CREATOR}?size=100`).then((page) =>
        (page?.items ?? []).map((raw) => toItem(raw, { id: brand.brandId, name: brand.name }, true)),
      ),
    ),
  ]
  const results = await Promise.allSettled(sources)
  const byId = new Map<string, OpportunityItem>()
  const failed: string[] = []
  let showcaseFailed = false
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      if (index === 0) showcaseFailed = true
      else failed.push(linked[index - 1].name)
      return
    }
    // The Marca's own answer wins: it knows the visibility and the Vínculo.
    for (const item of result.value) if (index > 0 || !byId.has(item.id)) byId.set(item.id, item)
  })
  return { items: [...byId.values()], failed, showcaseFailed }
}

function toItem(raw: RawItem, brand: CampaignBrand, linked: boolean): OpportunityItem {
  return { ...raw, brand: raw.brand ?? brand, visibility: raw.visibility ?? "PUBLIC", networks: raw.networks ?? [], linked }
}

export function opportunityHref(item: Pick<OpportunityItem, "id" | "brand" | "linked">) {
  const path = `/creator/campaigns/${encodeURIComponent(item.id)}`
  return item.linked ? `${path}?marca=${encodeURIComponent(item.brand.id)}` : path
}

// Inside the Marca when linked, else the showcase, where only Public ones open.
export async function loadCreatorCampaign(requestIn: RequestIn, id: string, marcaId: string | null) {
  const path = `${marcaId ? CREATOR : ME}/${encodeURIComponent(id)}`
  const detail = await requestIn(marcaId)<CampaignDetail>("GET", path)
  return { ...detail, visibility: detail.visibility ?? "PUBLIC" }
}

// The server sends the briefing only to who takes part: never decide it here
// from the status. One with every list empty has nothing to show.
export function campaignBriefing(campaign: Pick<CampaignDetail, "briefing">): CampaignBriefing | null {
  const b = campaign.briefing
  if (!b) return null
  const filled = [b.doList, b.dontList, b.productCategories, b.mandatoryHashtags, b.mandatoryMentions, b.contentFormats].some((list) => list?.length)
  return filled ? b : null
}

// "1 a 3 Reels", "Stories em quantidade livre": what the Creator posts.
export function briefingDeliverables(briefing: CampaignBriefing): string[] {
  const quantities = new Map((briefing.formatQuantities ?? []).map((item) => [item.format, item]))
  return (briefing.contentFormats ?? []).flatMap((format) => {
    const label = FORMAT_LABEL[format]
    if (!label) return []
    const item = quantities.get(format)
    const range = quantityRange({ quantity: item?.quantity ?? undefined, minQuantity: item?.minQuantity ?? undefined, maxQuantity: item?.maxQuantity ?? undefined })
    return [isFree(range) ? `${label} em quantidade livre` : `${quantityText(range)} ${label}`]
  })
}

// Why a Campaign did not open: the Marca is suspended (the gateway's 403),
// it is gone or not open to this Creator, or something to try again.
export function campaignLoadIssue(error: unknown): "suspended" | "gone" | "retry" {
  if (error instanceof ApiError && error.code === "brand_suspended") return "suspended"
  if (error instanceof ApiError && error.status === 404) return "gone"
  return "retry"
}

export interface OwnParticipation {
  id: string
  campaignId: string
  campaignName: string
  brandId: string
  // Null while the Marca is not projected in the gamification service.
  brandName: string | null
  status: ParticipationStatus
  updatedAt: string
}

const MINE = "/v1/gamification/me/participations"
const CURRENT: ParticipationStatus[] = ["PENDING", "AWAITING_LINK", "SELECTED", "PARTICIPATING"]

// Every request and participation of the Creator, in every Marca, last
// changed first; what ended goes to the history. The status is the server's.
export async function listMyParticipations(request: Request) {
  const body = await request<{ items?: OwnParticipation[] | null } | null>("GET", MINE)
  const items = body?.items ?? []
  return {
    current: items.filter((p) => CURRENT.includes(p.status)),
    history: items.filter((p) => !CURRENT.includes(p.status)),
  }
}

// Withdraw a request or leave the Campaign, then read the list again.
export async function leaveParticipation(request: Request, id: string) {
  await request<{ status: ParticipationStatus }>("POST", `${MINE}/${encodeURIComponent(id)}/leave`)
  return listMyParticipations(request)
}

// A request is withdrawn, a participation is left; both ask first.
export function leaveAction(status: ParticipationStatus): { label: MessageKey; confirm: MessageKey } | null {
  if (status === "PENDING" || status === "AWAITING_LINK") {
    return { label: "creatorCampaigns.withdraw", confirm: "creatorCampaigns.withdrawConfirm" }
  }
  if (status === "SELECTED" || status === "PARTICIPATING") {
    return { label: "creatorCampaigns.leave", confirm: "creatorCampaigns.leaveConfirm" }
  }
  return null
}

const STATUS_KEY: Record<ParticipationStatus, MessageKey> = {
  PENDING: "creatorCampaigns.status.pending",
  AWAITING_LINK: "creatorCampaigns.status.awaitingLink",
  SELECTED: "creatorCampaigns.status.selected",
  PARTICIPATING: "creatorCampaigns.status.participating",
  REJECTED: "creatorCampaigns.status.rejected",
  WITHDRAWN: "creatorCampaigns.status.withdrawn",
  LEFT: "creatorCampaigns.status.left",
  REMOVED: "creatorCampaigns.status.removed",
  LINK_ENDED: "creatorCampaigns.status.linkEnded",
  CLOSED: "creatorCampaigns.status.closed",
}

export function participationStatusKey(status: ParticipationStatus): MessageKey {
  return STATUS_KEY[status]
}

// Inside the Marca when linked to it, else the showcase.
export function participationHref(item: Pick<OwnParticipation, "campaignId" | "brandId">, linkedBrandIds: ReadonlySet<string>) {
  return opportunityHref({ id: item.campaignId, brand: { id: item.brandId, name: "" }, linked: linkedBrandIds.has(item.brandId) })
}

export type Participation =
  | { kind: "apply"; href: string }
  | { kind: "joined"; status: ParticipationStatus }
  | { kind: "pending" }
  | { kind: "refused"; message: MessageKey }
  | { kind: "failed"; error: unknown }

const REFUSED: Record<string, MessageKey> = {
  campaign_full: "creatorCampaigns.error.full",
  application_cap_reached: "creatorCampaigns.error.capReached",
  opt_in_lapsed: "creatorCampaigns.error.optInLapsed",
  application_closed: "creatorCampaigns.error.closed",
  participation_refused: "creatorCampaigns.error.refused",
  link_required: "creatorCampaigns.error.linkRequired",
}

// With no Vínculo the Creator answers the Marca's default form, from
// Opportunities; linked, the Public one joins and the Private one waits.
export async function participate(requestIn: RequestIn, campaign: Pick<CampaignDetail, "id" | "brand" | "nextStep">): Promise<Participation> {
  if (campaign.nextStep === "APPLY") {
    return { kind: "apply", href: `/lp/campaign/${encodeURIComponent(campaign.id)}?origin=opportunities` }
  }
  try {
    const view = await requestIn(campaign.brand.id)<{ status: ParticipationStatus }>(
      "POST",
      `${CREATOR}/${encodeURIComponent(campaign.id)}/participation`,
    )
    return view.status === "PENDING" ? { kind: "pending" } : { kind: "joined", status: view.status }
  } catch (error) {
    const message = error instanceof ApiError ? REFUSED[error.code] : undefined
    return message ? { kind: "refused", message } : { kind: "failed", error }
  }
}
