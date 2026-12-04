export type Network = "instagram" | "tiktok" | "youtube"
export type Period = "30d" | "90d" | "12m"
export type ContentScope = "all" | "organic" | "sponsored"
export type Signal = "mention" | "hashtag" | "keyword" | "sponsored" | "official"
export type ChartMetric = "emv" | "engagement" | "impressions" | "reach" | "sponsoredEmv"
export type Sector = "beauty" | "retail" | "food"

export const NETWORKS: Network[] = ["instagram", "tiktok", "youtube"]
export const SIGNALS: Signal[] = ["mention", "hashtag", "keyword", "sponsored", "official"]
export const UPDATED_AT = "2026-10-28"
export const AS_OF = "2026-10-29"

export const PERIOD_FACTOR: Record<Period, number> = {
  "30d": 30 / 365,
  "90d": 90 / 365,
  "12m": 1,
}

export const PERIOD_DAYS: Record<Period, number> = {
  "30d": 30,
  "90d": 90,
  "12m": 365,
}

export interface TrackingConfig {
  competitorIds: string[]
  period: Period
  networks: Network[]
  scope: ContentScope
  signals: Signal[]
}

export interface TrackedBrand {
  id: string
  name: string
  initials: string
  color: string
  ink: "light" | "dark"
  icon?: string
  chartColor: string
  handles: Record<Network, string>
  hashtags: string[]
  keywords: string[]
  creators: number
  posts: number
  emv: number
  engagement: number
  impressions: number
  reach: number
  sponsoredShare: number
  mom: number
  yoy: number
  networks: Record<Network, number>
  trend: number[]
}

export interface BrandSnapshot {
  brand: TrackedBrand
  creators: number
  posts: number
  emv: number
  engagement: number
  impressions: number
  reach: number
  sponsoredEmv: number
  potency: number
  frequency: number
  mom: number
  yoy: number
}

export type PostFormat = "reels" | "post_feed" | "tiktok" | "video_youtube"

export interface TrackedPost {
  id: string
  brandId: string
  creatorName: string
  creatorHandle: string
  network: Network
  signal: Signal
  sponsored: boolean
  format: PostFormat
  image: string
  caption: string
  publishedAt: string
  emv: number
  engagement: number
  reach: number
  likes: number
  comments: number
  shares: number
}

export interface BrandCatalog {
  sector: Sector
  own: TrackedBrand
  competitors: TrackedBrand[]
  defaults: TrackingConfig
}

const MONTHS = ["Mai", "Jun", "Jul", "Ago", "Set", "Out"]
const WEEKS = ["05 out", "12 out", "19 out", "26 out"]

// Benchmark has no backend yet: no tracked brand, competitor or post. The
// Marca's own entry is an empty placeholder so the screens keep their layout.
const NO_NETWORKS: Record<Network, number> = { instagram: 0, tiktok: 0, youtube: 0 }

const EMPTY_OWN: TrackedBrand = {
  id: "own",
  name: "",
  initials: "",
  color: "#18181b",
  ink: "light",
  chartColor: "#18181b",
  handles: { instagram: "", tiktok: "", youtube: "" },
  hashtags: [],
  keywords: [],
  creators: 0,
  posts: 0,
  emv: 0,
  engagement: 0,
  impressions: 0,
  reach: 0,
  sponsoredShare: 0,
  mom: 0,
  yoy: 0,
  networks: NO_NETWORKS,
  trend: [],
}

export function catalogFor(organizationId: string): BrandCatalog {
  void organizationId
  return {
    sector: "beauty",
    own: EMPTY_OWN,
    competitors: [],
    defaults: {
      competitorIds: [],
      period: "90d",
      networks: [...NETWORKS],
      scope: "all",
      signals: [...SIGNALS],
    },
  }
}

export function defaultConfig(organizationId: string): TrackingConfig {
  const config = catalogFor(organizationId).defaults
  return {
    ...config,
    competitorIds: [...config.competitorIds],
    networks: [...config.networks],
    signals: [...config.signals],
  }
}

function isNetwork(value: string): value is Network {
  return NETWORKS.includes(value as Network)
}

function isSignal(value: string): value is Signal {
  return SIGNALS.includes(value as Signal)
}

export function resolveConfig(organizationId: string, saved?: TrackingConfig): TrackingConfig {
  const catalog = catalogFor(organizationId)
  const base = defaultConfig(organizationId)
  if (!saved) return base
  const allowed = new Set(catalog.competitors.map((item) => item.id))
  const competitorIds = saved.competitorIds.filter((id) => allowed.has(id))
  const networks = saved.networks.filter(isNetwork)
  const signals = saved.signals.filter(isSignal)
  const period: Period = saved.period === "30d" || saved.period === "12m" ? saved.period : "90d"
  const scope: ContentScope =
    saved.scope === "organic" || saved.scope === "sponsored" ? saved.scope : "all"
  return {
    competitorIds,
    period,
    networks: networks.length > 0 ? networks : base.networks,
    scope,
    signals: signals.length > 0 ? signals : base.signals,
  }
}

