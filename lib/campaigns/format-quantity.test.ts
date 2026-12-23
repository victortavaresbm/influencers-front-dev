import assert from "node:assert/strict"
import { test } from "node:test"
import { isFree, isInverted, postsPerCreator, quantityRange, quantityText } from "./format-quantity"

test("reads the range, and the older single quantity as exact", () => {
  assert.deepEqual(quantityRange({ minQuantity: 1, maxQuantity: 3, quantity: 3 }), { min: 1, max: 3 })
  assert.deepEqual(quantityRange({ maxQuantity: 3 }), { min: undefined, max: 3 })
  assert.deepEqual(quantityRange({ quantity: 2 }), { min: 2, max: 2 })
  assert.equal(isFree(quantityRange({})), true)
  assert.equal(isFree(quantityRange({ quantity: 0 })), true)
})

test("says it in words", () => {
  assert.deepEqual([{ min: 1, max: 3 }, { min: 2, max: 2 }, { max: 4 }, { min: 2 }, {}].map(quantityText), ["1 a 3", "2", "até 4", "a partir de 2", "livre"])
  assert.equal(isInverted({ min: 3, max: 1 }), true)
  assert.equal(isInverted({ min: 3 }), false)
})

test("sums what one Creator posts", () => {
  assert.deepEqual(postsPerCreator([{ format: "reels", minQuantity: 1, maxQuantity: 3 }, { format: "stories" }]), { min: 2, max: 4 })
  assert.deepEqual(postsPerCreator(undefined), { min: 1, max: 1 })
})
