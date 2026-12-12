import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type HttpMethod } from "../api/client"
import { mediaProblem, uploadFormMedia } from "./media-upload"

const FORM = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const MB = 1024 * 1024
const FORMS = `/v1/identity/marca/application-forms/${FORM}`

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

type Put = { url: string; init?: RequestInit }

function fakePut(status: number | "network") {
  const puts: Put[] = []
  const put = (async (url: string | URL | Request, init?: RequestInit) => {
    puts.push({ url: String(url), init })
    if (status === "network") throw new TypeError("Failed to fetch")
    return new Response(null, { status })
  }) as typeof fetch
  return { puts, put }
}

// Only the size and the name matter here, so the bytes stay small.
function file(name: string, type: string, size: number) {
  const blob = new Blob(["x"], { type })
  Object.defineProperty(blob, "size", { value: size })
  Object.defineProperty(blob, "name", { value: name })
  return blob as File
}

const signed = {
  uploadUrl: "https://r2.example/upload?X-Amz-Signature=abc",
  publicUrl: "https://media.example/application-forms/m/f/o.mp4",
  expiresAt: "2026-12-12T12:15:00Z",
}

describe("uploadFormMedia", () => {
  it("imagem até 5 MB faz PUT em …/images e usa a URL devolvida", async () => {
    const { calls, request } = fakeRequest([{ publicUrl: "https://media.example/a.png" }])
    const { puts, put } = fakePut(200)
    const image = file("logo.png", "image/png", 5 * MB)

    const result = await uploadFormMedia(request, FORM, image, ["image"], put)

    assert.deepEqual(result, { status: "uploaded", url: "https://media.example/a.png" })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].method, "PUT")
    assert.equal(calls[0].path, `${FORMS}/images`)
    assert.ok(calls[0].body instanceof Blob)
    assert.equal(puts.length, 0)
  })

  it("imagem acima de 5 MB é recusada antes do envio", async () => {
    const { calls, request } = fakeRequest([])
    const { puts, put } = fakePut(200)

    const result = await uploadFormMedia(request, FORM, file("foto.jpg", "image/jpeg", 5 * MB + 1), ["image"], put)

    assert.deepEqual(result, { status: "too_large", kind: "image" })
    assert.equal(calls.length, 0)
    assert.equal(puts.length, 0)
  })

  it("vídeo pede a URL assinada e faz PUT direto com o Content-Type pedido", async () => {
    const { calls, request } = fakeRequest([signed])
    const { puts, put } = fakePut(200)
    const video = file("intro.mp4", "video/mp4", 40 * MB)

    const result = await uploadFormMedia(request, FORM, video, ["video"], put)

    assert.deepEqual(result, { status: "uploaded", url: signed.publicUrl })
    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].path, `${FORMS}/media-uploads`)
    assert.deepEqual(calls[0].body, { kind: "video", contentType: "video/mp4", size: 40 * MB })
    assert.equal(puts.length, 1)
    assert.equal(puts[0].url, signed.uploadUrl)
    assert.equal(puts[0].init?.method, "PUT")
    assert.deepEqual(puts[0].init?.headers, { "Content-Type": "video/mp4" })
    assert.equal(puts[0].init?.body, video)
  })

  it("erro do R2 mostra falha sem travar o construtor", async () => {
    const { request } = fakeRequest([signed])
    const { put } = fakePut(403)

    const result = await uploadFormMedia(request, FORM, file("intro.webm", "video/webm", MB), ["video"], put)

    assert.deepEqual(result, { status: "failed" })
  })

  it("rede caída no PUT direto também vira falha, sem exceção", async () => {
    const { request } = fakeRequest([signed])
    const { put } = fakePut("network")

    const result = await uploadFormMedia(request, FORM, file("intro.mp4", "video/mp4", MB), ["video"], put)

    assert.deepEqual(result, { status: "failed" })
  })

  it("áudio M4A sem tipo no navegador usa audio/mp4 na assinatura e no PUT", async () => {
    const { calls, request } = fakeRequest([{ ...signed, publicUrl: "https://media.example/o.m4a" }])
    const { puts, put } = fakePut(200)

    const result = await uploadFormMedia(request, FORM, file("voz.m4a", "", 2 * MB), ["audio"], put)

    assert.deepEqual(result, { status: "uploaded", url: "https://media.example/o.m4a" })
    assert.deepEqual(calls[0].body, { kind: "audio", contentType: "audio/mp4", size: 2 * MB })
    assert.deepEqual(puts[0].init?.headers, { "Content-Type": "audio/mp4" })
  })

  it("respostas 413 e 422 da identity viram too_large e unsupported", async () => {
    const tooLarge = fakeRequest([new ApiError(413, "application_form_media_too_large")])
    const unsupported = fakeRequest([new ApiError(422, "application_form_media_unsupported")])
    const storage = fakeRequest([new ApiError(503, "application_form_media_storage_unavailable")])
    const image = file("a.webp", "image/webp", MB)

    assert.deepEqual(await uploadFormMedia(tooLarge.request, FORM, image, ["image"]), { status: "too_large", kind: "image" })
    assert.deepEqual(await uploadFormMedia(unsupported.request, FORM, image, ["image"]), { status: "unsupported" })
    assert.deepEqual(await uploadFormMedia(storage.request, FORM, image, ["image"]), { status: "failed" })
  })
})

describe("mediaProblem", () => {
  it("recusa GIF, MOV e o que o campo não aceita", () => {
    assert.equal(mediaProblem(file("a.gif", "image/gif", MB), ["image"]), "unsupported")
    assert.equal(mediaProblem(file("a.mov", "video/quicktime", MB), ["video"]), "unsupported")
    assert.equal(mediaProblem(file("a.mp3", "audio/mpeg", MB), ["image", "video"]), "unsupported")
    assert.equal(mediaProblem(file("a.mp3", "audio/mpeg", 10 * MB + 1), ["audio"]), "too_large")
    assert.equal(mediaProblem(file("a.mp4", "video/mp4", 50 * MB), ["image", "video"]), null)
  })
})
