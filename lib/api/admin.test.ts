import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type ApiContext } from "./client"
import { ADMIN_PROBE_BRAND, MEMBER_INVITATIONS, REFUSAL_REASON_MAX, adminApi, brandProblems, decideBrandLead, isRefusalReason, joinFreeQuotas, leadSeals, probeAdmin, reaisToCents, toBrandAddress, type BrandLead } from "./admin"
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

describe("admin brand list", () => {
  const brand = { id: MARCA, name: "Marca", address: "marca", branding: { name: "Marca", logoUrl: "", primaryColor: "#111111" }, plan: "pro", modules: ["finance"], suspended: false, createdAt: "2026-12-01T12:00:00Z" }

  it("busca todas as Marcas em GET /v1/identity/admin/brands, sem X-Marca-Id", async () => {
    const { calls, impl } = gateway([[/admin\/brands/, 200, { brands: [brand], nextCursor: "c1" }]])
    const page = await adminApi.listBrands(ctx, {}, impl)
    assert.deepEqual(page, { brands: [brand], nextCursor: "c1" })
    assert.equal(`${calls[0].method} ${calls[0].path}`, "GET /v1/identity/admin/brands")
    assert.equal(calls[0].headers["X-Marca-Id"], undefined)
  })

  it("manda a busca aparada, o cursor e o limite na query", async () => {
    const { calls, impl } = gateway([[/admin\/brands/, 200, { brands: [] }]])
    await adminApi.listBrands(ctx, { q: "  loja a+b ", cursor: "c/1", limit: 50 }, impl)
    await adminApi.listBrands(ctx, { q: "   " }, impl)
    assert.deepEqual(
      calls.map((c) => c.path),
      ["/v1/identity/admin/brands?q=loja+a%2Bb&cursor=c%2F1&limit=50", "/v1/identity/admin/brands"]
    )
  })
})

