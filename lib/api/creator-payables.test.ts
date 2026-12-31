import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { ApiError, type HttpMethod } from "./client"
import {
  amountLines,
  appendPage,
  brandLabel,
  brandNames,
  createPayablesReader,
  payablesNotice,
  periodView,
  listCreatorPayables,
  payableInPeriod,
  payableSituation,
  CREATOR_PAYABLES,
  type CreatorPayable,
  type PayablesState,
} from "./creator-payables"

function recorder(answer: unknown) {
  const calls: { method: HttpMethod; path: string }[] = []
  const request = async <T>(method: HttpMethod, path: string) => {
    calls.push({ method, path })
    return answer as T
  }
  return { calls, request }
}

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"

const payable = (over: Partial<CreatorPayable> = {}): CreatorPayable => ({
  marcaId: MARCA,
  referenceMonth: "2027-06",
  status: "pending",
  amountsMayChange: false,
  netCents: 45000,
  lines: [
    { type: "prize", originMonth: "2027-06", amountCents: 50000 },
    { type: "adjustment", originMonth: "2027-06", amountCents: -5000, reason: "Entrega atrasada" },
  ],
  ...over,
})

describe("listCreatorPayables", () => {
  it("keeps the server's net of a prize and an adjustment, with the reason", async () => {
    const { calls, request } = recorder({ payables: [payable()] })
    const page = await listCreatorPayables(request)
    assert.deepEqual(calls, [{ method: "GET", path: CREATOR_PAYABLES }])
    assert.equal(CREATOR_PAYABLES, "/v1/finance/me/creator/payables")
    assert.equal(page.payables[0].netCents, 45000)
    assert.equal(page.payables[0].lines[1].reason, "Entrega atrasada")
    assert.equal(page.nextCursor, null)
  })

  it("asks the next page with the cursor", async () => {
    const { calls, request } = recorder({ payables: [], nextCursor: "c/2" })
    const page = await listCreatorPayables(request, "a+b=")
    assert.equal(calls[0].path, `${CREATOR_PAYABLES}?cursor=a%2Bb%3D`)
    assert.equal(page.nextCursor, "c/2")
  })

  it("is empty when the answer has nothing, inventing no amount", async () => {
    assert.deepEqual(await listCreatorPayables(recorder(null).request), { payables: [], nextCursor: null })
    assert.deepEqual(await listCreatorPayables(recorder({}).request), { payables: [], nextCursor: null })
  })

  it("throws the API failure so the screen can offer to retry", async () => {
    const failing = async () => {
      throw new ApiError(502, "upstream_unavailable")
    }
    await assert.rejects(listCreatorPayables(failing), ApiError)
  })
})

describe("payableSituation", () => {
  it("says released is released for payment, never paid", () => {
    assert.equal(payableSituation(payable({ status: "released" })), "released")
  })

  it("waits for the Marca while pending", () => {
    assert.equal(payableSituation(payable()), "pending")
    assert.equal(payableSituation(payable({ amountsMayChange: true, netCents: 0 })), "pending")
  })

  it("abates a negative balance, closed or still open", () => {
    assert.equal(payableSituation(payable({ status: "to_deduct", netCents: -100 })), "to_deduct")
    assert.equal(payableSituation(payable({ status: "pending", amountsMayChange: true, netCents: -100 })), "to_deduct")
  })

  it("has nothing due at zero and does not guess an unknown status", () => {
    assert.equal(payableSituation(payable({ status: "nothing_due", netCents: 0 })), "nothing_due")
    assert.equal(payableSituation(payable({ status: "paid_out" })), "unknown")
  })
})

describe("amountLines", () => {
  it("labels each line, keeping origin month and reason", () => {
    const lines = amountLines([
      ...payable().lines,
      { type: "carry_over", originMonth: "2027-05", amountCents: -100 },
      { type: "correction", originMonth: "2027-04", amountCents: 100 },
      { type: "bonus", originMonth: "2027-06", amountCents: 1 },
    ])
    assert.deepEqual(
      lines.map((line) => line.labelKey),
      ["billing.type.prize", "billing.type.adjustment", "billing.type.carry_over", "billing.type.correction", "billing.type.other"],
    )
    assert.equal(lines[1].reason, "Entrega atrasada")
    assert.equal(lines[2].originMonth, "2027-05")
  })
})

