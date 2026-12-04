// Reads the signed-in user id; null when there is no session.
export type SessionReader = () => Promise<string | null>

export const UNAUTHORIZED_MESSAGE = "Entre com sua conta para usar este recurso."

// Wraps a route handler so it refuses, before doing anything else, a request
// without a session: no external call (AI provider, IBGE) leaves without one.
export function withSession<Args extends unknown[]>(
  readSession: SessionReader,
  handler: (...args: Args) => Promise<Response>
) {
  return async (...args: Args): Promise<Response> => {
    let userId: string | null
    try {
      userId = await readSession()
    } catch {
      userId = null
    }
    if (!userId) return Response.json({ error: UNAUTHORIZED_MESSAGE }, { status: 401 })
    return handler(...args)
  }
}
