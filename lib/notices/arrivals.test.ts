import assert from "node:assert/strict"
import { test } from "node:test"
import type { Notice } from "../api/platform-notices"
import { newRequests, newestAt } from "./arrivals"

const notice = (id: string, createdAt: string, template = "application_received"): Notice => ({ id, template, payload: null, createdAt, readAt: null })
const old = notice("a", "2026-12-22T10:00:00Z")
const fresh = notice("b", "2026-12-22T10:05:00Z")

test("the notices already there on the first load make no sound", () => {
  assert.deepEqual(newRequests([fresh, old], null), [])
  assert.equal(newestAt([fresh, old], null), fresh.createdAt)
})

test("only what arrived after the last load counts, once", () => {
  assert.deepEqual(newRequests([fresh, old], old.createdAt), [fresh])
  assert.deepEqual(newRequests([fresh, old], newestAt([fresh, old], old.createdAt)), [])
})

test("the first notice of an empty list counts", () => {
  assert.deepEqual(newRequests([old], newestAt([], null)), [old])
})

test("a Campaign request counts, the other notices do not", () => {
  const request = notice("c", "2026-12-22T10:06:00Z", "campaign_participation_requested")
  assert.deepEqual(newRequests([request, notice("d", "2026-12-22T10:07:00Z", "campaign_full")], old.createdAt), [request])
})
