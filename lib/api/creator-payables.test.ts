import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { ApiError, type HttpMethod } from "./client"
import {
  amountLines,
  appendPage,
  brandLabel,
  brandNames,
  listCreatorPayables,
  payableInPeriod,
  payableSituation,
  CREATOR_PAYABLES,
  type CreatorPayable,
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
