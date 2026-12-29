import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { ApiError, type HttpMethod } from "./client"
import {
  adjustClosing,
  adjustmentInput,
  adjustmentRefused,
  approveClosing,
  CHARGES_PATH,
  chargeDateNote,
  chargeNeedsReread,
  mergedChargeState,
  payableUrl,
  creatorFallback,
  daysOverdue,
  defaultChargeId,
  getBillingProfile,
  getCharge,
  invoiceFileName,
  invoicePath,
  isChargeDetail,
  listCharges,
  defaultClosingId,
  getClosing,
  groupLines,
  isClosingDetail,
  isLateLine,
  listClosings,
  monthLabel,
  formatCnpj,
  saveBillingProfile,
  BILLING_PROFILE_PATH,
  type ChargeSummary,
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

const charge = (id: string, state: ChargeSummary["state"], dueOn = "2027-07-10"): ChargeSummary => ({
  id,
  closingId: "c1",
  amountCents: 1000,
  dueOn,
  state,
})

describe("Cobranças", () => {
  it("lists the charges of the Marca", async () => {
    const { calls, request } = recorder({ charges: [charge("a", "open")] })
    assert.deepEqual(await listCharges(request), [charge("a", "open")])
    assert.deepEqual(calls, [{ method: "GET", path: CHARGES_PATH, body: undefined }])
    assert.deepEqual(await listCharges(recorder(undefined).request), [])
  })

  it("reads one charge, and tells the Dono's detail from the Gestor's summary", async () => {
    const { calls, request } = recorder(charge("a", "open"))
    const answer = await getCharge(request, "a/b")
    assert.equal(calls[0].path, `${CHARGES_PATH}/a%2Fb`)
    assert.equal(isChargeDetail(answer), false)
    assert.equal(isChargeDetail({ ...charge("a", "open"), referenceMonth: "2027-06", lines: [], invoices: [] }), true)
  })

  it("opens the oldest open charge, or the newest one", () => {
    assert.equal(defaultChargeId([charge("new", "open"), charge("old", "open"), charge("paid", "paid")]), "old")
    assert.equal(defaultChargeId([charge("new", "paid"), charge("old", "paid")]), "new")
    assert.equal(defaultChargeId([]), null)
  })

  it("counts the days past due in Brasília, for an open charge only", () => {
    // 02:00 UTC of the 11th is still the 10th in Brasília: due today, not late.
    assert.equal(daysOverdue(charge("a", "open"), new Date("2027-07-11T02:00:00Z")), 0)
    assert.equal(daysOverdue(charge("a", "open"), new Date("2027-07-11T12:00:00Z")), 1)
    assert.equal(daysOverdue(charge("a", "open"), new Date("2027-07-13T12:00:00Z")), 3)
    assert.equal(daysOverdue(charge("a", "open"), new Date("2027-07-01T12:00:00Z")), 0)
    assert.equal(daysOverdue(charge("a", "paid"), new Date("2027-08-01T12:00:00Z")), 0)
    assert.equal(daysOverdue(charge("a", "pending_confirmation"), new Date("2027-08-01T12:00:00Z")), 0)
  })

  const dates = { state: "open" as const, dueOn: "2027-07-10", paidOn: null, suspensionDueOn: "2027-07-25", suspendedOn: null }
  const at = (day: string) => new Date(`${day}T12:00:00Z`)

  it("says when an overdue charge leads to suspension, without promising a day already gone", () => {
    assert.deepEqual(chargeDateNote(dates, at("2027-07-11")), { kind: "suspensionForecast", date: "2027-07-25" })
    assert.deepEqual(chargeDateNote(dates, at("2027-07-25")), { kind: "suspensionForecast", date: "2027-07-25" })
    assert.deepEqual(chargeDateNote(dates, at("2027-07-26")), { kind: "suspensionPast", date: "2027-07-25" })
    // 02:00Z is still the 25th in Brasília.
    assert.equal(chargeDateNote(dates, new Date("2027-07-26T02:00:00Z"))?.kind, "suspensionForecast")
    assert.equal(chargeDateNote({ ...dates, suspensionDueOn: null }, at("2027-07-11")), null)
  })

  it("shows the Marca's suspension on an overdue charge only", () => {
    const suspended = { ...dates, suspendedOn: "2027-07-26" }
    assert.deepEqual(chargeDateNote(suspended, at("2027-07-27")), { kind: "suspendedOn", date: "2027-07-26" })
    assert.deepEqual(chargeDateNote({ ...suspended, suspensionDueOn: null }, at("2027-07-27")), { kind: "suspendedOn", date: "2027-07-26" })
    assert.equal(chargeDateNote(suspended, at("2027-07-10")), null)
    assert.equal(chargeDateNote({ ...suspended, state: "paid" }, at("2027-07-27")), null)
    assert.equal(chargeDateNote({ ...suspended, state: "pending_confirmation" }, at("2027-07-27")), null)
  })

  it("shows the payment day of a paid charge only", () => {
    const paid = { ...dates, state: "paid" as const, paidOn: "2027-07-12", suspensionDueOn: null }
    assert.deepEqual(chargeDateNote(paid, at("2027-08-01")), { kind: "paidOn", date: "2027-07-12" })
    assert.equal(chargeDateNote({ ...paid, paidOn: null }, at("2027-08-01")), null)
    assert.equal(chargeDateNote({ ...paid, state: "open" }, at("2027-07-01")), null)
  })

  it("shows no date when the finance does not send them yet", () => {
    assert.equal(chargeDateNote({ state: "open", dueOn: "2027-07-10" }, at("2027-08-01")), null)
    assert.equal(chargeDateNote({ state: "paid", dueOn: "2027-07-10" }, at("2027-08-01")), null)
  })

  it("addresses an invoice of a charge, and names it as finance does when the header is hidden", () => {
    assert.equal(invoicePath("a", "i"), `${CHARGES_PATH}/a/invoices/i`)
    assert.equal(invoiceFileName({ id: "i", contentType: "application/pdf" }, null), "invoice-i.pdf")
    assert.equal(invoiceFileName({ id: "i", contentType: "application/xml" }, null), "invoice-i.xml")
    assert.equal(invoiceFileName({ id: "i", contentType: "application/pdf" }, "nota-7.pdf"), "nota-7.pdf")
  })
})

describe("dados de cobrança", () => {
  const profile = { cnpj: "11222333000181", legalName: "Marca Exemplo Ltda", billingEmail: "financeiro@marca.example", state: "synced" }

  it("reads the stored profile", async () => {
    const { calls, request } = recorder(profile)
    assert.deepEqual(await getBillingProfile(request), profile)
    assert.deepEqual(calls, [{ method: "GET", path: BILLING_PROFILE_PATH, body: undefined }])
  })

  it("answers null when the Platform has not configured it", async () => {
    const request = async <T>(): Promise<T> => {
      throw new ApiError(404, "billing_profile_not_found")
    }
    assert.equal(await getBillingProfile(request), null)
    await assert.rejects(
      getBillingProfile(async () => {
        throw new ApiError(403, "forbidden")
      }),
    )
  })

  it("saves legal name and e-mail, trimmed, never the CNPJ", async () => {
    const { calls, request } = recorder(profile)
    await saveBillingProfile(request, { legalName: " Marca Exemplo Ltda ", billingEmail: " financeiro@marca.example " })
    assert.deepEqual(calls, [
      { method: "PUT", path: BILLING_PROFILE_PATH, body: { legalName: "Marca Exemplo Ltda", billingEmail: "financeiro@marca.example" } },
    ])
  })

  it("punctuates a numeric or alphanumeric CNPJ", () => {
    assert.equal(formatCnpj("11222333000181"), "11.222.333/0001-81")
    assert.equal(formatCnpj("12ABC34501DE35"), "12.ABC.345/01DE-35")
    assert.equal(formatCnpj("123"), "123")
  })
})

describe("lista e detalhe da cobrança, lidos em separado", () => {
  const list = [charge("a", "open"), charge("b", "paid")]
  const reread = (chosen: string | null, paying: string | null, detail?: { id: string; state: ChargeSummary["state"] }, charges = list) =>
    chargeNeedsReread({ charges, chosen, paying, detail: detail ?? null })

  it("offers to pay only when both say open", () => {
    const detail = { state: "open" as const, paymentUrl: "https://asaas.example/i/1" }
    assert.equal(payableUrl("open", detail), detail.paymentUrl)
    assert.equal(payableUrl("paid", detail), null)
    assert.equal(payableUrl(undefined, detail), null)
    assert.equal(payableUrl("open", { ...detail, state: "paid" }), null)
    assert.equal(payableUrl("open", { state: "open" }), null)
  })

  it("shows paid as soon as either says so", () => {
    assert.equal(mergedChargeState("paid", "open"), "paid")
    assert.equal(mergedChargeState("open", "paid"), "paid")
    assert.equal(mergedChargeState("open", "open"), "open")
    assert.equal(mergedChargeState(undefined, "open"), "open")
  })

  it("rereads while the charge being paid is open in the list", () => {
    assert.equal(reread("a", "a", { id: "a", state: "open" }), true)
    assert.equal(reread("b", "a", { id: "b", state: "paid" }), true)
  })

  it("keeps rereading while the detail has not left open, or failed to be read", () => {
    assert.equal(reread("b", "b", { id: "b", state: "open" }), true)
    assert.equal(reread("b", "b"), true)
    assert.equal(reread("b", "b", { id: "a", state: "paid" }), true)
  })

  it("rereads when list and detail disagree, paying or not", () => {
    assert.equal(reread("b", null, { id: "b", state: "open" }), true)
    assert.equal(reread("a", null, { id: "a", state: "paid" }), true)
  })

  it("stops when both left open, and does not poll a charge nobody is paying", () => {
    assert.equal(reread("b", "b", { id: "b", state: "paid" }), false)
    assert.equal(reread("a", null, { id: "a", state: "open" }), false)
    assert.equal(reread("a", null), false)
    assert.equal(reread("b", "b", { id: "b", state: "paid" }, []), false)
  })
})
