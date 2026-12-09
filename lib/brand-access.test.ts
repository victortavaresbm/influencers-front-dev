import { describe, it } from "node:test"
import assert from "node:assert/strict"
import type { ApiContext } from "./api/client"
import { BRAND_LEAD_PATH, loadLeadStatus } from "./api/lead-status"
import { DEMO_REQUEST_HREF, LEAD_HOME_HREF, demoCall, isLeadStatus, routeLocked, type BrandAccess } from "./brand-access"
import { DISCOVERY_HREF } from "./discovery/routes"

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA }

function gateway(status: number, body: unknown) {
  const calls: { method: string; path: string; headers: Record<string, string> }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ method: String(init.method), path: new URL(url).pathname, headers: init.headers as Record<string, string> })
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

// The lead's sidebar items, as the Plano da Marca lead enables only social_listening.
const lead: BrandAccess = { lead: true, modules: ["social_listening"] }
const released: BrandAccess = { lead: false, modules: [] }

describe("lead status", () => {
  it("lê GET /v1/identity/marca/lead e guarda status e canRequestDemo", async () => {
    const { calls, impl } = gateway(200, { status: "lead", canRequestDemo: true })
    const got = await loadLeadStatus(ctx, impl)
    assert.equal(BRAND_LEAD_PATH, "/v1/identity/marca/lead")
    assert.equal(`${calls[0].method} ${calls[0].path}`, "GET /v1/identity/marca/lead")
    assert.equal(calls[0].headers["X-Marca-Id"], MARCA)
    assert.deepEqual(got, { status: "lead", canRequestDemo: true })
  })

  it("lead, demo_requested e not_released são lead; released não", () => {
    assert.equal(isLeadStatus("lead"), true)
    assert.equal(isLeadStatus("demo_requested"), true)
    assert.equal(isLeadStatus("not_released"), true)
    assert.equal(isLeadStatus("released"), false)
    assert.equal(isLeadStatus(null), false)
  })
})

describe("brand access", () => {
  it("item fora de brand.modules aparece bloqueado com o convite para a demonstração", () => {
    assert.equal(routeLocked("/crm", lead), true)
    assert.equal(routeLocked("/campaigns", lead), true)
    assert.equal(routeLocked("/sales", lead), true)
    assert.equal(routeLocked(DISCOVERY_HREF, lead), false)
    assert.equal(demoCall({ status: "lead", canRequestDemo: true }), "request")
  })

  it("rota fora dos Módulos abre o bloqueio, não a tela", () => {
    assert.equal(routeLocked("/campaigns/123", lead), true)
    assert.equal(routeLocked("/financial", lead), true)
    // Routes with no sidebar item are closed too: the lead's default is closed.
    assert.equal(routeLocked("/materials", lead), true)
    assert.equal(routeLocked("/participants", lead), true)
    // Home, Branding and the demo request stay open.
    assert.equal(routeLocked(LEAD_HOME_HREF, lead), false)
    assert.equal(routeLocked("/settings", lead), false)
    assert.equal(routeLocked("/settings/instagram", lead), false)
    assert.equal(routeLocked("/profile", lead), false)
    assert.equal(routeLocked(DEMO_REQUEST_HREF, lead), false)
    // A prefix is a path segment, not a string start.
    assert.equal(routeLocked("/discoveryx", lead), true)
  })

  it("Módulo ligado à lead abre a rota dele", () => {
    assert.equal(routeLocked("/sales", { lead: true, modules: ["social_listening", "sales"] }), false)
    assert.equal(routeLocked("/coupons", { lead: true, modules: ["sales"] }), false)
  })

  it("Marca liberada não vê nada bloqueado", () => {
    for (const path of ["/crm", "/campaigns", "/sales", "/financial", "/materials", DISCOVERY_HREF, "/dashboard"]) {
      assert.equal(routeLocked(path, released), false, path)
    }
  })

  it("home mostra pedido enviado quando status é demo_requested", () => {
    assert.equal(demoCall({ status: "demo_requested", canRequestDemo: false }), "sent")
    assert.equal(demoCall({ status: "lead", canRequestDemo: true }), "request")
    // Turned down: no new request, nothing to show.
    assert.equal(demoCall({ status: "not_released", canRequestDemo: false }), null)
    assert.equal(demoCall({ status: "released", canRequestDemo: false }), null)
    assert.equal(demoCall(null), null)
  })
})
