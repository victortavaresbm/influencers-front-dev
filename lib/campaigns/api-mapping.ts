// Wizard draft <-> gamification API body. The front keeps its Portuguese
// values and money in reais; the API takes English enums and cents. Every
// field the API knows must be listed here: the server ignores unknown fields,
// so a missing one would vanish without an error. Pure, for `node --test`.
import type {
  ApiBannerItem,
  ApiBannerOffer,
  ApiCommercialTerm,
  ApiCommissionMode,
  ApiContentFormat,
  ApiCreatorRequirement,
  ApiSeedingMode,
  ApiSocialNetwork,
  ApiPodiumPrize,
  ApiPrizeKind,
  ApiScoringMode,
  ApiStrategy,
  ApiTactic,
  ApiVisibility,
  CampaignBody,
  CampaignView,
} from "../api/campaigns"
import type {
  CampaignStatus,
  CampaignStrategy,
  CampaignTactic,
  CampaignVisibility,
  CommercialTerm,
  CommissionMode,
  ContentFormat,
  CreatorRequirementKey,
  FormatQuantity,
  SocialNetwork,
} from "../mock-data/campaigns"
import type { SeedingMode, SeedingProduct } from "../mock-data/seeding"
import type { WizardDraft } from "../stores/campaigns"
import { isFree, quantityRange } from "./format-quantity"
import type { PodiumPrize, PrizeKind } from "./podium-step"
import type { ScoringRuleMode } from "./scoring-step"

type BannerItem = "fixedFee" | "commissionPercent" | "commissionFixed"

const STRATEGY: Record<CampaignStrategy, ApiStrategy> = { alcance: "REACH", engajamento: "ENGAGEMENT", vendas: "SALES" }
const TACTIC: Record<CampaignTactic, ApiTactic> = { publipost: "SPONSORED_POST", live: "LIVE", link: "LINK", cupom: "COUPON" }
const NETWORK: Record<SocialNetwork, ApiSocialNetwork> = { instagram: "INSTAGRAM", tiktok: "TIKTOK", youtube: "YOUTUBE" }
const FORMAT: Record<ContentFormat, ApiContentFormat> = {
  reels: "REELS",
  stories: "STORIES",
  feed: "FEED",
  tiktok: "TIKTOK",
  youtube: "YOUTUBE",
  shorts: "SHORTS",
  live: "LIVE",
}
const SEEDING_MODE: Record<SeedingMode, ApiSeedingMode> = { aberto: "OPEN", fechado: "CLOSED" }
const REQUIREMENT: Record<CreatorRequirementKey, ApiCreatorRequirement> = {
  niches: "NICHES",
  followers: "FOLLOWERS",
  engagement: "ENGAGEMENT",
  location: "LOCATION",
  audience: "AUDIENCE",
  language: "LANGUAGE",
  networks: "NETWORKS",
}
const VISIBILITY: Record<CampaignVisibility, ApiVisibility> = { publica: "PUBLIC", privada: "PRIVATE", secreta: "SECRET" }
const TERM: Record<CommercialTerm, ApiCommercialTerm> = { fixo: "FIXED_FEE", permuta: "BARTER", comissao: "COMMISSION" }
const COMMISSION_MODE: Record<CommissionMode, ApiCommissionMode> = { percent: "PERCENT", fixed: "FIXED", contract: "CONTRACT" }
const BANNER_OFFER: Record<"contact" | "show", ApiBannerOffer> = { contact: "CONTACT", show: "SHOW" }
const BANNER_ITEM: Record<BannerItem, ApiBannerItem> = {
  fixedFee: "FIXED_FEE",
  commissionPercent: "COMMISSION_PERCENT",
  commissionFixed: "COMMISSION_FIXED",
}

const SCORING_MODE: Record<ScoringRuleMode, ApiScoringMode> = { unidade: "PER_UNIT", fatia: "PER_BLOCK" }

const STATUS: Record<CampaignStatus, string> = {
  rascunho: "DRAFT",
  aberta: "OPEN",
  em_execucao: "RUNNING",
  concluida: "FINISHED",
  cancelada: "CANCELLED",
  arquivada: "ARCHIVED",
}

// The API computes the status from the dates; the front only translates it.
// One it does not know yet reads as a draft.
export function statusFromApi(status: string): CampaignStatus {
  return FROM_STATUS[status] ?? "rascunho"
}

export function statusToApi(status: CampaignStatus) {
  return STATUS[status]
}

// Success metrics whose target is money: reais in the wizard, cents in the API.
const MONEY_METRICS = new Set(["revenue"])

