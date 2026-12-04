// Resend is the TEST harness for the Creator invite-link e-mails. In production
// these e-mails belong to the `notifications` worker (Go), fired from domain
// events over Kafka; this helper only lets us check real delivery while that
// service does not exist yet. Server-only: never import it into a client file.
import { Resend } from "resend"
import { randomUUID } from "node:crypto"

// The two invite scopes of the spec's link engine (Fase 2).
export type InviteScope = "BRAND_INVITE" | "CAMPAIGN_INVITE"

export interface InviteEmail {
  to: string
  scope: InviteScope
  brandName: string
  // Where the Creator lands after login; the token rides along so the invite
  // context survives the Clerk sign-in (spec: redirect_url + invite_token).
  redirectPath: string
  // A fixed token, when the caller has one; a random one stands in for the test.
  inviteToken?: string
}

// The universal link: it points at the login, which already preserves `return`
// and forwards the Creator to the destination after authenticating.
export function buildInviteUrl(appUrl: string, redirectPath: string, token: string) {
  const base = appUrl.replace(/\/+$/, "")
  const path = redirectPath.startsWith("/") ? redirectPath : `/${redirectPath}`
  return `${base}/login?return=${encodeURIComponent(path)}&invite_token=${encodeURIComponent(token)}`
}

export async function sendInviteEmail(invite: InviteEmail) {
  const key = process.env.RESEND_API_KEY
  if (!key) throw new Error("RESEND_API_KEY não configurada")
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"
  const from = process.env.RESEND_FROM ?? "WeSell <onboarding@resend.dev>"
  const token = invite.inviteToken ?? randomUUID()
  const url = buildInviteUrl(appUrl, invite.redirectPath, token)
  const subject =
    invite.scope === "CAMPAIGN_INVITE"
      ? `${invite.brandName} convidou você para uma campanha`
      : `${invite.brandName} convidou você para a plataforma`
  const resend = new Resend(key)
  const { data, error } = await resend.emails.send({
    from,
    to: invite.to,
    subject,
    html: inviteHtml(invite.brandName, url),
  })
  if (error) throw new Error(error.message)
  return { id: data?.id ?? null, url, token }
}

function inviteHtml(brandName: string, url: string) {
  return `<!doctype html>
<html lang="pt-BR">
  <body style="margin:0;background:#f4f4f5;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#18181b">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 0">
      <tr><td align="center">
        <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;padding:32px">
          <tr><td>
            <h1 style="margin:0 0 12px;font-size:20px">Você foi convidada para a ${brandName}</h1>
            <p style="margin:0 0 24px;font-size:14px;line-height:1.5;color:#52525b">
              Toque no botão para entrar e completar seu cadastro. O convite leva você direto ao destino depois do login.
            </p>
            <a href="${url}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:8px">
              Aceitar convite
            </a>
            <p style="margin:24px 0 0;font-size:12px;color:#a1a1aa;word-break:break-all">${url}</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`
}
