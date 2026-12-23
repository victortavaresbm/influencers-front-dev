import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { couponChoice, findCode, searchStoreCoupons, type CouponMatch } from "./coupon-search"

const match = (patch: Partial<CouponMatch> = {}): CouponMatch => ({ code: "LUIZA10", stores: [], assignedCreatorId: null, ...patch })

describe("coupon search", () => {
  it("asks for the typed code and tolerates a short answer", async () => {
    const calls: unknown[][] = []
    const request = async <T,>(...args: unknown[]) => {
      calls.push(args)
      return null as T
    }
    assert.deepEqual(await searchStoreCoupons(request, " Lu "), { items: [], unsupported: [], unavailable: [] })
    await searchStoreCoupons(request, "")
    assert.deepEqual(calls, [["GET", "/v1/sales/marca/store-coupons?q=Lu"], ["GET", "/v1/sales/marca/store-coupons"]])
  })

  it("blocks another Creator's code and a code the onboarding refuses", () => {
    assert.equal(couponChoice(match(), "ana"), "free")
    assert.equal(couponChoice(match({ assignedCreatorId: "ana" }), "ana"), "own")
    assert.equal(couponChoice(match({ assignedCreatorId: "bia" }), "ana"), "taken")
    assert.equal(couponChoice(match({ code: "LUIZA-10" }), "ana"), "invalid")
  })

  it("finds the exact code in any case", () => {
    const search = { items: [match({ code: "LUIZA" }), match()], unsupported: [], unavailable: [] }
    assert.equal(findCode(search, " luiza10 ")?.code, "LUIZA10")
    assert.equal(findCode(search, "LUI"), null)
    assert.equal(findCode(null, "LUIZA"), null)
  })
})
