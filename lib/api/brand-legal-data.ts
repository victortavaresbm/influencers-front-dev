// A Creator's CPF and one address, seen by a Member of the Marca (finance api:
// getBrandCreatorLegalData). Only while the Creator is in onboarding or linked.
// The CPF is critical: it lives only in the component that fetched it, never in
// a store, localStorage, the URL or a log. Pure, so it runs under `node --test`.
import { ApiError, type HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export interface BrandAddress {
  postalCode: string
  street: string
  number: string
  complement?: string | null
  district: string
  city: string
  state: string
  country: string
}

export interface BrandCreatorLegalData {
  // 11 digits.
  cpf: string
  shipsProduct: boolean
  legalAddress?: BrandAddress
  deliveryAddress?: BrandAddress
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Demo creators of the CRM roster have ids that are not UUIDs: no block for them.
export function isCreatorUuid(id: string) {
  return UUID.test(id)
}

// null on 404 creator_not_visible (in analysis, or not the Marca's) and on 400
// (an id finance cannot read): the screen shows no block at all. Any other
// failure surfaces.
export async function getBrandCreatorLegalData(request: Request, creatorId: string): Promise<BrandCreatorLegalData | null> {
  try {
    return await request<BrandCreatorLegalData>("GET", `/v1/finance/marca/creators/${encodeURIComponent(creatorId)}/legal-data`)
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) return null
    throw err
  }
}

// One address only: delivery when the Creator ships a product, legal otherwise.
export function legalAddressOf(data: BrandCreatorLegalData): { kind: "delivery" | "legal"; address: BrandAddress | null } {
  return data.shipsProduct
    ? { kind: "delivery", address: data.deliveryAddress ?? null }
    : { kind: "legal", address: data.legalAddress ?? null }
}

export function formatCpf(cpf: string) {
  const digits = cpf.replace(/\D/g, "")
  return digits.length === 11 ? digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : digits
}

export function formatPostalCode(code: string) {
  return /^\d{8}$/.test(code) ? `${code.slice(0, 5)}-${code.slice(5)}` : code
}
