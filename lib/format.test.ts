import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { MISSING, formatAudience, formatBrl, formatBrlK, formatCompactPt, formatInteger, formatPercent, formatShort } from "./format"

const ALL = [formatShort, formatBrlK, formatInteger, formatCompactPt, formatAudience, formatPercent, (value?: number | null) => formatBrl(value)]
const space = (text: string) => text.replace(/ /g, " ")

describe("missing numbers", () => {
  it("shows a dash when there is no value", () => {
    assert.equal(MISSING, "—")
    for (const format of ALL) {
      for (const value of [undefined, null, NaN]) assert.equal(format(value), "—")
    }
  })

  it("keeps zero as zero when the value exists", () => {
    assert.equal(space(formatBrl(0, 2)), "R$ 0,00")
    assert.equal(space(formatBrl(0)), "R$ 0")
    assert.equal(formatShort(0), "0")
    assert.equal(formatInteger(0), "0")
    assert.equal(formatCompactPt(0), "0")
    assert.equal(formatAudience(0), "0")
    assert.equal(formatPercent(0), "0%")
    assert.equal(space(formatBrlK(0)), "R$ 0k")
  })

  it("formats present values like today", () => {
    const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(12500)
    assert.equal(formatCompactPt(12500), compact)
    assert.equal(formatShort(1_234_567), "1.2M")
    assert.equal(formatShort(12_500), "13k")
    assert.equal(formatShort(950), "950")
    assert.equal(space(formatBrl(12500)), "R$ 12.500")
    assert.equal(space(formatBrl(12.5, 2)), "R$ 12,50")
    assert.equal(formatAudience(1_250_000), "1,3 mi")
    assert.equal(formatAudience(12_500), "13k")
    assert.equal(formatAudience(950), "950")
    assert.equal(formatInteger(12500), "12.500")
    assert.equal(formatPercent(42), "42%")
    assert.equal(space(formatBrlK(12500)), "R$ 13k")
  })
})
