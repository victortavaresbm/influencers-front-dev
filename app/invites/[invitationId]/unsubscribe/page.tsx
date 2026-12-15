"use client"
import { Suspense, use, useState } from "react"
import { Button } from "@/components/ui/button"
import { unsubscribeInvitation } from "@/lib/invitations/answer-invitation"
import { useI18n } from "@/lib/i18n"

// Public: the unsubscribe link of the invitation e-mail. A button, not the
// page load, sends the request, so a mail scanner opening the link does not
// unsubscribe anyone. The answer never says whether the e-mail exists.
export default function UnsubscribePage({ params }: { params: Promise<{ invitationId: string }> }) {
  return (
    <Suspense fallback={null}>
      <Unsubscribe params={params} />
    </Suspense>
  )
}

function Unsubscribe({ params }: { params: Promise<{ invitationId: string }> }) {
  const { invitationId } = use(params)
  const { t } = useI18n()
  const [state, setState] = useState<"idle" | "busy" | "done" | "unavailable">("idle")

  const confirm = async () => {
    setState("busy")
    setState(await unsubscribeInvitation(process.env.NEXT_PUBLIC_API_URL ?? "", invitationId))
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 p-6 text-center">
      <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-xl bg-white p-8 ring-1 ring-zinc-200">
        <h1 className="text-xl font-semibold tracking-tight text-zinc-900">{t("invitations.unsubscribe.title")}</h1>
        {state === "done" ? (
          <p role="status" className="text-sm text-zinc-600">{t("invitations.unsubscribe.done")}</p>
        ) : (
          <>
            <p className="text-sm text-zinc-500">{t("invitations.unsubscribe.help")}</p>
            {state === "unavailable" ? <p role="alert" className="text-xs text-red-600">{t("invitations.unsubscribe.unavailable")}</p> : null}
            <Button disabled={state === "busy"} onClick={() => void confirm()}>
              {t("invitations.unsubscribe.confirm")}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
