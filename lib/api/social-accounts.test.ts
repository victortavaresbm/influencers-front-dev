import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type ApiContext } from "./client"
import type { CreatorRegistration } from "./creator-registration"
import {
  CREATOR_SOCIAL_ACCOUNTS,
  accountsByNetwork,
  callbackBody,
  finishConnect,
  socialConnectError,
  socialOptions,
  socialStepState,
  startConnect,
  waitForActivation,
  type CreatorSocialAccount,
} from "./social-accounts"
import { CREATOR_APP_HOME, registrationPath } from "../auth/creator-routing"

const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: "ignored" }

function registration(status: CreatorRegistration["status"]): CreatorRegistration {
  return {
    creatorId: "c-1",
    status,
    pendingSteps: status === "active" ? [] : ["socialAccount"],
    marketing: false,
    optIn: { status: "valid" },
  }
}

const tiktok: CreatorSocialAccount = { id: "a-1", network: "tiktok", externalAccountId: "t-1", username: "caio", status: "connected" }

function respond(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

describe("social opt-in step", () => {
  it("lists instagram first marked as recommended", () => {
    const options = socialOptions()
    assert.deepEqual(
      options.map((o) => o.network),
      ["instagram", "tiktok", "youtube"]
    )
    assert.equal(options[0].recommended, true)
    assert.ok(options.slice(1).every((o) => !o.recommended))
  })

  it("maps instagram_not_professional to the conversion guidance", () => {
    const err = new ApiError(422, "instagram_not_professional")
    assert.equal(socialConnectError(err), "creatorRegister.social.error.notProfessional")
    assert.equal(socialConnectError(new ApiError(503, "tiktok_unavailable")), "creatorRegister.social.error.unavailable")
    assert.equal(socialConnectError(new ApiError(400, "something_else")), null)
  })

  it("shows finishing while the registration is still incomplete after a connection", async () => {
    assert.equal(socialStepState(registration("incomplete"), [tiktok]), "finishing")
    let loads = 0
    const last = await waitForActivation(async () => (loads++, registration("incomplete")), { attempts: 3, wait: async () => {} })
    assert.equal(loads, 3)
    assert.equal(last.status, "incomplete")
  })

  it("goes to the creator app when the registration turns active", async () => {
    const states = [registration("incomplete"), registration("active")]
    const last = await waitForActivation(async () => states.shift()!, { attempts: 5, wait: async () => {} })
    assert.equal(last.status, "active")
    assert.equal(states.length, 0)
    assert.equal(socialStepState(last, [tiktok]), "active")
    assert.equal(registrationPath(last), CREATOR_APP_HOME)
  })

  it("keeps the user on the step without any connection", () => {
    assert.equal(socialStepState(registration("incomplete"), []), "connect")
    const lost = { ...tiktok, status: "lost" as const }
    assert.equal(socialStepState(registration("incomplete"), [lost]), "connect")
    // The connection answer never makes the registration active: only identity does.
    assert.equal(socialStepState(registration("incomplete"), [tiktok]), "finishing")
  })
})

describe("social accounts api", () => {
  it("starts on the me route and only lets an https login url out", async () => {
    const ok = respond(200, { authorizeUrl: "https://www.tiktok.com/v2/auth/authorize?state=s" })
    assert.equal(await startConnect(ctx, "tiktok", ok.impl), "https://www.tiktok.com/v2/auth/authorize?state=s")
    assert.equal(ok.calls[0].url, "https://api.example.com/v1/social-listening/me/creator/tiktok/connect")
    assert.equal((ok.calls[0].init.headers as Record<string, string>)["X-Marca-Id"], undefined)
    const bad = respond(200, { authorizeUrl: "javascript:alert(1)" })
    await assert.rejects(startConnect(ctx, "tiktok", bad.impl), (err: unknown) => err instanceof ApiError && err.code === "invalid_authorize_url")
  })

  it("sends only code, state and error back on the callback", async () => {
    const body = callbackBody("?code=c&state=s&scopes=x&access_token=leak")
    assert.deepEqual(body, { code: "c", state: "s" })
    const { calls, impl } = respond(200, { socialAccount: tiktok })
    assert.deepEqual(await finishConnect(ctx, "tiktok", body, impl), tiktok)
    assert.equal(calls[0].url, "https://api.example.com/v1/social-listening/me/creator/tiktok/callback")
    assert.equal(calls[0].init.body, JSON.stringify({ code: "c", state: "s" }))
    assert.equal(CREATOR_SOCIAL_ACCOUNTS, "/v1/social-listening/me/creator/social-accounts")
  })
})

describe("accountsByNetwork", () => {
  it("keeps one account per network, connected before lost before disconnected", () => {
    const lost: CreatorSocialAccount = { ...tiktok, id: "a-2", status: "lost" }
    const gone: CreatorSocialAccount = { ...tiktok, id: "a-3", network: "youtube", status: "disconnected" }
    const picked = accountsByNetwork([lost, gone, tiktok])
    assert.equal(picked.tiktok?.id, "a-1")
    assert.equal(picked.youtube?.id, "a-3")
    assert.equal(picked.instagram, null)
  })

  it("ignores networks the cards do not know", () => {
    const facebook = { ...tiktok, network: "facebook" } as unknown as CreatorSocialAccount
    assert.deepEqual(accountsByNetwork([facebook]), { instagram: null, tiktok: null, youtube: null })
  })
})