describe("brand leads", () => {
  const LEAD_A = "01930000-0000-7000-8000-00000000000a"
  const LEAD_B = "01930000-0000-7000-8000-00000000000b"
  const lead = (id: string, overrides: Partial<BrandLead> = {}): BrandLead => ({
    id,
    name: "Marca Lead",
    cnpj: "11222333000181",
    status: "lead",
    whatsapp: "+5511999990000",
    website: "https://marca.example.com",
    kind: "brand",
    source: "https://google.com/",
    utm: { source: "google", medium: "cpc", campaign: "lancamento", term: "", content: "" },
    landingPage: "/cadastro",
    createdAt: "2026-12-01T12:00:00Z",
    owner: { name: "Dona", email: "dona@marca.example.com" },
    freeEmail: false,
    termsVersion: "2026-12",
    termsAcceptedAt: "2026-12-01T12:00:00Z",
    marketingOptIn: false,
    ...overrides,
  })
  const quota = (marcaId: string, searchesUsed: number, profilesUsed: number) => ({
    marcaId,
    searchesUsed,
    profilesUsed,
    searchesLeft: 10 - searchesUsed,
    profilesLeft: 10 - profilesUsed,
  })

  it("lista vem de GET /v1/identity/admin/brand-leads e pagina por nextCursor", async () => {
    const { calls, impl } = gateway([
      [/brand-leads\?cursor=c1$/, 200, { leads: [lead(LEAD_B)] }],
      [/brand-leads$/, 200, { leads: [lead(LEAD_A)], nextCursor: "c1" }],
    ])
    const first = await adminApi.listBrandLeads(ctx, {}, impl)
    assert.equal(first.nextCursor, "c1")
    const second = await adminApi.listBrandLeads(ctx, { cursor: first.nextCursor }, impl)
    assert.equal(second.nextCursor, undefined)
    assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), ["GET /v1/identity/admin/brand-leads", "GET /v1/identity/admin/brand-leads?cursor=c1"])
    assert.deepEqual([...first.leads, ...second.leads].map((l) => l.id), [LEAD_A, LEAD_B])
    assert.equal(calls[0].headers["X-Marca-Id"], undefined)
  })

  it("filtro de status manda ?status=", async () => {
    const { calls, impl } = gateway([[/./, 200, { leads: [] }]])
    await adminApi.listBrandLeads(ctx, { status: "demo_requested", cursor: "a+b/c" }, impl)
    assert.equal(calls[0].path, "/v1/identity/admin/brand-leads?status=demo_requested&cursor=a%2Bb%2Fc")
  })

  it("uso da cota vem de GET /v1/social-listening/admin/free-quotas?marcaIds= e junta pela id da Marca", async () => {
    const { calls, impl } = gateway([[/./, 200, { freeQuotas: [quota(LEAD_B, 3, 1), quota(LEAD_A, 0, 0)] }]])
    const quotas = await adminApi.listFreeQuotas(ctx, [LEAD_A, LEAD_B], impl)
    assert.equal(`${calls[0].method} ${calls[0].path}`, `GET /v1/social-listening/admin/free-quotas?marcaIds=${LEAD_A},${LEAD_B}`)
    assert.equal(calls[0].headers["X-Marca-Id"], undefined)

    const rows = joinFreeQuotas([lead(LEAD_A), lead(LEAD_B)], quotas)
    assert.deepEqual(rows.map((r) => [r.id, r.freeQuota?.searchesUsed, r.freeQuota?.profilesUsed]), [
      [LEAD_A, 0, 0],
      [LEAD_B, 3, 1],
    ])
    assert.equal(joinFreeQuotas([lead(LEAD_A)], [])[0].freeQuota, undefined)
  })

  it("asks the free quotas at most 200 ids per call, and nothing without ids", async () => {
    const { calls, impl } = gateway([[/./, 200, { freeQuotas: [] }]])
    const ids = Array.from({ length: 201 }, (_, i) => `01930000-0000-7000-8000-${String(i).padStart(12, "0")}`)
    await adminApi.listFreeQuotas(ctx, ids, impl)
    assert.deepEqual(calls.map((c) => new URL(`https://x${c.path}`).searchParams.get("marcaIds")?.split(",").length), [200, 1])
    calls.length = 0
    assert.deepEqual(await adminApi.listFreeQuotas(ctx, [], impl), [])
    assert.equal(calls.length, 0)
  })

  it("freeEmail mostra o selo sem bloquear nada", () => {
    const free = lead(LEAD_A, { freeEmail: true })
    assert.ok(leadSeals(free).includes("free_email"))
    assert.ok(!leadSeals(lead(LEAD_B)).includes("free_email"))
    const rows = joinFreeQuotas([free], [quota(LEAD_A, 2, 0)])
    assert.equal(rows.length, 1)
    assert.equal(rows[0].freeQuota?.searchesUsed, 2)
  })

  it("detalhe vem de GET /v1/identity/admin/brand-leads/{id} com decisions", async () => {
    const decisions = [
      { action: "not_released", reason: "concorrente", decidedBy: "user_admin", decidedAt: "2026-12-02T10:00:00Z" },
      { action: "released", reason: "", decidedBy: "user_admin", decidedAt: "2026-12-03T10:00:00Z" },
    ]
    const { calls, impl } = gateway([[/./, 200, { ...lead(LEAD_A, { status: "released" }), decisions }]])
    const detail = await adminApi.getBrandLead(ctx, LEAD_A, impl)
    assert.equal(`${calls[0].method} ${calls[0].path}`, `GET /v1/identity/admin/brand-leads/${LEAD_A}`)
    assert.deepEqual(detail.decisions, decisions)
  })

  it("invalid_cursor e invalid_query têm mensagem", async () => {
    for (const code of ["invalid_cursor", "invalid_query"]) {
      const { impl } = gateway([[/./, 400, { code }]])
      const err = await adminApi.listBrandLeads(ctx, { cursor: "x" }, impl).catch((e: unknown) => e)
      assert.equal(adminErrorMessage(err), ADMIN_ERRORS[code], code)
      assert.ok(ADMIN_ERRORS[code])
    }
  })
})

