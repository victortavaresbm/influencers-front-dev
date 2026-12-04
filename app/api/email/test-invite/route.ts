import { sendInviteEmail, type InviteScope } from "@/lib/email/resend"

// Test harness: sends one real invite-link e-mail through Resend so we can check
// delivery end to end. POST { to, scope?, brandName?, redirectPath? }.
export async function POST(request: Request) {
  if (!process.env.RESEND_API_KEY) {
    return Response.json({ error: "RESEND_API_KEY não configurada." }, { status: 500 })
  }
  let body: { to?: string; scope?: string; brandName?: string; redirectPath?: string }
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: "Não foi possível ler o pedido." }, { status: 400 })
  }
  const to = body.to?.trim()
  if (!to) {
    return Response.json({ error: "Informe o e-mail de destino (to)." }, { status: 400 })
  }
  const scope: InviteScope = body.scope === "CAMPAIGN_INVITE" ? "CAMPAIGN_INVITE" : "BRAND_INVITE"
  try {
    const result = await sendInviteEmail({
      to,
      scope,
      brandName: body.brandName?.trim() || "WeSell",
      redirectPath: body.redirectPath?.trim() || "/creator/opportunities",
    })
    return Response.json({ ok: true, ...result })
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Falha ao enviar o e-mail." }, { status: 502 })
  }
}
