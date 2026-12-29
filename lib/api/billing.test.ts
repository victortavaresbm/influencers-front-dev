import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { HttpMethod } from "./client"
import {
  creatorFallback,
  defaultClosingId,
  getClosing,
  groupLines,
  isClosingDetail,
  isLateLine,
  listClosings,
  monthLabel,
  type ClosingDetail,
  type ClosingLine,
  type ClosingSummary,
} from "./billing"

const BASE = "/v1/finance/marca/billing/closings"

function recorder(answer: unknown) {
  const calls: { method: HttpMethod; path: string; body?: unknown }[] = []
  const request = async <T>(method: HttpMethod, path: string, body?: unknown) => {
    calls.push({ method, path, body })
    return answer as T
  }
  return { calls, request }
}

const line = (type: string, creatorId: string | null, amountCents: number, originMonth = "2027-06"): ClosingLine => ({
  type,
  creatorId,
  originMonth,
  amountCents,
})

const summary = (id: string, state: ClosingSummary["state"]): ClosingSummary => ({
  id,
  referenceMonth: "2027-06",
  state,
  totalCents: 100,
})

const detail: ClosingDetail = {
  ...summary("c1", "open"),
  revision: 1,
  approvalDueOn: "2027-07-05",
  lines: [
    line("prize", "a", 1000),
    line("subscription", null, 500),
    line("prize", "b", 2000, "2027-05"),
    line("platform_fee", "a", 100),
    line("adjustment", "a", -100),
  ],
}

describe("Fechamentos", () => {
  it("lista os Fechamentos da Marca", async () => {
    const { calls, request } = recorder({ closings: [summary("c1", "open")] })
    assert.deepEqual(await listClosings(request), [summary("c1", "open")])
    assert.deepEqual(calls, [{ method: "GET", path: BASE, body: undefined }])
  })

  it("lê um Fechamento e separa o detalhe do Dono do resumo do Gestor", async () => {
    const { calls, request } = recorder(detail)
    assert.equal(isClosingDetail(await getClosing(request, "c1")), true)
    assert.equal(calls[0].path, `${BASE}/c1`)
    assert.equal(isClosingDetail(summary("c1", "open")), false)
  })

  it("separa as linhas por Creator, a Taxa e a Assinatura sem somar nada", () => {
    const groups = groupLines(detail.lines)
    assert.deepEqual(
      groups.creators.map((group) => [group.creatorId, group.lines.map((l) => l.type)]),
      [["a", ["prize", "adjustment"]], ["b", ["prize"]]],
    )
    assert.deepEqual(groups.fees, [detail.lines[3]])
    assert.deepEqual(groups.others, [detail.lines[1]])
  })

  it("marca a linha atrasada pelo mês de origem", () => {
    assert.equal(isLateLine(detail.lines[2], "2027-06"), true)
    assert.equal(isLateLine(detail.lines[0], "2027-06"), false)
  })

  it("abre o Fechamento em aberto mais antigo, ou o mais recente", () => {
    assert.equal(defaultClosingId([summary("c3", "approved"), summary("c2", "open"), summary("c1", "open")]), "c1")
    assert.equal(defaultClosingId([summary("c2", "approved"), summary("c1", "settled_empty")]), "c2")
    assert.equal(defaultClosingId([]), null)
  })

  it("escreve o mês no idioma da tela", () => {
    assert.equal(monthLabel("2027-06", "pt"), "junho de 2027")
    assert.equal(monthLabel("2027-01", "en"), "January 2027")
  })

  it("Nome indisponível vira Creator e o fim do id", () => {
    assert.equal(creatorFallback("0193a1b2-c3d4-7e5f-8a9b-00000000f001"), "Creator 00f001")
  })
})
