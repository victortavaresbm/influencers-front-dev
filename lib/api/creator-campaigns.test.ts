import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type HttpMethod } from "./client"
import { listOpportunities, loadCreatorCampaign, participate, type CampaignDetail, type RequestIn } from "./creator-campaigns"

const PUBLIC = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a01"
const PRIVATE = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a02"
const BRAND_A = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4b01"
const BRAND_B = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4b02"

type Call = { marcaId: string | null; method: HttpMethod; path: string }

// Answers by path; an ApiError is thrown.
function fake(answers: Record<string, unknown>) {
  const calls: Call[] = []
  const requestIn: RequestIn = (marcaId) => async <T,>(method: HttpMethod, path: string): Promise<T> => {
    calls.push({ marcaId, method, path })
    const answer = answers[`${marcaId ?? "me"} ${method} ${path}`]
    if (answer instanceof ApiError) throw answer
    if (answer === undefined) throw new ApiError(404, "campaign_not_found")
    return answer as T
  }
  return { calls, requestIn }
}

const brand = (id: string) => ({ id, name: "Marca Demo", addressSlug: "marca-demo", logoUrl: null })
const item = (id: string, over: object = {}) => ({
  id,
  name: "Verão",
  coverUrl: null,
  startDate: "2027-01-10",
  endDate: null,
  applicationEnd: null,
  networks: ["INSTAGRAM"],
  offer: { type: "CONTACT" },
  ...over,
})

function detail(over: Partial<CampaignDetail> = {}): CampaignDetail {
  return {
    id: PUBLIC,
    name: "Verão",
    coverUrl: null,
    brand: brand(BRAND_A),
    visibility: "PUBLIC",
    description: "Divulgar a coleção.",
    startDate: "2027-01-10",
    endDate: null,
    applicationStart: null,
    applicationEnd: null,
    requirements: null,
    offer: null,
    participationStatus: null,
    nextStep: "JOIN",
    ...over,
  }
}

const JOIN = `/v1/gamification/creator/campaigns/${PUBLIC}/participation`

describe("Campanhas reais do Creator", () => {
  it("sem Vínculo, participar abre o formulário da Campanha", async () => {
    const { calls, requestIn } = fake({})

    const result = await participate(requestIn, detail({ nextStep: "APPLY", brand: brand(BRAND_B) }))

    assert.deepEqual(result, { kind: "apply", href: `/lp/campaign/${PUBLIC}?origin=opportunities` })
    assert.equal(calls.length, 0)
  })

  it("com Vínculo e Pública, participar entra direto", async () => {
    const { calls, requestIn } = fake({ [`${BRAND_A} POST ${JOIN}`]: { id: "p1", campaignId: PUBLIC, status: "SELECTED" } })

    const result = await participate(requestIn, detail())

    assert.deepEqual(result, { kind: "joined", status: "SELECTED" })
    assert.deepEqual(calls, [{ marcaId: BRAND_A, method: "POST", path: JOIN }])
  })

  it("com Vínculo e Privada, participar mostra aguardando aprovação", async () => {
    const path = `/v1/gamification/creator/campaigns/${PRIVATE}/participation`
    const { requestIn } = fake({ [`${BRAND_A} POST ${path}`]: { id: "p2", campaignId: PRIVATE, status: "PENDING" } })

    const result = await participate(requestIn, detail({ id: PRIVATE, visibility: "PRIVATE" }))

    assert.deepEqual(result, { kind: "pending" })
  })

  it("campaign_full, application_cap_reached e opt_in_lapsed têm mensagem própria", async () => {
    const keys = []
    for (const code of ["campaign_full", "application_cap_reached", "opt_in_lapsed"]) {
      const { requestIn } = fake({ [`${BRAND_A} POST ${JOIN}`]: new ApiError(409, code) })
      const result = await participate(requestIn, detail())
      assert.equal(result.kind, "refused")
      keys.push(result.kind === "refused" ? result.message : "")
    }

    assert.deepEqual(keys, ["creatorCampaigns.error.full", "creatorCampaigns.error.capReached", "creatorCampaigns.error.optInLapsed"])
  })

  it("uma Marca com erro não esconde as Campanhas das outras", async () => {
    const { calls, requestIn } = fake({
      "me GET /v1/gamification/me/campaigns?size=100": { items: [item(PUBLIC, { brand: brand(BRAND_B) })], hasNext: false },
      [`${BRAND_A} GET /v1/gamification/creator/campaigns?size=100`]: new ApiError(409, "link_required"),
      [`${BRAND_B} GET /v1/gamification/creator/campaigns?size=100`]: {
        items: [item(PUBLIC, { visibility: "PUBLIC" }), item(PRIVATE, { visibility: "PRIVATE" })],
        hasNext: false,
      },
    })

    const result = await listOpportunities(requestIn, [
      { brandId: BRAND_A, name: "Marca A" },
      { brandId: BRAND_B, name: "Marca B" },
    ])

    assert.deepEqual(result.items.map((c) => [c.id, c.visibility, c.brand.id, c.linked]), [
      [PUBLIC, "PUBLIC", BRAND_B, true],
      [PRIVATE, "PRIVATE", BRAND_B, true],
    ])
    assert.deepEqual(result.failed, ["Marca A"])
    assert.equal(result.showcaseFailed, false)
    assert.equal(calls.length, 3)
  })

  it("abre pela Marca quando há Vínculo, senão pela vitrine", async () => {
    const mine = detail({ id: PRIVATE, visibility: "PRIVATE" })
    const { calls, requestIn } = fake({
      [`${BRAND_A} GET /v1/gamification/creator/campaigns/${PRIVATE}`]: mine,
      [`me GET /v1/gamification/me/campaigns/${PUBLIC}`]: { ...detail({ nextStep: "APPLY" }), visibility: undefined },
    })

    assert.equal((await loadCreatorCampaign(requestIn, PRIVATE, BRAND_A)).visibility, "PRIVATE")
    assert.equal((await loadCreatorCampaign(requestIn, PUBLIC, null)).visibility, "PUBLIC")
    assert.deepEqual(calls.map((c) => c.marcaId), [BRAND_A, null])
  })
})
