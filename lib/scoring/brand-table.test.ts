import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { apiFetch, type ApiContext, type HttpMethod } from "../api/client"
import { MARCA_SCORING_RULES, listBrandScoringRules, updateBrandScoringRule, type BrandScoringRule } from "../api/scoring"
import { brandTableRows, parsePoints, replaceRow, scoringErrorKey } from "./brand-table"

const MARCA = "0f8e6a52-3c1d-4b7e-9a2f-5d6c7b8a9e01"
const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA }

function rule(overrides: Partial<BrandScoringRule> = {}): BrandScoringRule {
  return { factTypeKey: "link_click", name: "Clique no link", kind: "link_click", points: 2, suggestedPoints: 2, customized: false, ...overrides }
}

// A request bound to a fake fetch that answers each call with the next body.
function gateway(...bodies: unknown[]) {
  const calls: { url: string; init: RequestInit }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify(bodies.shift()), { status: 200 })
  }) as unknown as typeof fetch
  const request = <T,>(method: HttpMethod, path: string, body?: unknown) => apiFetch<T>(ctx, method, path, body, impl)
  return { calls, request }
}

describe("brand scoring table", () => {
  it("mostra o sugerido quando a Marca nunca configurou", async () => {
    const { calls, request } = gateway([rule()])

    const rows = brandTableRows(await listBrandScoringRules(request))

    assert.equal(calls[0].url, `https://api.example.com${MARCA_SCORING_RULES}`)
    assert.equal((calls[0].init.headers as Record<string, string>)["X-Marca-Id"], MARCA)
    assert.equal(rows[0].points, 2)
    assert.equal(rows[0].badge, "suggested")
  })

  it("marca como personalizado o valor que a Marca mudou", () => {
    const [row] = brandTableRows([rule({ points: 5, customized: true })])

    assert.equal(row.badge, "customized")
  })

  it("zerar envia PUT com points 0 e a linha mostra 0", async () => {
    const { calls, request } = gateway(rule({ points: 0, customized: true }))
    const rows = brandTableRows([rule(), rule({ factTypeKey: "sale", name: "Venda", kind: "sale", points: 10, suggestedPoints: 10 })])

    const updated = replaceRow(rows, await updateBrandScoringRule(request, "link_click", 0))

    assert.equal(calls[0].init.method, "PUT")
    assert.equal(calls[0].url, `https://api.example.com${MARCA_SCORING_RULES}/link_click`)
    assert.deepEqual(JSON.parse(calls[0].init.body as string), { points: 0 })
    assert.equal(updated[0].points, 0)
    assert.equal(updated[0].badge, "customized")
    assert.equal(updated[1].points, 10)
  })

  it("recusa valor negativo ou não inteiro antes de enviar", () => {
    for (const input of ["-1", "1.5", "2,5", "", " ", "abc", "1e3", "2147483648"]) {
      assert.equal(parsePoints(input), null, input)
    }
    assert.equal(parsePoints("0"), 0)
    assert.equal(parsePoints(" 12 "), 12)
  })

  it("não tem coluna de Regra da Plataforma", () => {
    const leaked = { ...rule(), platformPoints: 10 } as BrandScoringRule

    const [row] = brandTableRows([leaked])

    assert.equal("platformPoints" in row, false)
  })

  it("não lista métrica de publicação", () => {
    const rows = brandTableRows([
      rule(),
      rule({ factTypeKey: "post_views", name: "Visualizações", kind: "post_metric" }),
      rule({ factTypeKey: "referral", name: "Indicação", kind: "referral" }),
    ])

    assert.deepEqual(rows.map((r) => r.key), ["link_click"])
  })

  it("mostra a Integração exclusiva pelo nome da API e a Entrega personalizada só para leitura", () => {
    const rows = brandTableRows([
      rule({ factTypeKey: "excl_1", name: "Aula agendada no CRM", kind: "exclusive_integration", points: null, suggestedPoints: null }),
      rule({ factTypeKey: "custom_1", name: "Gravar depoimento", kind: "custom_delivery", points: 8, customized: true }),
    ])

    assert.deepEqual(rows.map((r) => [r.name, r.badge, r.editable]), [
      ["Aula agendada no CRM", "unset", true],
      ["Gravar depoimento", "customized", false],
    ])
  })

  it("traduz os erros da rota", () => {
    assert.equal(scoringErrorKey("invalid_points"), "settings.scoring.error.invalidPoints")
    assert.equal(scoringErrorKey("module_disabled"), null)
  })
})
