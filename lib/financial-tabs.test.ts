import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { financialTab, financialTabs } from "./financial-tabs"

describe("aba do Financeiro pelo link", () => {
  it("abre a aba pedida quando ela está na tela", () => {
    assert.equal(financialTab("charges", ["closings", "charges"]), "charges")
  })

  it("abre os Fechamentos sem pedido ou com uma aba que não está na tela", () => {
    assert.equal(financialTab(null, ["closings", "charges"]), "closings")
    assert.equal(financialTab("profile", ["closings", "charges"]), "closings")
    assert.equal(financialTab("commissions", ["closings", "charges"]), "closings")
  })

  it("abre a Comissão para o Dono e o Gestor, e os Dados de cobrança só para o Dono", () => {
    for (const role of ["owner", "manager"] as const) {
      assert.equal(financialTab("commission", financialTabs(role, ["finance"])), "commission", role)
      assert.equal(financialTab("commissions", financialTabs(role, ["finance"])), "commissions", role)
    }
    assert.equal(financialTab("commission", financialTabs(undefined)), "closings")
    assert.equal(financialTab("profile", financialTabs("owner")), "profile")
    assert.equal(financialTab("profile", financialTabs("manager")), "closings")
  })

  it("sem o Módulo mostra as Comissões antigas, e não a aba da taxa", () => {
    const shown = financialTabs("owner", ["sales"])
    assert.equal(financialTab("commissions", shown), "commissions")
    assert.equal(financialTab("commission", shown), "closings")
  })
})
