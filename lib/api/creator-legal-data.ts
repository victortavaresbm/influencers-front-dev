// The Creator's own legal data in finance (api: getCreatorLegalData and
// saveCreatorLegalData on /v1/finance/me/creator/legal-data), seen from the
// payment block of the entry page. Pure, so it runs under `node --test`.
// CPF, address and the Pix key live only in the form's state and the request:
// never localStorage, the URL, a log or Clerk. The server answers the Pix key
// masked, so the form never holds a stored key.
import type { MessageKey } from "../i18n"
import { cnpjCharacters, isValidCnpj } from "../validation/cnpj"
import { isValidCpf } from "../validation/cpf"
import { ApiError, type HttpMethod } from "./client"
import { CREATOR_LEGAL_DATA, emptyPersonalForm, type AddressForm } from "./creator-registration"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export type PersonType = "PF" | "PJ"
export type PixKeyType = "CPF" | "CNPJ" | "EMAIL" | "PHONE" | "EVP"
export const PIX_KEY_TYPES: PixKeyType[] = ["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"]

interface StoredAddress {
  postalCode: string
  street: string
  number: string
  complement?: string | null
  district: string
  city: string
  state: string
  country: string
}

export interface StoredLegalData {
  cpf: string
  address: StoredAddress | null
  cnpj: string | null
  noCnpj: boolean
  civilName: string | null
  personType: PersonType | null
  corporateName: string | null
  deliveryAddress: StoredAddress | null
  pix: { type: PixKeyType; maskedKey: string } | null
}

