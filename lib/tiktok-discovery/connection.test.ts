import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError } from "../api/client"
import { TIKTOK_CALLBACK_PATH, tiktokCallbackBody, tiktokConnectError, tiktokConnectView } from "./connection"

describe("tiktok one brand connection", () => {
  it("reads auth_code and state from tiktok's redirect", () => {
    assert.deepEqual(tiktokCallbackBody("?auth_code=abc&code=abc&state=tiktok.xyz"), { code: "abc", state: "tiktok.xyz", error: "" })
    assert.deepEqual(tiktokCallbackBody("?code=def&state=s"), { code: "def", state: "s", error: "" })
  })

  it("a redirect without code is sent as cancelled", () => {
    assert.deepEqual(tiktokCallbackBody("?state=s"), { code: "", state: "s", error: "access_denied" })
    assert.deepEqual(tiktokCallbackBody("?error=denied&state=s"), { code: "", state: "s", error: "denied" })
  })

  it("maps tiktok problem codes to distinct messages", () => {
    const codes = ["tiktok_login_cancelled", "tiktok_login_failed", "tiktok_permission_missing", "tiktok_no_tto_account", "tiktok_unavailable"]
    const messages = codes.map((code) => tiktokConnectError(new ApiError(400, code)))
    for (const m of messages) assert.ok(m && m.length > 10)
    assert.equal(new Set(messages).size, codes.length)
    assert.match(tiktokConnectError(new ApiError(403, "forbidden"))!, /TikTok/)
  })

  it("falls back to null for codes without a dedicated message", () => {
    assert.equal(tiktokConnectError(new ApiError(500, "something_else")), null)
    assert.equal(tiktokConnectError(new Error("x")), null)
  })

  it("shows connect or reconnect from the status", () => {
    const off = tiktokConnectView({ network: "tiktok", status: "disconnected" })
    assert.equal(off.connected, false)
    assert.equal(off.actionLabel, "Conectar TikTok One")
    const on = tiktokConnectView({ network: "tiktok", status: "connected", username: "Marca Teste" })
    assert.equal(on.connected, true)
    assert.equal(on.actionLabel, "Reconectar")
    assert.match(on.description, /Marca Teste/)
    assert.equal(tiktokConnectView(null).connected, false)
  })

  it("callback lives under settings", () => {
    assert.equal(TIKTOK_CALLBACK_PATH, "/settings/tiktok/callback")
  })
})
