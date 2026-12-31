import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { HttpMethod } from "./client"
import { COMMISSIONS_PATH, commissionAmount, commissionStatusKey, getCommissions, isCommissionList } from "./commissions"

function recorder() {
  const calls: { method: HttpMethod; path: string }[] = []
  const request = async <T>(method: HttpMethod, path: string) => {
    calls.push({ method, path })
    return {} as T
  }
  return { calls, request }
}

const all = { creatorId: "c 1", status: "PENDING" as const, month: "2027-03" }

describe("Comissões da Marca", () => {
  it("o Dono pede com os filtros e o cursor", async () => {
    const { calls, request } = recorder()
    await getCommissions(request, true, {})
    await getCommissions(request, true, all, "next/1")
    assert.deepEqual(calls, [
      { method: "GET", path: COMMISSIONS_PATH },
      { method: "GET", path: `${COMMISSIONS_PATH}?status=PENDING&month=2027-03&creatorId=c+1&cursor=next%2F1` },
    ])
  })

  it("o Gestor não manda Creator, cursor nem limite", async () => {
    const { calls, request } = recorder()
    await getCommissions(request, false, all, "next")
    assert.equal(calls[0].path, `${COMMISSIONS_PATH}?status=PENDING&month=2027-03`)
  })

  it("deixa de fora um mês incompleto ou inválido", async () => {
    const { calls, request } = recorder()
    for (const month of ["2027", "2027-13", "março", ""]) await getCommissions(request, true, { month })
    assert.ok(calls.every((call) => call.path === COMMISSIONS_PATH))
  })

  it("distingue a lista do resumo do Gestor", () => {
    const totals = { calculating: { count: 0 } }
    assert.equal(isCommissionList({ totals, rateMissing: false } as never), false)
    assert.equal(isCommissionList({ totals, rateMissing: false, commissions: [], nextCursor: null } as never), true)
  })

  it("em cálculo não tem valor, nem R$ 0,00", () => {
    assert.equal(commissionAmount({ status: "CALCULATING", amountCents: null }), null)
    assert.equal(commissionAmount({ status: "CALCULATING", amountCents: 0 }), null)
    assert.equal(commissionAmount({ status: "REVERSED", amountCents: 0 }), 0)
    assert.equal(commissionAmount({ status: "DUE", amountCents: 1500 }), 1500)
  })

  it("um status desconhecido não vira outro", () => {
    assert.equal(commissionStatusKey("DUE"), "brandCommissions.status.DUE")
    assert.equal(commissionStatusKey("toString"), "brandCommissions.status.unknown")
  })
})
