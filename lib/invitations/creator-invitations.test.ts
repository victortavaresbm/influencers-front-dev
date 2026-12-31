import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { ApiError, apiFetch, type ApiContext, type HttpMethod } from "../api/client"
import {
  cancelInvitation,
  getInvitationSettings,
  inviteCreators,
  listInvitations,
  resendInvitation,
  saveInvitationSettings,
  type CreatorInvitation,
} from "../api/creator-invitations"
import {
  buildTargets,
  invitationErrorKey,
  needsEmail,
  readDeadline,
  replaceResent,
  resendAvailableAt,
  canResend,
  effectiveStatus,
  isOpen,
  exceedsBatch,
  MAX_BATCH,
} from "./creator-invitations"

const MARCA = "0f8e6a52-3c1d-4b7e-9a2f-5d6c7b8a9e01"
const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA }

function invitation(overrides: Partial<CreatorInvitation> = {}): CreatorInvitation {
  return {
    id: "inv-1",
    email: "ana@example.com",
    emailSource: "meta",
    invitedBy: "user_1",
    status: "sent",
    expiresAt: "2026-12-30T12:00:00Z",
    resendCount: 0,
    createdAt: "2026-12-15T12:00:00Z",
    ...overrides,
  }
}

function gateway(status: number, body: unknown) {
  const calls: { method: string; path: string; headers: Record<string, string>; body: unknown }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ method: String(init.method), path: new URL(url).pathname, headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined })
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": status >= 400 ? "application/problem+json" : "application/json" } })
  }) as unknown as typeof fetch
  const request = <T,>(method: HttpMethod, path: string, payload?: unknown) => apiFetch<T>(ctx, method, path, payload, impl)
  return { calls, request }
}

// The pt-BR copy of a message key, read from the dictionary's source: the
// i18n module is a client module and does not load under node --test.
function ptText(key: string) {
  const source = readFileSync("lib/i18n.ts", "utf8")
  return source.match(new RegExp(`"${key.replace(/\./g, "\\.")}": "([^"]*)"`))?.[1]
}

