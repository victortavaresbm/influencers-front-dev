import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type ApiContext } from "./client"
import { parsePoints, scoringAdminApi, scoringAdminErrorMessage, SCORING_ADMIN_ERRORS, type AdminFactType } from "./scoring-admin"

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA }

type Call = { method: string; path: string; headers: Record<string, string>; body: unknown }

function gateway(status = 200, answer: unknown = {}) {
  const calls: Call[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({
      method: String(init.method),
      path: new URL(url).pathname,
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    })
    return new Response(JSON.stringify(answer), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

function factType(overrides: Partial<AdminFactType> = {}): AdminFactType {
  return {
    key: "sale",
    name: "Venda",
    kind: "sale",
    scoresPlatform: true,
    platformPoints: null,
    suggestedPoints: null,
    perBlockOnly: false,
    campaignOnly: false,
    platformOnly: false,
    marcaId: null,
    ...overrides,
  }
}

describe("scoring admin client", () => {
  it("lista o catálogo com platformPoints e suggestedPoints", async () => {
    const sale = factType({ platformPoints: 10, suggestedPoints: 5 })
    const { calls, impl } = gateway(200, [sale])
    const list = await scoringAdminApi.listFactTypes(ctx, impl)
    assert.equal(`${calls[0].method} ${calls[0].path}`, "GET /v1/gamification/admin/fact-types")
    assert.equal(calls[0].headers["X-Marca-Id"], undefined)
    assert.deepEqual(list, [sale])
    assert.equal(list[0].platformPoints, 10)
    assert.equal(list[0].suggestedPoints, 5)
  })

  it("envia PUT /v1/gamification/admin/fact-types/sale com os dois valores", async () => {
    const { calls, impl } = gateway(200, factType({ platformPoints: 10, suggestedPoints: 5 }))
    await scoringAdminApi.updateFactType(ctx, factType(), { platformPoints: 10, suggestedPoints: 5 }, impl)
    assert.equal(`${calls[0].method} ${calls[0].path}`, "PUT /v1/gamification/admin/fact-types/sale")
    assert.deepEqual(calls[0].body, { platformPoints: 10, suggestedPoints: 5 })
    assert.equal(calls[0].headers["X-Marca-Id"], undefined)
  })

  it("não envia platformPoints para Tipo de fato que não pontua na Plataforma", async () => {
    const attendance = factType({ key: "event_attendance", kind: "event_attendance", scoresPlatform: false })
    const { calls, impl } = gateway(200, attendance)
    await scoringAdminApi.updateFactType(ctx, attendance, { platformPoints: 3, suggestedPoints: 2 }, impl)
    assert.deepEqual(calls[0].body, { suggestedPoints: 2 })
  })

  it("não envia suggestedPoints para a Indicação, que só dá Pontos da Plataforma", async () => {
    const referral = factType({ key: "referral", kind: "referral", platformOnly: true })
    const { calls, impl } = gateway(200, referral)
    await scoringAdminApi.updateFactType(ctx, referral, { platformPoints: 7, suggestedPoints: 2 }, impl)
    assert.deepEqual(calls[0].body, { platformPoints: 7 })
  })

  it("limpa um valor mandando o campo ausente (fica não configurado)", async () => {
    const { calls, impl } = gateway(200, factType())
    await scoringAdminApi.updateFactType(ctx, factType(), { platformPoints: null, suggestedPoints: 4 }, impl)
    assert.deepEqual(calls[0].body, { suggestedPoints: 4 })
  })

  it("cria Integração exclusiva com marcaId, nome e suggestedPoints", async () => {
    const created = factType({ key: "exclusive_1", name: "Aula agendada no CRM", kind: "exclusive_integration", scoresPlatform: false, suggestedPoints: 4, marcaId: MARCA })
    const { calls, impl } = gateway(201, created)
    const result = await scoringAdminApi.createExclusiveIntegration(ctx, { marcaId: MARCA, name: "  Aula agendada no CRM ", suggestedPoints: 4 }, impl)
    assert.equal(`${calls[0].method} ${calls[0].path}`, "POST /v1/gamification/admin/fact-types")
    assert.deepEqual(calls[0].body, { marcaId: MARCA, name: "Aula agendada no CRM", suggestedPoints: 4 })
    assert.equal(calls[0].headers["X-Marca-Id"], undefined)
    assert.equal(result.marcaId, MARCA)
  })

  it("traduz 422 invalid_points e fact_type_not_platform em texto pt-BR", async () => {
    for (const code of ["invalid_points", "fact_type_not_platform"]) {
      const { impl } = gateway(422, { code })
      const err = await scoringAdminApi.updateFactType(ctx, factType(), { platformPoints: 1 }, impl).catch((e: unknown) => e)
      assert.ok(err instanceof ApiError)
      assert.equal(scoringAdminErrorMessage(err), SCORING_ADMIN_ERRORS[code])
    }
    assert.equal(scoringAdminErrorMessage(new ApiError(422, "something_else")), undefined)
  })
})

describe("parsePoints", () => {
  it("aceita vazio como não configurado e inteiros de zero para cima", () => {
    assert.equal(parsePoints(""), null)
    assert.equal(parsePoints(" 0 "), 0)
    assert.equal(parsePoints("12"), 12)
    assert.equal(parsePoints("-1"), undefined)
    assert.equal(parsePoints("1,5"), undefined)
  })
})
