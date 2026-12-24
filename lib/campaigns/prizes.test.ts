import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError } from "../api/client"
import { deliverPrize, type BrandPrize, type OwnPrize } from "../api/prizes"
import { buildBrandPodium, buildOwnPodium, loadBrandPodium, loadOwnPodium, markDelivered, showsPodium } from "./prizes"

const prize = (over: Partial<BrandPrize> & Pick<BrandPrize, "id" | "position" | "kind">): BrandPrize => ({
  slot: 1,
  creator: { id: "cr1", name: "Ana Teste", photoUrl: null },
  amountCents: null,
  description: null,
  status: "PENDING_DELIVERY",
  deliveredAt: null,
  deliveredBy: null,
  ...over,
})

const cash = (id: string, position: number, slot = 1) =>
  prize({ id, position, slot, kind: "CASH", amountCents: 150000, status: "OWED" })
const physical = (id: string, position: number, slot = 2) =>
  prize({ id, position, slot, kind: "PHYSICAL", description: "Tênis" })

function fake(routes: Record<string, unknown>) {
  const calls: string[] = []
  const request = async <T,>(method: string, path: string) => {
    calls.push(`${method} ${path}`)
    const answer = routes[`${method} ${path}`]
    if (answer instanceof Error) throw answer
    return answer as T
  }
  return { calls, request }
}

describe("Pódio e Prêmios (front#182)", () => {
  it("fechado mostra o Pódio com os Prêmios de cada posição", async () => {
    const { calls, request } = fake({
      "GET /v1/gamification/marca/campaigns/c1/prizes": {
        prizes: [physical("p3", 2, 1), cash("p1", 1), prize({ id: "p2", position: 1, slot: 3, kind: "DIGITAL", description: "Licença" })],
      },
    })
    const podium = await loadBrandPodium(request, "c1")
    assert.equal(showsPodium("CLOSED"), true)
    assert.deepEqual(calls, ["GET /v1/gamification/marca/campaigns/c1/prizes"])
    assert.deepEqual(podium.map((entry) => entry.position), [1, 2])
    assert.deepEqual(podium[1].items.map((item) => item.id), ["p3"])
  })

  it("1º lugar com dinheiro e prêmio físico mostra os dois", () => {
    const [first] = buildBrandPodium([physical("p2", 1), cash("p1", 1)])
    assert.deepEqual(first.items.map((item) => [item.kind, item.amountCents, item.description]), [
      ["CASH", 150000, null],
      ["PHYSICAL", null, "Tênis"],
    ])
  })

  it("confirmar entrega pede confirmação e muda a situação", async () => {
    const podium = buildBrandPodium([physical("p2", 1)])
    assert.equal(podium[0].items[0].canDeliver, true)
    const { calls, request } = fake({
      "POST /v1/gamification/marca/prizes/p2/deliver": { id: "p2", status: "DELIVERED", deliveredAt: "2026-12-30T12:00:00Z", deliveredBy: "u1" },
    })
    // Nothing is sent until the Marca confirms in the dialog.
    assert.deepEqual(calls, [])
    const delivery = await deliverPrize(request, "p2")
    assert.deepEqual(calls, ["POST /v1/gamification/marca/prizes/p2/deliver"])
    const [after] = markDelivered(podium, delivery)
    assert.deepEqual([after.items[0].status, after.items[0].deliveredAt, after.items[0].canDeliver], ["DELIVERED", "2026-12-30T12:00:00Z", false])
  })

  it("dinheiro aparece como devido, sem botão de confirmar", () => {
    const [first] = buildBrandPodium([cash("p1", 1)])
    assert.deepEqual([first.items[0].status, first.items[0].canDeliver], ["OWED", false])
  })

  it("já entregue não oferece confirmar de novo", () => {
    const [first] = buildBrandPodium([physical("p2", 1)].map((p) => ({ ...p, status: "DELIVERED" as const, deliveredAt: "2026-12-30T12:00:00Z" })))
    assert.equal(first.items[0].canDeliver, false)
  })

  it("Creator vê os próprios Prêmios e a situação", async () => {
    const own: OwnPrize[] = [
      { id: "o1", position: 1, kind: "CASH", amountCents: 150000, description: null, status: "OWED", deliveredAt: null },
      { id: "o2", position: 1, kind: "PHYSICAL", amountCents: null, description: "Tênis", status: "DELIVERED", deliveredAt: "2026-12-30T12:00:00Z" },
    ]
    const { request } = fake({ "GET /v1/gamification/me/participations/pa1/prizes": { prizes: own } })
    const [first] = await loadOwnPodium(request, "pa1")
    assert.deepEqual(first.items.map((item) => [item.kind, item.status]), [["CASH", "OWED"], ["PHYSICAL", "DELIVERED"]])
    assert.equal(buildOwnPodium(own)[0].items.some((item) => item.canDeliver), false)
  })

  it("Creator fora da lista (404) não vê a seção nem erro", async () => {
    const { request } = fake({ "GET /v1/gamification/me/participations/pa1/prizes": new ApiError(404, "participation_not_found") })
    assert.deepEqual(await loadOwnPodium(request, "pa1"), [])
  })

  it("outro erro do Creator sobe para a tela", async () => {
    const { request } = fake({ "GET /v1/gamification/me/participations/pa1/prizes": new ApiError(500, "boom") })
    await assert.rejects(loadOwnPodium(request, "pa1"))
  })

  it("em apuração não mostra Pódio", () => {
    assert.equal(showsPodium("COUNTING"), false)
    // A cancelled Campaign keeps the Ranking LIVE: no Pódio either.
    assert.equal(showsPodium("LIVE"), false)
  })

  it("sem Pódio configurado não mostra a seção", async () => {
    const { request } = fake({ "GET /v1/gamification/marca/campaigns/c1/prizes": { prizes: [] } })
    assert.deepEqual(await loadBrandPodium(request, "c1"), [])
    const none = fake({ "GET /v1/gamification/marca/campaigns/c1/prizes": null })
    assert.deepEqual(await loadBrandPodium(none.request, "c1"), [])
  })

  it("Creator sem nome público aparece como removido", () => {
    const [first] = buildBrandPodium([prize({ id: "p", position: 1, kind: "DIGITAL", description: "x", creator: { id: "c", name: null, photoUrl: null } })])
    assert.deepEqual([first.items[0].creatorName, first.items[0].named], ["Creator removido", false])
  })
})
