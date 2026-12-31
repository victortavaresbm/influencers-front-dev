import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { financialTab } from "./financial-tabs"

describe("aba do Financeiro pelo link", () => {
  it("abre a aba pedida quando ela está na tela", () => {
    assert.equal(financialTab("charges", ["closings", "charges"]), "charges")
  })

  it("abre os Fechamentos sem pedido ou com uma aba que não está na tela", () => {
    assert.equal(financialTab(null, ["closings", "charges"]), "closings")
    assert.equal(financialTab("profile", ["closings", "charges"]), "closings")
    assert.equal(financialTab("commissions", ["closings", "charges"]), "closings")
  })
})
