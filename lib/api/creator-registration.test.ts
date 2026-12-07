import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type ApiContext } from "./client"
import {
  CREATOR_LEGAL_DATA,
  REGISTRATION_PERSONAL,
  emptyPersonalForm,
  loadPersonalStep,
  personalMissing,
  personalStepError,
  savePersonalStep,
  type CreatorRegistration,
  type PersonalForm,
} from "./creator-registration"

const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: null }

const filled: PersonalForm = {
  fullName: "Ana Teste Silva",
  phone: "(51) 99999-0000",
  cpf: "529.982.247-25",
  address: {
    postalCode: "90010-000",
    street: "Rua Exemplo",
    number: "100",
    complement: "",
    district: "Centro",
    city: "Porto Alegre",
    state: "RS",
  },
  cnpjChoice: "none",
  cnpj: "",
}

const registration: CreatorRegistration = {
  creatorId: "c-1",
  status: "incomplete",
  pendingSteps: ["legalData", "socialAccount"],
  marketing: false,
  fullName: "Ana Teste Silva",
  phone: "+5551999990000",
  optIn: { status: "valid" },
}

function recordingFetch(responses: Record<string, { status: number; body?: unknown }>) {
  const calls: { method: string; path: string; body: unknown }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    calls.push({ method: init.method ?? "GET", path, body: init.body ? JSON.parse(String(init.body)) : undefined })
    const res = responses[`${init.method} ${path}`] ?? { status: 200, body: {} }
    return res.status === 204
      ? new Response(null, { status: 204 })
      : new Response(JSON.stringify(res.body ?? {}), { status: res.status, headers: { "Content-Type": "application/json" } })
  }) as unknown as typeof fetch
  return { calls, impl }
}

describe("personal data step", () => {
  it("blocks continuing while any required field or the CNPJ choice is missing", () => {
    assert.deepEqual(personalMissing(filled), [])
    assert.deepEqual(personalMissing(emptyPersonalForm()), ["fullName", "phone", "cpf", "address", "cnpjChoice"])
    assert.deepEqual(personalMissing({ ...filled, address: { ...filled.address, city: " " } }), ["address"])
    assert.deepEqual(personalMissing({ ...filled, cnpjChoice: "has", cnpj: "" }), ["cnpj"])
    // The complement is optional.
    assert.deepEqual(personalMissing({ ...filled, address: { ...filled.address, complement: "" } }), [])
  })

  it("shows the field error for CPF with wrong check digits", () => {
    assert.deepEqual(personalMissing({ ...filled, cpf: "529.982.247-26" }), ["cpf"])
  })

  it("shows the field error for CNPJ with wrong check digits", () => {
    assert.deepEqual(personalMissing({ ...filled, cnpjChoice: "has", cnpj: "11.222.333/0001-82" }), ["cnpj"])
    assert.deepEqual(personalMissing({ ...filled, cnpjChoice: "has", cnpj: "11.222.333/0001-81" }), [])
  })

  it("maps cpf_already_registered to the recover access guidance without any email", () => {
    const err = new ApiError(409, "cpf_already_registered", "other@example.com", { email: "other@example.com" })
    const mapped = personalStepError(err)
    assert.deepEqual(mapped, { field: "cpf", key: "creatorRegister.personal.cpfTaken" })
    assert.doesNotMatch(JSON.stringify(mapped), /@/)
    assert.deepEqual(personalStepError(new ApiError(400, "invalid_phone")), { field: "phone", key: "creatorRegister.personal.phoneInvalid" })
    assert.equal(personalStepError(new ApiError(500, "boom")), null)
  })

  it("sends name and phone to identity and CPF, address and CNPJ to finance", async () => {
    const { calls, impl } = recordingFetch({
      [`PUT ${CREATOR_LEGAL_DATA}`]: { status: 204 },
      [`PUT ${REGISTRATION_PERSONAL}`]: { status: 200, body: registration },
    })
    const got = await savePersonalStep(ctx, { ...filled, cnpjChoice: "has", cnpj: "11.222.333/0001-81" }, impl)

    assert.deepEqual(got, registration)
    const identity = calls.find((c) => c.path === REGISTRATION_PERSONAL)
    const finance = calls.find((c) => c.path === CREATOR_LEGAL_DATA)
    assert.deepEqual(identity?.body, { fullName: "Ana Teste Silva", phone: "(51) 99999-0000", whatsapp: true })
    assert.deepEqual(finance?.body, {
      cpf: "52998224725",
      address: {
        postalCode: "90010000",
        street: "Rua Exemplo",
        number: "100",
        district: "Centro",
        city: "Porto Alegre",
        state: "RS",
        country: "BR",
      },
      cnpj: "11222333000181",
    })
    assert.equal(finance?.method, "PUT")
  })

  it("prefills the step from both services when resuming", async () => {
    const { impl } = recordingFetch({
      [`GET ${CREATOR_LEGAL_DATA}`]: {
        status: 200,
        body: {
          cpf: "52998224725",
          address: { postalCode: "90010000", street: "Rua Exemplo", number: "100", complement: null, district: "Centro", city: "Porto Alegre", state: "RS", country: "BR" },
          cnpj: null,
          noCnpj: true,
        },
      },
    })
    const form = await loadPersonalStep(ctx, registration, impl)
    assert.deepEqual(form, { ...filled, phone: "+5551999990000", cpf: "52998224725", address: { ...filled.address, postalCode: "90010000" } })
  })

  it("starts empty on the finance side before the first save", async () => {
    const { impl } = recordingFetch({
      [`GET ${CREATOR_LEGAL_DATA}`]: { status: 404, body: { code: "creator_legal_data_not_found" } },
    })
    const form = await loadPersonalStep(ctx, registration, impl)
    assert.deepEqual(form, { ...emptyPersonalForm(), fullName: "Ana Teste Silva", phone: "+5551999990000" })
  })
})
