import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { linkedCreators } from "./brand-creators"
import { entryBrandId } from "./brand-entry"
import { buildRequest, type HttpMethod } from "./client"
import { listMyCoupons, usableCoupons, type CreatorCoupon } from "./creator-coupons"

const BRAND = "0193a1b2-0000-7000-8000-000000000001"
const coupon = (id: string, state: string): CreatorCoupon => ({ id, state, code: "ANA10", discountPercent: 10, connectionId: "s-1", platform: "shopify", createdAt: "2026-12-23T12:00:00Z" })

describe("depois do Aceite final", () => {
  it("o Creator lê os próprios Cupons dentro da Marca", async () => {
    const calls: { method: HttpMethod; path: string }[] = []
    const request = async <T,>(method: HttpMethod, path: string): Promise<T> => {
      calls.push({ method, path })
      return { items: [coupon("c-1", "active")], nextCursor: null } as T
    }
    assert.deepEqual((await listMyCoupons(request)).map((item) => item.id), ["c-1"])
    const { init } = buildRequest({ baseUrl: "https://api.example.com", token: "tok", marcaId: BRAND }, calls[0].method, calls[0].path)
    assert.equal((init.headers as Record<string, string>)["X-Marca-Id"], BRAND)
    assert.deepEqual(await listMyCoupons(async <T,>() => null as T), [])
  })

  it("só mostra Cupom que o comprador pode usar", () => {
    const all = ["pending", "active", "unsupported", "failed", "deactivated"].map((state) => coupon(state, state))
    assert.deepEqual(usableCoupons(all).map((item) => item.state), ["active", "unsupported"])
  })

  it("acha a Marca pelo endereço da página", () => {
    const entries = [{ brandId: BRAND, address: "minha-marca" }]
    assert.equal(entryBrandId(entries, "Minha-Marca"), BRAND)
    assert.equal(entryBrandId(entries, "outra"), null)
  })

  it("a lista de ativos só traz Vínculo ativo", () => {
    const creator = (id: string, linkStatus?: "active" | "ended") => ({ id, name: id, handles: {}, linkStatus })
    assert.deepEqual(linkedCreators([creator("a", "active"), creator("b", "ended"), creator("c")]).map((item) => item.id), ["a"])
  })
})
