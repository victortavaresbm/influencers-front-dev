import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  attachInvoice,
  canAttachInvoice,
  canCorrect,
  canReturn,
  cancelCharge,
  cancelErrorMessage,
  cancellableCharge,
  correctionForm,
  needsNewInvoice,
  reasonInput,
  recordCorrection,
  listCorrections,
  returnClosing,
  chargeDueOn,
  chargeErrorMessage,
  chargeStep,
  closingStateParam,
  downloadInvoice,
  fileRefused,
  rereadClosing,
  findAdminClosing,
  launchCharge,
  listAdminClosings,
  mayHaveWritten,
  mergePage,
  singleFlight,
  withCharge,
  withInvoice,
  actorName,
  disputeOf,
  DOSSIER_EVENT_LABELS,
  getDossier,
  splitEvents,
  splitLines,
  type DossierEvent,
  type AdminCharge,
  type AdminClosing,
  type AdminInvoice,
} from "./admin-billing"
import { ADMIN_ERRORS } from "../admin/errors"
import { ApiError, type ApiContext } from "./client"

const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: null }

function gateway(status = 200, body: unknown = {}) {
  const calls: { call: string; headers: Record<string, string> }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    const { pathname, search } = new URL(url)
    calls.push({ call: `${init.method} ${pathname}${search}`, headers: init.headers as Record<string, string> })
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

const closing = (id: string): AdminClosing => ({
  id,
  marcaId: "m1",
  referenceMonth: "2027-06",
  state: "approved",
  totalCents: 160_000,
  revision: 1,
  approvalDueOn: "2027-07-05",
  legalName: "Marca Exemplo Ltda",
  cnpj: "11222333000181",
  billingEmail: "financeiro@marca.example",
  lines: [],
  invoices: [],
  charges: [],
})

describe("listAdminClosings", () => {
  it("lista os Fechamentos de todas as Marcas na situação pedida, sem Marca no cabeçalho", async () => {
    const { calls, impl } = gateway(200, { closings: [closing("c1")], nextCursor: "abc=" })
    const page = await listAdminClosings(ctx, { state: "approved" }, impl)
    assert.deepEqual(page, { closings: [closing("c1")], nextCursor: "abc=" })
    assert.equal(calls[0].call, "GET /v1/finance/admin/closings?state=approved")
    assert.equal(calls[0].headers["X-Marca-Id"], undefined)
  })

  it("pede a página seguinte pelo cursor", async () => {
    const { calls, impl } = gateway(200, { closings: [], nextCursor: null })
    const page = await listAdminClosings(ctx, { state: "paid", cursor: "abc=" }, impl)
    assert.equal(calls[0].call, "GET /v1/finance/admin/closings?state=paid&cursor=abc%3D")
    assert.deepEqual(page, { closings: [], nextCursor: undefined })
  })

  it("repassa o código de erro da API", async () => {
    const { impl } = gateway(400, { code: "invalid_cursor" })
    await assert.rejects(
      listAdminClosings(ctx, { state: "open" }, impl),
      (err) => err instanceof ApiError && err.code === "invalid_cursor"
    )
  })
})

describe("mergePage", () => {
  it("acrescenta a página seguinte sem repetir um Fechamento", () => {
    assert.deepEqual(mergePage([closing("c1")], [closing("c1"), closing("c2")]).map((c) => c.id), ["c1", "c2"])
  })
})

describe("closingStateParam", () => {
  it("começa nos aprovados quando o valor do filtro não é uma situação", () => {
    assert.equal(closingStateParam("paid"), "paid")
    assert.equal(closingStateParam(null), "approved")
  })
})

describe("downloadInvoice", () => {
  it("baixa o arquivo da nota de um Fechamento", async () => {
    const { calls, impl } = gateway(200, "arquivo")
    const file = await downloadInvoice(ctx, "c1", "i1", impl)
    assert.equal(calls[0].call, "GET /v1/finance/admin/closings/c1/invoices/i1")
    assert.equal(await file.blob.text(), '"arquivo"')
  })
})

const invoice: AdminInvoice = { id: "i1", contentType: "application/pdf", sizeBytes: 10, revision: 1, attachedAt: "2027-07-06T12:00:00Z" }
const charge = (state: AdminCharge["state"]): AdminCharge => ({
  id: "g1",
  amountCents: 160_000,
  dueOn: "2027-07-12",
  state,
  needsAttention: false,
})
const invoiced = (...charges: AdminCharge[]): AdminClosing => ({ ...closing("c1"), invoices: [invoice], charges })

describe("attachInvoice", () => {
  it("envia o arquivo como o próprio corpo", async () => {
    let sent: RequestInit | undefined
    let url = ""
    const impl = (async (to: string, init: RequestInit) => {
      url = to
      sent = init
      return new Response(JSON.stringify(invoice), { status: 201 })
    }) as unknown as typeof fetch
    const file = new Blob(["%PDF-1.7"], { type: "application/pdf" })
    assert.deepEqual(await attachInvoice(ctx, "c1", file, impl), invoice)
    assert.equal(url, "https://api.example.com/v1/finance/admin/closings/c1/invoices")
    assert.equal(sent?.method, "POST")
    assert.equal(sent?.body, file)
    assert.equal((sent?.headers as Record<string, string>)["Content-Type"], "application/pdf")
  })

  it("traduz formato e tamanho recusados, pelo gateway ou pelo finance", async () => {
    for (const code of ["invoice_invalid_type", "content_too_large", "body_too_large"]) {
      const { impl } = gateway(400, { code })
      await assert.rejects(attachInvoice(ctx, "c1", new Blob(["x"]), impl), (err) => {
        assert.equal(chargeErrorMessage(err), ADMIN_ERRORS[code])
        return Boolean(ADMIN_ERRORS[code])
      })
    }
  })

  it("só dá por não gravado o que a API recusou", () => {
    assert.equal(mayHaveWritten(new ApiError(413, "body_too_large")), false)
    assert.equal(mayHaveWritten(new ApiError(408, "http_408")), true)
    assert.equal(mayHaveWritten(new ApiError(504, "http_504")), true)
    assert.equal(mayHaveWritten(new ApiError(0, "network_error")), true)
  })
})

describe("rereadClosing", () => {
  const connect = async () => ctx
  const page = (row: AdminClosing) => gateway(200, { closings: [row] }).impl

  it("avisa que a leitura falhou em vez de engolir o erro", async () => {
    const result = await rereadClosing(connect, "approved", "c1", gateway(503, {}).impl)
    assert.equal(result.status, "failed")
    const offline = await rereadClosing(async () => Promise.reject(new Error("sem sessão")), "approved", "c1")
    assert.equal(offline.status, "failed")
  })

  it("acha só na leitura seguinte a nota que gravou depois", async () => {
    const early = await rereadClosing(connect, "approved", "c1", page(closing("c1")))
    assert.deepEqual(early.status === "found" && early.closing.invoices, [])
    const later = await rereadClosing(connect, "approved", "c1", page(invoiced()))
    assert.deepEqual(later.status === "found" && later.closing.invoices, [invoice])
  })

  it("diz quando o Fechamento saiu do filtro", async () => {
    assert.equal((await rereadClosing(connect, "approved", "c2", page(closing("c1")))).status, "gone")
  })

  it("não relê depois de um arquivo recusado", () => {
    assert.equal(fileRefused(new ApiError(400, "invoice_invalid_type")), true)
    assert.equal(fileRefused(new ApiError(413, "body_too_large")), true)
    assert.equal(fileRefused(new ApiError(409, "closing_not_approved")), false)
    assert.equal(fileRefused(new ApiError(0, "network_error")), false)
  })
})

describe("launchCharge", () => {
  it("lança a cobrança do Fechamento sem corpo", async () => {
    const { calls, impl } = gateway(200, { ...charge("open"), closingId: "c1", revision: 1 })
    assert.equal((await launchCharge(ctx, "c1", impl)).state, "open")
    assert.equal(calls[0].call, "POST /v1/finance/admin/closings/c1/charge")
  })

  it("orienta a salvar a configuração quando o cliente do Asaas não foi confirmado", () => {
    assert.match(chargeErrorMessage(new ApiError(409, "billing_profile_pending")) ?? "", /Salve.*de novo/)
  })

  it("diz que o Fechamento segue aprovado quando o Asaas recusa a cobrança", () => {
    assert.match(chargeErrorMessage(new ApiError(502, "billing_provider_rejected")) ?? "", /segue aprovado/)
  })

  it("traduz a página de Fechamentos recusada", () => {
    assert.ok(chargeErrorMessage(new ApiError(400, "invalid_closing_page")))
  })

  it("diz que a cobrança segue aguardando quando a repetição é recusada", () => {
    assert.match(chargeErrorMessage(new ApiError(502, "billing_provider_rejected"), true) ?? "", /segue aguardando confirmação/)
  })

  it("traduz as demais recusas do lançamento", () => {
    for (const code of ["closing_not_approved", "invoice_required", "charge_cancellation_pending"]) {
      assert.ok(chargeErrorMessage(new ApiError(409, code)), code)
    }
  })

  it("conta o vencimento 5 dias depois do dia em Brasília", () => {
    assert.equal(chargeDueOn(new Date("2027-07-08T02:00:00Z")), "2027-07-12")
    assert.equal(chargeDueOn(new Date("2027-12-29T12:00:00Z")), "2028-01-03")
  })

  it("faz uma chamada só num clique duplo", async () => {
    let calls = 0
    let finish = () => {}
    const run = singleFlight(async () => {
      calls++
      await new Promise<void>((resolve) => (finish = resolve))
    })
    const first = run()
    void run()
    assert.equal(calls, 1)
    finish()
    await first
    void run()
    assert.equal(calls, 2)
  })
})

describe("chargeStep", () => {
  it("bloqueia o lançamento sem nota e diz por quê", () => {
    const step = chargeStep(closing("c1"))
    assert.equal(step?.action, "launch")
    assert.match(step?.blocked ?? "", /nota/)
  })

  it("não aceita nota de uma revisão anterior", () => {
    assert.match(chargeStep({ ...invoiced(), revision: 2 })?.blocked ?? "", /nota/)
  })

  it("libera o lançamento com a nota anexada", () => {
    assert.deepEqual(chargeStep(invoiced()), { action: "launch" })
    assert.deepEqual(chargeStep(invoiced(charge("cancelled"))), { action: "launch" })
    assert.deepEqual(chargeStep(invoiced(charge("rejected"))), { action: "launch" })
  })

  it("repete o que aguarda o Asaas, mesmo num Fechamento já pago", () => {
    assert.deepEqual(chargeStep(invoiced(charge("pending_confirmation"))), { action: "repeat" })
    assert.deepEqual(chargeStep({ ...invoiced(charge("pending_confirmation")), state: "paid" }), { action: "repeat" })
  })

  it("bloqueia enquanto o cancelamento está em curso", () => {
    assert.match(chargeStep(invoiced(charge("cancelling")))?.blocked ?? "", /ancelamento em curso/)
  })

  it("não oferece nada com cobrança ativa ou Fechamento não aprovado", () => {
    assert.equal(chargeStep(invoiced(charge("open"))), null)
    assert.equal(chargeStep(invoiced(charge("paid"))), null)
    assert.equal(chargeStep({ ...invoiced(), state: "open" }), null)
    assert.equal(chargeStep({ ...invoiced(), state: "settled_empty" }), null)
  })
})

describe("canAttachInvoice", () => {
  it("só enquanto a nota ainda pode entrar numa cobrança", () => {
    assert.equal(canAttachInvoice(closing("c1")), true)
    assert.equal(canAttachInvoice(invoiced(charge("cancelling"))), true)
    assert.equal(canAttachInvoice(invoiced(charge("cancelled"))), true)
    for (const state of ["pending_confirmation", "open", "paid"] as const) {
      assert.equal(canAttachInvoice(invoiced(charge(state))), false, state)
    }
    assert.equal(canAttachInvoice({ ...closing("c1"), state: "open" }), false)
  })
})

describe("o que a tela guarda depois de uma chamada", () => {
  it("põe a nota nova na lista", () => {
    assert.deepEqual(withInvoice(closing("c1"), invoice).invoices, [invoice])
  })

  it("acrescenta a cobrança lançada e atualiza a que já estava, sem perder a atenção", () => {
    const answer = { id: "g1", amountCents: 160_000, dueOn: "2027-07-13", state: "open" as const }
    assert.deepEqual(withCharge(closing("c1"), answer).charges, [{ ...answer, needsAttention: false }])
    const flagged = invoiced({ ...charge("pending_confirmation"), needsAttention: true })
    assert.deepEqual(withCharge(flagged, answer).charges, [{ ...answer, needsAttention: true }])
  })

  it("relê um Fechamento percorrendo as páginas da situação", async () => {
    const calls: string[] = []
    const impl = (async (url: string) => {
      const { search } = new URL(url)
      calls.push(search)
      const last = search.includes("cursor=")
      return new Response(JSON.stringify({ closings: [closing(last ? "c2" : "c1")], nextCursor: last ? null : "n" }))
    }) as unknown as typeof fetch
    assert.equal((await findAdminClosing(ctx, "approved", "c2", impl))?.id, "c2")
    assert.deepEqual(calls, ["?state=approved&limit=100", "?state=approved&cursor=n&limit=100"])
    assert.equal(await findAdminClosing(ctx, "approved", "c9", impl), undefined)
  })
})

// UUIDv7 of a charge launched at the instant.
const launched = (iso: string) => {
  const hex = Date.parse(iso).toString(16).padStart(12, "0")
  return `${hex.slice(0, 8)}-${hex.slice(8)}-7000-8000-000000000000`
}

const chargeOf = (state: AdminCharge["state"], extra: Partial<AdminCharge> = {}): AdminCharge => ({
  id: launched("2027-07-02T12:00:00Z"),
  amountCents: 160_000,
  dueOn: "2027-07-07",
  state,
  needsAttention: false,
  ...extra,
})

const invoiceAt = (attachedAt: string, revision = 1): AdminInvoice => ({
  id: attachedAt,
  contentType: "application/pdf",
  sizeBytes: 10,
  revision,
  attachedAt,
})

const withBody = (status: number, body: unknown) => {
  const bodies: unknown[] = []
  const { calls, impl } = gateway(status, body)
  const spy = (async (url: string, init: RequestInit) => {
    bodies.push(JSON.parse(init.body as string))
    return impl(url, init)
  }) as unknown as typeof fetch
  return { calls, bodies, impl: spy }
}

describe("cancelar a cobrança", () => {
  it("envia o motivo para a rota da cobrança", async () => {
    const { calls, bodies, impl } = withBody(200, { ...charge("cancelling"), closingId: "c1", revision: 1 })
    const answer = await cancelCharge(ctx, "ch1", "Nota errada", impl)
    assert.equal(calls[0].call, "POST /v1/finance/admin/charges/ch1/cancellation")
    assert.deepEqual(bodies[0], { reason: "Nota errada" })
    assert.equal(answer.state, "cancelling")
  })

  it("só a cobrança aberta ou em cancelamento pode ser cancelada", () => {
    for (const state of ["open", "cancelling"] as const) {
      assert.equal(cancellableCharge({ ...closing("c1"), charges: [chargeOf(state)] })?.state, state)
    }
    for (const state of ["pending_confirmation", "paid", "cancelled", "rejected"] as const) {
      assert.equal(cancellableCharge({ ...closing("c1"), charges: [chargeOf(state)] }), undefined)
    }
  })

  it("em curso, lançar outra fica desabilitado", () => {
    assert.match(chargeStep({ ...closing("c1"), charges: [chargeOf("cancelling")] })?.blocked ?? "", /cancelamento/)
  })

  it("cancelada, pede nota anexada depois dela antes de lançar", () => {
    const before = { ...closing("c1"), charges: [chargeOf("cancelled")], invoices: [invoiceAt("2027-07-02T11:00:00Z")] }
    assert.equal(needsNewInvoice(before), true)
    assert.match(chargeStep(before)?.blocked ?? "", /nota nova/)
    const after = { ...before, invoices: [...before.invoices, invoiceAt("2027-07-02T13:00:00Z")] }
    assert.equal(needsNewInvoice(after), false)
    assert.deepEqual(chargeStep(after), { action: "launch" })
  })

  it("com um id sem instante, deixa a API decidir sobre a nota", () => {
    const value = { ...closing("c1"), charges: [chargeOf("cancelled", { id: "ch1" })], invoices: [invoiceAt("2027-07-02T11:00:00Z")] }
    assert.deepEqual(chargeStep(value), { action: "launch" })
  })

  it("charge_already_paid informa que o pagamento entrou", () => {
    assert.match(cancelErrorMessage(new ApiError(409, "charge_already_paid")) ?? "", /pagamento entrou/)
  })

  it("recusa do Asaas diz que a cobrança segue em cancelamento", () => {
    assert.match(cancelErrorMessage(new ApiError(502, "billing_provider_rejected")) ?? "", /segue em cancelamento/)
  })
})

describe("devolver ao Dono", () => {
  it("envia o motivo e devolve o Fechamento com o prazo novo", async () => {
    const returned = { ...closing("c1"), state: "open", revision: 2, approvalDueOn: "2027-07-12" }
    const { calls, bodies, impl } = withBody(200, returned)
    assert.deepEqual(await returnClosing(ctx, "c1", "Valor errado", impl), returned)
    assert.equal(calls[0].call, "POST /v1/finance/admin/closings/c1/return")
    assert.deepEqual(bodies[0], { reason: "Valor errado" })
  })

  it("só no aprovado sem cobrança que ainda possa ser paga", () => {
    const allows = (...charges: AdminCharge[]) => canReturn({ ...closing("c1"), charges })
    assert.equal(allows(), true)
    assert.equal(allows(chargeOf("cancelled")), true)
    assert.equal(allows(chargeOf("paid", { needsAttention: true })), true)
    for (const state of ["pending_confirmation", "open", "cancelling", "paid"] as const) assert.equal(allows(chargeOf(state)), false)
    assert.equal(canReturn({ ...closing("c1"), state: "open" }), false)
    assert.equal(canReturn({ ...closing("c1"), state: "paid" }), false)
  })

  it("depois de devolvido e aprovado, o pagamento antigo sob atenção não impede lançar nem anexar", () => {
    const value = { ...closing("c1"), revision: 2, charges: [chargeOf("paid", { needsAttention: true })] }
    assert.equal(canAttachInvoice(value), true)
    assert.equal(chargeStep({ ...value, invoices: [invoiceAt("2027-07-10T00:00:00Z", 2)] })?.blocked, undefined)
    assert.equal(chargeStep({ ...value, revision: 1 }), null)
  })

  it("exige motivo de até 500 caracteres", () => {
    assert.deepEqual(reasonInput("  Valor errado "), { reason: "Valor errado" })
    assert.ok(reasonInput("   ").invalid)
    assert.ok(reasonInput("a".repeat(501)).invalid)
    assert.ok(reasonInput("😀".repeat(500)).reason)
  })
})

describe("registrar a diferença", () => {
  const form = { target: "cr1", direction: "abate" as const, amount: "12,50", reason: "Valor a mais" }

  it("só no Fechamento pago", () => {
    assert.equal(canCorrect({ ...closing("c1"), state: "paid" }), true)
    for (const state of ["approved", "open", "settled_empty"] as const) assert.equal(canCorrect({ ...closing("c1"), state }), false)
  })

  it("monta a diferença de um Creator ou da Assinatura, nunca dos dois", () => {
    assert.deepEqual(correctionForm(form), { input: { creatorId: "cr1", amountCents: -1250, reason: "Valor a mais" } })
    assert.deepEqual(correctionForm({ ...form, target: "subscription", direction: "add" }), {
      input: { subscription: true, amountCents: 1250, reason: "Valor a mais" },
    })
  })

  it("recusa sem alvo, valor ou motivo", () => {
    assert.equal(correctionForm({ ...form, target: "" }).invalid, "target")
    assert.equal(correctionForm({ ...form, amount: "0" }).invalid, "amount")
    assert.equal(correctionForm({ ...form, reason: " " }).invalid, "reason")
    assert.equal(correctionForm({ ...form, reason: "a".repeat(501) }).invalid, "reason")
  })

  it("envia uma vez para a rota do Fechamento", async () => {
    const { calls, bodies, impl } = withBody(201, { id: "co1", closingId: "c1", originMonth: "2027-06", amountCents: -1250, reason: "x" })
    const request = { creatorId: "cr1", amountCents: -1250, reason: "x", idempotencyKey: "k1" }
    const answer = await recordCorrection(ctx, "c1", request, impl)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].call, "POST /v1/finance/admin/closings/c1/corrections")
    assert.deepEqual(bodies[0], request)
    assert.equal(answer.originMonth, "2027-06")
  })

  it("lê as diferenças já registradas do Fechamento", async () => {
    const { calls, impl } = gateway(200, { corrections: [{ id: "co1", idempotencyKey: "k1" }] })
    const corrections = await listCorrections(ctx, "c1", impl)
    assert.equal(calls[0].call, "GET /v1/finance/admin/closings/c1/corrections")
    assert.deepEqual(corrections.map((item) => item.idempotencyKey), ["k1"])
  })

  it("sem resposta, o desfecho é desconhecido", async () => {
    const impl = (async () => {
      throw new Error("timeout")
    }) as unknown as typeof fetch
    await assert.rejects(recordCorrection(ctx, "c1", { subscription: true, amountCents: 1, reason: "x", idempotencyKey: "k1" }, impl), mayHaveWritten)
  })
})

