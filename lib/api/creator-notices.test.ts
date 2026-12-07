import { afterEach, describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, apiFetch, setTermsGate, type ApiContext } from "./client"
import { TERMS_ACCEPTANCE, acceptTerms, optInNotice, termsAcceptanceRequired } from "./creator-notices"
import type { CreatorRegistration } from "./creator-registration"
import { CREATOR_APP_HOME, registrationPath } from "../auth/creator-routing"

const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: null }
const NOW = new Date("2027-01-10T12:00:00Z")

const active: CreatorRegistration = {
  creatorId: "c-1",
  status: "active",
  pendingSteps: [],
  marketing: false,
  optIn: { status: "valid" },
}

function problem(status: number, code: string) {
  return new Response(JSON.stringify({ code, title: code }), { status, headers: { "Content-Type": "application/problem+json" } })
}

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } })
}

function scriptedFetch(responses: Response[]) {
  const calls: { method: string; path: string; body: unknown }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ method: init.method ?? "GET", path: new URL(url).pathname, body: init.body ? JSON.parse(String(init.body)) : undefined })
    const next = responses.shift()
    if (!next) throw new Error("unexpected request")
    return next
  }) as unknown as typeof fetch
  return { calls, impl }
}

describe("creator notices", () => {
  afterEach(() => setTermsGate(null))

  it("shows the reconnect banner with the deadline when optIn is lost", () => {
    const lapsesAt = "2027-01-15T12:00:00Z"
    assert.deepEqual(optInNotice({ status: "lost", lapsesAt }, NOW), { kind: "reconnect", lapsesAt })
    assert.equal(optInNotice({ status: "valid" }, NOW), null)
    assert.equal(optInNotice(undefined, NOW), null)
  })

  it("shows the blocked state after the deadline without logging the creator out", () => {
    const lapsed: CreatorRegistration = { ...active, optIn: { status: "lapsed" } }
    assert.deepEqual(optInNotice(lapsed.optIn, NOW), { kind: "blocked" })
    // The job may lag behind the deadline: past lapsesAt already reads as blocked.
    assert.deepEqual(optInNotice({ status: "lost", lapsesAt: "2027-01-10T12:00:00Z" }, NOW), { kind: "blocked" })
    // The registration stays active, so the Creator keeps the app.
    assert.equal(registrationPath(lapsed), CREATOR_APP_HOME)
  })

  it("opens the terms acceptance on terms_acceptance_required and retries after accepting", async () => {
    let asked = 0
    setTermsGate(async () => {
      asked++
      return true
    })
    const { calls, impl } = scriptedFetch([problem(403, "terms_acceptance_required"), json({ ok: true })])
    const result = await apiFetch<{ ok: boolean }>(ctx, "POST", "/v1/identity/me/brands/b-1/applications", { note: "hi" }, impl)
    assert.deepEqual(result, { ok: true })
    assert.equal(asked, 1)
    assert.equal(calls.length, 2)
    assert.deepEqual(calls[1], calls[0])

    // Declined (or no gate): the error reaches the caller and nothing is retried.
    setTermsGate(async () => false)
    const declined = scriptedFetch([problem(403, "terms_acceptance_required")])
    await assert.rejects(
      apiFetch(ctx, "GET", "/v1/identity/me/creator/registration", undefined, declined.impl),
      (err: unknown) => err instanceof ApiError && err.code === "terms_acceptance_required"
    )
    assert.equal(declined.calls.length, 1)

    // Other errors never open the acceptance.
    setTermsGate(async () => assert.fail("gate must not open"))
    await assert.rejects(apiFetch(ctx, "GET", "/v1/x", undefined, scriptedFetch([problem(403, "brand_access_denied")]).impl))
  })

  it("records acceptance of the current version only", async () => {
    assert.equal(termsAcceptanceRequired({ ...active, termsAcceptance: { required: true, version: "2027-01" } }), true)
    assert.equal(termsAcceptanceRequired({ ...active, termsAcceptance: { required: false } }), false)
    assert.equal(termsAcceptanceRequired(null), false)

    const accepted = { version: "2027-01", termsUrl: "https://t", privacyUrl: "https://p", publishedAt: "2027-01-01T00:00:00Z" }
    const { calls, impl } = scriptedFetch([json(accepted)])
    assert.deepEqual(await acceptTerms({ ...ctx, marcaId: "b0b0b0b0-0000-4000-8000-000000000000" }, "2027-01", impl), accepted)
    assert.deepEqual(calls, [{ method: "POST", path: TERMS_ACCEPTANCE, body: { version: "2027-01" } }])

    // A version that is no longer current is refused, so the screen reloads the terms.
    const outdated = scriptedFetch([problem(409, "terms_version_outdated")])
    await assert.rejects(
      acceptTerms(ctx, "2026-12", outdated.impl),
      (err: unknown) => err instanceof ApiError && err.code === "terms_version_outdated"
    )
  })
})
