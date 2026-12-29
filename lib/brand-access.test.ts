import { describe, it } from "node:test"
import assert from "node:assert/strict"
import type { ApiContext } from "./api/client"
import { BRAND_LEAD_PATH, loadLeadStatus } from "./api/lead-status"
import {
  DEMO_REQUEST_HREF,
  LEAD_HOME_HREF,
  SEEN_LEAD_STATUS_KEY,
  BILLING_HREF,
  brandAccess,
  demoCall,
  isLeadStatus,
  releaseNoticeDue,
  routeLocked,
  suspendedRedirect,
  suspensionReason,
  type BrandAccess,
} from "./brand-access"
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

// localStorage stand-in: only what releaseNoticeDue touches.
function memoryStorage() {
  const items = new Map<string, string>()
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  }
}

describe("release notice", () => {
  it("status released depois de lead ou demo_requested mostra o aviso uma vez", () => {
    for (const before of ["lead", "demo_requested"] as const) {
      const storage = memoryStorage()
      assert.equal(releaseNoticeDue(storage, MARCA, before), false)
      assert.equal(releaseNoticeDue(storage, MARCA, "released"), true, before)
      // The next entry already saw released: no notice again.
      assert.equal(releaseNoticeDue(storage, MARCA, "released"), false, before)
      // Only the status is kept, one key per Marca.
      assert.deepEqual([...storage.items], [[`${SEEN_LEAD_STATUS_KEY}:${MARCA}`, "released"]])
    }
  })

  it("Marca criada pelo Admin (sempre released) não mostra o aviso", () => {
    const storage = memoryStorage()
    assert.equal(releaseNoticeDue(storage, MARCA, "released"), false)
    assert.equal(releaseNoticeDue(storage, MARCA, "released"), false)
  })

  it("o status visto é de cada Marca", () => {
    const storage = memoryStorage()
    const other = "0193a1b2-c3d4-7e5f-8a9b-ffffffffffff"
    releaseNoticeDue(storage, MARCA, "lead")
    assert.equal(releaseNoticeDue(storage, other, "released"), false)
    assert.equal(releaseNoticeDue(storage, MARCA, "released"), true)
  })

  it("liberada depois de recusada também mostra o aviso", () => {
    const storage = memoryStorage()
    releaseNoticeDue(storage, MARCA, "not_released")
    assert.equal(releaseNoticeDue(storage, MARCA, "released"), true)
  })

  it("depois da liberação a sidebar usa os Módulos novos", () => {
    const before = brandAccess("demo_requested", ["social_listening"])
    const after = brandAccess("released", ["social_listening", "gamification", "sales"])
    assert.equal(routeLocked("/campaigns", before), true)
    assert.deepEqual(after, { lead: false, modules: ["social_listening", "gamification", "sales"] })
    for (const path of ["/campaigns", "/sales", "/crm", DISCOVERY_HREF]) assert.equal(routeLocked(path, after), false, path)
    // Status not loaded yet: nothing locked, the gateway still refuses.
    assert.equal(brandAccess(undefined, []).lead, false)
  })
})

describe("Marca created by the Admin, awaiting the release", () => {
  const access = brandAccess("awaiting_release", [])

  it("waits without being a lead", () => {
    assert.equal(access.awaiting, true)
    assert.equal(access.lead, false)
    assert.equal(isLeadStatus("awaiting_release"), false)
    assert.equal(demoCall({ status: "awaiting_release", canRequestDemo: false }), null)
  })

  it("opens only the home, the settings and the profile", () => {
    for (const href of [LEAD_HOME_HREF, "/settings", "/profile"]) assert.equal(routeLocked(href, access), false, href)
    for (const href of [DEMO_REQUEST_HREF, DISCOVERY_HREF, "/campaigns", "/crm"]) assert.equal(routeLocked(href, access), true, href)
  })

  it("gets the release notice once released", () => {
    const data = new Map<string, string>()
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) }
    assert.equal(releaseNoticeDue(storage, MARCA, "awaiting_release"), false)
    assert.equal(releaseNoticeDue(storage, MARCA, "released"), true)
    assert.equal(releaseNoticeDue(storage, MARCA, "released"), false)
  })
})

describe("Marca suspensa", () => {
  const access = brandAccess("released", ["gamification", "finance"], true)
  const now = new Date("2027-07-20T12:00:00Z")

  it("Dono entra → vai da home para a cobrança", () => {
    assert.equal(suspendedRedirect(LEAD_HOME_HREF, access), BILLING_HREF)
    assert.equal(suspendedRedirect(BILLING_HREF, access), null)
    // Any other address shows the lock, with the link to the billing area.
    assert.equal(suspendedRedirect("/campaigns", access), null)
  })

  it("só a área de cobrança abre, seja qual for o Módulo", () => {
    assert.equal(routeLocked(BILLING_HREF, access), false)
    for (const path of [LEAD_HOME_HREF, "/campaigns", "/campaigns/1", "/crm", "/settings", "/profile", DEMO_REQUEST_HREF, "/financialx"]) {
      assert.equal(routeLocked(path, access), true, path)
    }
    assert.equal(routeLocked(BILLING_HREF, brandAccess("lead", [], true)), false)
    assert.equal(routeLocked(BILLING_HREF, brandAccess("awaiting_release", [], true)), false)
  })

  it("Marca não suspensa volta ao normal", () => {
    const back = brandAccess("released", ["gamification"], false)
    assert.deepEqual(back, { lead: false, modules: ["gamification"] })
    assert.equal(routeLocked("/campaigns", back), false)
    assert.equal(suspendedRedirect(LEAD_HOME_HREF, back), null)
  })

  it("com cobrança vencida o aviso pede o pagamento", () => {
    const charges = [
      { state: "paid" as const, dueOn: "2027-06-10" },
      { state: "open" as const, dueOn: "2027-07-01" },
    ]
    assert.equal(suspensionReason(charges, now), "overdue")
  })

  it("suspensa à mão, sem cobrança vencida → não pede pagamento", () => {
    assert.equal(suspensionReason([], now), "noOverdue")
    const charges = [
      { state: "open" as const, dueOn: "2027-07-20" },
      { state: "paid" as const, dueOn: "2027-06-10" },
      { state: "pending_confirmation" as const, dueOn: "2027-07-01" },
    ]
    assert.equal(suspensionReason(charges, now), "noOverdue")
  })

  it("cobranças não lidas → não afirma o motivo", () => {
    assert.equal(suspensionReason(null, now), "unknown")
  })
})
