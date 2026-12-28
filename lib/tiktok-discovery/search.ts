// The TikTok tab of the Creators Search (TikTok One Creator Marketplace, via
// social-listening): filters, response types, view helpers and problem
// messages. Pure, so it runs under `node --test`. Types mirror
// social-listening's api/openapi.yaml.
import { ApiError } from "../api/client"
import { DEMO_INVITE, FREE_QUOTA_EXHAUSTED, SL, type Charged } from "../meta-discovery/api"

export const TIKTOK_LABELS_PATH = `${SL}/tiktok/labels`

// Price catalog actions (GET /v1/finance/marca/coin-prices).
export const TIKTOK_SEARCH_ACTION = "tiktok_creator_search_page"
export const TIKTOK_PROFILE_ACTION = "tiktok_creator_profile_open"

export interface TikTokFilters {
  text?: string
  countries?: string[]
  minFollowers?: number
  maxFollowers?: number
  minAvgViews?: number
  maxAvgViews?: number
  minMedianViews?: number
  minEngagement?: number
  maxEngagement?: number
  audienceCountries?: string[]
  languages?: string[]
  contentLabelIds?: string[]
  industryLabelIds?: string[]
  followerGenderRatio?: string
  followerAge?: string
  highlyResponsive?: boolean
  highlyActive?: boolean
  highSalesPotential?: boolean
  highQualityContent?: boolean
  sortField?: string
  sortOrder?: string
}

export interface TikTokCreator {
  id: string
  username: string
  displayName?: string
  pictureUrl: string
  followers: number
  following?: number
  likes?: number
  videoCount?: number
  network: "tiktok"
}

export interface TikTokSearchResponse extends Charged {
  creators: TikTokCreator[]
  nextCursor?: string
  fetchedAt: string
  totalPages?: number
  total?: number
}

export interface TikTokLabel {
  id: string
  name: string
}

export interface TikTokLabels {
  contentLabels: TikTokLabel[]
  industryLabels: TikTokLabel[]
}

export interface AudienceShare {
  key: string
  share: number
}

export interface TikTokAudience {
  ages: AudienceShare[]
  countries: AudienceShare[]
  genders: AudienceShare[]
  devices: AudienceShare[]
  personas?: AudienceShare[]
  followers?: AudienceShare[]
  usages?: AudienceShare[]
}

export interface TikTokVideo {
  id: string
  caption: string
  thumbnailUrl?: string
  embedUrl?: string
  views: number
  likes: number
  comments: number
  shares: number
  favorites: number
  createdAt?: string
  hashtags: string[]
  collaborationStatus?: string
}

export interface TikTokProfile {
  network: "tiktok"
  source: "public"
  id: string
  handle: string
  displayName: string
  pictureUrl?: string
  bio?: string
  country?: string
  followers: number
  following: number
  likes: number
  videoCount: number
  medianViews: number
  engagementRate: number
  creatorPrice?: number
  currency?: string
  contentLabels: TikTokLabel[]
  industryLabels: TikTokLabel[]
  creatorLabels: string[]
  followerAudience: TikTokAudience
  reachedAudience: TikTokAudience
  engagedAudience: TikTokAudience
  videosShown: boolean
  recentVideos: TikTokVideo[]
}

export interface TikTokProfileResponse extends Charged {
  creator: TikTokProfile
  fetchedAt: string
}

// Values TikTok accepts (creator/discover › Parameters).
export const TIKTOK_COUNTRIES: { id: string; label: string }[] = [
  { id: "BR", label: "Brasil" },
  { id: "MX", label: "México" },
  { id: "AR", label: "Argentina" },
  { id: "CO", label: "Colômbia" },
  { id: "US", label: "Estados Unidos" },
  { id: "CA", label: "Canadá" },
  { id: "GB", label: "Reino Unido" },
  { id: "ES", label: "Espanha" },
  { id: "FR", label: "França" },
  { id: "DE", label: "Alemanha" },
  { id: "IT", label: "Itália" },
  { id: "AU", label: "Austrália" },
  { id: "JP", label: "Japão" },
  { id: "KR", label: "Coreia do Sul" },
  { id: "ID", label: "Indonésia" },
  { id: "AE", label: "Emirados Árabes" },
  { id: "SA", label: "Arábia Saudita" },
  { id: "TR", label: "Turquia" },
]

// Follower locations TikTok filters by: a different list from the creators'.
export const TIKTOK_AUDIENCE_COUNTRIES = ["BR", "US", "GB", "ES", "FR", "DE", "IT", "CA", "AU", "JP", "KR", "ID", "TR", "AE", "SA"]

export const TIKTOK_LANGUAGES: { id: string; label: string }[] = [
  { id: "pt", label: "Português" },
  { id: "es", label: "Espanhol" },
  { id: "en", label: "Inglês" },
  { id: "fr", label: "Francês" },
  { id: "de", label: "Alemão" },
  { id: "it", label: "Italiano" },
  { id: "ja", label: "Japonês" },
  { id: "ko", label: "Coreano" },
  { id: "ar", label: "Árabe" },
  { id: "tr", label: "Turco" },
  { id: "id", label: "Indonésio" },
]

