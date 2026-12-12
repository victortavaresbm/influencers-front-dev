"use client"
import { Suspense } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { SignUp } from "@clerk/nextjs"
import { clerkEnabled } from "@/lib/api/clerk"
import { afterSignUpUrl, inviteFrom, returnFrom, signUpHref, signUpSide, type SignUpSide } from "@/lib/auth/creator-routing"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { cn } from "@/lib/utils"

// Clerk's sign-up (e-mail and password or Google; the instance requires the
// e-mail confirmation). The person picks Creator or Brand (?as=brand); the
// choice, the invite link and the page to return to ride on the redirect
// URL, so they survive the confirmation and reach the right registration.
const SIDES: { side: SignUpSide; label: MessageKey }[] = [
  { side: "creator", label: "signup.asCreator" },
  { side: "brand", label: "signup.asBrand" },
]

export default function SignUpPage() {
  const { t } = useI18n()

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-6 py-12">
      {clerkEnabled ? (
        // The query is known only in the browser.
        <Suspense fallback={null}>
          <SideSignUp />
        </Suspense>
      ) : (
        <p className="text-sm text-zinc-500">{t("login.unavailable")}</p>
      )}
    </div>
  )
}

function SideSignUp() {
  const { t } = useI18n()
  const search = useSearchParams().toString()
  const side = signUpSide(search)
  const returnTo = returnFrom(search)
  const redirectUrl = afterSignUpUrl(inviteFrom(search), side, returnTo)

  return (
    <>
      <nav className="mb-6 flex gap-1 rounded-lg border border-zinc-200 bg-white p-1">
        {SIDES.map((option) => (
          <Link
            key={option.side}
            href={signUpHref(option.side, returnTo)}
            replace
            aria-current={option.side === side ? "page" : undefined}
            className={cn(
              "rounded-md px-4 py-1.5 text-sm font-medium transition-colors",
              option.side === side ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-900"
            )}
          >
            {t(option.label)}
          </Link>
        ))}
      </nav>
      {/* Remounts on a new side so Clerk takes the new redirect. */}
      <SignUp key={side} routing="hash" signInUrl="/login" forceRedirectUrl={redirectUrl} signInForceRedirectUrl={redirectUrl} />
    </>
  )
}
