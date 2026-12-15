import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { ApiError, type HttpMethod } from "../api/client"
import { isPublicPath, loginRedirect } from "../auth/public-routes"
import { afterRegistrationPath, keepReturn, returnFrom } from "../auth/creator-routing"
import { draftOrigin, openDraft } from "../forms/application-draft"
import { answerInvitation, formPathAfterAccept, inviteReturnPath, openInvitation, unsubscribeInvitation } from "./answer-invitation"

const ID = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const FORM = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a99"

type Call = { method: HttpMethod; path: string; body?: unknown }

function fakeRequest(answers: Array<unknown | ApiError>) {
  const calls: Call[] = []
  const request = async <T,>(method: HttpMethod, path: string, body?: unknown): Promise<T> => {
    calls.push({ method, path, body })
    const answer = answers.shift()
    if (answer instanceof ApiError) throw answer
    return answer as T
  }
  return { calls, request }
}

function fakeFetch(status: number) {
  const calls: { url: string; method: string; headers: Record<string, string> }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, method: String(init.method), headers: init.headers as Record<string, string> })
    return new Response(status === 204 ? null : JSON.stringify({}), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

describe("convite aberto pelo Creator", () => {
  it("convite aberto sem sessão leva ao login e volta para /invites/<id>", () => {
    const path = inviteReturnPath(ID)
    assert.equal(path, `/invites/${ID}`)
    assert.equal(isPublicPath(path), false)
    const login = loginRedirect(path, "")
    assert.equal(login, `/login?return=${encodeURIComponent(path)}`)
    // The return rides the sign-up and is opened once the registration ends.
    const store = new Map<string, string>()
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }
    keepReturn(login.split("?")[1], storage)
    assert.equal(returnFrom(login.split("?")[1]), path)
    assert.equal(afterRegistrationPath({ status: "active", pendingSteps: [] } as never, storage), path)
  })

  it("abre o convite pela rota me e mostra Marca e prazo", async () => {
    const { calls, request } = fakeRequest([{ id: ID, brandName: "Acme", expiresAt: "2026-12-30T12:00:00Z" }])
    const result = await openInvitation(request, ID)
    assert.deepEqual(result, { status: "open", invitation: { id: ID, brandName: "Acme", expiresAt: "2026-12-30T12:00:00Z" } })
    assert.deepEqual(calls[0], { method: "GET", path: `/v1/identity/me/creator-invitations/${ID}`, body: undefined })
  })

  it("convite expirado ou cancelado mostra invitation_gone", async () => {
    assert.deepEqual(await openInvitation(fakeRequest([new ApiError(410, "invitation_gone")]).request, ID), { status: "gone" })
    assert.deepEqual(await openInvitation(fakeRequest([new ApiError(404, "invitation_not_found")]).request, ID), { status: "gone" })
    // Answering an invitation that went away in the meantime says the same.
    assert.deepEqual(await answerInvitation(fakeRequest([new ApiError(410, "invitation_gone")]).request, ID, "accept"), { status: "gone" })
  })

  it("e-mail da conta diferente pede a verificação do e-mail convidado", async () => {
    const { request } = fakeRequest([new ApiError(409, "invitation_email_unverified")])
    assert.deepEqual(await answerInvitation(request, ID, "accept"), { status: "verify_email" })
    assert.deepEqual(await answerInvitation(fakeRequest([new ApiError(409, "invitation_email_unverified")]).request, ID, "decline"), { status: "verify_email" })
  })

  it("aceitar leva ao formulário com origin=invitation", async () => {
    const { calls, request } = fakeRequest([{ id: ID, status: "accepted", formId: FORM }])
    const result = await answerInvitation(request, ID, "accept")
    assert.deepEqual(result, { status: "accepted", next: `/lp/${FORM}?origin=invitation` })
    assert.deepEqual(calls[0], { method: "POST", path: `/v1/identity/me/creator-invitations/${ID}/accept`, body: undefined })
    assert.equal(draftOrigin("?origin=invitation"), "invitation")
    assert.equal(draftOrigin("?origin=outra"), "public_link")
    assert.equal(draftOrigin(""), "public_link")
  })

  it("sem formId na resposta, aceitar cai em Oportunidades e usa o formId do open quando houver", async () => {
    assert.deepEqual(await answerInvitation(fakeRequest([{ id: ID, status: "accepted" }]).request, ID, "accept"), { status: "accepted", next: "/creator/opportunities" })
    assert.equal(formPathAfterAccept(undefined, FORM), `/lp/${FORM}?origin=invitation`)
    assert.equal(formPathAfterAccept("../x", undefined), "/creator/opportunities")
  })

  it("o formulário abre o rascunho com origin=invitation, e cai em public_link se o convite já foi usado", async () => {
    const body: unknown[] = []
    const request = async <T,>(_m: HttpMethod, _p: string, b?: unknown): Promise<T> => {
      body.push(b)
      if (body.length === 1) throw new ApiError(409, "invitation_required")
      return { id: "d", formId: FORM, origin: "public_link" } as T
    }
    const ctx = { request, askTerms: async () => false, returnTo: "/lp/x" }
    const result = await openDraft(ctx, FORM, undefined, "invitation")
    assert.equal(result.status, "draft")
    assert.deepEqual(body, [{ origin: "invitation" }, { origin: "public_link" }])
  })

  it("Creator sem cadastro vai ao registro e volta ao convite", async () => {
    const { request } = fakeRequest([new ApiError(409, "creator_required")])
    const result = await answerInvitation(request, ID, "accept")
    assert.deepEqual(result, { status: "register", href: `/creator/register?return=${encodeURIComponent(`/invites/${ID}`)}` })
  })

  it("recusar mostra confirmação e não mostra espera", async () => {
    const { calls, request } = fakeRequest([{ id: ID, status: "declined" }])
    assert.deepEqual(await answerInvitation(request, ID, "decline"), { status: "declined" })
    assert.equal(calls[0].path, `/v1/identity/me/creator-invitations/${ID}/decline`)
    const pt = readFileSync("lib/i18n.ts", "utf8")
    assert.match(pt, /"invitations\.answer\.declined": "[^"]*não precisa esperar[^"]*"/i)
  })

  it("Clerk fora do ar (503) pede para tentar de novo", async () => {
    assert.deepEqual(await answerInvitation(fakeRequest([new ApiError(503, "email_check_unavailable")]).request, ID, "accept"), { status: "unavailable" })
  })

  it("outro erro volta como failed, com o erro", async () => {
    const err = new ApiError(500, "internal")
    assert.deepEqual(await answerInvitation(fakeRequest([err]).request, ID, "accept"), { status: "failed", error: err })
  })
})

describe("descadastro pelo link público", () => {
  it("a rota de descadastro é pública, a do convite não", () => {
    assert.equal(isPublicPath(`/invites/${ID}/unsubscribe`), true)
    assert.equal(isPublicPath(`/invites/${ID}`), false)
  })

  it("descadastro pelo link público mostra confirmação", async () => {
    const { calls, impl } = fakeFetch(204)
    assert.equal(await unsubscribeInvitation("https://api.example.com/", ID, impl), "done")
    assert.equal(calls[0].url, `https://api.example.com/v1/identity/public/creator-invitations/${ID}/unsubscribe`)
    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].headers.Authorization, undefined)
  })

  it("o gateway que só aceita GET (405) vira indisponível, sem estourar", async () => {
    assert.equal(await unsubscribeInvitation("https://api.example.com", ID, fakeFetch(405).impl), "unavailable")
    const offline = (async () => {
      throw new TypeError("fail")
    }) as unknown as typeof fetch
    assert.equal(await unsubscribeInvitation("https://api.example.com", ID, offline), "unavailable")
    assert.equal(await unsubscribeInvitation("", ID, fakeFetch(204).impl), "unavailable")
  })
})
