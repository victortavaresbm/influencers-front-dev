import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { MOCK_USERS } from "../mock-data/users"
import { toBrandUser, withBrand } from "./brand-user"
import { migrateAuthState, AUTH_STORE_VERSION } from "./migrate"
import { isApiPath, isPublicPath, loginRedirect } from "./public-routes"
import { withSession } from "./require-session"
import type { MyBrand } from "../api/me"

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const account = { id: "u_1", name: "Conta Teste", email: "conta@example.com", photo: "https://img.example.com/a.png" }

function brand(id: string): MyBrand {
  return { id, name: "Marca Teste", address: "", branding: { name: "", logoUrl: "" } as MyBrand["branding"], role: "owner", modules: [], suspended: false }
}

describe("real login only", () => {
  it("offers no demo login", () => {
    assert.deepEqual(MOCK_USERS, [])
  })

  it("maps the Clerk user to the active Marca, never the demo one", () => {
    const user = toBrandUser(account, MARCA)
    assert.equal(user.id, "clerk:u_1")
    assert.equal(user.organizationId, MARCA)
    assert.equal(user.plan, undefined)

    const beforePick = toBrandUser(account, null)
    assert.equal(beforePick.organizationId, "")
    assert.notEqual(beforePick.organizationId, "org1")

    const picked = withBrand(beforePick, brand(MARCA.toUpperCase()))
    assert.equal(picked.organizationId, MARCA)
    assert.equal(picked.organizationName, "Marca Teste")
    assert.equal(withBrand(picked, null).organizationId, "")
  })

  it("refuses AI routes without a session before calling the provider", async () => {
    let providerCalls = 0
    const handler = async (request: Request) => {
      providerCalls++
      assert.ok(request.url)
      return Response.json({ ok: true })
    }
    const anonymous = withSession(async () => null, handler)
    const response = await anonymous(new Request("http://localhost/api/campaigns/autofill", { method: "POST" }))
    assert.equal(response.status, 401)
    assert.equal(providerCalls, 0)

    const failingReader = withSession(async () => {
      throw new Error("clerk down")
    }, handler)
    assert.equal((await failingReader(new Request("http://localhost/api/forms/ai"))).status, 401)
    assert.equal(providerCalls, 0)

    const signedIn = withSession(async () => "user_1", handler)
    assert.equal((await signedIn(new Request("http://localhost/api/forms/ai"))).status, 200)
    assert.equal(providerCalls, 1)
  })

  it("keeps /login, /lp/* and the Clerk callbacks public", () => {
    for (const path of ["/login", "/login/sso-callback", "/lp/f1"]) assert.equal(isPublicPath(path), true, path)
    for (const path of ["/", "/dashboard", "/lp", "/loginx", "/creator/dashboard", "/api/forms/ai", "/api/locations"]) {
      assert.equal(isPublicPath(path), false, path)
    }
    assert.equal(isApiPath("/api/forms/ai"), true)
    assert.equal(isApiPath("/apiary"), false)
    assert.equal(loginRedirect("/dashboard", "?tab=1"), "/login?return=%2Fdashboard%3Ftab%3D1")
    assert.equal(loginRedirect("/", ""), "/login")
  })

  it("drops the stored demo accounts", () => {
    assert.equal(AUTH_STORE_VERSION, 1)
    const demo = migrateAuthState({
      user: { id: "u1", organizationId: "org1" },
      accounts: { u1: { password: "123456" } },
    })
    assert.deepEqual(demo, { user: null })

    const real = toBrandUser(account, MARCA)
    const kept = migrateAuthState({ user: real, accounts: { u1: { password: "123456" } } })
    assert.deepEqual(kept, { user: real })
    assert.deepEqual(migrateAuthState(undefined), { user: null })
  })
})
