import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { ApiError } from "./client"
import { beginCorrection, forgetCorrection, pendingCorrection, refusedForGood, stillPending, type PendingStore } from "./pending-correction"

// Survives a "reload": only what was written to it is left.
function memory(): PendingStore {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  }
}

const input = { creatorId: "cr1", amountCents: -1250, reason: "Valor a mais" }

describe("diferença sem resposta", () => {
  it("é guardada com a chave antes do envio e volta igual depois de recarregar", () => {
    const store = memory()
    const sent = beginCorrection(store, "c1", input, () => "k1")
    assert.deepEqual(sent, { ...input, idempotencyKey: "k1" })
    assert.deepEqual(pendingCorrection(store, "c1"), sent)
    assert.equal(pendingCorrection(store, "c2"), null)
  })

  it("enquanto uma espera, não começa outra por cima", () => {
    const store = memory()
    beginCorrection(store, "c1", input, () => "k1")
    assert.equal(beginCorrection(store, "c1", input, () => "k2"), null)
    assert.equal(pendingCorrection(store, "c1")?.idempotencyKey, "k1")
  })

  it("resolvida a primeira, uma segunda igual leva outra chave", () => {
    const store = memory()
    const first = beginCorrection(store, "c1", input)!
    forgetCorrection(store, "c1", first.idempotencyKey)
    const second = beginCorrection(store, "c1", input)!
    assert.notEqual(second.idempotencyKey, first.idempotencyKey)
  })

  it("só esquece a chave que foi resolvida", () => {
    const store = memory()
    beginCorrection(store, "c1", input, () => "k2")
    forgetCorrection(store, "c1", "k1")
    assert.equal(pendingCorrection(store, "c1")?.idempotencyKey, "k2")
  })

  it("não reenvia a cópia que outra aba descartou ou substituiu", () => {
    const store = memory()
    const shown = beginCorrection(store, "c1", input, () => "k1")!
    assert.equal(stillPending(store, "c1", shown.idempotencyKey), true)
    forgetCorrection(store, "c1", "k1")
    assert.equal(stillPending(store, "c1", shown.idempotencyKey), false)
    beginCorrection(store, "c1", input, () => "k2")
    assert.equal(stillPending(store, "c1", shown.idempotencyKey), false)
  })

  it("ignora o que não for um envio inteiro", () => {
    const store = memory()
    for (const value of ["{", "null", '{"idempotencyKey":"k1"}', '{"idempotencyKey":"k1","amountCents":1,"reason":"x"}']) {
      store.setItem("admin.correction.pending.c1", value)
      assert.equal(pendingCorrection(store, "c1"), null)
    }
  })

  it("se o navegador não guarda, falha antes do envio", () => {
    const full: PendingStore = {
      ...memory(),
      setItem: () => {
        throw new Error("quota")
      },
    }
    assert.throws(() => beginCorrection(full, "c1", input))
  })

  it("só uma recusa definitiva descarta o envio", () => {
    for (const status of [400, 404, 409]) assert.equal(refusedForGood(new ApiError(status, "x")), true)
    for (const status of [0, 401, 403, 408, 429, 500, 502]) assert.equal(refusedForGood(new ApiError(status, "x")), false)
    assert.equal(refusedForGood(new Error("timeout")), false)
  })
})
