import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { getBrandRanking, getOwnRanking, type BrandRankingEntry, type Ranking } from "../api/campaign-ranking"
import { formatDeadlineBR } from "../dates"
import { buildRankingView, REMOVED_CREATOR, showsRankingTab } from "./campaign-ranking"

const CAMPAIGN = "c0000000-0000-4000-8000-000000000001"
const ANA = "11111111-1111-4111-8111-111111111111"
const BIA = "22222222-2222-4222-8222-222222222222"
const CAIO = "33333333-3333-4333-8333-333333333333"

// The Campaign ends on 28/12/2026: the server answers the midnight after it,
// 00:00 of the 29th in Brasília (UTC-3).
const CLOSES_AT = "2026-12-29T03:00:00Z"

function ranking(overrides: Partial<Ranking<BrandRankingEntry>> = {}): Ranking<BrandRankingEntry> {
  return {
    status: "LIVE",
    closesAt: CLOSES_AT,
    entries: [
      { position: 1, creatorId: ANA, name: "Ana Teste", photoUrl: "https://img.test/ana.png", points: 120 },
      { position: 2, creatorId: BIA, name: "Bia Teste", photoUrl: null, points: 90 },
    ],
    ...overrides,
  }
}

describe("Ranking da Campanha (front#179)", () => {
  it("mostra posição, nome, foto e pontos na ordem do servidor", () => {
    // Out of order on purpose: the client never sorts nor adds up.
    const view = buildRankingView(
      ranking({
        entries: [
          { position: 1, creatorId: BIA, name: "Bia Teste", photoUrl: "https://img.test/bia.png", points: 5 },
          { position: 2, creatorId: ANA, name: "Ana Teste", photoUrl: null, points: 50 },
        ],
      }),
    )
    assert.deepEqual(
      view.rows.map((row) => [row.position, row.name, row.photoUrl, row.points]),
      [
        [1, "Bia Teste", "https://img.test/bia.png", 5],
        [2, "Ana Teste", null, 50],
      ],
    )
  })

  it("aberto mostra O Ranking fecha em <fim>; estornos depois disso não mudam a classificação", () => {
    const view = buildRankingView(ranking())
    assert.equal(view.statusLabel, "Aberto")
    assert.equal(
      view.notice,
      "O Ranking fecha em 28/12/2026 às 23:59. Estornos depois disso não mudam a classificação.",
    )
  })

  it("só o aviso de fechamento do Ranking aberto pode ser omitido por quem já o mostra", () => {
    assert.equal(buildRankingView(ranking()).announcesClosing, true)
    assert.equal(buildRankingView(ranking({ closesAt: null })).announcesClosing, false)
    assert.equal(buildRankingView(ranking({ status: "COUNTING" })).announcesClosing, false)
    assert.equal(buildRankingView(ranking({ status: "CLOSED" })).announcesClosing, false)
    assert.equal(buildRankingView(ranking(), "CANCELLED").announcesClosing, false)
    assert.equal(buildRankingView(ranking(), "ARCHIVED").announcesClosing, false)
  })

  it("o fim é o último dia, não o dia seguinte", () => {
    assert.equal(formatDeadlineBR(CLOSES_AT), "28/12/2026 às 23:59")
    // Not at midnight: shown as it is.
    assert.equal(formatDeadlineBR("2026-12-28T15:30:00Z"), "28/12/2026 às 12:30")
    assert.equal(formatDeadlineBR(null), "")
    assert.equal(formatDeadlineBR("not a date"), "")
  })

  it("mostra Em apuração e Fechado conforme o servidor", () => {
    const counting = buildRankingView(ranking({ status: "COUNTING" }))
    assert.equal(counting.statusLabel, "Em apuração")
    assert.doesNotMatch(counting.notice ?? "", /O Ranking fecha em/)
    const closed = buildRankingView(ranking({ status: "CLOSED" }))
    assert.equal(closed.statusLabel, "Fechado")
    assert.doesNotMatch(closed.notice ?? "", /O Ranking fecha em/)
  })

  it("sem data de fim não mostra o aviso", () => {
    assert.equal(buildRankingView(ranking({ closesAt: null })).notice, null)
  })

  it("Creator sem nome aparece como Creator removido, com avatar neutro", () => {
    const view = buildRankingView(
      ranking({
        entries: [
          { position: 1, creatorId: ANA, name: null, photoUrl: null, points: 10 },
          { position: 2, creatorId: BIA, name: "   ", photoUrl: null, points: 5 },
          { position: 3, creatorId: CAIO, name: "Caio Teste", photoUrl: null, points: 0 },
        ],
      }),
    )
    assert.deepEqual(view.rows.map((row) => [row.name, row.named]), [
      [REMOVED_CREATOR, false],
      [REMOVED_CREATOR, false],
      ["Caio Teste", true],
    ])
    assert.equal(REMOVED_CREATOR, "Creator removido")
  })

  it("cancelada não mostra Aberto nem o aviso de fechamento, mesmo com LIVE e closesAt", () => {
    for (const status of ["LIVE", "COUNTING", "CLOSED"] as const) {
      const view = buildRankingView(ranking({ status }), "CANCELLED")
      assert.equal(view.statusLabel, "Cancelada")
      assert.equal(view.notice, "Campanha cancelada: o Ranking não fecha.")
    }
  })

  it("arquivada com Ranking LIVE não mostra Aberto nem aviso; arquivada fechada segue o servidor", () => {
    const live = buildRankingView(ranking({ status: "LIVE" }), "ARCHIVED")
    assert.equal(live.statusLabel, "Arquivada")
    assert.doesNotMatch(live.notice ?? "", /fecha em/)
    assert.equal(buildRankingView(ranking({ status: "CLOSED" }), "ARCHIVED").statusLabel, "Fechado")
    assert.equal(buildRankingView(ranking({ status: "COUNTING" }), "ARCHIVED").statusLabel, "Em apuração")
  })

  it("Campanha em andamento segue o servidor", () => {
    assert.equal(buildRankingView(ranking(), "RUNNING").statusLabel, "Aberto")
  })

  it("Campanha em rascunho não mostra a aba", () => {
    assert.equal(showsRankingTab("DRAFT"), false)
    for (const status of ["OPEN", "RUNNING", "FINISHED", "CANCELLED", "ARCHIVED"]) assert.equal(showsRankingTab(status), true)
  })

  it("marca a própria linha na rota do Creator, sem id de ninguém", () => {
    const view = buildRankingView({
      status: "LIVE",
      closesAt: null,
      entries: [
        { position: 1, name: "Ana Teste", photoUrl: null, points: 9, isMe: false },
        { position: 2, name: "Bia Teste", photoUrl: null, points: 3, isMe: true },
      ],
    })
    assert.deepEqual(view.rows.map((row) => [row.key, row.isMe]), [["1", false], ["2", true]])
  })

  it("chama as rotas da Marca e do Creator", async () => {
    const calls: string[] = []
    const request = async <T,>(method: string, path: string) => {
      calls.push(`${method} ${path}`)
      return ranking() as T
    }
    await getBrandRanking(request, CAMPAIGN)
    await getOwnRanking(request, "p/1")
    assert.deepEqual(calls, [
      `GET /v1/gamification/marca/campaigns/${CAMPAIGN}/ranking`,
      "GET /v1/gamification/me/participations/p%2F1/ranking",
    ])
  })
})
