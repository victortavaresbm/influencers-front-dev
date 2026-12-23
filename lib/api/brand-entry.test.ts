import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { missingFromError } from "../onboardings/final-acceptance"
import { ApiError, apiFetch, type ApiContext, type HttpMethod } from "./client"
import {
  acceptFinalAcceptance,
  canAnswer,
  canCancel,
  cancelBrandEntry,
  currentOnboarding,
  declineFinalAcceptance,
  entryStage,
  entryErrorKey,
  entryCancelErrorKey,
  entryMoved,
  getBrandEntry,
  listMyEntries,
  missingLabelKey,
  entryHref,
  entryLink,
  applicationStatusKey,
  needsSignature,
  type BrandEntry,
  type EntryFinalAcceptance,
} from "./brand-entry"

const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: null }

function recorder(...answers: { body?: unknown; status?: number }[]) {
  const calls: { method: string; url: string; body?: unknown; headers: Record<string, string> }[] = []
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ method: init.method ?? "GET", url, body: typeof init.body === "string" ? JSON.parse(init.body) : undefined, headers: init.headers as Record<string, string> })
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)]
    const status = answer.status ?? 200
    return new Response(JSON.stringify(answer.body ?? {}), { status, headers: { "Content-Type": status < 400 ? "application/json" : "application/problem+json" } })
  }) as unknown as typeof fetch
  const request = <T,>(method: HttpMethod, path: string, body?: unknown) => apiFetch<T>(ctx, method, path, body, fetchImpl) as Promise<T>
  return { calls, request }
}

const summary = (overrides: Partial<EntryFinalAcceptance> = {}): EntryFinalAcceptance => ({
  version: 1,
  sentAt: "2026-12-01T12:00:00Z",
  expiresAt: "2026-12-16T12:00:00Z",
  signatureStatus: "not_required",
  couponCode: "ANA10",
  couponStatus: "ready",
  benefitKind: "voucher",
  noticeChannel: "email",
  paymentMode: "platform",
  hasContract: false,
  paymentDataComplete: true,
  ...overrides,
})

const entry = (overrides: Partial<BrandEntry> = {}): BrandEntry => ({
  onboardingId: "ob-1",
  applicationId: "ap-1",
  status: "awaiting_final_acceptance",
  openedAt: "2026-11-30T12:00:00Z",
  finalAcceptance: summary(),
  missing: [],
  ...overrides,
})