describe("creator invitations", () => {
  it("envia o lote e lista os sem e-mail para digitar", async () => {
    const creators = [
      { id: "id1", email: "ana@example.com" },
      { id: "id2", email: "" },
    ]
    const targets = buildTargets(creators, {})
    const { calls, request } = gateway(201, { invited: [invitation()], missingEmail: ["id2"] })

    const batch = await inviteCreators(request, targets)

    assert.equal(`${calls[0].method} ${calls[0].path}`, "POST /v1/identity/marca/creator-invitations")
    assert.equal(calls[0].headers["X-Marca-Id"], MARCA)
    assert.deepEqual(calls[0].body, {
      targets: [{ ref: "id1", email: "ana@example.com", emailSource: "meta" }, { ref: "id2", emailSource: "meta" }],
    })
    assert.deepEqual(batch.missingEmail, ["id2"])
    assert.deepEqual(needsEmail(creators, batch.missingEmail).map((c) => c.id), ["id2"])
  })

  it("o e-mail digitado vai como typed, em minúsculas e sem espaços", () => {
    const targets = buildTargets([{ id: "id2", email: "" }, { id: "id1", email: "ana@example.com" }], { id2: "  Bia@Example.COM " })
    assert.deepEqual(targets, [
      { ref: "id2", email: "bia@example.com", emailSource: "typed" },
      { ref: "id1", email: "ana@example.com", emailSource: "meta" },
    ])
  })

  it("reenvio mostra o novo prazo e o link antigo some da lista", async () => {
    const old = invitation({ id: "old" })
    const other = invitation({ id: "other", email: "caio@example.com" })
    const renewed = invitation({ id: "new", resendCount: 1, expiresAt: "2027-01-05T12:00:00Z" })
    const { calls, request } = gateway(201, renewed)

    const next = await resendInvitation(request, "old")
    const list = replaceResent([old, other], "old", next)

    assert.equal(`${calls[0].method} ${calls[0].path}`, "POST /v1/identity/marca/creator-invitations/old/resend")
    assert.deepEqual(list.map((i) => i.id), ["new", "other"])
    assert.equal(list[0].expiresAt, "2027-01-05T12:00:00Z")
  })

  it("3º reenvio mostra resend_limit_reached traduzido", async () => {
    const { request } = gateway(409, { code: "resend_limit_reached", title: "limit" })
    const err = await resendInvitation(request, "inv-3").catch((e: unknown) => e)
    assert.ok(err instanceof ApiError)
    const key = invitationErrorKey(err.code)
    assert.equal(key, "invitations.error.resendLimitReached")
    assert.match(ptText(key) ?? "", /2 reenvios/)
    // Before expiresAt: the clock of the machine must not expire the fixture.
    const now = new Date("2026-12-20T12:00:00Z")
    assert.equal(canResend(invitation({ resendCount: 2 }), now), false)
    assert.equal(canResend(invitation({ resendCount: 1 }), now), true)
  })

  it("resend_too_soon traz o momento em que o reenvio libera", async () => {
    const { request } = gateway(409, { code: "resend_too_soon", retryAfter: "2026-12-18T12:00:00Z" })
    const err = await resendInvitation(request, "inv-1").catch((e: unknown) => e)
    assert.ok(err instanceof ApiError)
    assert.equal(invitationErrorKey(err.code), "invitations.error.resendTooSoon")
    assert.equal(resendAvailableAt(err), "2026-12-18T12:00:00Z")
    assert.equal(resendAvailableAt(new ApiError(409, "resend_limit_reached")), null)
  })

  it("e-mail descadastrado mostra email_unsubscribed e não reenvia", async () => {
    const { calls, request } = gateway(409, { code: "email_unsubscribed" })
    const err = await resendInvitation(request, "inv-1").catch((e: unknown) => e)
    assert.ok(err instanceof ApiError)
    assert.equal(invitationErrorKey(err.code), "invitations.error.emailUnsubscribed")
    assert.equal(calls.length, 1)
    assert.ok(ptText("invitations.error.emailUnsubscribed"))
    for (const code of ["already_linked", "invitation_already_active", "invitation_not_active", "invitation_deadline_out_of_range"]) {
      assert.ok(invitationErrorKey(code), code)
    }
    assert.equal(invitationErrorKey("something_else"), null)
  })

  it("prazo fora de 7..30 é recusado no formulário", async () => {
    assert.deepEqual(readDeadline("6"), { ok: false })
    assert.deepEqual(readDeadline("31"), { ok: false })
    assert.deepEqual(readDeadline("10.5"), { ok: false })
    assert.deepEqual(readDeadline(""), { ok: false })
    assert.deepEqual(readDeadline("7"), { ok: true, days: 7 })
    assert.deepEqual(readDeadline(" 30 "), { ok: true, days: 30 })

    const { calls, request } = gateway(200, { deadlineDays: 20 })
    assert.deepEqual(await saveInvitationSettings(request, 20), { deadlineDays: 20 })
    assert.equal(`${calls[0].method} ${calls[0].path}`, "PUT /v1/identity/marca/creator-invitation-settings")
    assert.deepEqual(calls[0].body, { deadlineDays: 20 })
  })

  it("lista, cancela e lê o prazo nas rotas da identity", async () => {
    const list = gateway(200, { invitations: [invitation()] })
    assert.equal((await listInvitations(list.request)).length, 1)
    assert.equal(`${list.calls[0].method} ${list.calls[0].path}`, "GET /v1/identity/marca/creator-invitations")

    const empty = gateway(200, undefined)
    assert.deepEqual(await listInvitations(empty.request), [])

    const cancel = gateway(200, invitation({ status: "cancelled" }))
    assert.equal((await cancelInvitation(cancel.request, "a/b")).status, "cancelled")
    assert.equal(cancel.calls[0].path, "/v1/identity/marca/creator-invitations/a%2Fb/cancel")

    const settings = gateway(200, { deadlineDays: 15 })
    assert.deepEqual(await getInvitationSettings(settings.request), { deadlineDays: 15 })
    assert.equal(`${settings.calls[0].method} ${settings.calls[0].path}`, "GET /v1/identity/marca/creator-invitation-settings")
  })

  it("convite com expiresAt no passado conta como Vencido, sem Reenviar nem Cancelar", () => {
    const now = new Date("2026-12-31T00:00:00Z")
    const late = invitation({ status: "sent", expiresAt: "2026-12-30T12:00:00Z" })
    assert.equal(effectiveStatus(late, now), "expired")
    assert.equal(isOpen(late, now), false)
    assert.equal(canResend(late, now), false)
    const live = invitation({ status: "sent", expiresAt: "2027-01-02T12:00:00Z" })
    assert.equal(effectiveStatus(live, now), "sent")
    assert.equal(isOpen(live, now), true)
    assert.equal(effectiveStatus(invitation({ status: "accepted", expiresAt: "2026-12-30T12:00:00Z" }), now), "accepted")
  })

  it("mais de 100 selecionados é bloqueado antes de enviar", () => {
    assert.equal(MAX_BATCH, 100)
    assert.equal(exceedsBatch(100), false)
    assert.equal(exceedsBatch(101), true)
  })

  it("traduz invitation_not_found e member_required", () => {
    for (const code of ["invitation_not_found", "member_required"]) {
      const key = invitationErrorKey(code)
      assert.ok(key, code)
      assert.ok(ptText(key), key)
    }
    assert.match(ptText(invitationErrorKey("invitation_not_found") ?? "") ?? "", /Recarregue a lista/)
  })

  it("o e-mail da Meta pode ser trocado: o digitado vai como typed", () => {
    const targets = buildTargets([{ id: "id1", email: "ana@example.com" }], { id1: " Outra@Example.com " })
    assert.deepEqual(targets, [{ ref: "id1", email: "outra@example.com", emailSource: "typed" }])
    assert.deepEqual(buildTargets([{ id: "id1", email: "ana@example.com" }], { id1: "  " }), [{ ref: "id1", email: "ana@example.com", emailSource: "meta" }])
  })
})