describe("amountLines of a Comissão", () => {
  it("labels a commission line, negative ones included", () => {
    const [line] = amountLines([{ type: "commission", originMonth: "2027-06", amountCents: -1500 }])
    assert.equal(line.labelKey, "billing.type.commission")
    assert.equal(line.amountCents, -1500)
  })
})

describe("appendPage", () => {
  it("keeps each month apart and never repeats a Marca and month", () => {
    const june = payable()
    const may = payable({ referenceMonth: "2027-05", status: "to_deduct", netCents: -100 })
    assert.deepEqual(appendPage([june], [june, may]), [june, may])
  })
})

describe("brandNames", () => {
  it("names the Marca from the Creator's entries, else by the end of its id", () => {
    const names = brandNames([{ brandId: MARCA.toUpperCase(), name: "Loja Um" }])
    assert.equal(brandLabel(names, MARCA), "Loja Um")
    assert.equal(brandLabel(new Map(), MARCA), "Marca 3f4a5b")
    assert.equal(brandLabel(brandNames([{ brandId: MARCA, name: " " }]), MARCA), "Marca 3f4a5b")
  })
})

describe("payableInPeriod", () => {
  const today = new Date(2027, 6, 10)

  it("keeps a month the period touches", () => {
    assert.equal(payableInPeriod(payable(), { preset: "all", from: "", to: "" }, today), true)
    assert.equal(payableInPeriod(payable(), { preset: "30", from: "", to: "" }, today), true)
    assert.equal(payableInPeriod(payable(), { preset: "custom", from: "2027-06-30", to: "2027-06-30" }, today), true)
  })

  it("leaves out a month the period does not reach", () => {
    assert.equal(payableInPeriod(payable(), { preset: "7", from: "", to: "" }, today), false)
    assert.equal(payableInPeriod(payable(), { preset: "month", from: "", to: "" }, today), false)
  })
})

describe("periodView", () => {
  const june = { preset: "custom", from: "2027-05-01", to: "2027-05-31" } as const

  it("does not call the period empty while older months are not loaded", () => {
    assert.deepEqual(periodView({ payables: [payable()], nextCursor: "c2" }, june), { visible: [], empty: "not_loaded" })
  })

  it("calls it empty only after the last page", () => {
    assert.deepEqual(periodView({ payables: [payable()], nextCursor: null }, june), { visible: [], empty: "none" })
  })

  it("has no empty state when a month matches", () => {
    const may = payable({ referenceMonth: "2027-05" })
    assert.deepEqual(periodView({ payables: [payable(), may], nextCursor: "c2" }, june), { visible: [may], empty: null })
  })
})

// Each payables call stays open until the test answers it.
function server(entries: unknown = { entries: [{ brandId: MARCA, name: "Loja Um" }] }) {
  const calls: { path: string; answer: (body: unknown) => void; fail: () => void }[] = []
  const request = <T>(_method: HttpMethod, path: string) => {
    if (!path.startsWith(CREATOR_PAYABLES)) {
      return entries instanceof Error ? Promise.reject(entries) : Promise.resolve(entries as T)
    }
    return new Promise<T>((resolve, reject) => {
      calls.push({ path, answer: (body) => resolve(body as T), fail: () => reject(new ApiError(502, "upstream_unavailable")) })
    })
  }
  const states: PayablesState[] = []
  const reader = createPayablesReader(request, (state) => states.push(state))
  return { calls, reader, state: () => states[states.length - 1] }
}

const settle = () => new Promise((resolve) => setImmediate(resolve))
const may = payable({ referenceMonth: "2027-05" })
const months = (state: PayablesState) => state.page?.payables.map((item) => item.referenceMonth)

async function firstPage(nextCursor: string | null = "c2") {
  const api = server()
  api.reader.read()
  api.calls[0].answer({ payables: [payable()], nextCursor })
  await settle()
  return api
}

