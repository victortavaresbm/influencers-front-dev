import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { creatorLabel, listBrandCreators } from "./brand-creators"
import { MAX_INVITES, addInvites, createCreatorList, deleteCreatorList, listCreatorLists } from "./creator-lists"

function stub(...answers: unknown[]) {
  const calls: unknown[][] = []
  const request = async <T,>(...args: unknown[]) => {
    calls.push(args)
    return answers.shift() as T
  }
  return { calls, request }
}

describe("creator lists", () => {
  it("lists, saves and deletes", async () => {
    const { calls, request } = stub(null, {}, undefined)
    assert.deepEqual(await listCreatorLists(request), [])
    await createCreatorList(request, "VIP", ["a"])
    await deleteCreatorList(request, "x/1")
    assert.deepEqual(calls, [
      ["GET", "/v1/gamification/marca/creator-lists"],
      ["POST", "/v1/gamification/marca/creator-lists", { name: "VIP", creatorIds: ["a"] }],
      ["DELETE", "/v1/gamification/marca/creator-lists/x%2F1"],
    ])
  })

  it("adds a list to the invites without repeating and within the limit", () => {
    assert.deepEqual(addInvites(["a", "b"], ["b", "c"]), ["a", "b", "c"])
    assert.equal(addInvites([], Array.from({ length: MAX_INVITES + 5 }, (_, index) => String(index))).length, MAX_INVITES)
  })
})

describe("the Brand's Creators", () => {
  it("follows every page", async () => {
    const { calls, request } = stub({ creators: [{ id: "1", name: "Ana", handles: {} }], nextCursor: "c 2" }, { creators: [{ id: "2", name: "", handles: { tiktok: "@bia" } }] })
    const { creators, complete } = await listBrandCreators(request)
    assert.equal(complete, true)
    assert.deepEqual(creators.map(creatorLabel), ["Ana", "@bia"])
    assert.equal(calls[1][1], "/v1/identity/marca/creators?limit=100&cursor=c%202")
  })
})