function invert<K extends string, V extends string>(map: Record<K, V>): Record<string, K> {
  return Object.fromEntries(Object.entries(map).map(([key, value]) => [value, key])) as Record<string, K>
}

const FROM_STATUS = invert(STATUS)
const FROM_STRATEGY = invert(STRATEGY)
const FROM_TACTIC = invert(TACTIC)
const FROM_NETWORK = invert(NETWORK)
const FROM_FORMAT = invert(FORMAT)
const FROM_SEEDING_MODE = invert(SEEDING_MODE)
const FROM_REQUIREMENT = invert(REQUIREMENT)
const FROM_VISIBILITY = invert(VISIBILITY)
const FROM_TERM = invert(TERM)
const FROM_COMMISSION_MODE = invert(COMMISSION_MODE)
const FROM_BANNER_OFFER = invert(BANNER_OFFER)
const FROM_BANNER_ITEM = invert(BANNER_ITEM)
const FROM_SCORING_MODE = invert(SCORING_MODE)
const PRIZE_KIND: Record<PrizeKind, ApiPrizeKind> = { dinheiro: "CASH", fisico: "PHYSICAL", digital: "DIGITAL" }
const FROM_PRIZE_KIND = invert(PRIZE_KIND)

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

const toCents = (reais: number) => Math.round(reais * 100)
const fromCents = (cents: number) => cents / 100

function mapList<K extends string, V>(values: readonly string[] | undefined, map: Record<K, V>): V[] | undefined {
  if (!values) return undefined
  return values.filter((value): value is K => value in map).map((value) => map[value])
}

// Drops undefined so the body carries only what the Member answered.
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T
}

