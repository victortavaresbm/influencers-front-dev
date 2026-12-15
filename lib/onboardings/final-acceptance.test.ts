import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, apiFetch, type ApiContext, type HttpMethod } from "../api/client"
import {
  getFinalAcceptanceSettings,
  listFinalAcceptances,
  sendFinalAcceptance,
  updateFinalAcceptanceSettings,
  uploadContract,
  type FinalAcceptanceVersion,
} from "../api/final-acceptance"
import {
  MAX_CONTRACT_BYTES,
  contractFileProblem,
  deadlineInvalid,
  missingFromError,
  versionOutcome,
} from "./final-acceptance"
import { onboardingErrorKey } from "./onboarding"

const MARCA = "0f8e6a52-3c1d-4b7e-9a2f-5d6c7b8a9e01"
const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA }

type Call = { method: string; url: string; body?: unknown; headers: Record<string, string> }

// Answers in order, one per call; the last repeats.
function recorder(...answers: { body?: unknown; status?: number }[]) {
  const calls: Call[] = []
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>
    const raw = init.body
    calls.push({ method: init.method ?? "GET", url, body: typeof raw === "string" ? JSON.parse(raw) : raw, headers })
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)]
    const status = answer.status ?? 200
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
      status,
      headers: { "Content-Type": status < 400 ? "application/json" : "application/problem+json" },
    })
  }) as unknown as typeof fetch
  const request = <T,>(method: HttpMethod, path: string, body?: unknown) => apiFetch<T>(ctx, method, path, body, fetchImpl) as Promise<T>
  return { calls, request, fetchImpl }
}

const version = (overrides: Partial<FinalAcceptanceVersion>): FinalAcceptanceVersion => ({
  version: 1,
  sentAt: "2026-12-01T12:00:00Z",
  expiresAt: "2026-12-16T12:00:00Z",
  signatureStatus: "not_required",
  couponCode: "ANA10",
  couponStatus: "ready",
  hasContract: false,
  paymentDataComplete: true,
  sentBy: "user_1",
  ...overrides,
})

const pdf = (bytes = 1000, name = "contrato.pdf") => new File([new Uint8Array(bytes)], name, { type: "application/pdf" })

