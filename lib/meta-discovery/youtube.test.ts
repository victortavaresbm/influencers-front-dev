import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError } from "../api/client"
import { YOUTUBE_CALLBACK_PATH, youtubeCallbackBody, youtubeConnectError, youtubeConnectView, type YouTubeConnection } from "./youtube"

describe("youtube brand connection", () => {
  it("maps youtube problem codes to messages", () => {
    const codes = ["forbidden", "youtube_login_cancelled", "youtube_scopes_missing", "youtube_channel_missing", "oauth_state_expired"]
    const messages = codes.map((code) => youtubeConnectError(new ApiError(400, code)))
    for (const m of messages) assert.ok(m && m.length > 10)
    assert.equal(new Set(messages).size, codes.length)
    assert.match(messages[3]!, /canal/i)
  })

  it("falls back to null for codes without a dedicated message", () => {
    assert.equal(youtubeConnectError(new ApiError(500, "something_else")), null)
    assert.equal(youtubeConnectError(new Error("x")), null)
  })

  it("builds callback body from google redirect query", () => {
    assert.deepEqual(youtubeCallbackBody("?code=abc&state=xyz"), { code: "abc", state: "xyz", error: "" })
    assert.deepEqual(youtubeCallbackBody("?error=access_denied&state=xyz"), { code: "", state: "xyz", error: "access_denied" })
  })

  it("status disconnected shows connect action", () => {
    const view = youtubeConnectView({ network: "youtube", status: "disconnected" })
    assert.equal(view.connected, false)
    assert.equal(view.actionLabel, "Conectar YouTube")
    assert.match(view.description, /Conecte/)
  })

  it("status connected shows the channel name and reconnect action", () => {
    const conn: YouTubeConnection = { network: "youtube", status: "connected", username: "Canal X", updatedAt: "2026-12-01T10:00:00Z" }
    const view = youtubeConnectView(conn)
    assert.equal(view.connected, true)
    assert.equal(view.actionLabel, "Reconectar")
    assert.match(view.description, /Canal X/)
  })

  it("callback path matches the registered redirect", () => {
    assert.equal(YOUTUBE_CALLBACK_PATH, "/settings/youtube/callback")
  })
})