function number(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function prizeToApi(prize: PodiumPrize): ApiPodiumPrize {
  if (prize.kind === "dinheiro") {
    const amount = number(prize.amount)
    return compact({ kind: PRIZE_KIND.dinheiro, amountCents: amount === undefined ? undefined : toCents(amount) })
  }
  return compact({ kind: PRIZE_KIND[prize.kind], description: prize.description })
}

export function toApi(draft: WizardDraft): CampaignBody {
  const fixedFee = number(draft.fixedFeePerPost)
  const commissionFixed = number(draft.commissionFixed)
  const budget = number(draft.budget)
  return compact<CampaignBody>({
    name: draft.name,
    brandWebsite: draft.brandWebsite,
    strategy: draft.strategy ? STRATEGY[draft.strategy] : undefined,
    tactics: mapList(draft.tactics, TACTIC),
    niches: draft.niches,
    audienceCountry: draft.audienceCountry,
    audienceAges: draft.audienceAges,
    audienceNotes: draft.audienceNotes,
    targetNetworks: mapList(draft.targetNetworks, NETWORK),
    targetNiches: draft.targetNiches,
    minFollowers: number(draft.minFollowers),
    maxFollowers: number(draft.maxFollowers),
    minEngagement: number(draft.minEngagement),
    creatorLocation: draft.creatorLocation,
    creatorLanguage: draft.creatorLanguage,
    audienceTiers: draft.audienceTiers,
    requiredCreatorFields: mapList(draft.requiredCreatorFields, REQUIREMENT),
    startDate: draft.startDate || undefined,
    endDate: draft.endDate || undefined,
    endDateNotApplicable: draft.endDateNotApplicable,
    applicationStart: draft.applicationStart || undefined,
    applicationEnd: draft.applicationEnd || undefined,
    applicationEndNotApplicable: draft.applicationEndNotApplicable,
    visibility: draft.visibility ? VISIBILITY[draft.visibility] : undefined,
    recommendToMatching: draft.recommendToMatching,
    applicationCap: number(draft.applicationCap),
    commercialTerms: mapList(draft.commercialTerms, TERM),
    fixedFeePerPostCents: fixedFee === undefined ? undefined : toCents(fixedFee),
    commissionModes: mapList(draft.commissionModes, COMMISSION_MODE),
    commissionPercent: number(draft.commissionPercent),
    commissionFixedCents: commissionFixed === undefined ? undefined : toCents(commissionFixed),
    budgetCents: budget === undefined ? undefined : toCents(budget),
    budgetNotApplicable: draft.budgetNotApplicable,
    maxCreators: number(draft.maxInfluencers),
    bannerOffer: draft.bannerOffer ? BANNER_OFFER[draft.bannerOffer] : undefined,
    bannerShowItems: mapList(draft.bannerShowItems, BANNER_ITEM),
    aiAccompaniment: draft.aiAccompaniment,
    description: draft.description,
    doList: draft.doList,
    dontList: draft.dontList,
    productCategories: draft.productCategories,
    contentFormats: mapList(draft.contentFormats, FORMAT),
    mandatoryHashtags: draft.mandatoryHashtags,
    formatQuantities: draft.formatQuantities
      ?.filter((item) => item.format in FORMAT)
      .flatMap((item) => {
        const range = quantityRange(item)
        // quantity too: a server without the range still saves the ceiling.
        return isFree(range)
          ? []
          : [compact({ format: FORMAT[item.format], quantity: range.max ?? range.min, minQuantity: range.min, maxQuantity: range.max })]
      }),
    successTargets: draft.successTargets?.map((item) => ({
      metric: item.metric,
      target: MONEY_METRICS.has(item.metric) ? toCents(item.target) : item.target,
    })),
    mandatoryMentions: draft.mandatoryMentions
      ?.filter((item) => item.network in NETWORK)
      .map((item) => ({ network: NETWORK[item.network], handle: item.handle })),
    seedingMode: draft.seedingMode ? SEEDING_MODE[draft.seedingMode] : undefined,
    daysToPost: number(draft.daysToPost),
    storeProducts: draft.storeProducts?.map((item) => compact({ ...item })),
    // A row just added has no name yet: a draft may be saved with it on screen.
    seedingProducts: draft.seedingProducts?.filter((item) => item.name.trim()).map((item) =>
      compact({
        name: item.name,
        variants: item.variants,
        imageUrl: item.imageUrl,
        unitCostCents: number(item.unitCost) === undefined ? undefined : toCents(item.unitCost),
        stockForSeeding: number(item.stockForSeeding),
      })
    ),
    // Demo Creators have no account: only real ids go.
    invitedCreatorIds: draft.inviteIds?.filter((id) => UUID.test(id)),
    // Always sent: the server replaces the whole list, so an absent one
    // would drop the saved Regras.
    scoringRules: (draft.scoringRules ?? []).map((rule) =>
      rule.mode === "fatia"
        ? { factTypeKey: rule.factTypeKey, mode: SCORING_MODE.fatia, points: rule.points, every: rule.every }
        : { factTypeKey: rule.factTypeKey, mode: SCORING_MODE.unidade, points: rule.points }
    ),
    // Always sent, like the scoring rules: the PUT carries the whole Campaign,
    // so an absent list would erase the saved Pódio.
    podium: (draft.podium ?? []).map((item) => ({
      position: item.position,
      prizes: item.prizes.map(prizeToApi),
    })),
  })
}

// Empty lists and nulls are how the server says "not answered": they come
// back as absent, so the wizard keeps asking. Flags keep their value.
function list<T>(values: T[] | null | undefined): T[] | undefined {
  return values && values.length ? values : undefined
}

function fromList<K extends string>(values: readonly string[] | null | undefined, map: Record<string, K>): K[] | undefined {
  return list((values ?? []).filter((value) => value in map).map((value) => map[value]))
}

function text(value: string | null | undefined) {
  return value ?? undefined
}

function scalar<T>(value: T | null | undefined): T | undefined {
  return value ?? undefined
}

function cents(value: number | null | undefined) {
  return typeof value === "number" ? fromCents(value) : undefined
}

// Every chosen format, the free ones too, which have no quantity on the server.
function formatsFromApi(view: CampaignView): FormatQuantity[] {
  const quantities = (view.formatQuantities ?? []).filter((item) => item.format in FROM_FORMAT)
  const counted = new Set<string>(quantities.map((item) => item.format))
  return [
    ...quantities.map((item) => {
      const { min, max } = quantityRange({ quantity: scalar(item.quantity), minQuantity: scalar(item.minQuantity), maxQuantity: scalar(item.maxQuantity) })
      return compact<FormatQuantity>({ format: FROM_FORMAT[item.format], minQuantity: min, maxQuantity: max })
    }),
    ...(view.contentFormats ?? []).filter((format) => format in FROM_FORMAT && !counted.has(format)).map((format) => ({ format: FROM_FORMAT[format] })),
  ]
}

function prizeFromApi(prize: ApiPodiumPrize): PodiumPrize {
  const kind = FROM_PRIZE_KIND[prize.kind]
  return kind === "dinheiro" ? compact({ kind, amount: cents(prize.amountCents) }) : compact({ kind, description: text(prize.description) })
}

export interface LoadedCampaign {
  id: string
  version: number
  status: string
  draft: WizardDraft
}

export function fromApi(view: CampaignView): LoadedCampaign {
  const draft = compact<WizardDraft>({
    name: text(view.name),
    coverImage: text(view.coverUrl),
    brandWebsite: text(view.brandWebsite),
    strategy: view.strategy ? FROM_STRATEGY[view.strategy] : undefined,
    tactics: fromList(view.tactics, FROM_TACTIC),
    niches: list(view.niches),
    audienceCountry: text(view.audienceCountry),
    audienceAges: list(view.audienceAges),
    audienceNotes: text(view.audienceNotes),
    targetNetworks: fromList(view.targetNetworks, FROM_NETWORK),
    targetNiches: list(view.targetNiches),
    minFollowers: scalar(view.minFollowers),
    maxFollowers: scalar(view.maxFollowers),
    minEngagement: scalar(view.minEngagement),
    creatorLocation: text(view.creatorLocation),
    creatorLanguage: text(view.creatorLanguage),
    audienceTiers: list(view.audienceTiers),
    requiredCreatorFields: fromList(view.requiredCreatorFields, FROM_REQUIREMENT),
    startDate: text(view.startDate),
    endDate: text(view.endDate),
    endDateNotApplicable: scalar(view.endDateNotApplicable),
    applicationStart: text(view.applicationStart),
    applicationEnd: text(view.applicationEnd),
    applicationEndNotApplicable: scalar(view.applicationEndNotApplicable),
    visibility: view.visibility ? FROM_VISIBILITY[view.visibility] : undefined,
    recommendToMatching: scalar(view.recommendToMatching),
    applicationCap: scalar(view.applicationCap),
    commercialTerms: fromList(view.commercialTerms, FROM_TERM),
    fixedFeePerPost: cents(view.fixedFeePerPostCents),
    commissionModes: fromList(view.commissionModes, FROM_COMMISSION_MODE),
    commissionPercent: scalar(view.commissionPercent),
    commissionFixed: cents(view.commissionFixedCents),
    budget: cents(view.budgetCents),
    budgetNotApplicable: scalar(view.budgetNotApplicable),
    maxInfluencers: scalar(view.maxCreators),
    bannerOffer: view.bannerOffer ? FROM_BANNER_OFFER[view.bannerOffer] : undefined,
    bannerShowItems: fromList(view.bannerShowItems, FROM_BANNER_ITEM),
    aiAccompaniment: scalar(view.aiAccompaniment),
    description: text(view.description),
    doList: list(view.doList),
    dontList: list(view.dontList),
    productCategories: list(view.productCategories),
    contentFormats: fromList(view.contentFormats, FROM_FORMAT),
    mandatoryHashtags: list(view.mandatoryHashtags),
    formatQuantities: list(formatsFromApi(view)),
    successTargets: list(
      (view.successTargets ?? []).map((item) => ({
        metric: item.metric,
        target: MONEY_METRICS.has(item.metric) ? fromCents(item.target) : item.target,
      }))
    ),
    mandatoryMentions: list(
      (view.mandatoryMentions ?? [])
        .filter((item) => item.network in FROM_NETWORK)
        .map((item) => ({ network: FROM_NETWORK[item.network], handle: item.handle }))
    ),
    seedingMode: view.seedingMode ? FROM_SEEDING_MODE[view.seedingMode] : undefined,
    daysToPost: scalar(view.daysToPost),
    storeProducts: list((view.storeProducts ?? []).map((item) => compact({ ...item, imageUrl: text(item.imageUrl), priceLabel: text(item.priceLabel) }))),
    seedingProducts: list(
      (view.seedingProducts ?? []).map(
        (item, index): SeedingProduct =>
          compact({
            id: `p-${index}`,
            name: item.name,
            variants: item.variants ?? [],
            imageUrl: text(item.imageUrl),
            unitCost: cents(item.unitCostCents) ?? 0,
            stockForSeeding: item.stockForSeeding ?? 0,
            stockUsed: 0,
          })
      )
    ),
    inviteIds: list(view.invitedCreatorIds),
    podium: list(
      (view.podium ?? []).map((item) => ({
        position: item.position,
        prizes: (item.prizes ?? []).filter((prize) => prize.kind in FROM_PRIZE_KIND).map(prizeFromApi),
      }))
    ),
    scoringRules: list(
      (view.scoringRules ?? [])
        .filter((rule) => rule.mode in FROM_SCORING_MODE)
        .map((rule) =>
          FROM_SCORING_MODE[rule.mode] === "fatia"
            ? { factTypeKey: rule.factTypeKey, mode: "fatia" as const, points: rule.points, every: rule.every ?? undefined }
            : { factTypeKey: rule.factTypeKey, mode: "unidade" as const, points: rule.points }
        )
    ),
  })
  return { id: view.id, version: view.version, status: view.status, draft }
}
