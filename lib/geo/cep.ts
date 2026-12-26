// Address by CEP. Pure functions, so they run under `node --test` without Next.

export interface CepPlace {
  street: string
  district: string
  city: string
  state: string
}

export type CepResult = { found: true; place: CepPlace } | { found: false }

const TIMEOUT_MS = 4000

export function cepDigits(value: string) {
  return value.replace(/\D/g, "")
}

export function isCep(value: string) {
  return /^\d{8}$/.test(cepDigits(value))
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "")

async function getJson(url: string, fetchImpl: typeof fetch) {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!response.ok) throw new Error(`cep lookup answered ${response.status}`)
  return (await response.json()) as Record<string, unknown>
}

function toResult(place: CepPlace): CepResult {
  // A town with a single CEP has no street or district, but always these two.
  if (!place.city || !/^[A-Z]{2}$/.test(place.state)) throw new Error("cep lookup answered an unknown body")
  return { found: true, place }
}

async function fromViaCep(cep: string, fetchImpl: typeof fetch): Promise<CepResult> {
  const body = await getJson(`https://viacep.com.br/ws/${cep}/json/`, fetchImpl)
  if (body.erro) return { found: false }
  return toResult({ street: text(body.logradouro), district: text(body.bairro), city: text(body.localidade), state: text(body.uf) })
}

async function fromBrasilApi(cep: string, fetchImpl: typeof fetch): Promise<CepResult> {
  const body = await getJson(`https://brasilapi.com.br/api/cep/v1/${cep}`, fetchImpl)
  return toResult({ street: text(body.street), district: text(body.neighborhood), city: text(body.city), state: text(body.state) })
}

// ViaCEP answers; BrasilAPI only covers its outage. A CEP ViaCEP does not know
// is final: BrasilAPI answers some address even for a CEP that does not exist.
// Throws when neither answers.
export async function lookupCep(value: string, fetchImpl: typeof fetch = fetch): Promise<CepResult> {
  const cep = cepDigits(value)
  if (!isCep(cep)) return { found: false }
  try {
    return await fromViaCep(cep, fetchImpl)
  } catch {
    return fromBrasilApi(cep, fetchImpl)
  }
}

// Fills the form with what the CEP brought. A field the CEP does not bring
// keeps what was typed, unless the previous CEP had filled it.
export function applyCep<A extends CepPlace>(address: A, place: CepPlace, previous: CepPlace | null): A {
  const next = { ...address }
  for (const key of ["street", "district", "city", "state"] as const) {
    if (place[key]) next[key] = place[key]
    else if (previous && address[key] === previous[key]) next[key] = ""
  }
  return next
}