// null before anything was stored (404 creator_legal_data_not_found).
export async function loadLegalData(request: Request): Promise<StoredLegalData | null> {
  try {
    return await request<StoredLegalData>("GET", CREATOR_LEGAL_DATA)
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

// The saved state, to show and never to judge: whether the data is complete
// is finance's rule (legal address, and for PJ the CNPJ and corporate name),
// so the screen claims nothing and the server's 409 onboarding_incomplete
// lists what is missing.
export interface SavedState {
  civilName: string | null
  personType: PersonType | null
  corporateName: string | null
  hasAddress: boolean
  hasCnpj: boolean
  pix: string | null
  hasDeliveryAddress: boolean
}

export function savedState(data: StoredLegalData | null): SavedState {
  return {
    civilName: data?.civilName ?? null,
    personType: data?.personType ?? null,
    corporateName: data?.corporateName ?? null,
    hasAddress: !!data?.address,
    hasCnpj: !!data?.cnpj,
    pix: maskedPixLabel(data?.pix ?? null),
    hasDeliveryAddress: !!data?.deliveryAddress,
  }
}

export function maskedPixLabel(pix: StoredLegalData["pix"]) {
  return pix ? `${pix.type} ${pix.maskedKey}` : null
}

export interface PaymentForm {
  civilName: string
  // "" until the Creator picks one.
  personType: "" | PersonType
  corporateName: string
  cnpj: string
  pixType: "" | PixKeyType
  // Only what the Creator types now; empty keeps the stored key.
  pixKey: string
  receivesProducts: boolean
  deliveryAddress: AddressForm
}

export type PaymentField = "civilName" | "personType" | "corporateName" | "cnpj" | "pix" | "deliveryAddress" | "address" | "cnpjChoice"

export function emptyPaymentForm(): PaymentForm {
  return {
    civilName: "",
    personType: "",
    corporateName: "",
    cnpj: "",
    pixType: "",
    pixKey: "",
    receivesProducts: false,
    deliveryAddress: emptyPersonalForm().address,
  }
}

export function paymentFormFrom(data: StoredLegalData | null): PaymentForm {
  const form = emptyPaymentForm()
  if (!data) return form
  const delivery = data.deliveryAddress
  return {
    ...form,
    civilName: data.civilName ?? "",
    personType: data.personType ?? "",
    corporateName: data.corporateName ?? "",
    cnpj: data.cnpj ?? "",
    pixType: data.pix?.type ?? "",
    receivesProducts: !!delivery,
    deliveryAddress: delivery
      ? {
          postalCode: delivery.postalCode,
          street: delivery.street,
          number: delivery.number,
          complement: delivery.complement ?? "",
          district: delivery.district,
          city: delivery.city,
          state: delivery.state,
        }
      : form.deliveryAddress,
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function phoneDigits(value: string) {
  const digits = value.replace(/\D/g, "")
  return digits.length > 11 && digits.startsWith("55") ? digits.slice(2) : digits
}

export function pixKeyValid(type: PixKeyType, key: string) {
  const value = key.trim()
  switch (type) {
    case "CPF":
      return isValidCpf(value)
    case "CNPJ":
      return isValidCnpj(value)
    case "EMAIL":
      return EMAIL.test(value)
    case "PHONE":
      return /^\d{10,11}$/.test(phoneDigits(value))
    case "EVP":
      return UUID.test(value)
  }
}

function pixBody(form: PaymentForm) {
  const key = form.pixKey.trim()
  if (!key || !form.pixType) return undefined
  return { type: form.pixType, key: form.pixType === "PHONE" ? `+55${phoneDigits(key)}` : key }
}

const ADDRESS_KEYS: (keyof AddressForm)[] = ["postalCode", "street", "number", "district", "city", "state"]

// Fields that keep the Creator from saving, in screen order. The server stays
// the judge (422/400 below); this only spares the round trip. CPF, address and
// the CNPJ choice come from finance (the registration step wrote them).
export function paymentMissing(form: PaymentForm, stored: StoredLegalData | null) {
  const missing: PaymentField[] = []
  if (!stored?.address) missing.push("address")
  if (form.personType !== "PJ" && !stored?.cnpj && !stored?.noCnpj) missing.push("cnpjChoice")
  if (!form.civilName.trim()) missing.push("civilName")
  if (!form.personType) missing.push("personType")
  if (form.personType === "PJ") {
    if (!form.corporateName.trim()) missing.push("corporateName")
    const typed = form.cnpj.trim()
    if (typed ? !isValidCnpj(typed) : !stored?.cnpj) missing.push("cnpj")
  }
  const key = form.pixKey.trim()
  if (key ? !form.pixType || !pixKeyValid(form.pixType, key) : !stored?.pix) missing.push("pix")
  if (form.receivesProducts && ADDRESS_KEYS.some((name) => !form.deliveryAddress[name].trim())) missing.push("deliveryAddress")
  return missing
}

function addressBody(address: Pick<AddressForm, "postalCode" | "state"> & { street: string; number: string; district: string; city: string; complement?: string | null; country?: string }) {
  const complement = address.complement?.trim()
  return {
    postalCode: address.postalCode.replace(/\D/g, ""),
    street: address.street.trim(),
    number: address.number.trim(),
    ...(complement ? { complement } : {}),
    district: address.district.trim(),
    city: address.city.trim(),
    state: address.state.trim().toUpperCase(),
    country: address.country ?? "BR",
  }
}

// The payment block replaces civilName, personType and corporateName, and it
// needs CPF, address and CNPJ choice in the same body: everything is resent.
export function toPaymentRequest(form: PaymentForm, stored: StoredLegalData) {
  const pj = form.personType === "PJ"
  const cnpj = pj ? cnpjCharacters(form.cnpj.trim() || stored.cnpj || "") : stored.cnpj
  const pix = pixBody(form)
  return {
    cpf: stored.cpf,
    address: addressBody(stored.address as StoredAddress),
    ...(cnpj ? { cnpj } : { noCnpj: true }),
    civilName: form.civilName.trim(),
    personType: form.personType || null,
    corporateName: pj ? form.corporateName.trim() : null,
    deliveryAddress: form.receivesProducts ? addressBody(form.deliveryAddress) : null,
    // Missing keeps the stored key.
    ...(pix ? { pix } : {}),
  } as {
    cpf: string
    address: ReturnType<typeof addressBody>
    cnpj?: string
    noCnpj?: boolean
    civilName: string
    personType: PersonType | null
    corporateName: string | null
    deliveryAddress: ReturnType<typeof addressBody> | null
    pix?: { type: PixKeyType; key: string }
  }
}

export function savePayment(request: Request, form: PaymentForm, stored: StoredLegalData) {
  return request<void>("PUT", CREATOR_LEGAL_DATA, toPaymentRequest(form, stored))
}

const PAYMENT_ERRORS: Record<string, { field: PaymentField; key: MessageKey }> = {
  cnpj_required: { field: "cnpj", key: "entry.payment.error.cnpj" },
  invalid_cnpj: { field: "cnpj", key: "entry.payment.error.cnpj" },
  corporate_name_required: { field: "corporateName", key: "entry.payment.error.corporateName" },
  invalid_pix_key: { field: "pix", key: "entry.payment.error.pix" },
  payment_data_invalid: { field: "civilName", key: "entry.payment.error.name" },
  cnpj_choice_required: { field: "cnpjChoice", key: "entry.payment.error.cnpjChoice" },
}

// The field and message for a save error; null for errors not about a field.
export function paymentStepError(err: unknown) {
  if (!(err instanceof ApiError)) return null
  if (err.code === "address_incomplete") {
    return err.field === "deliveryAddress"
      ? { field: "deliveryAddress" as const, key: "entry.payment.error.deliveryAddress" as MessageKey }
      : { field: "address" as const, key: "entry.payment.error.address" as MessageKey }
  }
  return PAYMENT_ERRORS[err.code] ?? null
}
