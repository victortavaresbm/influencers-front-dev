import { describe, it } from "node:test"
import assert from "node:assert/strict"
import type { ApiContext } from "./client"
import { ADMIN_PROBE_BRAND, MEMBER_INVITATIONS, adminApi, brandProblems, probeAdmin, reaisToCents, toBrandAddress } from "./admin"
import { defaultSeed, runSeed } from "../admin/seed"
import { ADMIN_ERRORS, adminErrorMessage } from "../admin/errors"

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA }

type Call = { method: string; path: string; headers: Record<string, string>; body: unknown }

// Answers each call with the first matching route; anything else is 201 {}.
function gateway(routes: [RegExp, number, unknown][] = []) {
  const calls: Call[] = []
  const impl = (async (url: string, init: RequestInit) => {
    const { pathname, search } = new URL(url)
    const path = pathname + search
    calls.push({ method: String(init.method), path, headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined })
    const route = routes.find(([pattern]) => pattern.test(`${init.method} ${path}`))
    const [status, body] = route ? [route[1], route[2]] : [201, {}]
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

describe("admin access", () => {
  it("tells an Admin from everyone else by the gateway's answer", async () => {
    const cases: [number, string, string][] = [
      [404, "brand_not_found", "admin"],
      [400, "unknown_plan", "admin"],
      [403, "admin_required", "not_admin"],
      [403, "second_factor_required", "second_factor_required"],
      [503, "authorization_unavailable", "unknown"],
      [401, "token_invalid", "unknown"],
    ]
    for (const [status, code, expected] of cases) {
      const { calls, impl } = gateway([[/./, status, { code }]])
      assert.equal(await probeAdmin(ctx, impl), expected, code)
      assert.equal(calls[0].method, "GET")
      assert.ok(calls[0].path.startsWith(`/v1/identity/admin/brands/${ADMIN_PROBE_BRAND}/plan/preview`))
      assert.equal(calls[0].headers["X-Marca-Id"], undefined)
    }
  })

  it("is unknown without a token, never admin", async () => {
    const { impl } = gateway()
    assert.equal(await probeAdmin({ ...ctx, token: null }, impl), "unknown")
  })
})

describe("admin routes", () => {
  it("never sends X-Marca-Id on admin routes, and drops a blank plan", async () => {
    const { calls, impl } = gateway()
    await adminApi.createBrand(ctx, { name: "Marca", address: "marca", primaryColor: "#111111", ownerEmail: "a@b.co", cnpj: "11222333000181", plan: "  " }, impl)
    assert.equal(calls[0].headers["X-Marca-Id"], undefined)
    assert.deepEqual(calls[0].body, { name: "Marca", address: "marca", primaryColor: "#111111", ownerEmail: "a@b.co", cnpj: "11222333000181" })
  })

  it("createBrand chama POST /v2/identity/admin/brands com cnpj", async () => {
    const { calls, impl } = gateway()
    await adminApi.createBrand(ctx, { name: "Marca", address: "marca", primaryColor: "#111111", ownerEmail: "a@b.co", cnpj: "11.222.333/0001-81", plan: "pro" }, impl)
    assert.equal(`${calls[0].method} ${calls[0].path}`, "POST /v2/identity/admin/brands")
    assert.equal((calls[0].body as { cnpj: string }).cnpj, "11222333000181")
    assert.equal((calls[0].body as { plan: string }).plan, "pro")
  })

  it("409 cnpj_taken mostra a mensagem sem citar a outra Marca", async () => {
    const { impl } = gateway([[/./, 409, { code: "cnpj_taken", title: "CNPJ taken by Outra Marca", brandName: "Outra Marca", ownerEmail: "dono@outra.co" }]])
    const err = await adminApi.createBrand(ctx, { name: "M", address: "marca", primaryColor: "#111111", ownerEmail: "a@b.co", cnpj: "11222333000181" }, impl).catch((e: unknown) => e)
    const message = adminErrorMessage(err)
    assert.equal(message, ADMIN_ERRORS.cnpj_taken)
    assert.ok(!message?.includes("Outra Marca") && !message?.includes("dono@outra.co"))
  })

  it("403 brand_not_released no convite de Membro mostra a mensagem", async () => {
    const { impl } = gateway([[/./, 403, { code: "brand_not_released" }]])
    const err = await adminApi.inviteMember(ctx, MARCA, { email: "g@b.co", role: "manager" }, impl).catch((e: unknown) => e)
    assert.equal(adminErrorMessage(err), ADMIN_ERRORS.brand_not_released)
    assert.equal(adminErrorMessage(new Error("boom")), undefined)
  })

  it("invites a member inside the Marca, as its Owner", async () => {
    const { calls, impl } = gateway()
    const other = "11111111-2222-4333-8444-555555555555"
    await adminApi.inviteMember(ctx, other, { email: "g@b.co", role: "manager" }, impl)
    assert.equal(calls[0].path, MEMBER_INVITATIONS)
    assert.equal(calls[0].headers["X-Marca-Id"], other)
  })

  it("routes coin plans and packs apart", async () => {
    const { calls, impl } = gateway()
    await adminApi.createOffer(ctx, "plan", { name: "P", priceCents: 100, coins: 1 }, impl)
    await adminApi.deactivateOffer(ctx, "pack", "abc", impl)
    assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), ["POST /v1/finance/admin/coin-plans", "DELETE /v1/finance/admin/coin-packs/abc"])
  })
})

describe("admin forms", () => {
  it("derives a valid address from the name", () => {
    assert.equal(toBrandAddress("Marca Ação Ltda."), "marca-acao-ltda")
    assert.equal(toBrandAddress("  --Já!  "), "ja")
  })

  it("lists what blocks a Marca", () => {
    assert.deepEqual(brandProblems({ name: "", address: "a", primaryColor: "red", ownerEmail: "x", cnpj: "" }), ["name", "address", "primaryColor", "ownerEmail", "cnpj"])
    assert.deepEqual(brandProblems({ name: "M", address: "marca-1", primaryColor: "#A1B2C3", ownerEmail: "o@m.co", cnpj: "11.222.333/0001-81" }), [])
  })

  it("brandProblems acusa cnpj vazio ou com dígito errado", () => {
    const brand = { name: "M", address: "marca-1", primaryColor: "#A1B2C3", ownerEmail: "o@m.co" }
    assert.deepEqual(brandProblems({ ...brand, cnpj: "" }), ["cnpj"])
    assert.deepEqual(brandProblems({ ...brand, cnpj: "11.222.333/0001-82" }), ["cnpj"])
    // The identity takes 14 digits only, until it accepts the 2026 format.
    assert.deepEqual(brandProblems({ ...brand, cnpj: "12.ABC.345/01DE-35" }), ["cnpj"])
  })

  it("reads prices in reais", () => {
    assert.equal(reaisToCents("99,90"), 9990)
    assert.equal(reaisToCents("99.90"), 9990)
    assert.equal(reaisToCents("1.299,90"), 129990)
    assert.ok(Number.isNaN(reaisToCents("")))
    assert.ok(Number.isNaN(reaisToCents("abc")))
  })
})

describe("base data", () => {
  const brand = { id: MARCA, name: "Marca Demo", address: "marca-demo", branding: {}, plan: "", modules: ["sales"], ownerInvitationId: "inv" }
  const modules = { plan: "", modules: [{ key: "sales", enabled: true, source: "manual" }] }

  it("creates everything in order and keeps going past what exists", async () => {
    const { calls, impl } = gateway([
      [/^POST \/v1\/identity\/admin\/terms-versions/, 409, { code: "terms_version_exists" }],
      [/^POST \/v1\/finance\/admin\/coin-packs/, 404, { code: "http_404" }],
      [/^POST \/v2\/identity\/admin\/brands$/, 201, brand],
      [/^PUT .*\/modules\//, 200, modules],
    ])
    const input = { ...defaultSeed("dono@example.com", new Date("2026-12-08T00:00:00Z")), members: [{ email: "g@example.com", role: "manager" as const }] }
    const { steps, created } = await runSeed(ctx, input, undefined, impl, new Date("2026-12-08T00:00:00Z"))

    const status = Object.fromEntries(steps.map((s) => [s.key, s.status]))
    assert.equal(status.terms, "exists")
    assert.equal(status["pack:Pacote 100"], "failed")
    assert.equal(status["plan:Plano Pro"], "done")
    assert.equal(status.brand, "done")
    assert.equal(status["module:sales"], "exists")
    assert.equal(status["module:finance"], "done")
    assert.equal(status.coins, "done")
    assert.equal(status["member:g@example.com"], "done")
    assert.equal(created.brand?.id, MARCA)

    const credit = calls.find((c) => c.path.endsWith("/coin-adjustments"))
    assert.deepEqual(credit?.body, { amountCoins: 1000, reason: "Base de desenvolvimento", expiresAt: "2027-12-08T00:00:00.000Z" })
    assert.equal(calls.find((c) => c.path === MEMBER_INVITATIONS)?.headers["X-Marca-Id"], MARCA)
  })

  it("skips the Marca's steps when the Marca was not created", async () => {
    const { calls, impl } = gateway([[/^POST \/v2\/identity\/admin\/brands$/, 409, { code: "brand_address_taken" }]])
    const { steps } = await runSeed(ctx, { ...defaultSeed("dono@example.com"), terms: null, coinPrices: [], plans: [], packs: [] }, undefined, impl)
    assert.equal(steps[0].status, "exists")
    assert.ok(steps.slice(1).every((s) => s.status === "skipped"))
    assert.equal(calls.length, 1)
  })
})
