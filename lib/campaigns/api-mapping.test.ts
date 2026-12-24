import { describe, it } from "node:test"
import assert from "node:assert/strict"
import type { CampaignView } from "../api/campaigns"
import type { WizardDraft } from "../stores/campaigns"
import { fromApi, toApi } from "./api-mapping"

const full: WizardDraft = {
  name: "Black Friday",
  brandWebsite: "https://marca.example",
  strategy: "vendas",
  tactics: ["cupom", "link"],
  niches: ["beleza"],
  audienceCountry: "BR",
  audienceAges: ["18-24", "25-34"],
  audienceNotes: "Mulheres que compram online",
  targetNetworks: ["instagram", "tiktok"],
  targetNiches: ["beleza"],
  minFollowers: 10000,
  maxFollowers: 500000,
  minEngagement: 3.5,
  creatorLocation: "São Paulo",
  creatorLanguage: "pt",
  audienceTiers: ["micro"],
  requiredCreatorFields: ["niches", "followers"],
  startDate: "2026-12-10",
  endDate: "2026-12-31",
  endDateNotApplicable: false,
  applicationStart: "2026-12-01",
  applicationEnd: "2026-12-09",
  applicationEndNotApplicable: false,
  visibility: "publica",
  recommendToMatching: true,
  applicationCap: 50,
  commercialTerms: ["fixo", "comissao", "permuta"],
  fixedFeePerPost: 350.5,
  commissionModes: ["percent"],
  commissionPercent: 12.5,
  commissionFixed: 20,
  budget: 15000,
  budgetNotApplicable: false,
  maxInfluencers: 10,
  bannerOffer: "show",
  bannerShowItems: ["fixedFee", "commissionPercent"],
  aiAccompaniment: true,
  description: "Lançamento da coleção",
  doList: ["Mostrar o produto"],
  dontList: ["Falar da concorrência"],
  productCategories: ["cosméticos"],
  contentFormats: ["reels", "stories"],
  mandatoryHashtags: ["#blackfriday"],
  formatQuantities: [{ format: "reels", minQuantity: 1, maxQuantity: 3 }, { format: "stories" }],
  successTargets: [{ metric: "revenue", target: 1234.56 }, { metric: "reach", target: 100000 }],
  mandatoryMentions: [{ network: "instagram", handle: "@marca" }],
  seedingMode: "fechado",
  daysToPost: 7,
  storeProducts: [{ connectionId: "c1", externalProductId: "123", name: "Curso", imageUrl: "https://img.example/1.png", priceLabel: "R$ 497,00" }],
  seedingProducts: [{ id: "p-0", name: "Kit", variants: ["P", "M"], imageUrl: "https://img.example/kit.png", unitCost: 80.9, stockForSeeding: 5, stockUsed: 0 }],
}

