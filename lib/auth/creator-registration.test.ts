import { describe, it } from "node:test"
import assert from "node:assert/strict"
import type { ApiContext } from "../api/client"
import {
  CREATOR_REGISTRATION,
  REGISTRATION_CONSENTS,
  consentsMissing,
  loadCreatorRegistration,
  recordConsents,
  toConsents,
  type CreatorRegistration,
} from "../api/creator-registration"
import { toBrandUser, toCreatorUser } from "./brand-user"
import {
  accountSide,
  afterRegistrationPath,
  afterSignUpUrl,
  inviteFrom,
  keepInvite,
  keepReturn,
  pendingInvite,
  registrationPath,
  returnFrom,
  signUpHref,
} from "./creator-routing"
import { isPublicPath } from "./public-routes"

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA }
const account = { id: "u_1", name: "Conta Teste", email: "conta@example.com" }

function registration(overrides: Partial<CreatorRegistration>): CreatorRegistration {
  return { creatorId: "c-1", status: "incomplete", pendingSteps: [], marketing: false, optIn: { status: "valid" }, ...overrides }
}

function respond(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

function memoryStorage() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}

function yearsAgo(years: number) {
  const date = new Date()
  date.setFullYear(date.getFullYear() - years)
  return date.toISOString().slice(0, 10)
}

describe("creator registration routing", () => {
  it("sends a user without registration to the birth date and terms step", async () => {
    const { calls, impl } = respond(404, { code: "creator_not_found" })
    const found = await loadCreatorRegistration(ctx, impl)
    assert.equal(found, null)
    assert.equal(registrationPath(found), "/creator/register/consents")
    assert.equal(new URL(calls[0].url).pathname, CREATOR_REGISTRATION)
    assert.equal((calls[0].init.headers as Record<string, string>)["X-Marca-Id"], undefined)
  })

  it("resumes at the first pending step", () => {
    assert.equal(registrationPath(registration({ pendingSteps: ["personal", "legalData", "socialAccount"] })), "/creator/register/personal")
    assert.equal(registrationPath(registration({ pendingSteps: ["socialAccount"] })), "/creator/register/social")
  })

  // The personal step saves finance first: legalData without personal is the
  // event still on its way, never a form to fill in again.
  it("never sends the Creator back to the personal step once it is saved", () => {
    assert.equal(registrationPath(registration({ pendingSteps: ["legalData", "socialAccount"] })), "/creator/register/social")
    assert.equal(registrationPath(registration({ pendingSteps: ["legalData"] })), "/creator/register/social")
  })

  it("sends an active creator to the creator app", async () => {
    const { impl } = respond(200, registration({ status: "active" }))
    assert.equal(registrationPath(await loadCreatorRegistration(ctx, impl)), "/creator/dashboard")
  })

  it("keeps a member of a brand on the same login", () => {
    const brandUser = toBrandUser(account, MARCA)
    assert.equal(accountSide({ registration: null, brands: 1, invitations: 0, pathname: "/dashboard" }), "brand")
    assert.equal(accountSide({ registration: null, brands: 0, invitations: 1, pathname: "/dashboard" }), "brand")
    assert.equal(accountSide({ registration: registration({}), brands: 1, invitations: 0, pathname: "/dashboard" }), "brand")
    assert.equal(accountSide({ registration: null, brands: 0, invitations: 0, pathname: "/dashboard" }), "creator")
    assert.equal(accountSide({ registration: registration({}), brands: 0, invitations: 1, pathname: "/dashboard" }), "creator")

    const creator = toCreatorUser(brandUser)
    assert.equal(creator.id, brandUser.id)
    assert.equal(creator.email, brandUser.email)
    assert.equal(creator.role, "creator")
    assert.equal(creator.organizationId, "")
  })

  it("keeps other errors apart from a missing registration", async () => {
    const { impl } = respond(500, { code: "internal_error" })
    await assert.rejects(() => loadCreatorRegistration(ctx, impl), { code: "internal_error" })
  })
})

