import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { genericIntegrations } from "./integrations"

const items = [{ id: "instagram" }, { id: "tiktok" }, { id: "youtube" }]

describe("integrations list", () => {
  it("brand sees one YouTube card: the real one, not the generic one", () => {
    assert.deepEqual(genericIntegrations(items, "brand").map((i) => i.id), ["instagram", "tiktok"])
  })
  it("other roles keep the list", () => {
    assert.equal(genericIntegrations(items, "creator").length, 3)
  })
})
