import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { FINANCIAL_SUMMARY, PAYMENT_ORDERS, financeTotals } from "./financial"
import { VISITORS } from "./journeys"
import { NETWORKS, SIGNALS, catalogFor, monitoredBrands, postsFor } from "./tracking"
import { DEMO_RESET_VERSION, dropStoredDemoState } from "../stores/reset-demo"

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const MOCK_DIR = join(__dirname, "..", "..", "..", "lib", "mock-data")

// Demo brands, their ids, placeholder photo hosts and the demo people that
// used to fill lib/mock-data. None may come back.
const DEMO = new RegExp(
  [
    "\\bnatura\\b", "magalu", "magazine ?luiza", "ifood", "\\borg[123]\\b", "picsum", "pravatar",
    "Bianca Torres", "Pedro Alves", "Carolina Souza", "Lucas Oliveira", "Fernanda Costa", "Rafael Nunes",
    "Mariana Pinto", "Thiago Ribeiro", "Amanda Oliveira", "Bruno Santos", "Isabela Mendes", "Giovanna Lopes",
    "Henrique Campos", "Juliana Freitas", "Diego Almeida", "Ana Beatriz Lima", "Carlos Mendes", "Juliana Ferreira",
  ].join("|"),
  "i"
)

describe("finance, benchmark and journeys demo data", () => {
  it("exports no demo payments, tracked brands or visitors", () => {
    assert.deepEqual(PAYMENT_ORDERS, [])
    assert.deepEqual(FINANCIAL_SUMMARY, {})
    assert.deepEqual(VISITORS, [])
    const catalog = catalogFor(MARCA)
    assert.deepEqual(catalog.competitors, [])
    assert.deepEqual(monitoredBrands(MARCA, catalog.defaults), [])
    assert.deepEqual(postsFor([catalog.own.id], catalog.defaults), [])
    assert.deepEqual(NETWORKS, ["instagram", "tiktok", "youtube"])
    assert.equal(SIGNALS.length, 5)
  })

  it("shows dashes in the finance totals", () => {
    const totals = financeTotals(FINANCIAL_SUMMARY[MARCA])
    assert.deepEqual(totals.map((total) => total.value), ["—", "—", "—", "—"])
    assert.equal(PAYMENT_ORDERS.filter((order) => order.organizationId === MARCA).length, 0)
    const zero = { totalContracted: 0, totalApproved: 0, totalPaid: 0, totalPending: 0, totalRevenue: 0, roi: 0 }
    assert.deepEqual(financeTotals(zero).map((total) => total.value), ["R$ 0", "R$ 0", "R$ 0", "R$ 0"])
  })

  it("resets the stored benchmark config once", () => {
    assert.equal(DEMO_RESET_VERSION, 1)
    const initial = { byOrg: {} }
    const stored = { byOrg: { org1: { competitorIds: ["boticario"] } } }
    assert.notDeepEqual({ ...initial, ...stored }, initial)
    assert.deepEqual({ ...initial, ...dropStoredDemoState() }, initial)
  })

  it("finds no demo brand or creator in lib/mock-data", () => {
    const files = readdirSync(MOCK_DIR).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    assert.ok(files.length > 0)
    for (const name of files) {
      assert.doesNotMatch(name, DEMO, name)
      assert.doesNotMatch(readFileSync(join(MOCK_DIR, name), "utf8"), DEMO, name)
    }
  })
})
