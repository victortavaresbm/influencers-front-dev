import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError } from "../api/client"
import type { OwnParticipation, ParticipationStatus } from "../api/creator-campaigns"
import type { OwnRankingEntry, Ranking } from "../api/campaign-ranking"
import {
  closingDeadline,
  findRankedParticipation,
  hasOwnRanking,
  loadCampaignRanking,
  loadOwnRanking,
  ownRankingHref,
} from "./creator-ranking"

const CAMPAIGN = "c0000000-0000-4000-8000-000000000001"
const OTHER = "c0000000-0000-4000-8000-000000000002"

const part = (id: string, status: ParticipationStatus, campaignId = CAMPAIGN): OwnParticipation => ({
  id,
  campaignId,
  campaignName: "Campanha Teste",
  brandId: "b0000000-0000-4000-8000-000000000001",
  brandName: "Marca Teste",
  status,
  updatedAt: "2026-12-17T12:00:00Z",
})

const ranking = (overrides: Partial<Ranking<OwnRankingEntry>> = {}): Ranking<OwnRankingEntry> => ({
  status: "LIVE",
  closesAt: "2026-12-29T03:00:00Z",
  entries: [
    { position: 1, name: "Ana Teste", photoUrl: null, points: 120, isMe: false },
    { position: 2, name: "Bia Teste", photoUrl: null, points: 90, isMe: true },
  ],
  ...overrides,
})

// Answers by "METHOD path"; a value that is an Error is thrown.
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

const LIST = "GET /v1/gamification/me/participations"

