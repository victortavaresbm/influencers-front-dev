import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { ApiError, apiFetch, type ApiContext, type HttpMethod } from "../api/client"
import { confirmManualCoupon, listOnboardingCoupons, recheckCoupon, type OnboardingCoupon } from "../api/coupons"
import { listBrandMembers, memberOptions } from "../api/members"
import { decideApplication } from "../api/application-forms"
import { cancelOnboarding, getOnboarding, listOnboardings, updateOnboarding, type Onboarding } from "../api/onboardings"
import {
  FILL_ITEMS,
  canRecheck,
  chooseBenefit,
  couponCodeInvalid,
  couponNoticeKey,
  detailsFromForm,
  formFromOnboarding,
  hasBenefit,
  isFinal,
  isMissing,
  manualConfirmationFor,
  onboardingErrorKey,
  replaceCoupon,
  reportedItems,
  shouldReload,
} from "./onboarding"

const MARCA = "0f8e6a52-3c1d-4b7e-9a2f-5d6c7b8a9e01"
const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA }

function onboarding(overrides: Partial<Onboarding> = {}): Onboarding {
  return {
    id: "ob-1",
    creatorId: "cr-1",
    applicationId: "ap-1",
    status: "awaiting_onboarding",
    version: 1,
    openedAt: "2026-12-15T12:00:00Z",
    updatedAt: "2026-12-15T12:00:00Z",
    hasContractFile: false,
    missing: [],
    ...overrides,
  }
}

// A request wired to apiFetch with a fake fetch, so the path, body and headers
// are the real ones.
function recorder(answer: unknown, status = 200) {
  const calls: { method: string; url: string; body?: unknown; marca?: string }[] = []
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>
    calls.push({ method: init.method ?? "GET", url, body: init.body ? JSON.parse(String(init.body)) : undefined, marca: headers["X-Marca-Id"] })
    return new Response(JSON.stringify(answer), { status, headers: { "Content-Type": status < 400 ? "application/json" : "application/problem+json" } })
  }) as unknown as typeof fetch
  const request = <T,>(method: HttpMethod, path: string, body?: unknown) => apiFetch<T>(ctx, method, path, body, fetchImpl) as Promise<T>
  return { calls, request }
}