export const TIKTOK_GENDER_RATIOS: { id: string; label: string }[] = [
  { id: "FEMALE_50", label: "Mais de 50% mulheres" },
  { id: "FEMALE_60", label: "Mais de 60% mulheres" },
  { id: "FEMALE_70", label: "Mais de 70% mulheres" },
  { id: "MALE_50", label: "Mais de 50% homens" },
  { id: "MALE_60", label: "Mais de 60% homens" },
  { id: "MALE_70", label: "Mais de 70% homens" },
]

export const TIKTOK_FOLLOWER_AGES = ["18-24", "25-34", "35-44", "45-54", "55+"]

export const TIKTOK_SORTS: { id: string; label: string }[] = [
  { id: "RELEVANCE", label: "Relevância" },
  { id: "FOLLOWERS", label: "Seguidores" },
  { id: "MEDIAN_VIEWS", label: "Mediana de views" },
  { id: "ENGAGEMENT_RATE", label: "Engajamento" },
]

export const TIKTOK_CREATOR_LABELS: Record<string, string> = {
  HIGHLY_RESPONSIVE: "Responde rápido",
  HIGHLY_ACTIVE: "Muito ativo",
  HIGH_POTENTIAL_TO_DRIVE_SALES: "Potencial de vendas",
  HIGH_QUALITY_CONTENT_CREATOR: "Conteúdo de qualidade",
}

const EU = ["DE", "ES", "FR", "GB", "IT"]

export interface TikTokForm {
  text: string
  country: string
  minFollowers: string
  maxFollowers: string
  minAvgViews: string
  minMedianViews: string
  minEngagement: string
  audienceCountry: string
  language: string
  contentLabelIds: string[]
  followerGenderRatio: string
  followerAge: string
  highlyResponsive: boolean
  highlyActive: boolean
  highSalesPotential: boolean
  highQualityContent: boolean
  sortField: string
}

export const EMPTY_TIKTOK_FORM: TikTokForm = {
  text: "",
  country: "BR",
  minFollowers: "",
  maxFollowers: "",
  minAvgViews: "",
  minMedianViews: "",
  minEngagement: "",
  audienceCountry: "",
  language: "",
  contentLabelIds: [],
  followerGenderRatio: "",
  followerAge: "",
  highlyResponsive: false,
  highlyActive: false,
  highSalesPotential: false,
  highQualityContent: false,
  sortField: "",
}

const whole = (s: string) => {
  const n = Number(s)
  return s.trim() && Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined
}

// The form as the search sends it. Engagement is typed as a percentage and
// sent as a fraction (3 → 0.03); empty fields are left out.
export function toTikTokFilters(f: TikTokForm): TikTokFilters {
  const out: TikTokFilters = {}
  if (f.text.trim()) out.text = f.text.trim().slice(0, 100)
  out.countries = [f.country || "BR"]
  const minF = whole(f.minFollowers)
  const maxF = whole(f.maxFollowers)
  if (minF) out.minFollowers = minF
  if (maxF) out.maxFollowers = maxF
  const minAvg = whole(f.minAvgViews)
  if (minAvg) out.minAvgViews = minAvg
  const minMedian = whole(f.minMedianViews)
  if (minMedian) out.minMedianViews = minMedian
  const eng = Number(f.minEngagement.replace(",", "."))
  if (f.minEngagement.trim() && Number.isFinite(eng) && eng > 0) out.minEngagement = Math.min(eng, 100) / 100
  if (f.audienceCountry) out.audienceCountries = [f.audienceCountry]
  if (f.language) out.languages = [f.language]
  if (f.contentLabelIds.length) out.contentLabelIds = f.contentLabelIds
  if (f.followerGenderRatio) out.followerGenderRatio = f.followerGenderRatio
  if (f.followerAge) out.followerAge = f.followerAge
  if (f.highlyResponsive) out.highlyResponsive = true
  if (f.highlyActive) out.highlyActive = true
  if (f.highSalesPotential) out.highSalesPotential = true
  if (f.highQualityContent && !EU.includes(out.countries[0])) out.highQualityContent = true
  if (f.sortField) out.sortField = f.sortField
  return out
}

// What the form would get refused for, before spending a search.
export function tiktokFormError(f: TikTokForm): string | null {
  const minF = whole(f.minFollowers)
  const maxF = whole(f.maxFollowers)
  if (minF && maxF && minF > maxF) return "Seguidores mín. não pode passar do máximo."
  if (f.text.trim().length > 100) return "O texto livre aceita até 100 caracteres."
  return null
}

export function tiktokSearchBody(filters: TikTokFilters, cursor?: string) {
  const body: { network: "tiktok"; filters: TikTokFilters; cursor?: string } = { network: "tiktok", filters }
  if (cursor) body.cursor = cursor
  return body
}

export function tiktokProfilePath(handle: string) {
  return `${SL}/creators/${encodeURIComponent(handle)}?network=tiktok`
}