describe("Creator entry page", () => {
  it("sem Aceite final enviado, a página mostra o que falta e não mostra o botão", () => {
    const preparing = entry({ status: "awaiting_onboarding", finalAcceptance: null })
    assert.equal(entryStage(preparing), "preparing")
    assert.equal(canAnswer(preparing), false)
    // Back to editing after a decline or a superseded version: still no button.
    assert.equal(canAnswer(entry({ status: "final_acceptance_declined", finalAcceptance: summary({ outcome: "declined" }) })), false)
    assert.equal(canAnswer(entry({ status: "awaiting_final_acceptance", finalAcceptance: summary({ outcome: "expired" }) })), false)
    assert.equal(canAnswer(entry({ status: "linked", finalAcceptance: summary({ outcome: "accepted" }) })), false)
    assert.equal(entryStage(entry({ status: "linked", finalAcceptance: summary({ outcome: "accepted" }) })), "linked")
    assert.equal(entryStage(entry({ status: "final_acceptance_declined", finalAcceptance: summary({ outcome: "declined" }) })), "declined")
    assert.equal(entryStage(entry({ finalAcceptance: summary({ outcome: "expired" }) })), "expired")
  })

  it("com Aceite final enviado, o botão aparece e o resumo vem da versão", async () => {
    const sent = entry()
    assert.equal(entryStage(sent), "pending")
    assert.equal(canAnswer(sent), true)
    const { calls, request } = recorder({ body: sent })
    const read = await getBrandEntry(request, "Minha-Marca")
    assert.equal(calls[0].url, "https://api.example.com/v1/identity/me/brands/Minha-Marca/entry")
    assert.equal(calls[0].headers["X-Marca-Id"], undefined)
    assert.equal(read.finalAcceptance?.couponCode, "ANA10")
  })

  it("o endereço da Marca é codificado no caminho", async () => {
    const { calls, request } = recorder({ body: entry() })
    await getBrandEntry(request, "a/b c")
    assert.equal(calls[0].url, "https://api.example.com/v1/identity/me/brands/a%2Fb%20c/entry")
  })

  it("resumo mostra o modo de pagamento", () => {
    assert.equal(entry().finalAcceptance?.paymentMode, "platform")
    assert.equal(summary({ paymentMode: "external" }).paymentMode, "external")
  })

  it("com contrato não assinado, aceitar mostra contract_not_signed e manda checar o e-mail", async () => {
    const waiting = entry({ finalAcceptance: summary({ hasContract: true, signatureStatus: "pending", signerId: "sg-1" }) })
    assert.equal(needsSignature(waiting), true)
    assert.equal(needsSignature(entry({ finalAcceptance: summary({ hasContract: true, signatureStatus: "signed" }) })), false)
    assert.equal(needsSignature(entry()), false)
    const { calls, request } = recorder({ status: 409, body: { code: "contract_not_signed", title: "x" } })
    const err = await acceptFinalAcceptance(request, "marca").catch((e: unknown) => e)
    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].url, "https://api.example.com/v1/identity/me/brands/marca/final-acceptance/accept")
    assert.ok(err instanceof ApiError)
    assert.equal(err.code, "contract_not_signed")
    assert.equal(entryErrorKey(err.code), "entry.error.contractNotSigned")
    for (const code of ["onboarding_incomplete", "brand_suspended", "brand_not_released", "final_acceptance_expired", "final_acceptance_not_pending", "already_linked", "entry_not_found"]) {
      assert.notEqual(entryErrorKey(code), null, code)
    }
  })

  it("aceitar com pendência mostra o que falta pela lista do servidor", async () => {
    const { request } = recorder({ status: 409, body: { code: "onboarding_incomplete", title: "x", missing: ["creator_payment_data", "delivery_address"] } })
    const err = await acceptFinalAcceptance(request, "marca").catch((e: unknown) => e)
    assert.deepEqual(missingFromError(err), ["creator_payment_data", "delivery_address"])
    assert.equal(entryErrorKey("onboarding_incomplete"), "entry.error.incomplete")
  })

  it("aceitar devolve o vínculo", async () => {
    const { request } = recorder({ body: { onboardingId: "ob-1", status: "linked", version: 1, linkId: "l-1" } })
    assert.equal((await acceptFinalAcceptance(request, "marca")).status, "linked")
  })

  it("recusar envia o motivo opcional", async () => {
    const withReason = recorder({ body: { onboardingId: "ob-1", status: "final_acceptance_declined", version: 1, declinedAt: "x" } })
    await declineFinalAcceptance(withReason.request, "marca", "  Valor diferente  ")
    assert.equal(withReason.calls[0].url, "https://api.example.com/v1/identity/me/brands/marca/final-acceptance/decline")
    assert.deepEqual(withReason.calls[0].body, { reason: "Valor diferente" })
    const without = recorder({ body: {} })
    await declineFinalAcceptance(without.request, "marca", "   ")
    assert.equal(without.calls[0].body, undefined)
    const none = recorder({ body: {} })
    await declineFinalAcceptance(none.request, "marca")
    assert.equal(none.calls[0].body, undefined)
  })
})

describe("What the Creator still has to fill (missing)", () => {
  it("a lista vem do servidor: o navegador só mapeia o código para o rótulo", () => {
    assert.equal(missingLabelKey("creator_payment_data"), "onboarding.missing.creator_payment_data")
    assert.equal(missingLabelKey("delivery_address"), "onboarding.missing.delivery_address")
    // A code this build does not know is not shown as a made-up label.
    assert.equal(missingLabelKey("manager"), null)
  })

  it("getBrandEntry devolve o missing do servidor sem recalcular", async () => {
    const { request } = recorder({ body: { ...entry({ status: "awaiting_onboarding", finalAcceptance: null }), missing: ["delivery_address"] } })
    const got = await getBrandEntry(request, "acme")
    assert.deepEqual(got.missing, ["delivery_address"])
  })
})