describe("createPayablesReader", () => {
  it("reads the first page and the Marca names", async () => {
    const { state } = await firstPage()
    assert.deepEqual(months(state()), ["2027-06"])
    assert.equal(brandLabel(state().names, MARCA), "Loja Um")
    assert.equal(state().error, null)
  })

  it("shows the amounts when the names cannot be read", async () => {
    const api = server(new Error("down"))
    api.reader.read()
    api.calls[0].answer({ payables: [payable()] })
    await settle()
    assert.deepEqual(months(api.state()), ["2027-06"])
    assert.equal(api.state().error, null)
  })

  it("reads again on retry after a failed read", async () => {
    const api = server()
    api.reader.read()
    api.calls[0].fail()
    await settle()
    assert.ok(api.state().error)
    api.reader.retry()
    assert.equal(api.state().error, null)
    api.calls[1].answer({ payables: [payable()] })
    await settle()
    assert.equal(api.calls[1].path, CREATOR_PAYABLES)
    assert.deepEqual(months(api.state()), ["2027-06"])
  })

  it("reads again on retry when a second read fails, last page or not", async () => {
    const api = await firstPage(null)
    api.reader.read()
    api.calls[1].fail()
    await settle()
    api.reader.retry()
    assert.equal(api.calls.length, 3)
    assert.equal(api.calls[2].path, CREATOR_PAYABLES)
  })

  it("appends the next page once, however many times it is asked", async () => {
    const api = await firstPage()
    api.reader.loadMore()
    api.reader.loadMore()
    assert.equal(api.calls.length, 2)
    assert.equal(api.state().busy, true)
    api.calls[1].answer({ payables: [may] })
    await settle()
    assert.deepEqual(months(api.state()), ["2027-06", "2027-05"])
    assert.equal(api.state().busy, false)
  })

  it("asks the same page again on retry after a failed next page", async () => {
    const api = await firstPage()
    api.reader.loadMore()
    api.calls[1].fail()
    await settle()
    assert.deepEqual(months(api.state()), ["2027-06"])
    assert.equal(api.state().busy, false)
    api.reader.retry()
    assert.equal(api.calls[2].path, `${CREATOR_PAYABLES}?cursor=c2`)
  })

  it("frees paging and drops a late page when a new read starts", async () => {
    const api = await firstPage()
    api.reader.loadMore()
    api.reader.read()
    assert.equal(api.state().busy, false)
    api.calls[2].answer({ payables: [may], nextCursor: "c9" })
    await settle()
    api.calls[1].answer({ payables: [payable({ referenceMonth: "2027-01" })] })
    await settle()
    assert.deepEqual(months(api.state()), ["2027-05"])
    api.reader.loadMore()
    assert.equal(api.calls[3].path, `${CREATOR_PAYABLES}?cursor=c9`)
  })

  it("says nothing more once stopped", async () => {
    const api = server()
    api.reader.read()
    await settle()
    const before = api.state()
    api.reader.stop()
    api.calls[0].answer({ payables: [payable()] })
    await settle()
    assert.equal(api.state(), before)
  })
})

describe("payablesNotice", () => {
  const state = (over: Partial<PayablesState> = {}): PayablesState => ({ page: null, names: new Map(), error: null, busy: false, ...over })

  it("asks for a real account, then loads, then offers the retry", () => {
    assert.equal(payablesNotice(false, state()), "sign_in")
    assert.equal(payablesNotice(true, state()), "loading")
    assert.equal(payablesNotice(true, state({ error: new Error("x") })), "failed")
  })

  it("is empty only with no amount and no further page", () => {
    assert.equal(payablesNotice(true, state({ page: { payables: [], nextCursor: null } })), "empty")
    assert.equal(payablesNotice(true, state({ page: { payables: [], nextCursor: "c2" } })), null)
  })

  it("keeps the amounts on screen when a next page fails", () => {
    assert.equal(payablesNotice(true, state({ page: { payables: [payable()], nextCursor: "c2" }, error: new Error("x") })), null)
  })
})
