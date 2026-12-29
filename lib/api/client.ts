// Gateway client: pure functions, so they run under `node --test` without Next.
// Every call carries the Clerk token of the "gateway" JWT template and, on
// Marca-scoped routes, the active Marca. The gateway answers errors as
// problem+json; callers branch on ApiError.code.

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  // The problem+json body, when there was one: detail and extension members
  // such as price/balance of insufficient_coins.
  readonly problem?: Record<string, unknown>
  // The request field at fault (problem+json `field`), when the gateway names one.
  readonly field?: string

  constructor(status: number, code: string, message?: string, problem?: Record<string, unknown>) {
    super(message ?? code)
    this.name = "ApiError"
    this.status = status
    this.code = code
    this.problem = problem
    if (typeof problem?.field === "string" && problem.field) this.field = problem.field
  }
}

export interface ApiContext {
  baseUrl: string
  token: string | null
  marcaId: string | null
}

export type HttpMethod = "GET" | "POST" | "PUT" | "DELETE"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The marca and creator classes act inside one Marca. me, public and admin do
// not: admin/* is global and the gateway ignores X-Marca-Id there.
const MARCA_SCOPED = /^\/v1\/[a-z-]+\/(marca|creator)(\/|$)/

// The me class needs only the token: it never sends X-Marca-Id.
export async function meContext(getToken: () => Promise<string | null>): Promise<ApiContext> {
  return { baseUrl: process.env.NEXT_PUBLIC_API_URL ?? "", token: await getToken(), marcaId: null }
}

export function isMarcaId(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID.test(value)
}

export function buildRequest(ctx: ApiContext, method: HttpMethod, path: string, body?: unknown) {
  if (!ctx.baseUrl) throw new ApiError(0, "api_not_configured")
  if (!ctx.token) throw new ApiError(0, "not_signed_in")
  const headers: Record<string, string> = {
    Accept: "application/json, application/problem+json",
    Authorization: `Bearer ${ctx.token}`,
  }
  if (MARCA_SCOPED.test(path)) {
    if (!isMarcaId(ctx.marcaId)) throw new ApiError(0, "brand_required")
    headers["X-Marca-Id"] = ctx.marcaId.toLowerCase()
  }
  const init: RequestInit = { method, headers }
  if (body instanceof Blob) {
    // A file goes as its own bytes, typed by the Blob.
    headers["Content-Type"] = body.type || "application/octet-stream"
    init.body = body
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json"
    init.body = JSON.stringify(body)
  }
  return { url: ctx.baseUrl.replace(/\/+$/, "") + path, init }
}

export async function parseError(res: Response): Promise<ApiError> {
  try {
    const problem = (await res.json()) as { code?: unknown; title?: unknown }
    if (typeof problem.code === "string" && problem.code) {
      return new ApiError(res.status, problem.code, typeof problem.title === "string" ? problem.title : undefined, problem as Record<string, unknown>)
    }
  } catch {
    // Not JSON: a proxy page or an empty body.
  }
  return new ApiError(res.status, `http_${res.status}`)
}

// The public class: GET with no token and no X-Marca-Id, for pages anyone
// opens without an account.
export async function publicFetch<T>(baseUrl: string, path: string, fetchImpl: typeof fetch = fetch): Promise<T> {
  if (!baseUrl) throw new ApiError(0, "api_not_configured")
  let res: Response
  try {
    res = await fetchImpl(baseUrl.replace(/\/+$/, "") + path, {
      method: "GET",
      headers: { Accept: "application/json, application/problem+json" },
    })
  } catch {
    throw new ApiError(0, "network_error")
  }
  if (!res.ok) throw await parseError(res)
  return (await res.json()) as T
}

// A Creator who has not accepted the terms in force gets 403 with this code on
// the Creator routes. The app registers a gate that asks for the acceptance
// and resolves true once it is recorded; the call is then sent once more.
export const TERMS_ACCEPTANCE_REQUIRED = "terms_acceptance_required"

export type TermsGate = () => Promise<boolean>

let termsGate: TermsGate | null = null

// Returns the unregister function, which leaves a newer gate in place.
export function setTermsGate(gate: TermsGate | null) {
  termsGate = gate
  return () => {
    if (termsGate === gate) termsGate = null
  }
}

// For routes that answer the pending terms another way (identity's
// terms_version_outdated): the same dialog, resolved true once accepted.
export function askTermsAcceptance() {
  return termsGate ? termsGate() : Promise.resolve(false)
}

// The gateway refuses a suspended Marca with 403 brand_suspended outside its
// billing area: the app registers a listener and explains it on screen.
type SuspensionListener = (marcaId: string) => void

let suspensionListener: SuspensionListener | null = null

export function setSuspensionListener(listener: SuspensionListener | null) {
  suspensionListener = listener
  return () => {
    if (suspensionListener === listener) suspensionListener = null
  }
}

// The problem of a refused call, telling the listener when the Marca it sent is
// suspended. The 409 of the same code is about another action, not the access.
async function refusal(res: Response, init: RequestInit) {
  const err = await parseError(res)
  const marcaId = (init.headers as Record<string, string>)["X-Marca-Id"]
  if (err.status === 403 && err.code === "brand_suspended" && marcaId) suspensionListener?.(marcaId)
  return err
}

// The call with its token, errors and terms gate; the caller reads the body.
async function authorizedFetch(ctx: ApiContext, method: HttpMethod, path: string, body: unknown, fetchImpl: typeof fetch) {
  const { url, init } = buildRequest(ctx, method, path, body)
  const send = async () => {
    try {
      return await fetchImpl(url, init)
    } catch {
      throw new ApiError(0, "network_error")
    }
  }
  let res = await send()
  if (!res.ok) {
    const err = await refusal(res, init)
    const gate = termsGate
    if (err.code !== TERMS_ACCEPTANCE_REQUIRED || !gate || !(await gate())) throw err
    res = await send()
    if (!res.ok) throw await refusal(res, init)
  }
  return res
}

export async function apiFetch<T>(
  ctx: ApiContext,
  method: HttpMethod,
  path: string,
  body?: unknown,
  fetchImpl: typeof fetch = fetch
): Promise<T> {
  const res = await authorizedFetch(ctx, method, path, body, fetchImpl)
  const text = await res.text()
  // An export answers the file itself: the caller gets its text.
  if (res.headers.get("Content-Type")?.startsWith("text/csv")) return text as T
  return (text ? JSON.parse(text) : undefined) as T
}

// A file that needs the token, so it can't be a plain link. fileName is null
// when the API names none or CORS keeps Content-Disposition from the page.
export async function apiDownload(ctx: ApiContext, path: string, fetchImpl: typeof fetch = fetch) {
  const res = await authorizedFetch(ctx, "GET", path, undefined, fetchImpl)
  const fileName = res.headers.get("Content-Disposition")?.match(/filename="?([^";]+)/i)?.[1] ?? null
  try {
    return { blob: await res.blob(), fileName }
  } catch {
    throw new ApiError(0, "network_error")
  }
}
