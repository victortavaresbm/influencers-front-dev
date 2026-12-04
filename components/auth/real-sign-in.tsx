"use client"
import { SignInButton, SignUpButton } from "@clerk/nextjs"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/lib/i18n"

// Rendered only when Clerk is configured: the Clerk buttons need ClerkProvider.
// After sign-up the login page sends the new account to /onboarding.
export function RealSignIn() {
  const { t } = useI18n()
  return (
    <div className="mb-8 space-y-3">
      {/* Relative redirects keep auth on the current origin (localhost in dev)
          instead of the Clerk-configured app domain; MFA itself is unchanged. */}
      <SignInButton mode="modal" forceRedirectUrl="/login" signUpForceRedirectUrl="/login">
        <Button type="button" className="w-full">
          {t("login.realAccount")}
        </Button>
      </SignInButton>
      <SignUpButton mode="modal" forceRedirectUrl="/login" signInForceRedirectUrl="/login">
        <Button type="button" variant="outline" className="w-full">
          Criar conta
        </Button>
      </SignUpButton>
      <p className="text-xs text-zinc-500">{t("login.realAccountHelp")}</p>
      <p className="pt-2 text-center text-xs uppercase tracking-wide text-zinc-400">{t("login.or")}</p>
    </div>
  )
}