describe("lead decisions", () => {
  const LEAD = "01930000-0000-7000-8000-00000000000c"

  it("liberar chama POST /v1/identity/admin/brands/{id}/release com plan e modules", async () => {
    const { calls, impl } = gateway([[/./, 200, { id: LEAD, status: "released", plan: "pro", modules: ["finance", "sales"] }]])
    const released = await adminApi.releaseBrand(ctx, LEAD, { plan: " pro ", modules: ["sales", "finance"] }, impl)
    assert.equal(`${calls[0].method} ${calls[0].path}`, `POST /v1/identity/admin/brands/${LEAD}/release`)
    assert.deepEqual(calls[0].body, { plan: "pro", modules: ["sales", "finance"] })
    assert.equal(calls[0].headers["X-Marca-Id"], undefined)
    assert.deepEqual(released, { id: LEAD, status: "released", plan: "pro", modules: ["finance", "sales"] })
  })

  it("liberar sem modules leva os do Plano; [] não liga nenhum", async () => {
    const { calls, impl } = gateway([[/./, 200, { id: LEAD, status: "released", plan: "pro", modules: [] }]])
    await adminApi.releaseBrand(ctx, LEAD, { plan: "pro" }, impl)
    await adminApi.releaseBrand(ctx, LEAD, { plan: "pro", modules: [] }, impl)
    assert.deepEqual(calls.map((c) => c.body), [{ plan: "pro" }, { plan: "pro", modules: [] }])
  })

  it("Plano vazio com Módulos manuais é aceito", async () => {
    const { calls, impl } = gateway([[/./, 200, { id: LEAD, status: "released", plan: "", modules: ["materials"] }]])
    const released = await adminApi.releaseBrand(ctx, LEAD, { plan: "  ", modules: ["materials"] }, impl)
    assert.deepEqual(calls[0].body, { plan: "", modules: ["materials"] })
    assert.equal(released.plan, "")
  })

  it("recusar chama POST .../refuse com reason", async () => {
    const { calls, impl } = gateway([[/./, 200, { id: LEAD, status: "not_released" }]])
    const refused = await adminApi.refuseBrand(ctx, LEAD, "  concorrente  ", impl)
    assert.equal(`${calls[0].method} ${calls[0].path}`, `POST /v1/identity/admin/brands/${LEAD}/refuse`)
    assert.deepEqual(calls[0].body, { reason: "concorrente" })
    assert.equal(calls[0].headers["X-Marca-Id"], undefined)
    assert.equal(refused.status, "not_released")
  })

  it("o motivo tem de 1 a 500 caracteres", () => {
    assert.ok(isRefusalReason("concorrente"))
    assert.ok(isRefusalReason("a".repeat(REFUSAL_REASON_MAX)))
    assert.ok(!isRefusalReason("   "))
    assert.ok(!isRefusalReason("a".repeat(REFUSAL_REASON_MAX + 1)))
  })

  it("400 reason_required marca o motivo", async () => {
    const { impl } = gateway([[/./, 400, { code: "reason_required", field: "reason" }]])
    const err = await adminApi.refuseBrand(ctx, LEAD, "x", impl).catch((e: unknown) => e)
    assert.ok(err instanceof ApiError)
    assert.equal(err.field, "reason")
    assert.equal(adminErrorMessage(err), ADMIN_ERRORS.reason_required)
  })

  it("409 brand_already_released e brand_already_not_released mostram a mensagem", async () => {
    const cases: [string, (f: typeof fetch) => Promise<unknown>][] = [
      ["brand_already_released", (f) => adminApi.releaseBrand(ctx, LEAD, { plan: "pro" }, f)],
      ["brand_already_released", (f) => adminApi.refuseBrand(ctx, LEAD, "concorrente", f)],
      ["brand_already_not_released", (f) => adminApi.refuseBrand(ctx, LEAD, "concorrente", f)],
    ]
    for (const [code, call] of cases) {
      const { impl } = gateway([[/./, 409, { code }]])
      const err = await call(impl).catch((e: unknown) => e)
      assert.ok(ADMIN_ERRORS[code], code)
      assert.equal(adminErrorMessage(err), ADMIN_ERRORS[code], code)
    }
  })

  it("depois da ação o detalhe recarrega as decisions", async () => {
    const decision = { action: "not_released", reason: "concorrente", decidedBy: "user_admin", decidedAt: "2026-12-08T10:00:00Z" }
    const { calls, impl } = gateway([
      [/^POST .*\/refuse$/, 200, { id: LEAD, status: "not_released" }],
      [/^GET .*\/brand-leads\//, 200, { id: LEAD, status: "not_released", decisions: [decision] }],
    ])
    const detail = await decideBrandLead(ctx, LEAD, { action: "not_released", reason: "concorrente" }, impl)
    assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), [`POST /v1/identity/admin/brands/${LEAD}/refuse`, `GET /v1/identity/admin/brand-leads/${LEAD}`])
    assert.deepEqual(detail.decisions, [decision])
  })

  it("uma ação recusada não recarrega o detalhe", async () => {
    const { calls, impl } = gateway([[/./, 409, { code: "brand_already_released" }]])
    await assert.rejects(decideBrandLead(ctx, LEAD, { action: "released", plan: "pro" }, impl))
    assert.equal(calls.length, 1)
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