export function sameConfig(a: TrackingConfig, b: TrackingConfig) {
  return (
    a.period === b.period &&
    a.scope === b.scope &&
    a.competitorIds.join() === b.competitorIds.join() &&
    a.networks.join() === b.networks.join() &&
    a.signals.join() === b.signals.join()
  )
}

export function brandById(organizationId: string, brandId: string) {
  const catalog = catalogFor(organizationId)
  if (catalog.own.id === brandId) return catalog.own
  return catalog.competitors.find((item) => item.id === brandId)
}

export function monitoredBrands(organizationId: string, config: TrackingConfig): TrackedBrand[] {
  const catalog = catalogFor(organizationId)
  const picked = new Set(config.competitorIds)
  const competitors = catalog.competitors.filter((item) => picked.has(item.id))
  // The empty placeholder is not a measured brand: no row for it.
  return catalog.own === EMPTY_OWN ? competitors : [catalog.own, ...competitors]
}

function weight(brand: TrackedBrand, networks: Network[]) {
  return networks.reduce((sum, network) => sum + brand.networks[network], 0)
}

function scopeFactor(brand: TrackedBrand, scope: ContentScope) {
  if (scope === "sponsored") return brand.sponsoredShare
  if (scope === "organic") return 1 - brand.sponsoredShare
  return 1
}

export function projectBrand(
  brand: TrackedBrand,
  config: Pick<TrackingConfig, "period" | "networks" | "scope">,
): BrandSnapshot {
  const volume = PERIOD_FACTOR[config.period] * weight(brand, config.networks) * scopeFactor(brand, config.scope)
  const posts = volume <= 0 ? 0 : Math.max(1, Math.round(brand.posts * volume))
  const creators = volume <= 0 ? 0 : Math.max(1, Math.round(brand.creators * volume ** 0.85))
  const emv = brand.emv * volume
  const engagement = brand.engagement * volume
  const impressions = brand.impressions * volume
  const reach = brand.reach * volume
  const sponsoredBase = brand.emv * brand.sponsoredShare * PERIOD_FACTOR[config.period] * weight(brand, config.networks)
  const sponsoredEmv = config.scope === "organic" ? 0 : config.scope === "sponsored" ? emv : sponsoredBase
  return {
    brand,
    creators,
    posts,
    emv,
    engagement,
    impressions,
    reach,
    sponsoredEmv,
    potency: posts > 0 ? emv / posts : 0,
    frequency: creators > 0 ? posts / creators : 0,
    mom: brand.mom,
    yoy: brand.yoy,
  }
}

export function metricValue(snapshot: BrandSnapshot, metric: ChartMetric) {
  return snapshot[metric]
}

export function seriesLabels(period: Period) {
  if (period === "30d") return WEEKS
  if (period === "90d") return MONTHS.slice(-3)
  return MONTHS
}

export function seriesWeights(brand: TrackedBrand, period: Period) {
  if (period === "30d") {
    const last = brand.trend[brand.trend.length - 1] ?? 1
    return [last * 0.92, last * 0.98, last * 1.04, last * 1.1]
  }
  if (period === "90d") return brand.trend.slice(-3)
  return brand.trend
}

export function distribute(total: number, weights: number[], labels: string[]) {
  const sum = weights.reduce((acc, value) => acc + value, 0) || 1
  return labels.map((label, index) => ({ label, value: total * ((weights[index] ?? 0) / sum) }))
}

const POSTS: TrackedPost[] = []

export function postsFor(brandIds: string[], config: TrackingConfig): TrackedPost[] {
  const allowed = new Set(brandIds)
  const networks = new Set(config.networks)
  const signals = new Set(config.signals)
  const cutoff = new Date(`${AS_OF}T12:00:00Z`)
  cutoff.setUTCDate(cutoff.getUTCDate() - PERIOD_DAYS[config.period])
  const cutoffIso = cutoff.toISOString().slice(0, 10)
  return POSTS.filter((post) => {
    if (!allowed.has(post.brandId) || !networks.has(post.network) || !signals.has(post.signal)) return false
    if (post.publishedAt < cutoffIso) return false
    if (config.scope === "sponsored" && !post.sponsored) return false
    if (config.scope === "organic" && post.sponsored) return false
    return true
  }).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
}
