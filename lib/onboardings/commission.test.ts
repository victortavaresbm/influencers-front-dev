import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { commissionLines } from "./commission"
import { reportedItems } from "./onboarding"

const rate = (rateBps?: number) => ({ platform: true, rateBps })
const none = { platform: false }

// i18n module is a client module and does not load under node --test.
const source = readFileSync("lib/i18n.ts", "utf8")
const texts = (key: string) => [...source.matchAll(new RegExp(`"${key.replace(/\./g, "\\.")}": "([^"]*)"`, "g"))].map((match) => match[1])

// The lines as the screen shows them, in Portuguese.
const shown = (...args: Parameters<typeof commissionLines>) => {
  const { lines, noteKey } = commissionLines(...args)
  const text = lines.map(({ labelKey, valueKey, vars }) => `${texts(labelKey)[0]}: ${texts(valueKey)[0].replace("{rate}", vars?.rate ?? "")}`)
  return noteKey ? [...text, texts(noteKey)[0]] : text
}

describe("the Commission in the Final Acceptance", () => {
  it("shows the rate sent", () => {
    assert.deepEqual(shown(rate(1500), undefined, "pt"), ["Comissão: 15% por venda"])
    assert.deepEqual(shown(rate(1500), rate(1500), "pt"), ["Comissão: 15% por venda"])
  })

  it("shows both rates when it changed, and says the current one applies to the next sales", () => {
    const lines = shown(rate(1000), rate(1200), "pt")
    assert.deepEqual(lines.slice(0, 2), ["Comissão enviada: 10% por venda", "Comissão atual: 12% por venda"])
    assert.match(lines[2], /Nas próximas vendas vale a atual/)
  })

  it("says there is no Commission through the Platform, which is not 0%", () => {
    assert.deepEqual(shown(none, undefined, "pt"), ["Comissão: Sem Comissão pela Plataforma"])
    assert.deepEqual(shown(rate(0), undefined, "pt"), ["Comissão: 0% por venda"])
  })

  it("compares the Module too", () => {
    assert.equal(shown(none, rate(0), "pt")[1], "Comissão atual: 0% por venda")
    assert.equal(shown(rate(0), none, "pt")[1], "Comissão atual: Sem Comissão pela Plataforma")
    assert.equal(shown(none, none, "pt").length, 1)
  })

  it("says the Brand has no rate now, without inventing one", () => {
    const lines = shown(rate(1000), rate(), "pt")
    assert.equal(lines[1], "Comissão atual: Taxa não definida")
    assert.match(lines[2], /venda paga sem taxa definida não gera Comissão/)
  })

  it("shows nothing for a version sent without the information", () => {
    assert.deepEqual(commissionLines(undefined, undefined, "pt"), { lines: [], noteKey: null })
    assert.deepEqual(commissionLines(undefined, rate(1000), "pt"), { lines: [], noteKey: null })
  })

  it("writes the decimals of the locale", () => {
    assert.equal(commissionLines(rate(1255), undefined, "pt").lines[0].vars?.rate, "12,55%")
    assert.equal(commissionLines(rate(1250), undefined, "en").lines[0].vars?.rate, "12.5%")
    // Spanish puts a no-break space before the sign.
    assert.equal(commissionLines(rate(10000), undefined, "es").lines[0].vars?.rate, "100\u00a0%")
  })

  it("lists the missing rate as something the Brand resolves elsewhere, in three languages", () => {
    assert.deepEqual(reportedItems(["manager", "commission_rate"]), ["commission_rate"])
    assert.deepEqual(texts("onboarding.missing.commission_rate"), ["Taxa de Comissão", "Commission rate", "Tasa de Comisión"])
    for (const key of ["onboarding.commission.define", "onboarding.commission.wait", "entry.summary.commission", "entry.summary.commissionSent", "entry.summary.commissionCurrent", "entry.summary.commissionPerSale", "entry.summary.commissionNone", "entry.summary.commissionUnset", "entry.summary.commissionChanged", "entry.summary.commissionUnsetNote"]) {
      assert.equal(texts(key).length, 3, key)
    }
  })
})

describe("commissionLines after the acceptance", () => {
  const at1500 = { platform: true, rateBps: 1500 }

  it("does not show the rate sent as the one in force", () => {
    const { lines, noteKey } = commissionLines(at1500, undefined, "pt", true)
    assert.deepEqual(lines.map((line) => line.labelKey), ["entry.summary.commissionSent"])
    assert.equal(noteKey, "entry.summary.commissionAccepted")
  })

  it("says nothing more without a Commission by the Platform", () => {
    const { lines, noteKey } = commissionLines({ platform: false }, undefined, "pt", true)
    assert.deepEqual(lines.map((line) => line.labelKey), ["entry.summary.commission"])
    assert.equal(noteKey, null)
  })
})
