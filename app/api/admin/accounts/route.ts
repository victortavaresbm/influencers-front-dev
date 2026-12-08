import { auth, clerkClient } from "@clerk/nextjs/server"
import { isClerkAPIResponseError } from "@clerk/nextjs/errors"
import { GATEWAY_TOKEN_TEMPLATE } from "@/lib/api/clerk"
import { isEmail, probeAdmin } from "@/lib/api/admin"
import { UNAUTHORIZED_MESSAGE } from "@/lib/auth/require-session"

interface NewAccount {
  email: string
  password: string
  firstName: string
  lastName: string
}

function readAccount(body: unknown): NewAccount | null {
  const value = (body ?? {}) as Record<string, unknown>
  const text = (key: string) => (typeof value[key] === "string" ? (value[key] as string).trim() : "")
  const account = { email: text("email").toLowerCase(), password: text("password"), firstName: text("firstName"), lastName: text("lastName") }
  return isEmail(account.email) && account.password.length >= 8 ? account : null
}

// Creates a Clerk user (e-mail verified, with password) for development:
// owners, managers and Creators to sign in as. Only a Platform Admin may call
// it; the gateway decides who is one, with the caller's own token. The
// identity learns about the user through Clerk's webhook.
export async function POST(request: Request) {
  if (!process.env.CLERK_SECRET_KEY) return Response.json({ error: "CLERK_SECRET_KEY não configurada." }, { status: 503 })
  const { userId, getToken } = await auth()
  if (!userId) return Response.json({ error: UNAUTHORIZED_MESSAGE }, { status: 401 })

  const access = await probeAdmin({
    baseUrl: process.env.NEXT_PUBLIC_API_URL ?? "",
    token: await getToken({ template: GATEWAY_TOKEN_TEMPLATE }),
    marcaId: null,
  })
  if (access !== "admin") return Response.json({ error: "Só o Admin da plataforma cria contas.", code: access }, { status: 403 })

  const account = readAccount(await request.json().catch(() => null))
  if (!account) return Response.json({ error: "Informe um e-mail válido e uma senha com pelo menos 8 caracteres." }, { status: 400 })

  try {
    const client = await clerkClient()
    const user = await client.users.createUser({
      emailAddress: [account.email],
      password: account.password,
      firstName: account.firstName || undefined,
      lastName: account.lastName || undefined,
    })
    return Response.json({ id: user.id, email: account.email, name: user.fullName ?? "" }, { status: 201 })
  } catch (err) {
    if (isClerkAPIResponseError(err)) {
      const first = err.errors[0]
      return Response.json({ error: first?.longMessage || first?.message || "O Clerk recusou a conta.", code: first?.code }, { status: 422 })
    }
    console.error("[admin] could not create the Clerk user", err)
    return Response.json({ error: "Não foi possível criar a conta." }, { status: 500 })
  }
}
