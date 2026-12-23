import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type HttpMethod } from "./client"
import {
  briefingDeliverables,
  campaignBriefing,
  campaignLoadIssue,
  leaveAction,
  leaveParticipation,
  listMyParticipations,
  listOpportunities,
  loadCreatorCampaign,
  participate,
  participationHref,
  participationStatusKey,
  type CampaignDetail,
  type ParticipationStatus,
  type RequestIn,
} from "./creator-campaigns"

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

const BRAND_C = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4b03"
const MINE = "/v1/gamification/me/participations"
const row = (id: string, status: ParticipationStatus, over: object = {}) => ({
  id,
  campaignId: PUBLIC,
  campaignName: "Verão",
  brandId: BRAND_A,
  brandName: "Marca A",
  status,
  updatedAt: "2026-12-17T12:00:00Z",
  ...over,
})

describe("Minhas Campanhas do Creator", () => {
  it("mostra Aguardando aprovação, Aguardando entrada na Marca, Selecionado e Participando", async () => {
    const { calls, requestIn } = fake({
      [`me GET ${MINE}`]: {
        items: [row("p1", "PENDING"), row("p2", "AWAITING_LINK"), row("p3", "SELECTED"), row("p4", "PARTICIPATING")],
      },
    })

    const result = await listMyParticipations(requestIn(null))

    assert.deepEqual(result.current.map((p) => participationStatusKey(p.status)), [
      "creatorCampaigns.status.pending",
      "creatorCampaigns.status.awaitingLink",
      "creatorCampaigns.status.selected",
      "creatorCampaigns.status.participating",
    ])
    assert.deepEqual(result.history, [])
    assert.deepEqual(calls, [{ marcaId: null, method: "GET", path: MINE }])
  })

  it("briefing aparece só para quem participa", async () => {
    const briefing = { doList: ["Mostrar o produto"], dontList: [], mandatoryHashtags: ["#verao"] }
    const { requestIn } = fake({
      [`${BRAND_A} GET /v1/gamification/creator/campaigns/${PUBLIC}`]: detail({ participationStatus: "SELECTED", briefing }),
      [`${BRAND_A} GET /v1/gamification/creator/campaigns/${PRIVATE}`]: detail({ id: PRIVATE, participationStatus: "PENDING", briefing: null }),
    })

    const joined = await loadCreatorCampaign(requestIn, PUBLIC, BRAND_A)
    const waiting = await loadCreatorCampaign(requestIn, PRIVATE, BRAND_A)

    assert.deepEqual(campaignBriefing(joined), briefing)
    assert.equal(campaignBriefing(waiting), null)
    assert.equal(campaignBriefing(detail({ participationStatus: "SELECTED", briefing: { doList: [], dontList: [] } })), null)
  })

  it("diz ao Creator quantos posts por formato, inclusive livre", () => {
    const briefing = {
      contentFormats: ["REELS", "STORIES", "FROM_THE_FUTURE"],
      formatQuantities: [{ format: "REELS", quantity: 3, minQuantity: 1, maxQuantity: 3 }],
    }
    assert.deepEqual(briefingDeliverables(briefing), ["1 a 3 Reels", "Stories em quantidade livre"])
    assert.deepEqual(briefingDeliverables({}), [])
  })

  it("desistir e sair pedem confirmação e atualizam a lista", async () => {
    const { calls, requestIn } = fake({
      [`me POST ${MINE}/p1/leave`]: { id: "p1", campaignId: PUBLIC, status: "WITHDRAWN" },
      [`me GET ${MINE}`]: { items: [row("p1", "WITHDRAWN"), row("p2", "PARTICIPATING")] },
    })

    assert.deepEqual(leaveAction("PENDING"), { label: "creatorCampaigns.withdraw", confirm: "creatorCampaigns.withdrawConfirm" })
    assert.deepEqual(leaveAction("AWAITING_LINK"), { label: "creatorCampaigns.withdraw", confirm: "creatorCampaigns.withdrawConfirm" })
    assert.deepEqual(leaveAction("SELECTED"), { label: "creatorCampaigns.leave", confirm: "creatorCampaigns.leaveConfirm" })
    assert.deepEqual(leaveAction("PARTICIPATING"), { label: "creatorCampaigns.leave", confirm: "creatorCampaigns.leaveConfirm" })
    assert.equal(leaveAction("REJECTED"), null)

    const result = await leaveParticipation(requestIn(null), "p1")

    assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), [`POST ${MINE}/p1/leave`, `GET ${MINE}`])
    assert.deepEqual(result.current.map((p) => p.id), ["p2"])
    assert.deepEqual(result.history.map((p) => [p.id, p.status]), [["p1", "WITHDRAWN"]])
  })

  it("recusado, removido e encerrado aparecem no histórico", async () => {
    const { requestIn } = fake({
      [`me GET ${MINE}`]: {
        items: [
          row("p1", "REJECTED"),
          row("p2", "SELECTED", { brandId: BRAND_B }),
          row("p3", "REMOVED"),
          row("p4", "CLOSED", { brandId: BRAND_C, brandName: null }),
          row("p5", "LEFT"),
          row("p6", "LINK_ENDED"),
        ],
      },
    })

    const result = await listMyParticipations(requestIn(null))

    assert.deepEqual(result.current.map((p) => p.id), ["p2"])
    assert.deepEqual(result.history.map((p) => p.id), ["p1", "p3", "p4", "p5", "p6"])
    assert.deepEqual(result.history.map((p) => participationStatusKey(p.status)).slice(0, 3), [
      "creatorCampaigns.status.rejected",
      "creatorCampaigns.status.removed",
      "creatorCampaigns.status.closed",
    ])
  })

  it("abre a participação pela Marca quando há Vínculo, senão pela vitrine", () => {
    const linked = new Set([BRAND_A])

    assert.equal(participationHref(row("p1", "SELECTED"), linked), `/creator/campaigns/${PUBLIC}?marca=${BRAND_A}`)
    assert.equal(participationHref(row("p2", "AWAITING_LINK", { brandId: BRAND_B }), linked), `/creator/campaigns/${PUBLIC}`)
  })

  it("Marca suspensa nega o detalhe com aviso próprio", async () => {
    const { requestIn } = fake({
      [`${BRAND_A} GET /v1/gamification/creator/campaigns/${PUBLIC}`]: new ApiError(403, "brand_suspended"),
    })

    const error = await loadCreatorCampaign(requestIn, PUBLIC, BRAND_A).catch((e: unknown) => e)

    assert.equal(campaignLoadIssue(error), "suspended")
    assert.equal(campaignLoadIssue(new ApiError(404, "campaign_not_found")), "gone")
    assert.equal(campaignLoadIssue(new ApiError(503, "upstream_unavailable")), "retry")
  })
})
