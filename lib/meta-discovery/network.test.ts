import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError } from "../api/client"
import { balanceOf, type CreatorFilters } from "./api"
import { PRICE_ACTION, PROFILE_PRICE_ACTION, discoveryTitle, profileCost, searchCost, formatClock, priceLabel, searchBody, searchProblem, switchNetwork, youtubeNotices } from "./network"

describe("network switch", () => {
  it("switching to youtube clears results and instagram-only filters", () => {
    const filters: CreatorFilters = { text: "inglês", gender: "female", states: ["SP"], countries: ["BR"], minFollowers: 2000 }
    const next = switchNetwork({ network: "instagram", filters, creators: [{ id: "1" }] }, "youtube")
    assert.equal(next.network, "youtube")
    assert.deepEqual(next.filters, { text: "inglês", countries: ["BR"], minFollowers: 2000 })
    assert.deepEqual(next.creators, [])
  })

  it("switching back keeps the shared filters and clears results again", () => {
    const next = switchNetwork({ network: "youtube", filters: { text: "x", language: "pt", minAvgViews: 5 }, creators: [{ id: "1" }] }, "instagram")
    assert.deepEqual(next.filters, { text: "x" })
    assert.deepEqual(next.creators, [])
  })

  it("choosing the same network changes nothing", () => {
    const state = { network: "youtube" as const, filters: { text: "x" }, creators: [{ id: "1" }] }
    assert.equal(switchNetwork(state, "youtube"), state)
  })

  it("youtube search body carries network and only youtube filters", () => {
    const filters: CreatorFilters = { text: "a", gender: "female", verifiedOnly: true, language: "pt", minEngagement: 0.03, minAvgViews: 1000, interests: ["BEAUTY"] }
    assert.deepEqual(searchBody("youtube", filters), {
      network: "youtube",
      filters: { text: "a", language: "pt", minEngagement: 0.03, minAvgViews: 1000, interests: ["BEAUTY"] },
    })
  })

  it("instagram search body drops youtube-only filters", () => {
    assert.deepEqual(searchBody("instagram", { text: "a", language: "pt", minAvgViews: 1 }), { network: "instagram", filters: { text: "a" } })
  })

  it("next page sends cursor and network", () => {
    assert.deepEqual(searchBody("youtube", { text: "a" }, "CUR"), { network: "youtube", filters: { text: "a" }, cursor: "CUR" })
  })

  it("flags the partial youtube filters that apply after the search", () => {
    assert.deepEqual(youtubeNotices({ countries: ["BR"], minFollowers: 1, interests: ["X"], text: "a" }).sort(), ["countries", "followers", "interests"])
    assert.deepEqual(youtubeNotices({ text: "a" }), [])
  })
})

describe("search problems", () => {
  const retryAt = "2026-12-18T09:30:00Z"
  const problem = (status: number, code: string, extra: Record<string, unknown> = {}) => new ApiError(status, code, code, { detail: "x", ...extra })

  it("formats the clock of retryAt", () => {
    assert.equal(formatClock(retryAt, "UTC"), "09:30")
  })

  it("maps youtube_not_connected to a settings shortcut", () => {
    const p = searchProblem(problem(409, "youtube_not_connected"), "UTC")
    assert.ok(p)
    assert.equal(p.action, "settings")
    assert.match(p.message, /YouTube/)
  })

  it("maps youtube_reconnect_required to a settings shortcut", () => {
    assert.equal(searchProblem(problem(409, "youtube_reconnect_required"), "UTC")?.action, "settings")
  })

  it("maps youtube_quota_exhausted with the time it comes back", () => {
    const p = searchProblem(problem(503, "youtube_quota_exhausted", { retryAt }), "UTC")
    assert.match(p!.message, /volta às 09:30/)
  })

  it("maps discovery_rate_limited with the time to try again", () => {
    const p = searchProblem(problem(429, "discovery_rate_limited", { retryAt }), "UTC")
    assert.match(p!.message, /depois de 09:30/)
  })

  it("keeps working when retryAt is missing and ignores other codes", () => {
    assert.ok(searchProblem(problem(503, "youtube_quota_exhausted"), "UTC"))
    assert.match(searchProblem(problem(400, "invalid_filter"), "UTC")!.message, /filtro/)
    assert.equal(searchProblem(problem(400, "invalid_request"), "UTC"), null)
    assert.equal(searchProblem(new Error("x"), "UTC"), null)
  })
})

describe("price and balance", () => {
  it("brand lead balance shows shared free quota", () => {
    const b = balanceOf({ coinBalance: 0, freeQuota: { searchesLeft: 3, profilesLeft: 2 } })
    assert.deepEqual(b, { kind: "quota", searchesLeft: 3, profilesLeft: 2 })
  })

  it("prices each network by its own action", () => {
    assert.equal(PRICE_ACTION.instagram, "creator_search_page")
    assert.equal(PRICE_ACTION.youtube, "youtube_creator_search_page")
    const prices = { creator_search_page: 8, youtube_creator_search_page: 12 }
    assert.equal(priceLabel(prices, "youtube"), "12 coins")
    assert.equal(priceLabel(prices, "instagram"), "8 coins")
    assert.equal(priceLabel({}, "youtube"), null)
  })
})

describe("QA do YouTube: título, custo e preço do perfil", () => {
  it("o título da tela segue a rede", () => {
    assert.equal(discoveryTitle("instagram"), "Descoberta · Meta (real)")
    assert.equal(discoveryTitle("youtube"), "Descoberta · YouTube (real)")
  })

  it("cota grátis só aparece com saldo de cota conhecido; antes disso cobra coins", () => {
    const prices = { youtube_creator_search_page: 5 }
    assert.equal(searchCost(null, prices, "youtube"), "cobra 5 coins")
    assert.equal(searchCost(null, {}, "youtube"), "cobra coins")
    assert.equal(searchCost({ kind: "coins", coins: 9 }, prices, "youtube"), "cobra 5 coins")
    assert.equal(searchCost({ kind: "quota", searchesLeft: 3, profilesLeft: 3 }, prices, "youtube"), "gasta cota grátis")
  })

  it("o botão do perfil mostra o preço youtube_creator_profile_open", () => {
    assert.equal(PROFILE_PRICE_ACTION.youtube, "youtube_creator_profile_open")
    assert.equal(profileCost(true, {}), "gasta 1 perfil grátis")
    assert.equal(profileCost(false, { youtube_creator_profile_open: 12 }), "cobra 12 coins")
    assert.equal(profileCost(false, {}), "cobra coins")
  })
})