// TikTok's photo and thumbnail URLs are signed and expire at x-expires (epoch
// seconds). An expired one shows a placeholder instead of a broken image; a
// URL without x-expires is taken as valid.
export function imageUsable(url: string | undefined, now: number = Date.now()): boolean {
  if (!url) return false
  let expires: string | null = null
  try {
    expires = new URL(url).searchParams.get("x-expires")
  } catch {
    return false
  }
  if (!expires) return true
  const at = Number(expires)
  return !Number.isFinite(at) || at * 1000 > now
}

export function formatCompact(n: number | undefined): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return "—"
  return new Intl.NumberFormat("pt-BR", { notation: n >= 1000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(n)
}

export function formatPercent(rate: number | undefined): string {
  if (rate === undefined || !Number.isFinite(rate)) return "—"
  return `${(rate * 100).toFixed(1).replace(".", ",")}%`
}

// A share list as bars: the top n, largest first, with readable keys.
export function shareRows(shares: AudienceShare[] | undefined, n = 6): { key: string; label: string; percent: number }[] {
  if (!shares?.length) return []
  return [...shares]
    .sort((a, b) => b.share - a.share)
    .slice(0, n)
    .map((s) => ({ key: s.key, label: shareLabel(s.key), percent: Math.round(s.share * 1000) / 10 }))
}

const SHARE_LABELS: Record<string, string> = {
  Female: "Mulheres",
  Male: "Homens",
  Unknown: "Não informado",
  Other: "Outros",
  true: "Seguidores",
  false: "Não seguidores",
  active: "Ativos",
  inactive: "Inativos",
}

function shareLabel(key: string) {
  return SHARE_LABELS[key] ?? key
}

export function tiktokSearchCost(onQuota: boolean, prices: Record<string, number>) {
  if (onQuota) return "gasta cota grátis"
  const price = prices[TIKTOK_SEARCH_ACTION]
  return price === undefined ? "cobra coins" : `cobra ${price} coins`
}

export function tiktokProfileCost(onQuota: boolean, prices: Record<string, number>) {
  if (onQuota) return "gasta 1 perfil grátis"
  const price = prices[TIKTOK_PROFILE_ACTION]
  return price === undefined ? "cobra coins" : `cobra ${price} coins`
}

export interface TikTokProblem {
  message: string
  // "settings": offer the shortcut to Settings → Integrations.
  action?: "settings"
  // "invite": the creator is not on TikTok One; offer to invite them.
  invite?: boolean
}

function clock(iso: unknown, timeZone?: string): string | null {
  if (typeof iso !== "string") return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const sameDay = d.toDateString() === new Date().toDateString()
  const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone })
  return sameDay ? `às ${time}` : `em ${d.toLocaleDateString("pt-BR", { timeZone })} às ${time}`
}

// The message of a failed TikTok search, profile or labels call, in pt-BR.
// Nothing is charged on any of them.
export function tiktokProblem(err: unknown, timeZone?: string): TikTokProblem {
  if (!(err instanceof ApiError)) return { message: "Não foi possível falar com o servidor. Tente de novo." }
  const at = clock(err.problem?.retryAt, timeZone)
  switch (err.code) {
    case "tiktok_not_connected":
      return { message: "Conecte a conta TikTok One da Marca para buscar creators no TikTok.", action: "settings" }
    case "tiktok_reconnect_required":
      return { message: "O TikTok recusou o acesso e a conta TikTok One foi desconectada. Conecte de novo.", action: "settings" }
    case "tiktok_permission_missing":
      return { message: "O TikTok ainda não liberou o TikTok One para o app da Plataforma. Fale com o suporte." }
    case "tiktok_quota_exhausted":
      return { message: at ? `A busca no TikTok está pausada pelo limite diário do TikTok. Volta ${at}.` : "A busca no TikTok está pausada pelo limite diário do TikTok. Tente mais tarde." }
    case "tiktok_daily_limit_reached":
      return { message: at ? `A Marca usou todas as buscas ou perfis do TikTok de hoje. Volta ${at}.` : "A Marca usou todas as buscas ou perfis do TikTok de hoje." }
    case "tiktok_unavailable":
      return { message: "O TikTok não respondeu. Nada foi cobrado; tente em alguns minutos." }
    case "creator_not_found":
      return { message: "Este perfil não está no TikTok One Creator Marketplace. Nada foi cobrado.", invite: true }
    case "invalid_filter": {
      const detail = typeof err.problem?.detail === "string" ? err.problem.detail : ""
      const fields = detail.match(/filters: (.+?)\./)?.[1]
      return { message: fields ? `O TikTok não aceita estes filtros: ${fields}. Ajuste e busque de novo.` : "Algum filtro não vale no TikTok. Ajuste e busque de novo." }
    }
    case FREE_QUOTA_EXHAUSTED:
      return { message: DEMO_INVITE }
    case "insufficient_coins":
      return { message: "Coins insuficientes para esta ação." }
    case "forbidden":
      return { message: "Só owner ou manager da Marca podem usar a Creators Search." }
    case "action_not_priced":
      return { message: "Esta ação ainda não tem preço definido. Nada foi cobrado." }
    default:
      return { message: typeof err.problem?.detail === "string" ? err.problem.detail : "Falha na chamada. Nada foi cobrado." }
  }
}
