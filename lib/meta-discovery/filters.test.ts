import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { FOLLOWER_TIERS, INTERESTS, MAX_INTERESTS, stateCodes, toggleInterest } from "./filters"

describe("Meta discovery filter values", () => {
  it("offers only the follower tiers Meta accepts", () => {
    assert.deepEqual(FOLLOWER_TIERS, [0, 10000, 25000, 50000, 75000, 100000, 250000, 1000000])
  })

  it("lists Meta's 20 interests once each", () => {
    assert.equal(INTERESTS.length, 20)
    assert.equal(new Set(INTERESTS.map((i) => i.id)).size, 20)
  })

  it("prefixes a bare state with the only country", () => {
    assert.deepEqual(stateCodes(["sp", "BR-RJ"], ["br"]), ["BR-SP", "BR-RJ"])
  })

  it("leaves the state bare without exactly one country", () => {
    assert.deepEqual(stateCodes(["sp"], []), ["SP"])
    assert.deepEqual(stateCodes(["sp"], ["BR", "PT"]), ["SP"])
  })

  it("adds and removes an interest, up to the limit", () => {
    assert.deepEqual(toggleInterest(["BEAUTY"], "FASHION"), ["BEAUTY", "FASHION"])
    assert.deepEqual(toggleInterest(["BEAUTY", "FASHION"], "BEAUTY"), ["FASHION"])
    const full = INTERESTS.slice(0, MAX_INTERESTS).map((i) => i.id)
    assert.deepEqual(toggleInterest(full, INTERESTS[MAX_INTERESTS].id), full)
    assert.equal(toggleInterest(full, full[0]).length, MAX_INTERESTS - 1)
  })
})
