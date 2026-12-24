import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, buildRequest, type HttpMethod } from "./client"
import {
  canClaim,
  pointsFor,
  claimBody,
  claimCustomDelivery,
  deliveryErrorKey,
  listCustomDeliveries,
  withClaim,
  type CustomDelivery,
  type DeliveryClaim,
} from "./custom-deliveries"

const BRAND = "0193a1b2-0000-7000-8000-000000000001"
const CAMPAIGN = "0193a1b2-0000-7000-8000-0000000000c1"

const claim = (status: DeliveryClaim["status"]): DeliveryClaim => ({
  id: "0193a1b2-0000-7000-8000-0000000000d1",
  campaignId: null,
  status,
  claimedAt: "2026-12-24T12:00:00Z",
  decidedAt: status === "PENDING" ? null : "2026-12-24T13:00:00Z",
})

const delivery = (lastClaim: DeliveryClaim | null, campaigns: CustomDelivery["campaigns"] = [], factTypeKey = "custom_delivery_1"): CustomDelivery => ({
  factTypeKey,
  name: "Gravar depoimento",
  points: 50,
  lastClaim,
  campaigns,
})

type Call = { method: HttpMethod; path: string; body?: unknown }

function recorder(answer: unknown) {
  const calls: Call[] = []
  const request = async <T,>(method: HttpMethod, path: string, body?: unknown): Promise<T> => {
    calls.push({ method, path, body })
    return answer as T
  }
  return { calls, request }
}

describe("Entregas personalizadas do Creator", () => {
  it("mostra os pontos da Entrega sem Campanha e os da Regra com Campanha", () => {
    const campaigns = [
      { id: CAMPAIGN, name: "Verão", points: 120 },
      { id: "0193a1b2-0000-7000-8000-0000000000c2", name: "Inverno", points: 0 },
    ]
    const row = delivery(null, campaigns)
    assert.equal(pointsFor(row, null), 50)
    assert.equal(pointsFor(row, CAMPAIGN), 120)
    // A Regra of zero points is a value, not a missing one.
    assert.equal(pointsFor(row, "0193a1b2-0000-7000-8000-0000000000c2"), 0)
    // A Campaign that is not on offer falls back to the Entrega's own points.
    assert.equal(pointsFor(row, "0193a1b2-0000-7000-8000-0000000000ff"), 50)
  })


  it("lista as Entregas da Marca com a situação do servidor", async () => {
    const rows = [delivery(null), delivery(claim("CONFIRMED"))]
    const { calls, request } = recorder(rows)
    assert.deepEqual(await listCustomDeliveries(request), rows)
    assert.deepEqual(calls.map((c) => [c.method, c.path]), [["GET", "/v1/gamification/creator/custom-deliveries"]])
    // The creator class acts inside one Marca: the request must carry it.
    const { init } = buildRequest({ baseUrl: "https://api.example.com", token: "tok", marcaId: BRAND }, "GET", calls[0].path)
    assert.equal((init.headers as Record<string, string>)["X-Marca-Id"], BRAND)
    assert.deepEqual(await listCustomDeliveries(async <T,>() => null as T), [])
  })

  it("sinaliza com comentário e link opcionais", async () => {
    const { calls, request } = recorder(claim("PENDING"))
    const sent = await claimCustomDelivery(request, "custom delivery/1", { note: "  Gravei hoje  ", link: " https://exemplo.com/v ", campaignId: CAMPAIGN })
    assert.equal(sent.status, "PENDING")
    assert.deepEqual(calls[0], {
      method: "POST",
      path: "/v1/gamification/creator/custom-deliveries/custom%20delivery%2F1/claims",
      body: { note: "Gravei hoje", linkUrl: "https://exemplo.com/v", campaignId: CAMPAIGN },
    })
    // Everything is optional: blanks are left out, not sent empty.
    assert.deepEqual(claimBody({ note: "   ", link: "", campaignId: "" }), {})
    assert.deepEqual(claimBody({ note: "só o texto", link: "", campaignId: null }), { note: "só o texto" })
  })

  it("oferece as Campanhas que o servidor devolve e a opção nenhuma", () => {
    // The screen offers exactly the server's list (plus "nenhuma", the empty
    // choice): the claim without a Campaign carries no campaignId.
    const choices = [{ id: CAMPAIGN, name: "Verão", points: 120 }]
    assert.deepEqual(delivery(null, choices).campaigns, choices)
    assert.equal("campaignId" in claimBody({ note: "", link: "", campaignId: "" }), false)
    assert.equal(claimBody({ note: "", link: "", campaignId: CAMPAIGN }).campaignId, CAMPAIGN)
  })

  it("pendente e confirmada não mostram o botão de sinalizar", () => {
    assert.equal(canClaim(delivery(claim("PENDING"))), false)
    assert.equal(canClaim(delivery(claim("CONFIRMED"))), false)
    assert.equal(canClaim(delivery(null)), true)
  })

  it("recusada mostra a recusa e deixa sinalizar de novo", () => {
    const refused = delivery(claim("REJECTED"))
    assert.equal(canClaim(refused), true)
    assert.equal(refused.lastClaim?.status, "REJECTED")
    // Signaling again replaces the refusal with the new pending claim.
    const again = withClaim([refused, delivery(null, [], "custom_delivery_2")], refused.factTypeKey, claim("PENDING"))
    assert.equal(again[0].lastClaim?.status, "PENDING")
    assert.equal(canClaim(again[0]), false)
    assert.equal(again[1].lastClaim, null)
  })

  it("409 e 422 viram texto em português", () => {
    for (const code of [
      "delivery_claim_pending",
      "delivery_already_confirmed",
      "link_required",
      "opt_in_lapsed",
      "invalid_delivery_claim",
      "invalid_delivery_campaign",
      "delivery_not_found",
    ]) {
      assert.notEqual(deliveryErrorKey(code), null, code)
    }
    assert.equal(deliveryErrorKey("delivery_claim_pending"), "creatorDeliveries.error.pending")
    assert.equal(deliveryErrorKey("invalid_delivery_claim"), "creatorDeliveries.error.invalidClaim")
    assert.equal(deliveryErrorKey("outro_codigo"), null)
    assert.equal(deliveryErrorKey("toString"), null)
    // The code comes from problem+json: it is what the gateway client keeps.
    assert.equal(new ApiError(409, "opt_in_lapsed").code, "opt_in_lapsed")
  })
})
