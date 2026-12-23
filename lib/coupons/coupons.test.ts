import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { couponsPath, storeCouponsPath } from "../api/coupons"
import { COUPON_STATES, couponErrorKey, couponStateBadge, formatStoreDiscount } from "./coupons"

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
