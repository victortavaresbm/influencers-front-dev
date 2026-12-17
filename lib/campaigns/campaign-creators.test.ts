import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { approveParticipation, listCampaignParticipations, removeParticipation, type MarcaParticipation } from "../api/participations"
import type { BrandCreator } from "../api/brand-creators"
import { applyStatus, buildCampaignCreators, creatorActions, seatsLabel, CREATOR_ACTION } from "./campaign-creators"

const VERAO = "c0000000-0000-4000-8000-000000000001"
const INVERNO = "c0000000-0000-4000-8000-000000000002"
const ANA = "11111111-1111-4111-8111-111111111111"
const BIA = "22222222-2222-4222-8222-222222222222"
const CAIO = "33333333-3333-4333-8333-333333333333"

function participation(overrides: Partial<MarcaParticipation> = {}): MarcaParticipation {
  return {
    id: "p-1",
    campaignId: VERAO,
    campaignName: "Campanha Verão",
    creatorId: ANA,
    status: "PARTICIPATING",
    reason: null,
    origin: "LINK",
    applicationId: null,
    entryApproved: true,
    createdAt: "2026-12-10T12:00:00Z",
    updatedAt: "2026-12-10T12:00:00Z",
    ...overrides,
  }
}

const CREATORS: BrandCreator[] = [
  { id: ANA, name: "Ana Teste", handles: { instagram: "@ana.teste" }, linkStatus: "active" },
  { id: BIA, name: "Bia Teste", handles: { tiktok: "@bia.teste" } },
  { id: CAIO, name: "Caio Teste", handles: {}, linkStatus: "active" },
]

function fakeRequest(answers: unknown[]) {
  const calls: { method: string; path: string }[] = []
  const request = async <T,>(method: string, path: string) => {
    calls.push({ method, path })
    return answers.shift() as T
  }
  return { calls, request }
}

describe("Creators da Campanha (front#132)", () => {
  it("mostra só pedidos e participantes desta Campanha", async () => {
    const items = [
      participation({ id: "p-1", creatorId: ANA }),
      participation({ id: "p-2", creatorId: BIA, status: "PENDING", origin: "APPLICATION", applicationId: "a-1", entryApproved: false }),
      participation({ id: "p-3", creatorId: CAIO, campaignId: INVERNO, campaignName: "Campanha Inverno" }),
      participation({ id: "p-4", creatorId: CAIO, status: "WITHDRAWN" }),
    ]
    const { calls, request } = fakeRequest([{ items, page: 0, size: 100, hasNext: false, seats: { taken: 1, max: 5 } }])
    const loaded = await listCampaignParticipations(request, VERAO)
    assert.equal(calls[0].path, `/v1/gamification/marca/participations?campaignId=${VERAO}&page=0&size=100`)
    const view = buildCampaignCreators(VERAO, loaded, CREATORS)
    assert.deepEqual(view.rows.map((row) => row.id), ["p-1", "p-2"])
    assert.deepEqual(view.rows.map((row) => row.name), ["Ana Teste", "Bia Teste"])
    assert.equal(view.rows[0].statusLabel, "Participando")
    assert.equal(view.rows[1].statusLabel, "Aguardando aprovação")
  })

  it("mostra vagas ocupadas contando quem aguarda o Vínculo", () => {
    const items = [
      participation({ id: "p-1", status: "PARTICIPATING" }),
      participation({ id: "p-2", creatorId: BIA, status: "AWAITING_LINK", entryApproved: false }),
      participation({ id: "p-3", creatorId: CAIO, status: "PENDING" }),
    ]
    const view = buildCampaignCreators(VERAO, { items, seats: { taken: 2, max: 3 } }, CREATORS)
    assert.equal(view.seats.taken, 2)
    assert.equal(seatsLabel(view.seats), "2 de 3 vagas ocupadas")
    assert.equal(view.rows.find((row) => row.id === "p-2")?.statusLabel, "Aguardando o Vínculo")
    assert.equal(seatsLabel({ taken: 2, max: null }), "2 vagas ocupadas, sem limite")
  })

  it("remover pede confirmação e libera a vaga na tela", async () => {
    const items = [participation({ id: "p-1", status: "PARTICIPATING" }), participation({ id: "p-2", creatorId: BIA, status: "AWAITING_LINK" })]
    const view = buildCampaignCreators(VERAO, { items, seats: { taken: 2, max: 2 } }, CREATORS)
    const actions = creatorActions(view.rows[0])
    assert.deepEqual(actions, ["remove"])
    assert.equal(CREATOR_ACTION.remove.confirm, true)
    const { calls, request } = fakeRequest([{ id: "p-1", campaignId: VERAO, status: "REMOVED" }])
    const answer = await removeParticipation(request, "p-1")
    assert.deepEqual(calls[0], { method: "POST", path: "/v1/gamification/marca/participations/p-1/remove" })
    const after = applyStatus(view, "p-1", answer.status)
    assert.equal(after.seats.taken, 1)
    assert.equal(seatsLabel(after.seats), "1 de 2 vagas ocupadas")
    assert.equal(after.rows[0].statusLabel, "Removido")
    assert.deepEqual(creatorActions(after.rows[0]), ["approve"])
  })

  it("recusado pode ser aprovado de volta", async () => {
    const view = buildCampaignCreators(VERAO, { items: [participation({ status: "REJECTED" })], seats: { taken: 0, max: 5 } }, CREATORS)
    assert.deepEqual(creatorActions(view.rows[0]), ["approve"])
    assert.equal(CREATOR_ACTION.approve.confirm, false)
    const { calls, request } = fakeRequest([{ id: "p-1", campaignId: VERAO, status: "SELECTED" }])
    const answer = await approveParticipation(request, "p-1")
    assert.equal(calls[0].path, "/v1/gamification/marca/participations/p-1/approve")
    const after = applyStatus(view, "p-1", answer.status)
    assert.equal(after.rows[0].statusLabel, "Selecionado")
    assert.equal(after.seats.taken, 1)
    assert.deepEqual(creatorActions(after.rows[0]), ["remove"])
  })

  it("borda: pedido sem entrada aprovada não oferece aprovar, só recusar", () => {
    const view = buildCampaignCreators(
      VERAO,
      { items: [participation({ status: "PENDING", entryApproved: false, origin: "APPLICATION", applicationId: "a-1" })], seats: { taken: 0, max: null } },
      [],
    )
    assert.deepEqual(creatorActions(view.rows[0]), ["reject"])
    // Without a name from identity, the row still shows.
    assert.equal(view.rows[0].name, "")
  })

  it("borda: Campanha terminada não oferece ações", () => {
    const view = buildCampaignCreators(VERAO, { items: [participation({ status: "CLOSED" }), participation({ id: "p-2", status: "PARTICIPATING" })], seats: { taken: 1, max: 2 } }, CREATORS)
    assert.deepEqual(view.rows.map((row) => row.id), ["p-2"])
    assert.deepEqual(creatorActions(view.rows[0], { readOnly: true }), [])
  })
})
