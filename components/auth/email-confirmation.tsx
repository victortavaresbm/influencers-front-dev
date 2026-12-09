"use client"
import { useState } from "react"
import { useUser } from "@clerk/nextjs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { emailVerificationPrompt } from "@/lib/api/lead-brand"
import { useI18n } from "@/lib/i18n"

// Shown after the identity refuses the sign-up with email_not_verified: sends
// a code to the Clerk e-mail, confirms it and asks the form to send again.
// Rendered only when Clerk is configured: useUser needs ClerkProvider.
export function EmailConfirmation({ error, onConfirmed }: { error: unknown; onConfirmed: () => void }) {
  const { t } = useI18n()
  const { user } = useUser()
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const email = user?.primaryEmailAddress
  const prompt = emailVerificationPrompt(error, email?.verification.status)
  if (!prompt || !email) return null

  // Clerk already has the e-mail confirmed: the identity hears of it by webhook.
  if (prompt === "wait") {
    return (
      <div className="space-y-2">
        <p className="text-xs text-zinc-500">{t("brandRegister.emailConfirm.wait")}</p>
        <Button type="button" variant="outline" size="sm" onClick={onConfirmed}>
          {t("brandRegister.emailConfirm.retry")}
        </Button>
      </div>
    )
  }

  const run = async (action: () => Promise<unknown>) => {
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
      await email.prepareVerification({ strategy: "email_code" })
      setSent(true)
    })

  const confirm = () =>
    run(async () => {
      await email.attemptVerification({ code: code.trim() })
      // Best effort: the status only picks "wait" if the retry is refused again.
      await user?.reload().catch(() => undefined)
      onConfirmed()
    })

  const vars = { email: email.emailAddress }
  return (
    <div className="space-y-2">
      <p className="text-xs text-zinc-500">
        {t(sent ? "brandRegister.emailConfirm.sent" : "brandRegister.emailConfirm.ask", vars)}
      </p>
      {sent && (
        <div className="space-y-2">
          <Label htmlFor="email-code">{t("brandRegister.emailConfirm.code")}</Label>
          <Input
            id="email-code"
            value={code}
            inputMode="numeric"
            autoComplete="one-time-code"
            onChange={(e) => setCode(e.target.value)}
          />
        </div>
      )}
      {failed && <p className="text-xs text-red-600">{t("brandRegister.emailConfirm.failed")}</p>}
      <div className="flex gap-2">
        {sent && (
          <Button type="button" size="sm" disabled={busy || !code.trim()} onClick={confirm}>
            {t("brandRegister.emailConfirm.confirm")}
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={send}>
          {t(sent ? "brandRegister.emailConfirm.resend" : "brandRegister.emailConfirm.send")}
        </Button>
      </div>
    </div>
  )
}