describe("Ranking do Creator (front#180)", () => {
  it("participante vê a lista e a própria posição em destaque", async () => {
    const { calls, request } = fake({ "GET /v1/gamification/me/participations/p1/ranking": ranking() })
    const result = await loadOwnRanking(request, "p1")
    assert.equal(result.kind, "ready")
    if (result.kind !== "ready") return
    assert.deepEqual(result.view.rows.map((row) => [row.position, row.name, row.points, row.isMe]), [
      [1, "Ana Teste", 120, false],
      [2, "Bia Teste", 90, true],
    ])
    assert.equal(result.me?.position, 2)
    assert.equal(result.me?.points, 90)
    assert.deepEqual(calls, ["GET /v1/gamification/me/participations/p1/ranking"])
  })

  it("da página da Campanha acha a participação na lista e abre o Ranking por ela", async () => {
    const { calls, request } = fake({
      [LIST]: { items: [part("p9", "PARTICIPATING", OTHER), part("p1", "PARTICIPATING")] },
      "GET /v1/gamification/me/participations/p1/ranking": ranking(),
    })
    const result = await loadCampaignRanking(request, CAMPAIGN)
    assert.equal(result.kind, "ready")
    assert.deepEqual(calls, [LIST, "GET /v1/gamification/me/participations/p1/ranking"])
  })

  it("quem não participa vê o aviso, sem o Ranking", async () => {
    for (const status of ["PENDING", "AWAITING_LINK", "REJECTED", "WITHDRAWN", "LEFT", "REMOVED", "CLOSED"] as const) {
      const { calls, request } = fake({ [LIST]: { items: [part("p1", status)] } })
      assert.deepEqual(await loadCampaignRanking(request, CAMPAIGN), { kind: "hidden" })
      // Never asked for a Ranking it cannot have.
      assert.deepEqual(calls, [LIST])
    }
    const { request } = fake({ [LIST]: { items: [] } })
    assert.deepEqual(await loadCampaignRanking(request, CAMPAIGN), { kind: "hidden" })
    // The notice does not depend on taking part.
    assert.equal(closingDeadline("2026-12-28", new Date("2026-12-20T12:00:00Z")), "28/12/2026 às 23:59")
  })

  it("mostra Em apuração e Fechado", async () => {
    const counting = fake({ "GET /v1/gamification/me/participations/p1/ranking": ranking({ status: "COUNTING" }) })
    const closed = fake({ "GET /v1/gamification/me/participations/p1/ranking": ranking({ status: "CLOSED" }) })
    const a = await loadOwnRanking(counting.request, "p1")
    const b = await loadOwnRanking(closed.request, "p1")
    assert.equal(a.kind === "ready" && a.view.statusLabel, "Em apuração")
    assert.equal(b.kind === "ready" && b.view.statusLabel, "Fechado")
  })

  it("Campanha terminada abre o Ranking pelo histórico, mesmo sem Vínculo", async () => {
    const lists = { current: [], history: [part("p1", "PARTICIPATING"), part("p2", "LINK_ENDED", OTHER)] }
    assert.equal(findRankedParticipation(lists, CAMPAIGN)?.id, "p1")
    assert.equal(findRankedParticipation(lists, OTHER)?.id, "p2")
    // The link goes by the participation id, not by the Campaign detail.
    assert.equal(ownRankingHref("p1"), "/creator/participations/p1/ranking")
    assert.equal(ownRankingHref("a/b"), "/creator/participations/a%2Fb/ranking")
    assert.equal(hasOwnRanking(part("p1", "LINK_ENDED")), true)
    assert.equal(hasOwnRanking(part("p1", "LEFT")), false)
    assert.equal(hasOwnRanking(part("p1", "CLOSED")), false)
  })

  it("uma participação em andamento vale mais que a do histórico da mesma Campanha", () => {
    const lists = { current: [part("now", "PARTICIPATING")], history: [part("old", "LINK_ENDED")] }
    assert.equal(findRankedParticipation(lists, CAMPAIGN)?.id, "now")
  })

  it("404 do Ranking esconde a seção, sem erro na página", async () => {
    const notFound = new ApiError(404, "participation_not_found")
    const { request } = fake({ "GET /v1/gamification/me/participations/p1/ranking": notFound })
    assert.deepEqual(await loadOwnRanking(request, "p1"), { kind: "hidden" })
    const listed = fake({
      [LIST]: { items: [part("p1", "PARTICIPATING")] },
      "GET /v1/gamification/me/participations/p1/ranking": notFound,
    })
    assert.deepEqual(await loadCampaignRanking(listed.request, CAMPAIGN), { kind: "hidden" })
  })

  it("outros erros não são escondidos", async () => {
    const { request } = fake({ "GET /v1/gamification/me/participations/p1/ranking": new ApiError(500, "internal") })
    await assert.rejects(() => loadOwnRanking(request, "p1"), ApiError)
  })

  it("sem data de fim não mostra o aviso", () => {
    assert.equal(closingDeadline(null), null)
    assert.equal(closingDeadline(undefined), null)
    assert.equal(closingDeadline(""), null)
    assert.equal(closingDeadline("não é data"), null)
  })

  it("o aviso é o último dia às 23:59 e some depois que o Ranking fechou", () => {
    assert.equal(closingDeadline("2026-12-28T00:00:00Z", new Date("2026-12-28T20:00:00Z")), "28/12/2026 às 23:59")
    // 29/12 03:00Z is the close: from then on nothing to announce.
    assert.equal(closingDeadline("2026-12-28", new Date("2026-12-29T02:59:00Z")), "28/12/2026 às 23:59")
    assert.equal(closingDeadline("2026-12-28", new Date("2026-12-29T03:00:00Z")), null)
  })

  it("Campanha cancelada: o Creator vê Cancelada, sem data de fechamento (gamification#123)", async () => {
    const path = "GET /v1/gamification/me/participations/p1/ranking"
    for (const campaignStatus of ["CANCELLED"] as const) {
      const { request } = fake({ [path]: ranking({ campaignStatus }) })
      const result = await loadOwnRanking(request, "p1")
      assert.equal(result.kind, "ready")
      if (result.kind !== "ready") return
      assert.equal(result.view.statusLabel, "Cancelada")
      assert.doesNotMatch(result.view.notice ?? "", /fecha em/)
      assert.equal(result.view.rows.length, 2)
    }
  })

  it("Campanha não cancelada, ou resposta sem campaignStatus, segue como antes", async () => {
    const path = "GET /v1/gamification/me/participations/p1/ranking"
    for (const campaignStatus of [undefined, "RUNNING", "OPEN"] as const) {
      const { request } = fake({ [path]: ranking({ campaignStatus }) })
      const result = await loadOwnRanking(request, "p1")
      assert.equal(result.kind, "ready")
      if (result.kind !== "ready") return
      assert.equal(result.view.statusLabel, "Aberto")
      assert.match(result.view.notice ?? "", /fecha em/)
    }
  })
})
