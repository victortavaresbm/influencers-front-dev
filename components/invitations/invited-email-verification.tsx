"use client"
import { useState } from "react"
import { useUser } from "@clerk/nextjs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { isEmail } from "@/lib/invitations/creator-invitations"
import { useI18n } from "@/lib/i18n"

// The account has another e-mail than the invited one: the Creator adds the
// invited address to the Clerk account and confirms the code Clerk sends to
// it, all through the Clerk SDK (nothing goes through the Platform's backend).
// The identity then reads the verified e-mails from Clerk when the accept is
// tried again. Rendered only when Clerk is configured: useUser needs ClerkProvider.
export function InvitedEmailVerification({ onVerified }: { onVerified: () => void }) {
  const { t } = useI18n()
  const { user } = useUser()
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [pending, setPending] = useState<{ attemptVerification: (p: { code: string }) => Promise<unknown> } | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setFailed(false)
    try {
      await action()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const send = () =>
    run(async () => {
      if (!user) throw new Error("no user")
      const address = email.trim().toLowerCase()
      const known = user.emailAddresses.find((item) => item.emailAddress.toLowerCase() === address)
      const resource = known ?? (await user.createEmailAddress({ email: address }))
      await resource.prepareVerification({ strategy: "email_code" })
      setPending(resource)
    })

  const confirm = () =>
    run(async () => {
      await pending?.attemptVerification({ code: code.trim() })
      await user?.reload().catch(() => undefined)
      onVerified()
    })

  return (
    <div className="space-y-3 text-left">
      <h2 className="text-base font-semibold text-zinc-900">{t("invitations.answer.verify.title")}</h2>
      <p className="text-sm text-zinc-500">{t("invitations.answer.verify.help")}</p>
      <div className="space-y-2">
        <Label htmlFor="invited-email">{t("invitations.answer.verify.email")}</Label>
        <Input
          id="invited-email"
          type="email"
          autoComplete="off"
          value={email}
          disabled={pending !== null}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      {pending ? (
        <div className="space-y-2">
          <Label htmlFor="invited-email-code">{t("invitations.answer.verify.code")}</Label>
          <Input id="invited-email-code" value={code} inputMode="numeric" autoComplete="one-time-code" onChange={(event) => setCode(event.target.value)} />
        </div>
      ) : null}
      {failed ? <p className="text-xs text-red-600">{t("invitations.answer.verify.failed")}</p> : null}
      <div className="flex gap-2">
        {pending ? (
          <Button size="sm" disabled={busy || !code.trim()} onClick={confirm}>
            {t("invitations.answer.verify.confirm")}
          </Button>
        ) : (
          <Button size="sm" disabled={busy || !isEmail(email) || !user} onClick={send}>
            {t("invitations.answer.verify.send")}
          </Button>
        )}
      </div>
    </div>
  )
}
