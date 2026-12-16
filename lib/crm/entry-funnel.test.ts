import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, apiFetch, type ApiContext, type HttpMethod } from "../api/client"
import { blockCreator, getEntryFunnel, type EntryFunnel } from "../api/entry-funnel"
import { getBrandCreatorLegalData, isCreatorUuid, legalAddressOf, type BrandCreatorLegalData } from "../api/brand-legal-data"
import { openDraft } from "../forms/application-draft"
import { reapplyWaitAt, blockReasonProblem, formatWaitDate } from "./entry-funnel"

const MARCA = "0f8e6a52-3c1d-4b7e-9a2f-5d6c7b8a9e01"
const CREATOR = "6b2f1c34-8d5e-4a7b-9c10-2e3f4a5b6c7d"
const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA }

type Call = { method: string; url: string; body?: unknown; headers: Record<string, string> }

function recorder(...answers: { body?: unknown; status?: number }[]) {
  const calls: Call[] = []
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const raw = init.body
    calls.push({ method: init.method ?? "GET", url, body: typeof raw === "string" ? JSON.parse(raw) : raw, headers: init.headers as Record<string, string> })
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)]
    const status = answer.status ?? 200
    return new Response(answer.body === undefined || status === 204 ? null : JSON.stringify(answer.body), {
      status,
      headers: { "Content-Type": status < 400 ? "application/json" : "application/problem+json" },
    })
  }) as unknown as typeof fetch
  const request = <T,>(method: HttpMethod, path: string, body?: unknown) => apiFetch<T>(ctx, method, path, body, fetchImpl) as Promise<T>
  return { calls, request }
}

const FUNNEL: EntryFunnel = {
  invitations: { sent: 4, accepted: 2, declined: 1, expired: 1, cancelled: 0 },
  applications: { submitted: 3, rejected: 2, approved: 5 },
  onboardings: { awaitingOnboarding: 2, awaitingFinalAcceptance: 1, finalAcceptanceDeclined: 1, finalAcceptanceExpired: 0, linked: 3 },
  links: { active: 3, ended: 1 },
}

describe("Entry funnel, legal data and waits (front#118)", () => {
  it("funil mostra as contagens por etapa", async () => {
    const { calls, request } = recorder({ body: FUNNEL })
    const funnel = await getEntryFunnel(request)
    assert.equal(calls[0].method, "GET")
    assert.equal(calls[0].url, "https://api.example.com/v1/identity/marca/entry-funnel")
    assert.equal(calls[0].headers["X-Marca-Id"], MARCA)
    assert.deepEqual(funnel, FUNNEL)
  })

  it("Creator em análise não mostra bloco de CPF", async () => {
    const { calls, request } = recorder({ status: 404, body: { code: "creator_not_visible", title: "x" } })
    assert.equal(await getBrandCreatorLegalData(request, CREATOR), null)
    assert.equal(calls[0].url, `https://api.example.com/v1/finance/marca/creators/${CREATOR}/legal-data`)
    // A mock id finance rejects (400) is hidden too, and never asked for.
    assert.equal(isCreatorUuid("creator-12"), false)
    assert.equal(isCreatorUuid(CREATOR), true)
    const bad = recorder({ status: 400, body: { code: "invalid_creator_id", title: "x" } })
    assert.equal(await getBrandCreatorLegalData(bad.request, "creator-12"), null)
    // Another failure is not "hidden": it surfaces.
    const failing = recorder({ status: 500, body: { code: "internal_error", title: "x" } })
    await assert.rejects(getBrandCreatorLegalData(failing.request, CREATOR), (err: unknown) => err instanceof ApiError && err.status === 500)
  })

  it("com envio mostra só o endereço de entrega", () => {
    const address = { postalCode: "01310100", street: "Av. Paulista", number: "1", district: "Bela Vista", city: "São Paulo", state: "SP", country: "BR" }
    const shipping: BrandCreatorLegalData = { cpf: "52998224725", shipsProduct: true, deliveryAddress: address }
    const legal: BrandCreatorLegalData = { cpf: "52998224725", shipsProduct: false, legalAddress: { ...address, street: "Rua Legal" } }
    assert.deepEqual(legalAddressOf(shipping), { kind: "delivery", address })
    assert.equal(legalAddressOf(legal)?.kind, "legal")
    // Not stored yet: shows the kind with no address.
    assert.deepEqual(legalAddressOf({ cpf: "52998224725", shipsProduct: true }), { kind: "delivery", address: null })
    // Never mixes: a stray other address is ignored.
    assert.equal(legalAddressOf({ ...shipping, legalAddress: legal.legalAddress })?.kind, "delivery")
  })

  it("reapply_not_yet mostra a data formatada", async () => {
    const answer = { status: 409, body: { code: "reapply_not_yet", title: "x", retryAfter: "2026-12-18T12:00:00Z" } }
    const { request } = recorder(answer)
    const opened = await openDraft({ request, askTerms: async () => false, returnTo: "/x" }, "form-1")
    assert.deepEqual(opened, { status: "wait", retryAfter: "2026-12-18T12:00:00Z" })
    assert.equal(reapplyWaitAt(new ApiError(409, "reapply_not_yet", undefined, { retryAfter: "2026-12-18T12:00:00Z" })), "2026-12-18T12:00:00Z")
    assert.equal(formatWaitDate("2026-12-18T12:00:00Z", "pt"), "18/12/2026")
    assert.equal(formatWaitDate("2026-12-18T12:00:00Z", "en"), "12/18/26")
    assert.equal(formatWaitDate("not a date", "pt"), "not a date")
    assert.equal(reapplyWaitAt(new ApiError(409, "other")), null)
    assert.equal(reapplyWaitAt(new ApiError(409, "reapply_not_yet")), null)
  })

  it("bloquear exige motivo", async () => {
    assert.equal(blockReasonProblem("   "), "block_reason_required")
    assert.equal(blockReasonProblem(""), "block_reason_required")
    assert.equal(blockReasonProblem(" fraude "), null)
    const { calls, request } = recorder({ status: 204 })
    await assert.rejects(blockCreator(request, CREATOR, "  "), (err: unknown) => err instanceof ApiError && err.code === "block_reason_required")
    assert.equal(calls.length, 0)
    await blockCreator(request, CREATOR, " fraude ")
    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].url, `https://api.example.com/v1/identity/marca/creators/${CREATOR}/block`)
    assert.deepEqual(calls[0].body, { reason: "fraude" })
  })
})