describe("códigos de erro das correções", () => {
  it("todos têm tradução", () => {
    const codes = [
      "cancellation_reason_required", "cancellation_reason_invalid", "charge_not_found", "charge_not_open", "charge_already_paid",
      "charge_active", "return_reason_required", "return_reason_invalid", "closing_not_paid", "correction_target_required",
      "adjustment_reason_required", "adjustment_reason_invalid", "adjustment_amount_invalid", "creator_not_visible", "malformed_request",
    ]
    assert.deepEqual(codes.filter((code) => !ADMIN_ERRORS[code]), [])
  })
})

const event = (type: string, extra: Partial<DossierEvent> = {}): DossierEvent => ({
  type,
  at: "2027-07-02T12:00:00Z",
  userId: "asaas",
  amountCents: 160_000,
  dueOn: "2027-07-07",
  ...extra,
})

describe("filtro contestadas", () => {
  it("pede só as contestadas, em qualquer situação, e segue o cursor", async () => {
    const { calls, impl } = gateway(200, { closings: [] })
    await listAdminClosings(ctx, { state: "disputed", cursor: "abc" }, impl)
    assert.equal(calls[0].call, "GET /v1/finance/admin/closings?disputed=true&cursor=abc")
    assert.equal(closingStateParam("disputed"), "disputed")
  })

  it("mantém a contestação quando a cobrança é respondida de novo", () => {
    const dispute = { state: "requested" as const, reason: null, deadline: "2027-07-20" }
    const charge: AdminCharge = { id: "ch1", amountCents: 1, dueOn: "2027-07-07", state: "paid", needsAttention: false, dispute }
    const next = withCharge({ ...closing("c1"), charges: [charge] }, { id: "ch1", amountCents: 1, dueOn: "2027-07-07", state: "paid" })
    assert.deepEqual(next.charges[0].dispute, dispute)
  })
})

