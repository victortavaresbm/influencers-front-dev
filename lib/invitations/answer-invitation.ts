// The invited Creator opening, accepting and declining a Brand's invitation
// (architecture#23, flow 1), and the public unsubscribe link. The e-mail never
// reaches this code: the identity answers the Brand and the deadline only.
// Pure, so it runs under `node --test` without Next.
import { ApiError, type HttpMethod } from "../api/client"
import {
  acceptMyInvitation,
  declineMyInvitation,
  openMyInvitation,
  unsubscribePublicInvitation,
  type MyInvitation,
} from "../api/creator-invitations"
import { afterSignUpUrl } from "../auth/creator-routing"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export type InvitationAnswerKind = "accept" | "decline"

export type InvitationOpen =
  | { status: "open"; invitation: MyInvitation }
  // Cancelled, answered or expired; an unknown id says the same.
  | { status: "gone" }
  | { status: "failed"; error: unknown }

export type AnswerResult =
  // next: where the Creator goes on.
  | { status: "accepted"; next: string }
  | { status: "declined" }
  // The account has not verified the invited e-mail in Clerk.
  | { status: "verify_email" }
  // No Creator registration yet: register, then come back here.
  | { status: "register"; href: string }
  | { status: "gone" }
  // The identity could not read the verified e-mails from Clerk.
  | { status: "unavailable" }
  | { status: "failed"; error: unknown }

const FORM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const OPPORTUNITIES = "/creator/opportunities"

export function inviteReturnPath(id: string) {
  return `/invites/${encodeURIComponent(id)}`
}

// The Brand's form, started with origin=invitation. The identity does not
// return the form yet, so without it the Creator lands in Opportunities.
export function formPathAfterAccept(formId: string | undefined, openedFormId: string | undefined) {
  const id = [formId, openedFormId].find((value) => value && FORM_ID.test(value))
  return id ? `/lp/${id}?origin=invitation` : OPPORTUNITIES
}

function isGone(err: unknown) {
  return err instanceof ApiError && (err.code === "invitation_gone" || err.code === "invitation_not_found")
}

export async function openInvitation(request: Request, id: string): Promise<InvitationOpen> {
  try {
    return { status: "open", invitation: await openMyInvitation(request, id) }
  } catch (err) {
    return isGone(err) ? { status: "gone" } : { status: "failed", error: err }
  }
}

export async function answerInvitation(
  request: Request,
  id: string,
  kind: InvitationAnswerKind,
  openedFormId?: string,
): Promise<AnswerResult> {
  try {
    if (kind === "decline") {
      await declineMyInvitation(request, id)
      return { status: "declined" }
    }
    const answered = await acceptMyInvitation(request, id)
    return { status: "accepted", next: formPathAfterAccept(answered?.formId, openedFormId) }
  } catch (err) {
    if (isGone(err)) return { status: "gone" }
    if (err instanceof ApiError) {
      if (err.code === "invitation_email_unverified") return { status: "verify_email" }
      if (err.code === "creator_required") return { status: "register", href: afterSignUpUrl(null, "creator", inviteReturnPath(id)) }
      if (err.status === 503) return { status: "unavailable" }
    }
    return { status: "failed", error: err }
  }
}

// The unsubscribe always looks the same from outside: done, or not available
// right now. Nothing says whether the e-mail or the invitation exists.
export async function unsubscribeInvitation(baseUrl: string, id: string, fetchImpl?: typeof fetch): Promise<"done" | "unavailable"> {
  try {
    await unsubscribePublicInvitation(baseUrl, id, fetchImpl)
    return "done"
  } catch {
    return "unavailable"
  }
}