describe("Creator entries list", () => {
  it("lê GET /me/entries sem Marca e devolve a lista", async () => {
    const rows = [{ brandId: "b-1", name: "Acme", address: "acme", applicationStatus: "approved", onboardingStatus: "awaiting_onboarding" }]
    const { calls, request } = recorder({ body: { entries: rows } })
    const got = await listMyEntries(request)
    assert.equal(calls[0].method, "GET")
    assert.ok(calls[0].url.endsWith("/v1/identity/me/entries"))
    assert.deepEqual(got, rows)
  })

  it("trata resposta sem entries como lista vazia", async () => {
    const { request } = recorder({ body: {} })
    assert.deepEqual(await listMyEntries(request), [])
  })

  it("o link vai para a entrada da Marca, com o endereço escapado", () => {
    assert.equal(entryHref("acme"), "/creator/brands/acme/entry")
    assert.equal(entryHref("a b"), "/creator/brands/a%20b/entry")
  })

  it("entrada sem onboarding não vira link", () => {
    assert.equal(entryLink({ address: "acme", applicationStatus: "approved", onboardingStatus: null }), null)
    assert.equal(entryLink({ address: "  ", applicationStatus: "approved", onboardingStatus: "linked" }), null)
    assert.equal(entryLink({ address: "acme", applicationStatus: "approved", onboardingStatus: "awaiting_onboarding" }), "/creator/brands/acme/entry")
  })

  it("corpo nulo vira lista vazia", async () => {
    const { request } = recorder({ body: null })
    assert.deepEqual(await listMyEntries(request), [])
  })

  it("candidatura nula tem rótulo próprio", () => {
    assert.equal(applicationStatusKey("approved"), "applications.status.approved")
    assert.equal(applicationStatusKey("rejected"), "applications.status.rejected")
    assert.equal(applicationStatusKey("submitted"), "applications.status.submitted")
    assert.equal(applicationStatusKey(null), "applications.status.none")
  })

  it("o Creator cancela a entrada só até o Aceite final", async () => {
    for (const open of [entry(), entry({ status: "awaiting_onboarding", finalAcceptance: null }), entry({ finalAcceptance: summary({ outcome: "expired" }) })]) assert.equal(canCancel(open), true)
    assert.equal(canCancel(entry({ status: "linked" })), false)
    const closed = entry({ status: "closed", cancelledBy: "brand", finalAcceptance: summary({ outcome: "cancelled" }) })
    assert.equal(entryStage(closed), "cancelled")
    assert.deepEqual([canCancel(closed), canAnswer(closed)], [false, false])
    const { calls, request } = recorder({ body: { onboardingId: "ob-1", status: "closed", cancelledBy: "creator", cancelledAt: "2026-12-23T12:00:00Z" } })
    assert.equal((await cancelBrandEntry(request, "a/b")).status, "closed")
    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].url, "https://api.example.com/v1/identity/me/brands/a%2Fb/entry/cancel")
    assert.equal(entryCancelErrorKey("onboarding_linked"), "entry.error.accepted")
    assert.equal(entryCancelErrorKey("onboarding_cancelled"), "entry.error.cancelled")
    assert.equal(entryCancelErrorKey("toString"), null)
    assert.equal(entryMoved("onboarding_cancelled"), true)
  })

  it("quem se candidatou de novo não vê mais a entrada cancelada", () => {
    const again = { address: "marca", applicationStatus: "submitted", onboardingStatus: "closed" } as const
    assert.equal(currentOnboarding(again), null)
    assert.equal(entryLink(again), null)
    assert.equal(currentOnboarding({ ...again, applicationStatus: "approved" }), "closed")
  })
})
