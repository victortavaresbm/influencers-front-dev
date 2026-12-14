import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { ApiError, apiFetch, type ApiContext, type HttpMethod } from "../api/client"
import { createCustomDelivery, updateCustomDelivery, type BrandScoringRule } from "../api/scoring"
import { toRow } from "./brand-table"
import { CUSTOM_DELIVERY_NAME_MAX, customDeliveryErrorKey, readCustomDeliveryForm, upsertRow } from "./custom-delivery"

const MARCA = "0f8e6a52-3c1d-4b7e-9a2f-5d6c7b8a9e01"
const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA }

function delivery(overrides: Partial<BrandScoringRule> = {}): BrandScoringRule {
  return { factTypeKey: "custom_0193", name: "Gravar depoimento", kind: "custom_delivery", points: 8, suggestedPoints: null, customized: false, ...overrides }
}

function gateway(status: number, body: unknown) {
  const calls: { method: string; path: string; headers: Record<string, string>; body: unknown }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ method: String(init.method), path: new URL(url).pathname, headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined })
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  const request = <T,>(method: HttpMethod, path: string, payload?: unknown) => apiFetch<T>(ctx, method, path, payload, impl)
  return { calls, request }
}

// The pt-BR copy of a message key, read from the dictionary's source: the
// i18n module is a client module and does not load under node --test.
function ptText(key: string) {
  const source = readFileSync("lib/i18n.ts", "utf8")
  const match = source.match(new RegExp(`"${key.replace(/\./g, "\\.")}": "([^"]*)"`))
  return match?.[1]
}

describe("custom delivery", () => {
  it("cria com nome e pontos e a linha entra na tabela como Entrega personalizada", async () => {
    const { calls, request } = gateway(201, delivery())
    const form = readCustomDeliveryForm("  Gravar depoimento ", "8")
    assert.ok(form.ok)

    const created = await createCustomDelivery(request, form.input)
    const rows = upsertRow([toRow(delivery({ factTypeKey: "link_click", name: "Clique no link", kind: "link_click", points: 2 }))], created)

    assert.equal(`${calls[0].method} ${calls[0].path}`, "POST /v1/gamification/marca/custom-deliveries")
    assert.deepEqual(calls[0].body, { name: "Gravar depoimento", points: 8 })
    assert.equal(calls[0].headers["X-Marca-Id"], MARCA)
    assert.equal(rows.length, 2)
    assert.deepEqual(rows[1], { key: "custom_0193", name: "Gravar depoimento", kind: "custom_delivery", points: 8, badge: "suggested", editable: false })
  })

  it("recusa nome em branco e pontos negativos antes de enviar", () => {
    assert.deepEqual(readCustomDeliveryForm("   ", "8"), { ok: false, problem: "nameRequired" })
    assert.deepEqual(readCustomDeliveryForm("Gravar depoimento", "-1"), { ok: false, problem: "invalidPoints" })
    assert.deepEqual(readCustomDeliveryForm("Gravar depoimento", "1.5"), { ok: false, problem: "invalidPoints" })
    assert.deepEqual(readCustomDeliveryForm("x".repeat(CUSTOM_DELIVERY_NAME_MAX + 1), "8"), { ok: false, problem: "nameTooLong" })
    assert.deepEqual(readCustomDeliveryForm("Gravar depoimento", "0"), { ok: true, input: { name: "Gravar depoimento", points: 0 } })
  })

  it("renomear envia PUT com name e points", async () => {
    const renamed = delivery({ name: "Gravar depoimento em vídeo", points: 10 })
    const { calls, request } = gateway(200, renamed)

    const saved = await updateCustomDelivery(request, "custom_0193", { name: "Gravar depoimento em vídeo", points: 10 })
    const rows = upsertRow([toRow(delivery())], saved)

    assert.equal(`${calls[0].method} ${calls[0].path}`, "PUT /v1/gamification/marca/custom-deliveries/custom_0193")
    assert.deepEqual(calls[0].body, { name: "Gravar depoimento em vídeo", points: 10 })
    assert.equal(rows.length, 1)
    assert.equal(rows[0].name, "Gravar depoimento em vídeo")
  })

  it("traduz 422 invalid_custom_delivery em texto pt-BR", async () => {
    const { request } = gateway(422, { code: "invalid_custom_delivery" })
    const err = await createCustomDelivery(request, { name: "Gravar depoimento", points: 8 }).catch((e: unknown) => e)
    assert.ok(err instanceof ApiError)

    const key = customDeliveryErrorKey(err.code)
    assert.equal(key, "settings.scoring.customDelivery.error.invalid")
    assert.equal(ptText(key), "Dê um nome de até 120 caracteres e pontos inteiros a partir de 0.")
    assert.equal(customDeliveryErrorKey("something_else"), null)
  })
})