describe("consents step", () => {
  it("blocks continuing without birth date or terms", () => {
    assert.deepEqual(consentsMissing({ birthDate: "", termsAccepted: false, marketing: false }), ["birthDate", "terms"])
    assert.deepEqual(consentsMissing({ birthDate: "1995-03-10", termsAccepted: false, marketing: true }), ["terms"])
    assert.deepEqual(consentsMissing({ birthDate: "  ", termsAccepted: true, marketing: false }), ["birthDate"])
    assert.deepEqual(consentsMissing({ birthDate: "1995-03-10", termsAccepted: true, marketing: false }), [])
  })

  it("sends marketing false unless the box is checked", async () => {
    const unchecked = toConsents({ birthDate: "1995-03-10", termsAccepted: true, marketing: false }, "2026-12")
    assert.deepEqual(unchecked, { birthDate: "1995-03-10", termsVersion: "2026-12", marketing: false })
    assert.equal(toConsents({ birthDate: "1995-03-10", termsAccepted: true, marketing: true }, "2026-12").marketing, true)

    const { calls, impl } = respond(200, registration({ pendingSteps: ["personal"] }))
    await recordConsents(ctx, unchecked, impl)
    assert.equal(calls[0].init.method, "PUT")
    assert.equal(new URL(calls[0].url).pathname, REGISTRATION_CONSENTS)
    assert.deepEqual(JSON.parse(String(calls[0].init.body)), { birthDate: "1995-03-10", termsVersion: "2026-12", marketing: false })
  })

  it("does not block or warn for a birth date under 18", () => {
    const form = { birthDate: yearsAgo(16), termsAccepted: true, marketing: false }
    assert.deepEqual(consentsMissing(form), [])
    assert.deepEqual(toConsents(form, "2026-12"), { birthDate: form.birthDate, termsVersion: "2026-12", marketing: false })
  })
})

describe("sign-up", () => {
  it("keeps the invite token from the link through sign-up", () => {
    assert.equal(isPublicPath("/signup"), true)
    const redirect = afterSignUpUrl(inviteFrom("?invite=tok-123"))
    assert.equal(redirect, "/creator/register?invite=tok-123")

    const storage = memoryStorage()
    keepInvite(new URL(redirect, "https://app.example.com").search, storage)
    assert.equal(pendingInvite(storage), "tok-123")

    // Coming back without the link keeps the stored invite.
    keepInvite("", storage)
    assert.equal(pendingInvite(storage), "tok-123")
    assert.equal(afterSignUpUrl(inviteFrom("")), "/creator/register")
  })
})

describe("return to the form through the sign-up", () => {
  const FORM_PAGE = "/lp/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
  const search = `?return=${encodeURIComponent(FORM_PAGE)}`
  const app = "https://app.example.com"

  it("criar conta pelo login leva o return até o fim do cadastro", () => {
    const signUp = new URL(signUpHref("creator", returnFrom(search)), app)
    assert.equal(signUp.pathname, "/signup")
    assert.equal(signUp.searchParams.get("return"), FORM_PAGE)

    const redirect = new URL(afterSignUpUrl(null, "creator", returnFrom(signUp.search)), app)
    assert.equal(redirect.pathname, "/creator/register")
    assert.equal(redirect.searchParams.get("return"), FORM_PAGE)

    const storage = memoryStorage()
    keepReturn(redirect.search, storage)
    // Steps in between lose the query; the kept return stays until the end.
    assert.equal(afterRegistrationPath(registration({ pendingSteps: ["personal"] }), storage), "/creator/register/personal")
    assert.equal(afterRegistrationPath(registration({ status: "active" }), storage), FORM_PAGE)
  })

  it("cadastro ativo volta a /lp/<id>", () => {
    const storage = memoryStorage()
    keepReturn(search, storage)

    assert.equal(afterRegistrationPath(registration({ status: "active" }), storage), FORM_PAGE)
    // Used once: the next activation opens the Creator app.
    assert.equal(afterRegistrationPath(registration({ status: "active" }), storage), "/creator/dashboard")
  })

  it("return externo (//evil.com) é ignorado", () => {
    for (const evil of ["//evil.com", "https://evil.com", "/\\evil.com", "evil.com"]) {
      const query = `?return=${encodeURIComponent(evil)}`
      assert.equal(returnFrom(query), null)
      assert.equal(signUpHref("creator", returnFrom(query)), "/signup")
      assert.equal(afterSignUpUrl(null, "creator", returnFrom(query)), "/creator/register")

      const storage = memoryStorage()
      keepReturn(query, storage)
      assert.equal(afterRegistrationPath(registration({ status: "active" }), storage), "/creator/dashboard")
    }
  })

  it("the Brand sign-up keeps its own registration", () => {
    assert.equal(signUpHref("brand", FORM_PAGE), "/signup?as=brand")
    assert.equal(afterSignUpUrl(null, "brand", FORM_PAGE), "/brand/register")
  })

  it("keeps the invite next to the return", () => {
    const redirect = new URL(afterSignUpUrl("tok-123", "creator", FORM_PAGE), app)
    assert.equal(redirect.searchParams.get("invite"), "tok-123")
    assert.equal(redirect.searchParams.get("return"), FORM_PAGE)
  })
})
