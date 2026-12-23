import assert from "node:assert/strict"
import { test } from "node:test"
import { engagementRows, engagementWarnings, estimateMetric, roundEstimate, suggestedMinimum, targetPosition, type EstimateInput } from "./benchmarks"

const OPTIONS = [0, 0.5, 1, 2, 3.5, 5]

test("5% leaves most mega profiles out, and the suggestion is one half of them reach", () => {
  assert.deepEqual(engagementWarnings(5, ["mega"], ["instagram"]), [{ tierLabel: "Mega", network: "instagram", outOfTen: 7 }])
  assert.equal(engagementWarnings(5, ["mega"], ["tiktok"])[0].outOfTen, 9)
  assert.equal(suggestedMinimum(OPTIONS, ["mega"], ["instagram"]), 0.5)
  assert.equal(suggestedMinimum(OPTIONS, ["nano"], ["instagram"]), 2)
})

test("a reachable minimum has no warning, and 5% is fine for nano on Instagram", () => {
  assert.deepEqual(engagementWarnings(0.5, ["mega"], ["instagram"]), [])
  assert.deepEqual(engagementWarnings(5, ["nano"], ["instagram"]), [])
  assert.deepEqual(engagementWarnings(undefined, ["mega"], ["instagram"]), [])
})

test("the hardest combination comes first and sets the suggestion", () => {
  const warnings = engagementWarnings(2, ["nano", "mega"], ["instagram", "youtube"])
  assert.equal(warnings[0].outOfTen, 9)
  assert.equal(warnings[0].network, "youtube")
  assert.equal(suggestedMinimum(OPTIONS, ["nano", "mega"], ["instagram", "youtube"]), 0)
  assert.equal(engagementRows(["nano", "mega"], ["instagram", "youtube"]).length, 4)
})

test("no size or network chosen gives no reference", () => {
  assert.equal(suggestedMinimum(OPTIONS, [], ["instagram"]), null)
  assert.deepEqual(engagementRows(["mega"], []), [])
})

const config: EstimateInput = { tiers: ["micro"], networks: ["instagram"], creators: 10, posts: { min: 1, max: 2 } }

test("reach grows with creators and posts", () => {
  // 22 361 followers x 7.1% = 1 588 a post; 10 to 20 posts; half to one and a half.
  assert.deepEqual(estimateMetric("reach", config), { status: "range", basis: "study", range: { low: 7900, high: 48000 } })
  const double = estimateMetric("reach", { ...config, creators: 20 })
  assert.deepEqual(double, { status: "range", basis: "study", range: { low: 16000, high: 95000 } })
})

test("an 800 thousand revenue target is above what ten micro profiles deliver", () => {
  const estimate = estimateMetric("revenue", { ...config, averageTicket: 200 })
  assert.equal(estimate.status, "range")
  if (estimate.status !== "range") return
  assert.equal(estimate.basis, "assumption")
  assert.equal(targetPosition(800_000, estimate.range), "above")
})

test("says what is missing instead of guessing", () => {
  assert.deepEqual(estimateMetric("reach", { ...config, tiers: [] }), { status: "missing", missing: "tiers" })
  assert.deepEqual(estimateMetric("reach", { ...config, creators: undefined }), { status: "missing", missing: "creators" })
  assert.deepEqual(estimateMetric("revenue", config), { status: "missing", missing: "ticket" })
  assert.deepEqual(estimateMetric("replies", config), { status: "none" })
})

test("rounds to two significant digits", () => {
  assert.equal(roundEstimate(3.6), 4)
  assert.equal(roundEstimate(48_123), 48_000)
  assert.equal(targetPosition(5, { low: 10, high: 20 }), "below")
  assert.equal(targetPosition(20, { low: 10, high: 20 }), "inside")
})