describe("Final Acceptance screen", () => {
  it("enviar incompleto mostra onboarding_incomplete com a lista", async () => {
    const { calls, request } = recorder({ status: 409, body: { code: "onboarding_incomplete", title: "x", missing: ["benefit", "contract_file"] } })
    const err = await sendFinalAcceptance(request, "ob-1").catch((e: unknown) => e)
    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].url, "https://api.example.com/v1/identity/marca/onboardings/ob-1/final-acceptance")
    assert.ok(err instanceof ApiError)
    assert.equal(err.code, "onboarding_incomplete")
    assert.deepEqual(missingFromError(err), ["benefit", "contract_file"])
    assert.equal(onboardingErrorKey(err.code), "onboarding.error.incomplete")
    assert.deepEqual(missingFromError(new ApiError(409, "onboarding_linked")), [])
    assert.deepEqual(missingFromError(new Error("x")), [])
  })

  it("enviar completo devolve a versão enviada", async () => {
    const sent = { onboardingId: "ob-1", version: 2, sentAt: "2026-12-15T12:00:00Z", expiresAt: "2026-12-30T12:00:00Z", hasContract: true }
    const { request } = recorder({ status: 201, body: sent })
    assert.deepEqual(await sendFinalAcceptance(request, "ob-1"), sent)
    for (const code of ["signature_provider_unavailable", "final_acceptance_already_sent", "onboarding_changed", "contract_storage_unavailable"]) {
      assert.notEqual(onboardingErrorKey(code), null, code)
    }
  })

  it("upload aceita só PDF", async () => {
    assert.equal(contractFileProblem({ type: "application/pdf", name: "a.pdf", size: 10 }), null)
    assert.equal(contractFileProblem({ type: "", name: "A.PDF", size: 10 }), null)
    assert.equal(contractFileProblem({ type: "image/png", name: "a.png", size: 10 }), "contract_not_pdf")
    assert.equal(contractFileProblem({ type: "application/pdf", name: "a.pdf", size: 0 }), "contract_empty")
    assert.equal(contractFileProblem({ type: "application/pdf", name: "a.pdf", size: MAX_CONTRACT_BYTES + 1 }), "contract_too_large")
    // Refused on the screen: nothing is signed or sent.
    const { calls, request, fetchImpl } = recorder({ body: {} })
    const png = new File([new Uint8Array(10)], "a.png", { type: "image/png" })
    const err = await uploadContract(request, "ob-1", png, fetchImpl).catch((e: unknown) => e)
    assert.ok(err instanceof ApiError)
    assert.equal(err.code, "contract_not_pdf")
    assert.equal(calls.length, 0)
    assert.equal(onboardingErrorKey("contract_not_pdf"), "onboarding.error.contractNotPdf")
  })

  it("upload assina, envia o PDF direto ao R2 e confirma", async () => {
    const onboarding = { id: "ob-1", hasContractFile: true, missing: [] }
    const { calls, request, fetchImpl } = recorder(
      { body: { uploadId: "up-1", uploadUrl: "https://r2.example.com/signed?sig=1", expiresAt: "2026-12-15T12:15:00Z" } },
      { status: 200 },
      { body: onboarding }
    )
    const done = await uploadContract(request, "ob-1", pdf(1234), fetchImpl)
    assert.equal(done.hasContractFile, true)
    assert.equal(calls.length, 3)
    assert.equal(calls[0].url, "https://api.example.com/v1/identity/marca/onboardings/ob-1/contract/upload-url")
    assert.deepEqual(calls[0].body, { size: 1234 })
    // The PUT goes to R2 with no gateway credential.
    assert.equal(calls[1].method, "PUT")
    assert.equal(calls[1].url, "https://r2.example.com/signed?sig=1")
    assert.equal(calls[1].headers["Content-Type"], "application/pdf")
    assert.equal(calls[1].headers.Authorization, undefined)
    assert.equal(calls[1].headers["X-Marca-Id"], undefined)
    assert.equal(calls[2].url, "https://api.example.com/v1/identity/marca/onboardings/ob-1/contract")
    assert.deepEqual(calls[2].body, { uploadId: "up-1" })
  })

  it("R2 recusando o PUT não confirma o contrato", async () => {
    const { calls, request, fetchImpl } = recorder(
      { body: { uploadId: "up-1", uploadUrl: "https://r2.example.com/signed", expiresAt: "x" } },
      { status: 403 }
    )
    const err = await uploadContract(request, "ob-1", pdf(), fetchImpl).catch((e: unknown) => e)
    assert.ok(err instanceof ApiError)
    assert.equal(err.code, "contract_upload_failed")
    assert.equal(calls.length, 2)
    assert.equal(onboardingErrorKey("contract_upload_failed"), "onboarding.error.contractUploadFailed")
  })

  it("histórico mostra versão 1 recusada e versão 2 pendente", async () => {
    const list = [version({ version: 2, hasContract: true, signatureStatus: "pending" }), version({ version: 1, outcome: "declined", outcomeAt: "2026-12-05T12:00:00Z", declineReason: "Valor diferente" })]
    const { calls, request } = recorder({ body: { finalAcceptances: list } })
    const history = await listFinalAcceptances(request, "ob-1")
    assert.equal(calls[0].url, "https://api.example.com/v1/identity/marca/onboardings/ob-1/final-acceptances")
    assert.deepEqual(history.map((item) => [item.version, versionOutcome(item)]), [[2, "pending"], [1, "declined"]])
    assert.equal(versionOutcome(version({ outcome: "superseded" })), "superseded")
    assert.equal(versionOutcome(version({ outcome: "expired" })), "expired")
    assert.equal(versionOutcome(version({ outcome: "accepted" })), "accepted")
  })

  it("histórico sem lista vem vazio", async () => {
    const { request } = recorder({ body: {} })
    assert.deepEqual(await listFinalAcceptances(request, "ob-1"), [])
  })

  it("motivo da recusa aparece para a Marca", async () => {
    const { request } = recorder({ body: { finalAcceptances: [version({ outcome: "declined", declineReason: "Valor diferente" })] } })
    const [declined] = await listFinalAcceptances(request, "ob-1")
    assert.equal(declined.declineReason, "Valor diferente")
  })

  it("prazo do Aceite final configurável", async () => {
    assert.equal(deadlineInvalid(6), true)
    assert.equal(deadlineInvalid(7), false)
    assert.equal(deadlineInvalid(30), false)
    assert.equal(deadlineInvalid(31), true)
    assert.equal(deadlineInvalid(10.5), true)
    assert.equal(deadlineInvalid(Number.NaN), true)
    const read = recorder({ body: { deadlineDays: 15 } })
    assert.equal((await getFinalAcceptanceSettings(read.request)).deadlineDays, 15)
    assert.equal(read.calls[0].url, "https://api.example.com/v1/identity/marca/final-acceptance-settings")
    const write = recorder({ body: { deadlineDays: 20 } })
    assert.equal((await updateFinalAcceptanceSettings(write.request, 20)).deadlineDays, 20)
    assert.equal(write.calls[0].method, "PUT")
    assert.deepEqual(write.calls[0].body, { deadlineDays: 20 })
  })
})
