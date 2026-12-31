import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { HttpMethod } from "./client"
import {
  COMMISSION_TERMS_PATH,
  commissionChange,
  formatRate,
  getCommissionTerms,
  parseRate,
  saveCommissionTerms,
  type CommissionTerms,
} from "./commission-terms"

function recorder(answer: unknown) {
  const calls: { method: HttpMethod; path: string; body?: unknown }[] = []
  const request = async <T>(method: HttpMethod, path: string, body?: unknown) => {
    calls.push({ method, path, body })
    return answer as T
  }
  return { calls, request }
}

const none: CommissionTerms = { defaultRate: null, base: "PROGRAM_ITEMS", effectiveAt: null }
const ten: CommissionTerms = { defaultRate: "10", base: "PROGRAM_ITEMS", effectiveAt: "2027-01-04T12:00:00Z" }

describe("parseRate", () => {
  it("reads a comma or a dot as decimal text with a dot", () => {
    for (const [typed, rate] of [["12,5", "12.5"], [" 12.50 ", "12.5"], ["0", "0"], ["0,00", "0"], ["007", "7"], ["100,00", "100"], ["0,05", "0.05"]]) {
      assert.equal(parseRate(typed), rate, typed)
    }
  })

  it("refuses what is outside 0 to 100, has more than 2 decimals or is not a number", () => {
    for (const typed of ["101", "100,01", "-1", "10,555", "", "  ", "10%", "1e2", "1,2,3", ",5", "10,"]) {
      assert.equal(parseRate(typed), null, typed)
    }
  })
})

describe("formatRate", () => {
  it("uses the decimal mark of the language", () => {
    assert.equal(formatRate("12.5", "pt"), "12,5%")
    assert.equal(formatRate("12.5", "es"), "12,5%")
    assert.equal(formatRate("12.5", "en"), "12.5%")
  })
})

describe("commissionChange", () => {
  it("tells the current and the new rate, and sends the base in force", () => {
    const current: CommissionTerms = { ...ten, base: "COUPON_ITEMS" }
    assert.deepEqual(commissionChange(current, { rate: "12,5", base: null }), {
      input: { defaultRate: "12.5", base: "COUPON_ITEMS" },
      rate: { from: "10", to: "12.5" },
      base: null,
    })
  })

  it("tells only the base when only the base changes", () => {
    assert.deepEqual(commissionChange(ten, { rate: null, base: "COUPON_ITEMS" }), {
      input: { defaultRate: "10", base: "COUPON_ITEMS" },
      rate: null,
      base: { from: "PROGRAM_ITEMS", to: "COUPON_ITEMS" },
    })
  })

  it("has nothing to tell when the values are those in force", () => {
    assert.deepEqual(commissionChange(ten, { rate: "10,00", base: "PROGRAM_ITEMS" }), {
      input: { defaultRate: "10", base: "PROGRAM_ITEMS" },
      rate: null,
      base: null,
    })
  })

  it("tells the first rate as coming from none", () => {
    assert.deepEqual(commissionChange(none, { rate: "0", base: null }), {
      input: { defaultRate: "0", base: "PROGRAM_ITEMS" },
      rate: { from: null, to: "0" },
      base: null,
    })
  })

  it("refuses an invalid rate, and a base without any rate", () => {
    for (const rate of ["101", "-1", "10,555", ""]) {
      assert.deepEqual(commissionChange(ten, { rate, base: null }), { invalid: true }, rate)
    }
    assert.deepEqual(commissionChange(none, { rate: null, base: "COUPON_ITEMS" }), { invalid: true })
  })
})

describe("the calls", () => {
  it("reads the terms in force", async () => {
    const { calls, request } = recorder(none)
    assert.deepEqual(await getCommissionTerms(request), none)
    assert.deepEqual(calls, [{ method: "GET", path: COMMISSION_TERMS_PATH, body: undefined }])
  })

  it("saves the rate together with the base", async () => {
    const { calls, request } = recorder(ten)
    await saveCommissionTerms(request, { defaultRate: "12.5", base: "COUPON_ITEMS" })
    assert.deepEqual(calls, [
      { method: "PUT", path: "/v1/finance/marca/commission-terms", body: { defaultRate: "12.5", base: "COUPON_ITEMS" } },
    ])
  })
})
