import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { ApiError, type HttpMethod } from "./client"
import {
  adjustClosing,
  adjustmentInput,
  adjustmentRefused,
  approveClosing,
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

describe("Ajuste e aprovação", () => {
  const form = { direction: "add" as const, amount: "1.234,56", reason: " bônus " }

  it("Ajustar sem motivo não envia", () => {
    assert.deepEqual(adjustmentInput("a", { ...form, reason: "   " }), { invalid: "reason" })
  })

  it("monta o valor em centavos, com sinal", () => {
    assert.deepEqual(adjustmentInput("a", form), { input: { creatorId: "a", amountCents: 123456, reason: "bônus" } })
    assert.equal(adjustmentInput("a", { ...form, direction: "abate", amount: "10.5" }).input?.amountCents, -1050)
    assert.equal(adjustmentInput("a", { ...form, amount: "7" }).input?.amountCents, 700)
  })

  it("recusa valor zero, negativo ou ambíguo", () => {
    for (const amount of ["", "0", "-5", "1.234.5", "1,234.56", "abc", "0.123", "0.123,45", "01.234", "00.500"]) {
      assert.deepEqual(adjustmentInput("a", { ...form, amount }), { invalid: "amount" }, amount)
    }
  })

  it("Aprovar e ajustar usam as rotas do Fechamento", async () => {
    const { calls, request } = recorder(detail)
    await adjustClosing(request, "c1", { creatorId: "a", amountCents: -100, reason: "x" })
    await approveClosing(request, "c1")
    assert.deepEqual(calls, [
      { method: "POST", path: `${BASE}/c1/adjustments`, body: { creatorId: "a", amountCents: -100, reason: "x" } },
      { method: "POST", path: `${BASE}/c1/approval`, body: undefined },
    ])
  })

  it("só a resposta de validação garante que nada foi gravado", () => {
    assert.equal(adjustmentRefused(new ApiError(400, "adjustment_below_zero")), true)
    assert.equal(adjustmentRefused(new ApiError(409, "closing_not_open")), true)
    assert.equal(adjustmentRefused(new ApiError(0, "network_error")), false)
    assert.equal(adjustmentRefused(new ApiError(502, "http_502")), false)
  })
})
