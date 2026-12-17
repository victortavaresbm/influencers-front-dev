import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type HttpMethod } from "./client"
import { listOpportunities, type RequestIn } from "./creator-campaigns"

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

describe("Campanhas reais do Creator", () => {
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
})
