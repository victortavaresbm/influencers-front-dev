"use client"
import { useSyncExternalStore } from "react"
import { SignUp } from "@clerk/nextjs"
import { clerkEnabled } from "@/lib/api/clerk"
import { afterSignUpUrl, inviteFrom } from "@/lib/auth/creator-routing"
import { useI18n } from "@/lib/i18n"

// Clerk's sign-up (e-mail and password or Google; the instance requires the
// e-mail confirmation). The invite link rides on the redirect URL, so it
// survives the confirmation and reaches the registration.
const noSubscription = () => () => {}

export default function SignUpPage() {
  const { t } = useI18n()
  const redirectUrl = useSyncExternalStore(
    noSubscription,
    () => afterSignUpUrl(inviteFrom(window.location.search)),
    () => null
  )

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-6 py-12">
      {!clerkEnabled ? (
        <p className="text-sm text-zinc-500">{t("login.unavailable")}</p>
      ) : redirectUrl ? (
        <SignUp routing="hash" signInUrl="/login" forceRedirectUrl={redirectUrl} signInForceRedirectUrl={redirectUrl} />
      ) : null}
    </div>
  )
}
