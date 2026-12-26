import { withSession } from "@/lib/auth/require-session"
import { currentUserId } from "@/lib/auth/server-session"
import { isCep, lookupCep } from "@/lib/geo/cep"

// Refused without a session before any external call. The CEP is never logged:
// it is part of the Creator's address.
export const GET = withSession(currentUserId, async (_request: Request, { params }: { params: Promise<{ cep: string }> }) => {
  const { cep } = await params
  if (!isCep(cep)) return Response.json({ error: "Informe um CEP com 8 dígitos." }, { status: 400 })
  try {
    return Response.json(await lookupCep(cep))
  } catch {
    return Response.json({ error: "Não foi possível consultar o CEP." }, { status: 502 })
  }
})
