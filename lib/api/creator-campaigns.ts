// The Campaigns a Creator sees, as the gamification service answers them
// (showcase/dto and participation/controller; the contract is the service's
// OpenAPI at /v3/api-docs). Public ones of every Marca come from the me class;
// those of a Marca the Creator is linked to, Private included, from the
// creator class with that Marca (architecture#65, rule 9). Budget and internal
// goals never come back. Pure, so it runs under `node --test` without Next.
import type { HttpMethod } from "./client"

export type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>
// A request sent inside that Marca (X-Marca-Id), or with none for the me class.
export type RequestIn = (marcaId: string | null) => Request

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
