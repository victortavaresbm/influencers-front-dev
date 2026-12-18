import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { apiFetch, type ApiContext } from "../api/client"
import { FREE_QUOTA_PATH, SL, balanceLabel, formatNumber, balanceOf, describeError, fetchFreeQuota, isFreeQuotaExhausted, type SearchResponse } from "./api"

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA }

type Call = { method: string; path: string; headers: Record<string, string> }

// Answers every call with one status and body.
function gateway(status: number, body: unknown) {
  const calls: Call[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ method: String(init.method), path: new URL(url).pathname, headers: init.headers as Record<string, string> })
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

const page = (extra: Partial<SearchResponse>): SearchResponse => ({ creators: [], fetchedAt: "2026-12-08T00:00:00Z", coinBalance: 0, ...extra })

describe("free quota", () => {
  it("search com freeQuota mostra pesquisas e perfis restantes, sem saldo de moedas", () => {
    const balance = balanceOf(page({ coinBalance: 0, freeQuota: { searchesLeft: 7, profilesLeft: 9 } }))
    assert.deepEqual(balance, { kind: "quota", searchesLeft: 7, profilesLeft: 9 })
    const label = balanceLabel(balance)
    assert.equal(label, "7 pesquisas · 9 perfis grátis")
    assert.ok(!label.includes("coins"))
  })

  it("sem freeQuota segue mostrando coinBalance", () => {
    const balance = balanceOf(page({ coinBalance: 120 }))
    assert.deepEqual(balance, { kind: "coins", coins: 120 })
    assert.equal(balanceLabel(balance), "120 coins")
  })

  it("403 free_quota_exhausted mostra o convite para a demonstração", async () => {
    const { impl } = gateway(403, { code: "free_quota_exhausted", title: "Free quota exhausted" })
    const err = await apiFetch(ctx, "POST", `${SL}/creators/search`, { filters: {} }, impl).catch((e: unknown) => e)
    assert.ok(isFreeQuotaExhausted(err))
    assert.match(describeError(err).detail, /demonstração/)
    assert.ok(!isFreeQuotaExhausted(new Error("boom")))
  })

  it("saldo inicial vem de GET /v1/social-listening/marca/free-quota", async () => {
    const { calls, impl } = gateway(200, { searchesLeft: 10, profilesLeft: 3, plan: "brand_lead" })
    const balance = await fetchFreeQuota((method, path, body) => apiFetch(ctx, method, path, body, impl))
    assert.equal(FREE_QUOTA_PATH, "/v1/social-listening/marca/free-quota")
    assert.equal(`${calls[0].method} ${calls[0].path}`, "GET /v1/social-listening/marca/free-quota")
    assert.equal(calls[0].headers["X-Marca-Id"], MARCA)
    assert.deepEqual(balance, { kind: "quota", searchesLeft: 10, profilesLeft: 3 })
  })

  it("cota zerada mostra zero, não some", () => {
    assert.equal(balanceLabel({ kind: "quota", searchesLeft: 0, profilesLeft: 0 }), "0 pesquisas · 0 perfis grátis")
    assert.equal(balanceLabel({ kind: "quota", searchesLeft: 1, profilesLeft: 1 }), "1 pesquisa · 1 perfil grátis")
  })
})

describe("QA do YouTube: cota e números", () => {
  it("Marca que paga coins não recebe saldo de cota grátis", async () => {
    const { impl } = gateway(200, { searchesLeft: 10, profilesLeft: 10, plan: "brand_pro" })
    const balance = await fetchFreeQuota((method, path, body) => apiFetch(ctx, method, path, body, impl))
    assert.equal(balance, null)
    const empty = gateway(200, { searchesLeft: 0, profilesLeft: 0, plan: "" })
    assert.equal(await fetchFreeQuota((m, p, b) => apiFetch(ctx, m, p, b, empty.impl)), null)
  })

  it("formatNumber usa um só formato: inteiro abaixo de mil, compacto a partir de mil", () => {
    assert.equal(formatNumber(999), "999")
    assert.equal(formatNumber(3700), "3,7\u00a0mil")
    assert.equal(formatNumber(12700), "12,7\u00a0mil")
    assert.equal(formatNumber(1_500_000), "1,5\u00a0mi")
  })
})
