import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { couponsPath, searchCouponAgain, storeCouponsPath } from "../api/coupons"
import { canSearchAgain, COUPON_STATES, couponErrorKey, couponStateBadge, formatStoreDiscount, storeAlertKey } from "./coupons"

// Intl separates "R$" from the amount with a no-break space.
const plain = (text: string) => text.replace(/\s/g, " ")

describe("couponStateBadge", () => {
  it("mapeia os estados de sales.coupons", () => {
    const expected = {
      pending: ["coupons.state.pending", "warning"],
      active: ["coupons.state.active", "success"],
      pending_update: ["coupons.state.pending_update", "warning"],
      pending_deactivation: ["coupons.state.pending_deactivation", "muted"],
      deactivated: ["coupons.state.deactivated", "muted"],
      unsupported: ["coupons.state.unsupported", "neutral"],
      failed: ["coupons.state.failed", "danger"],
    }
    assert.deepEqual([...COUPON_STATES].sort(), Object.keys(expected).sort())
    for (const [state, [labelKey, tone]] of Object.entries(expected)) {
      assert.deepEqual(couponStateBadge(state), { labelKey, tone }, state)
    }
  })

  it("estado desconhecido → rótulo neutro, sem quebrar", () => {
    assert.deepEqual(couponStateBadge("archived"), { labelKey: "coupons.state.unknown", tone: "neutral" })
    assert.deepEqual(couponStateBadge(undefined), { labelKey: "coupons.state.unknown", tone: "neutral" })
  })
})

describe("storeAlertKey", () => {
  it("avisa quando a loja não tem mais o Cupom ou ele não vale", () => {
    assert.equal(storeAlertKey({ state: "active", storeStatus: "not_found" }), "coupons.alert.notFound")
    assert.equal(storeAlertKey({ state: "active", storeStatus: "disabled" }), "coupons.alert.disabled")
  })

  it("ok, vazio, desconhecido ou campo ausente (sales antigo) → sem alerta", () => {
    for (const storeStatus of ["ok", null, undefined, "other"]) assert.equal(storeAlertKey({ state: "active", storeStatus }), null)
    assert.equal(storeAlertKey({ state: "active" }), null)
  })

  it("Cupom que não está ativo → sem alerta", () => {
    assert.equal(storeAlertKey({ state: "deactivated", storeStatus: "not_found" }), null)
  })
})

describe("canSearchAgain", () => {
  const failed = { state: "failed", linkEndedAt: null }

  it("só Dono e Gestor, no Cupom que a loja não tinha", () => {
    assert.equal(canSearchAgain(failed, "owner"), true)
    assert.equal(canSearchAgain(failed, "manager"), true)
    for (const role of ["viewer", null, undefined]) assert.equal(canSearchAgain(failed, role), false)
    assert.equal(canSearchAgain({ state: "active", linkEndedAt: null }, "owner"), false)
  })

  it("Vínculo encerrado → não mostra o botão", () => {
    assert.equal(canSearchAgain({ state: "failed", linkEndedAt: "2026-12-01T00:00:00Z" }, "owner"), false)
  })

  it("pede a busca na rota do Cupom", async () => {
    const calls: string[] = []
    const request = async <T,>(method: string, path: string) => {
      calls.push(`${method} ${path}`)
      return { couponId: "c 1", state: "pending" } as T
    }
    await searchCouponAgain(request, "c 1")
    assert.deepEqual(calls, ["POST /v1/sales/marca/coupons/c%201/recheck"])
    assert.equal(couponErrorKey("coupon_not_recheckable"), "coupons.error.notRecheckable")
  })
})

describe("formatStoreDiscount", () => {
  it("percentage 15 → '15%'; fixed 2000 → 'R$ 20,00'; free_shipping → 'Frete grátis'", () => {
    assert.deepEqual(formatStoreDiscount({ type: "percentage", value: 15 }), { text: "15%" })
    assert.deepEqual(formatStoreDiscount({ type: "percentage", value: 12.5 }), { text: "12,5%" })
    const fixed = formatStoreDiscount({ type: "fixed", value: 2000 })
    assert.equal("text" in fixed ? plain(fixed.text) : null, "R$ 20,00")
    assert.deepEqual(formatStoreDiscount({ type: "free_shipping", value: null }), { labelKey: "coupons.store.freeShipping" })
  })

  it("tipo other → '—'", () => {
    assert.deepEqual(formatStoreDiscount({ type: "other", value: null }), { text: "—" })
    assert.deepEqual(formatStoreDiscount({ type: "bogo", value: 3 }), { text: "—" })
    assert.deepEqual(formatStoreDiscount({ type: "percentage", value: null }), { text: "—" })
  })
})

describe("couponErrorKey", () => {
  it("traduz os erros dos cupons e deixa o resto para o tratamento geral", () => {
    assert.equal(couponErrorKey("store_unavailable"), "coupons.error.storeUnavailable")
    assert.equal(couponErrorKey("module_disabled"), null)
  })
})

describe("caminhos da API", () => {
  it("monta cursor e limite só quando vierem", () => {
    assert.equal(couponsPath(), "/v1/sales/marca/coupons")
    assert.equal(couponsPath("abc=="), "/v1/sales/marca/coupons?cursor=abc%3D%3D")
    assert.equal(
      storeCouponsPath("0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c", "x", 50),
      "/v1/sales/marca/connections/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c/store-coupons?cursor=x&limit=50"
    )
  })
})
