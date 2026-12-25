import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { creatorShellRedirect } from "./creator-routing"
import type { CreatorRegistration } from "../api/creator-registration"

const active = { status: "active" } as CreatorRegistration
const incomplete = { status: "incomplete" } as CreatorRegistration

describe("creatorShellRedirect", () => {
  it("waits, without leaving the page, while the account is still loading", () => {
    assert.equal(creatorShellRedirect({ hasUser: false, signedOut: false, registration: undefined }), null)
  })
  it("sends a visitor who is not signed in to the login", () => {
    assert.equal(creatorShellRedirect({ hasUser: false, signedOut: true, registration: undefined }), "/login")
  })
  it("keeps the role restriction: a Brand account goes to its own app", () => {
    assert.equal(creatorShellRedirect({ hasUser: true, role: "brand", signedOut: false, registration: active }), "/dashboard")
  })
  it("sends an unregistered or incomplete Creator to the registration, but waits for it to load", () => {
    assert.equal(creatorShellRedirect({ hasUser: true, role: "creator", signedOut: false, registration: null }), "/creator/register")
    assert.equal(creatorShellRedirect({ hasUser: true, role: "creator", signedOut: false, registration: incomplete }), "/creator/register")
    assert.equal(creatorShellRedirect({ hasUser: true, role: "creator", signedOut: false, registration: undefined }), null)
  })
  it("leaves an active Creator on the page", () => {
    assert.equal(creatorShellRedirect({ hasUser: true, role: "creator", signedOut: false, registration: active }), null)
  })
})