function asView(body: ReturnType<typeof toApi>): CampaignView {
  return { ...body, id: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b", status: "DRAFT", updatedAt: "2026-12-03T12:00:00Z", version: 1 }
}

describe("campaign draft mapping", () => {
  it("maps the wizard draft to the API body and back without losing fields", () => {
    const body = toApi(full)

    assert.equal(body.strategy, "SALES")
    assert.deepEqual(body.tactics, ["COUPON", "LINK"])
    assert.equal(body.visibility, "PUBLIC")
    assert.deepEqual(body.commercialTerms, ["FIXED_FEE", "COMMISSION", "BARTER"])
    assert.equal(body.fixedFeePerPostCents, 35050)
    assert.equal(body.budgetCents, 1500000)
    assert.equal(body.maxCreators, 10)
    assert.deepEqual(body.successTargets, [{ metric: "revenue", target: 123456 }, { metric: "reach", target: 100000 }])
    assert.deepEqual(body.seedingProducts, [{ name: "Kit", variants: ["P", "M"], imageUrl: "https://img.example/kit.png", unitCostCents: 8090, stockForSeeding: 5 }])
    assert.deepEqual(body.storeProducts, full.storeProducts)

    const back = fromApi(asView(body))
    const { seedingProducts, ...rest } = back.draft
    const { seedingProducts: sentSeeding, ...sent } = full
    assert.deepEqual(rest, sent)
    const withoutId = (products: WizardDraft["seedingProducts"]) => products?.map((product) => ({ ...product, id: "" }))
    assert.deepEqual(withoutId(seedingProducts), withoutId(sentSeeding))
    assert.equal(back.id, "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b")
    assert.equal(back.version, 1)
  })

  it("sends the quantity range, and a free format only among the formats", () => {
    assert.deepEqual(toApi(full).formatQuantities, [{ format: "REELS", quantity: 3, minQuantity: 1, maxQuantity: 3 }])
    assert.deepEqual(toApi({ formatQuantities: [{ format: "feed", minQuantity: 2 }] }).formatQuantities, [{ format: "FEED", quantity: 2, minQuantity: 2 }])
  })

  it("reads a Campaign saved before the range existed", () => {
    const back = fromApi({ ...asView({ contentFormats: ["REELS"], formatQuantities: [{ format: "REELS", quantity: 2, minQuantity: null, maxQuantity: null }] }) })
    assert.deepEqual(back.draft.formatQuantities, [{ format: "reels", minQuantity: 2, maxQuantity: 2 }])
  })

  it("leaves out a barter product still without a name", () => {
    assert.deepEqual(toApi({ seedingProducts: [{ id: "p", name: " ", variants: [], unitCost: 0, stockForSeeding: 1, stockUsed: 0 }] }).seedingProducts, [])
  })

  it("sends and reads the invited Creators, without the demo ones", () => {
    const id = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
    const body = toApi({ inviteIds: ["cr_1", id] })
    assert.deepEqual(body.invitedCreatorIds, [id])
    assert.deepEqual(fromApi(asView(body)).draft.inviteIds, [id])
  })

  it("never sends research, inviteIds or coverImage base64", () => {
    const body = toApi({
      ...full,
      research: { website: "https://marca.example" } as WizardDraft["research"],
      inviteIds: ["cr_1"],
      coverImage: "data:image/jpeg;base64,/9j/4AAQ",
      reservedId: "camp_1",
      skippedSteps: ["audience"],
    })
    const keys = Object.keys(body)
    for (const key of ["research", "inviteIds", "coverImage", "reservedId", "skippedSteps"]) {
      assert.ok(!keys.includes(key), key)
    }
  })

  it("leaves absent fields out instead of sending empty values", () => {
    const body = toApi({ name: "Só o nome", strategy: "alcance", visibility: "secreta" })
    assert.deepEqual(body, { name: "Só o nome", strategy: "REACH", visibility: "SECRET", scoringRules: [], podium: [] })
  })

  it("reads the server defaults (empty lists, false flags, nulls) as unanswered", () => {
    const back = fromApi({
      id: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
      status: "DRAFT",
      updatedAt: "2026-12-03T12:00:00Z",
      version: 2,
      name: "Rascunho",
      strategy: "ENGAGEMENT",
      visibility: "PRIVATE",
      tactics: [],
      storeProducts: [],
      brandWebsite: null,
      endDateNotApplicable: false,
      aiAccompaniment: false,
    })
    assert.deepEqual(back.draft, { name: "Rascunho", strategy: "engajamento", visibility: "privada", endDateNotApplicable: false, aiAccompaniment: false })
  })

  it("brings the saved cover back as the wizard's banner", () => {
    const base = { id: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b", status: "DRAFT", updatedAt: "2026-12-03T12:00:00Z", version: 4, name: "x" }
    assert.equal(fromApi({ ...base, coverUrl: "https://cdn.example/c1.jpg" }).draft.coverImage, "https://cdn.example/c1.jpg")
    assert.equal("coverImage" in fromApi({ ...base, coverUrl: null }).draft, false)
  })

  it("drops enum values the front does not know instead of failing", () => {
    const back = fromApi({
      id: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
      status: "DRAFT",
      updatedAt: "2026-12-03T12:00:00Z",
      version: 1,
      name: "x",
      tactics: ["COUPON", "NEW_TACTIC"],
    })
    assert.deepEqual(back.draft.tactics, ["cupom"])
  })
})