describe("dossiê", () => {
  it("lê o dossiê do Fechamento sem cache no navegador", async () => {
    let cache: RequestCache | undefined
    const { calls, impl } = gateway(200, { closingId: "c1" })
    await getDossier(ctx, "c1", ((url: string, init: RequestInit) => {
      cache = init.cache
      return impl(url, init)
    }) as typeof fetch)
    assert.equal(calls[0].call, "GET /v1/finance/admin/closings/c1/dossier")
    assert.equal(cache, "no-store")
  })

  it("separa os ajustes e as correções do resto da composição", () => {
    const line = (type: string) => ({ type, creatorId: null, originMonth: "2027-06", amountCents: 1 })
    const { composition, adjustments } = splitLines(["prize", "adjustment", "platform_fee", "correction", "subscription"].map(line))
    assert.deepEqual(composition.map((item) => item.type), ["prize", "platform_fee", "subscription"])
    assert.deepEqual(adjustments.map((item) => item.type), ["adjustment", "correction"])
  })

  it("separa o lançamento do que veio depois, sem perder tipo desconhecido", () => {
    const { launch, after } = splitEvents(["requested", "opened", "confirmed", "novo_tipo"].map((type) => event(type)))
    assert.deepEqual(launch.map((item) => item.type), ["requested", "opened"])
    assert.deepEqual(after.map((item) => item.type), ["confirmed", "novo_tipo"])
  })

  it("diz a etapa mais avançada e o prazo da defesa, com os avisos fora de ordem", () => {
    const events = [
      event("chargeback_dispute"),
      event("chargeback_requested", { disputeDeadline: "2027-07-20", reason: "COMMERCIAL_DISAGREEMENT" }),
    ]
    assert.deepEqual(disputeOf(events), { state: "in_dispute", reason: "COMMERCIAL_DISAGREEMENT", deadline: "2027-07-20" })
  })

  it("tem rótulo para todo tipo de evento que o finance grava e chama system de Sistema", () => {
    const types = [
      "requested", "retried", "unconfirmed", "opened", "rejected", "retry_refused", "confirmed", "received",
      "cancel_requested", "cancelled", "removed", "chargeback_requested", "chargeback_dispute",
      "chargeback_awaiting_reversal", "defaulted",
    ]
    assert.deepEqual(types.filter((type) => !DOSSIER_EVENT_LABELS[type]), [])
    assert.equal(DOSSIER_EVENT_LABELS.defaulted, "Inadimplência declarada (D+15)")
    assert.deepEqual(splitEvents([event("defaulted")]).after.length, 1)
    assert.deepEqual(["system", "asaas", "user_a"].map(actorName), ["Sistema", "Asaas", "user_a"])
  })

  it("não marca como contestada a cobrança sem aviso de contestação", () => {
    assert.equal(disputeOf([event("confirmed")]), undefined)
  })
})
