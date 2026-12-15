"use client"
import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { InvitedEmailVerification } from "@/components/invitations/invited-email-verification"
import { Button } from "@/components/ui/button"
import { apiErrorMessage } from "@/lib/api/errors"
import { clerkEnabled } from "@/lib/api/clerk"
import type { MyInvitation } from "@/lib/api/creator-invitations"
import { useApi } from "@/lib/api/use-api"
import { loginRedirect } from "@/lib/auth/public-routes"
import { answerInvitation, inviteReturnPath, openInvitation, type AnswerResult, type InvitationAnswerKind } from "@/lib/invitations/answer-invitation"
import { useI18n } from "@/lib/i18n"

const DATE_LOCALE = { pt: "pt-BR", en: "en-US", es: "es-ES" } as const

type View =
  | { status: "loading" }
  | { status: "open"; invitation: MyInvitation }
  | { status: "verify"; invitation: MyInvitation; kind: InvitationAnswerKind }
  | { status: "declined" }
  | { status: "gone" }
  | { status: "failed"; error: unknown }

// The invited Creator's screen: the Brand and the deadline, and accept or
// decline. Anyone without a session was sent to the login by the proxy and
// comes back here (?return=); a Creator without a registration registers
// first and comes back too.
export function InvitationAnswer({ invitationId }: { invitationId: string }) {
  const { t, locale } = useI18n()
  const router = useRouter()
  const { signedIn, request } = useApi()
  const [view, setView] = useState<View>({ status: "loading" })
  const [busy, setBusy] = useState<InvitationAnswerKind | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const formatDate = useMemo(() => {
    const format = new Intl.DateTimeFormat(DATE_LOCALE[locale], { dateStyle: "long" })
    return (iso: string) => format.format(new Date(iso))
  }, [locale])

  useEffect(() => {
    if (!signedIn) return
    let cancelled = false
    void openInvitation(request, invitationId).then((opened) => {
      if (cancelled) return
      setView(opened.status === "open" ? { status: "open", invitation: opened.invitation } : opened)
    })
    return () => {
      cancelled = true
    }
  }, [signedIn, request, invitationId, attempt])

  const answer = useCallback(
    async (kind: InvitationAnswerKind, invitation: MyInvitation) => {
      setBusy(kind)
      setNotice(null)
      const result: AnswerResult = await answerInvitation(request, invitationId, kind, invitation.formId)
      setBusy(null)
      if (result.status === "accepted") router.replace(result.next)
      else if (result.status === "register") router.replace(result.href)
      else if (result.status === "declined") setView({ status: "declined" })
      else if (result.status === "gone") setView({ status: "gone" })
      else if (result.status === "verify_email") setView({ status: "verify", invitation, kind })
      else if (result.status === "unavailable") setNotice(t("invitations.answer.unavailable"))
      else setNotice(apiErrorMessage(t, result.error))
    },
    [request, invitationId, router, t],
  )

  let body: React.ReactNode
  if (!signedIn) {
    // A demo login has no token; with no session at all the proxy already sent
    // the visitor to the login.
    body = (
      <>
        <p className="text-sm text-zinc-500">{t("invitations.answer.signIn")}</p>
        <Link href={loginRedirect(inviteReturnPath(invitationId), "")}>
          <Button size="sm">{t("invitations.answer.signInButton")}</Button>
        </Link>
      </>
    )
  } else if (view.status === "loading") {
    body = <p className="text-sm text-zinc-500">{t("invitations.answer.loading")}</p>
  } else if (view.status === "gone") {
    body = <p className="text-sm text-zinc-500">{t("invitations.answer.gone")}</p>
  } else if (view.status === "declined") {
    body = <p className="text-sm text-zinc-600">{t("invitations.answer.declined")}</p>
  } else if (view.status === "failed") {
    body = (
      <>
        <p className="text-sm text-zinc-500">{apiErrorMessage(t, view.error)}</p>
        <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
          {t("marca.retry")}
        </Button>
      </>
    )
  } else if (view.status === "verify") {
    const { invitation, kind } = view
    body = clerkEnabled ? (
      <InvitedEmailVerification onVerified={() => void answer(kind, invitation).then(() => undefined)} />
    ) : (
      <p className="text-sm text-zinc-500">{t("login.unavailable")}</p>
    )
  } else {
    const { invitation } = view
    body = (
      <>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-900">{t("invitations.answer.title", { brand: invitation.brandName })}</h1>
        <p className="text-sm text-zinc-500">{t("invitations.answer.help")}</p>
        <p className="text-xs text-zinc-400">{t("invitations.answer.expires", { date: formatDate(invitation.expiresAt) })}</p>
        <div className="flex gap-2">
          <Button disabled={busy !== null} onClick={() => void answer("accept", invitation)}>
            {busy === "accept" ? t("invitations.answer.busy") : t("invitations.answer.accept")}
          </Button>
          <Button variant="outline" disabled={busy !== null} onClick={() => void answer("decline", invitation)}>
            {busy === "decline" ? t("invitations.answer.busy") : t("invitations.answer.decline")}
          </Button>
        </div>
      </>
    )
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-50 p-6 text-center">
      <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-xl bg-white p-8 ring-1 ring-zinc-200">
        {body}
        {notice ? <p role="alert" className="text-xs text-red-600">{notice}</p> : null}
      </div>
    </div>
  )
}