describe("onboarding screen", () => {
  it("não existe passo Tipo", () => {
    assert.deepEqual([...FILL_ITEMS], ["manager", "coupon_code", "benefit", "notice_channel"])
    const source = readFileSync("components/crm/approve-creator-dialog.tsx", "utf8")
    assert.doesNotMatch(source, /id: "tipo"|id: "assessoria"|AGENCIES|MembershipRole|affiliate/)
  })

  it("salvar mostra o que falta vindo do servidor", async () => {
    const { calls, request } = recorder(onboarding({ version: 2, couponCode: "ANA10", missing: ["benefit"] }))
    const saved = await updateOnboarding(request, "ob-1", detailsFromForm({ ...formFromOnboarding(onboarding()), couponCode: " ana10 " }))
    assert.equal(calls[0].method, "PUT")
    assert.equal(calls[0].url, "https://api.example.com/v1/identity/marca/onboardings/ob-1")
    assert.equal(calls[0].marca, MARCA)
    assert.equal((calls[0].body as { couponCode: string }).couponCode, "ANA10")
    assert.deepEqual(saved.missing, ["benefit"])
    assert.equal(isMissing("benefit", saved.missing), true)
    assert.equal(isMissing("manager", saved.missing), false)
  })

  it("a lista de pendências sem missing vem vazia, nunca calculada no browser", async () => {
    const { request } = recorder({ ...onboarding(), missing: undefined })
    assert.deepEqual((await getOnboarding(request, "ob-1")).missing, [])
  })

  it("campo vazio vai como null e o contrato volta como veio", () => {
    const details = detailsFromForm(formFromOnboarding(onboarding({ contractMode: "has_contract", benefitKind: "not_applicable" })))
    assert.equal(details.managerMemberId, null)
    assert.equal(details.couponCode, null)
    assert.equal(details.benefitKind, "not_applicable")
    assert.equal(details.contractMode, "has_contract")
  })

  it("a Marca não escolhe modo de pagamento nem digita Link rastreado", () => {
    const sent = detailsFromForm(formFromOnboarding(onboarding({ paymentMode: "platform" })))
    assert.equal("paymentMode" in sent, false)
    assert.equal("trackedLinkId" in sent, false)
    const source = readFileSync("components/crm/approve-creator-dialog.tsx", "utf8")
    assert.doesNotMatch(source, /tracked-link|onboarding\.payment/)
  })

  it("sem benefício não sobra descrição nem canal do aviso para preencher", () => {
    const filled = formFromOnboarding(onboarding({ benefitKind: "voucher", benefitNote: "vale", noticeChannel: "email" }))
    assert.equal(hasBenefit(filled), true)
    const none = chooseBenefit(filled, "not_applicable")
    assert.equal(hasBenefit(none), false)
    assert.deepEqual([none.benefitNote, none.noticeChannel], ["", "not_applicable"])
    // Back to a benefit: the channel is asked again, never kept as "not applicable".
    assert.equal(chooseBenefit(none, "shipping").noticeChannel, "")
    assert.equal(chooseBenefit(filled, "shipping").noticeChannel, "email")
    // Saved as "nothing" before the channel followed it: the save fills it.
    assert.equal(formFromOnboarding(onboarding({ benefitKind: "not_applicable" })).noticeChannel, "not_applicable")
    assert.equal(formFromOnboarding(onboarding()).noticeChannel, "")
  })

  it("loja sem API mostra confirmar Cupom manual e chama confirm-manual", async () => {
    const coupons: OnboardingCoupon[] = [
      { id: "c-1", connectionId: "s-1", code: "ANA10", state: "unsupported" },
      { id: "c-2", connectionId: "s-2", code: "ANA10", state: "active" },
    ]
    assert.deepEqual(manualConfirmationFor(["coupon_manual_pending"], coupons).map((c) => c.id), ["c-1"])
    assert.deepEqual(manualConfirmationFor([], coupons), [])
    const { calls, request } = recorder({ couponId: "c-1", state: "manual_confirmed" })
    const done = await confirmManualCoupon(request, "c-1")
    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].url, "https://api.example.com/v1/sales/marca/onboarding-coupons/c-1/confirm-manual")
    assert.equal(done.state, "manual_confirmed")
    assert.equal(replaceCoupon(coupons, "c-1", done.state)[0].state, "manual_confirmed")
  })

  it("NO_STORE mostra aviso para conectar loja", () => {
    assert.deepEqual(reportedItems(["manager", "store_not_connected", "creator_payment_data"]), ["store_not_connected", "creator_payment_data"])
  })

  it("código inválido mostra invalid_coupon_code", async () => {
    assert.equal(couponCodeInvalid("a"), true)
    assert.equal(couponCodeInvalid("ANA-10"), true)
    assert.equal(couponCodeInvalid("A".repeat(26)), true)
    assert.equal(couponCodeInvalid("ana10"), false)
    assert.equal(couponCodeInvalid("  "), false)
    const { request } = recorder({ code: "invalid_coupon_code", title: "x" }, 422)
    const err = await updateOnboarding(request, "ob-1", detailsFromForm(formFromOnboarding(onboarding()))).catch((e: unknown) => e)
    assert.ok(err instanceof ApiError)
    assert.equal(onboardingErrorKey(err.code), "onboarding.error.invalidCouponCode")
    assert.equal(onboardingErrorKey("nope"), null)
    assert.equal(onboardingErrorKey("toString"), null)
  })

  it("aprovar abre o onboarding e lista filtra por status", async () => {
    const first = recorder({ id: "ap-1", creatorId: "cr-1", status: "approved", onboardingId: "ob-9", linkId: "" })
    assert.equal((await decideApplication(first.request, "ap-1", "approve")).onboardingId, "ob-9")
    assert.equal(first.calls[0].url, "https://api.example.com/v1/identity/marca/applications/ap-1/approve")
    const second = recorder({ onboardings: [onboarding()] })
    assert.equal((await listOnboardings(second.request, "awaiting_onboarding")).length, 1)
    assert.match(second.calls[0].url, /\/onboardings\?status=awaiting_onboarding$/)
  })

  it("listar Cupons do onboarding sem rota no sales devolve vazio", async () => {
    const { request } = recorder({ code: "http_404" }, 404)
    assert.deepEqual(await listOnboardingCoupons(request, "ob-1"), [])
  })

  it("só 404 é lista vazia de Cupons; 401 e 500 sobem como erro", async () => {
    for (const status of [401, 500]) {
      const { request } = recorder({ code: `http_${status}` }, status)
      const err = await listOnboardingCoupons(request, "ob-1").catch((e: unknown) => e)
      assert.ok(err instanceof ApiError)
      assert.equal(err.status, status)
    }
  })

  it("lista Cupons do onboarding pela rota real do sales", async () => {
    const item = { id: "c-1", connectionId: "s-1", code: "ANA10", state: "unsupported" }
    const { request, calls } = recorder({ items: [item] })
    assert.deepEqual(await listOnboardingCoupons(request, "ob 1"), [item])
    assert.equal(calls[0].url, "https://api.example.com/v1/sales/marca/onboarding-coupons?onboardingId=ob%201")
  })

  it("lista os Membros da Marca para escolher o gestor", async () => {
    const members = [
      { id: "m-1", userId: "u-1", role: "owner", name: "Ana" },
      { id: "m-2", userId: "u-2", role: "manager", name: "Bia" },
    ]
    const { request, calls } = recorder({ members })
    assert.deepEqual(await listBrandMembers(request), members)
    assert.equal(calls[0].url, "https://api.example.com/v1/identity/marca/members")
    assert.deepEqual(await listBrandMembers(recorder({}).request), [])
    const failed = await listBrandMembers(recorder({ code: "x" }, 500).request).catch((e: unknown) => e)
    assert.ok(failed instanceof ApiError)
  })

  it("opções do gestor mostram nome e papel e mantêm o valor salvo", () => {
    const members = [{ id: "m-1", userId: "u-1", role: "owner", name: "Ana" }]
    assert.deepEqual(memberOptions(members, "m-1"), [{ value: "m-1", label: "Ana · owner" }])
    assert.deepEqual(memberOptions(members, "m-9"), [
      { value: "m-1", label: "Ana · owner" },
      { value: "m-9", label: "m-9" },
    ])
    assert.deepEqual(memberOptions(members, ""), [{ value: "m-1", label: "Ana · owner" }])
    assert.equal(memberOptions(members, "m-1", (role) => (role === "owner" ? "Dono" : "Gestor"))[0].label, "Ana · Dono")
  })

  it("diz o que cada loja respondeu sobre o Cupom", () => {
    const coupon = (state: string, reason?: string) => ({ id: "c", connectionId: "s", code: "ANA10", state, reason })
    assert.equal(couponNoticeKey(coupon("pending_inactive")), "onboarding.coupon.state.checking")
    assert.equal(couponNoticeKey(coupon("pending_inactive", "store_unavailable")), "onboarding.coupon.state.unavailable")
    assert.equal(couponNoticeKey(coupon("inactive")), "onboarding.coupon.state.found")
    assert.equal(couponNoticeKey(coupon("failed", "coupon_not_found")), "onboarding.coupon.state.notFound")
    assert.equal(couponNoticeKey(coupon("failed", "coupon_code_taken")), "onboarding.coupon.state.taken")
    assert.equal(couponNoticeKey(coupon("unsupported")), "onboarding.coupon.state.manual")
  })

  it("Cupom não encontrado, desativado ou sem resposta pode ser conferido de novo", async () => {
    const coupon = (state: string, reason?: string) => ({ id: "c 1", connectionId: "s", code: "ANA10", state, reason })
    assert.equal(couponNoticeKey(coupon("failed", "coupon_disabled")), "onboarding.coupon.state.disabled")
    assert.equal(canRecheck(coupon("failed", "coupon_not_found")), true)
    assert.equal(canRecheck(coupon("failed", "coupon_disabled")), true)
    assert.equal(canRecheck(coupon("pending_inactive", "store_unavailable")), true)
    assert.equal(canRecheck(coupon("failed", "coupon_code_taken")), false)
    for (const state of ["pending_inactive", "inactive", "active", "unsupported", "manual_confirmed"]) assert.equal(canRecheck(coupon(state)), false)
    const { calls, request } = recorder({ couponId: "c 1", state: "pending_inactive" }, 202)
    await recheckCoupon(request, "c 1")
    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].url, "https://api.example.com/v1/sales/marca/onboarding-coupons/c%201/recheck")
    assert.equal(onboardingErrorKey("coupon_not_recheckable"), "onboarding.error.couponNotRecheckable")
    assert.equal(shouldReload(new ApiError(409, "coupon_not_recheckable")), true)
  })

  it("sales 500 não derruba a folha", () => {
    const source = readFileSync("components/crm/approve-creator-dialog.tsx", "utf8")
    const load = source.slice(source.indexOf("const loadCoupons = useCallback"), source.indexOf("useEffect(() => {"))
    // The coupons call has its own try/catch; only the onboarding's own GET sets loadError.
    assert.match(load, /try \{\s*setCoupons\(await listOnboardingCoupons/)
    assert.match(load, /catch \{\s*setCoupons\(\[\]\)\s*setCouponsError\(true\)/)
    assert.equal(load.match(/setLoadError\(err\)/g)?.length, 1)
    assert.ok(load.indexOf("setCouponsError(true)") < load.indexOf("setLoadError(err)"))
  })

  it("recarrega quando o onboarding já mudou", () => {
    assert.equal(shouldReload(new ApiError(409, "onboarding_linked")), true)
    assert.equal(shouldReload(new ApiError(422, "invalid_coupon_code")), false)
  })

  it("a Marca cancela enquanto o onboarding está aberto", async () => {
    const { calls, request } = recorder({ onboardingId: "ob-1", status: "closed", cancelledBy: "brand", cancelledAt: "2026-12-23T12:00:00Z" })
    assert.equal((await cancelOnboarding(request, "ob-1")).cancelledBy, "brand")
    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].url, "https://api.example.com/v1/identity/marca/onboardings/ob-1/cancel")
    assert.equal(calls[0].marca, MARCA)
    assert.deepEqual((["awaiting_onboarding", "awaiting_final_acceptance", "final_acceptance_declined", "linked", "closed"] as const).map(isFinal), [false, false, false, true, true])
    assert.equal(onboardingErrorKey("onboarding_cancelled"), "onboarding.error.cancelled")
    assert.equal(onboardingErrorKey("creator_blocked"), "onboarding.error.creatorBlocked")
    assert.equal(shouldReload(new ApiError(409, "onboarding_cancelled")), true)
  })
})
