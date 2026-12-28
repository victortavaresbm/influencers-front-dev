import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError } from "../api/client"
import {
  EMPTY_TIKTOK_FORM,
  imageUsable,
  shareRows,
  tiktokFormError,
  tiktokProblem,
  tiktokProfileCost,
  tiktokProfilePath,
  tiktokSearchBody,
  tiktokSearchCost,
  toTikTokFilters,
} from "./search"

describe("tiktok creator search", () => {
  it("an empty form searches Brazil without other filters", () => {
    assert.deepEqual(toTikTokFilters(EMPTY_TIKTOK_FORM), { countries: ["BR"] })
  })

  it("sends the filters as the API takes them: engagement as a fraction, lists as arrays", () => {
    const f = toTikTokFilters({
      ...EMPTY_TIKTOK_FORM,
      text: "  fitness  ",
      country: "MX",
      minFollowers: "10000",
      maxFollowers: "500000",
      minAvgViews: "2000",
      minMedianViews: "1500",
      minEngagement: "3,5",
      audienceCountry: "BR",
      language: "es",
      contentLabelIds: ["11007001"],
      followerGenderRatio: "FEMALE_60",
      followerAge: "18-24",
      highlyResponsive: true,
      sortField: "ENGAGEMENT_RATE",
    })
    assert.deepEqual(f, {
      text: "fitness",
      countries: ["MX"],
      minFollowers: 10000,
      maxFollowers: 500000,
      minAvgViews: 2000,
      minMedianViews: 1500,
      minEngagement: 0.035,
      audienceCountries: ["BR"],
      languages: ["es"],
      contentLabelIds: ["11007001"],
      followerGenderRatio: "FEMALE_60",
      followerAge: "18-24",
      highlyResponsive: true,
      sortField: "ENGAGEMENT_RATE",
    })
  })

  it("drops what TikTok would refuse: quality filter in Europe, negative numbers", () => {
    const f = toTikTokFilters({ ...EMPTY_TIKTOK_FORM, country: "FR", highQualityContent: true, minFollowers: "-5", minEngagement: "abc" })
    assert.deepEqual(f, { countries: ["FR"] })
    assert.equal(toTikTokFilters({ ...EMPTY_TIKTOK_FORM, highQualityContent: true }).highQualityContent, true)
  })

  it("flags a follower range upside down before spending a search", () => {
    assert.match(tiktokFormError({ ...EMPTY_TIKTOK_FORM, minFollowers: "50000", maxFollowers: "1000" }) ?? "", /mín/)
    assert.equal(tiktokFormError({ ...EMPTY_TIKTOK_FORM, minFollowers: "1000", maxFollowers: "50000" }), null)
  })

  it("builds the body with the network and the cursor of the next page", () => {
    assert.deepEqual(tiktokSearchBody({ countries: ["BR"] }), { network: "tiktok", filters: { countries: ["BR"] } })
    assert.deepEqual(tiktokSearchBody({ countries: ["BR"] }, "2"), { network: "tiktok", filters: { countries: ["BR"] }, cursor: "2" })
  })

  it("opens a profile by handle on the tiktok network", () => {
    assert.equal(tiktokProfilePath("ana.fit"), "/v1/social-listening/marca/creators/ana.fit?network=tiktok")
  })
})

describe("tiktok signed images", () => {
  const now = Date.UTC(2026, 11, 28, 12)
  it("an image whose x-expires has passed is not shown", () => {
    assert.equal(imageUsable(`https://p16.tiktokcdn.com/a.jpeg?x-expires=${now / 1000 - 60}`, now), false)
    assert.equal(imageUsable(`https://p16.tiktokcdn.com/a.jpeg?x-expires=${now / 1000 + 3600}`, now), true)
  })

  it("no URL, a broken URL or none to read: placeholder, except a URL without expiry", () => {
    assert.equal(imageUsable(undefined, now), false)
    assert.equal(imageUsable("not a url", now), false)
    assert.equal(imageUsable("https://p16.tiktokcdn.com/a.jpeg", now), true)
  })
})

describe("tiktok profile view", () => {
  it("lists the largest shares first, with readable keys, as percentages", () => {
    assert.deepEqual(
      shareRows([
        { key: "Male", share: 0.2 },
        { key: "Female", share: 0.8 },
      ]),
      [
        { key: "Female", label: "Mulheres", percent: 80 },
        { key: "Male", label: "Homens", percent: 20 },
      ]
    )
    assert.deepEqual(shareRows(undefined), [])
  })

  it("says what a search and a profile cost: the free quota or the coin price", () => {
    assert.equal(tiktokSearchCost(true, {}), "gasta cota grátis")
    assert.equal(tiktokSearchCost(false, { tiktok_creator_search_page: 4 }), "cobra 4 coins")
    assert.equal(tiktokSearchCost(false, {}), "cobra coins")
    assert.equal(tiktokProfileCost(true, {}), "gasta 1 perfil grátis")
    assert.equal(tiktokProfileCost(false, { tiktok_creator_profile_open: 6 }), "cobra 6 coins")
  })
})

describe("tiktok problems", () => {
  it("not connected and reconnect point to Settings", () => {
    assert.equal(tiktokProblem(new ApiError(404, "tiktok_not_connected")).action, "settings")
    assert.equal(tiktokProblem(new ApiError(409, "tiktok_reconnect_required")).action, "settings")
  })

  it("a creator not on TikTok One offers the invitation", () => {
    const p = tiktokProblem(new ApiError(404, "creator_not_found"))
    assert.equal(p.invite, true)
    assert.match(p.message, /TikTok One/)
  })

  it("paused and daily limit say when they come back", () => {
    const retryAt = new Date(Date.now() + 3600_000).toISOString()
    assert.match(tiktokProblem(new ApiError(503, "tiktok_quota_exhausted", undefined, { retryAt }), "UTC").message, /Volta às \d\d:\d\d/)
    assert.match(tiktokProblem(new ApiError(429, "tiktok_daily_limit_reached", undefined, { retryAt }), "UTC").message, /Volta/)
  })

  it("names the filters TikTok refused", () => {
    const err = new ApiError(400, "invalid_filter", undefined, { detail: "TikTok does not accept these filters: country_codes, languages. Fix them and search again." })
    assert.match(tiktokProblem(err).message, /country_codes, languages/)
  })

  it("every TikTok code has its own message in Portuguese", () => {
    const codes = ["tiktok_not_connected", "tiktok_reconnect_required", "tiktok_permission_missing", "tiktok_quota_exhausted", "tiktok_daily_limit_reached", "tiktok_unavailable", "creator_not_found"]
    const messages = new Set(codes.map((c) => tiktokProblem(new ApiError(400, c)).message))
    assert.equal(messages.size, codes.length)
  })

  it("a failure that is not the API's still gets a message", () => {
    assert.ok(tiktokProblem(new Error("boom")).message.length > 10)
  })
})
