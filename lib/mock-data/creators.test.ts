import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { creatorFor } from "./creators"

describe("creatorFor", () => {
  it("gives a signed-in Creator an empty profile when no demo creator matches", () => {
    const creator = creatorFor({ id: "user_1", name: "Matheus Jost", email: "m@example.com", avatar: "MJ" })

    assert.equal(creator.id, "user_1")
    assert.equal(creator.name, "Matheus Jost")
    assert.equal(creator.avatar, "MJ")
    assert.deepEqual(creator.networks, [])
    assert.equal(creator.totalFollowers, 0)
  })

  it("gives an empty profile with no signed-in user", () => {
    const creator = creatorFor(null)

    assert.equal(creator.id, "")
    assert.deepEqual(creator.networks, [])
  })
})
