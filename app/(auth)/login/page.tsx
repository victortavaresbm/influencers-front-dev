"use client"
import { Suspense, useEffect } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useI18n } from "@/lib/i18n"
import { useAuthStore } from "@/lib/stores/auth"
import { RealSignIn } from "@/components/auth/real-sign-in"
import { isRealUser } from "@/components/auth/clerk-bridge"
import { clerkEnabled } from "@/lib/api/clerk"
import { REGISTER_HOME, returnFrom, signUpHref } from "@/lib/auth/creator-routing"
import { ADMIN_HOME } from "@/lib/auth/admin-routing"

export default function LoginPage() {
  const router = useRouter()
  const { t } = useI18n()

  // The Clerk modal signs in outside this page; ClerkBridge then sets the user
  // and picks its app. A Creator resumes the registration where it stopped.
  // A Platform Admin opens the admin panel.
  const realUser = useAuthStore((s) => (isRealUser(s.user) ? s.user : null))
  const isAdmin = useAuthStore((s) => s.adminAccess === "admin")
  useEffect(() => {
    if (!realUser) return
    const home = isAdmin ? ADMIN_HOME : realUser.role === "creator" ? REGISTER_HOME : "/dashboard"
    router.push(returnFrom(window.location.search) ?? home)
  }, [realUser, isAdmin, router])

  return (
    <div className="min-h-screen flex">
      {/* Left panel */}
      <div className="hidden lg:flex flex-col justify-between w-1/2 bg-black text-white p-12">
        <div>
          <span className="text-xl font-semibold tracking-tight">WeSell</span>
          <span className="text-zinc-400 text-xl"> Influencer</span>
        </div>
        <div>
          <blockquote className="text-2xl font-light leading-relaxed text-zinc-100 max-w-sm">
            &ldquo;{t("login.quote")}&rdquo;
          </blockquote>
          <p className="mt-4 text-zinc-400 text-sm">{t("login.tagline")}</p>
        </div>
        <div className="text-zinc-500 text-xs">© 2026 WeSell Software</div>
      </div>

      {/* Right panel */}
      <div className="flex flex-col flex-1 items-center justify-center px-8 py-12 bg-white">
        <div className="w-full max-w-sm">
          <div className="mb-8">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">{t("login.title")}</h1>
            <p className="mt-1 text-sm text-zinc-500">{t("login.subtitle")}</p>
          </div>

          {clerkEnabled ? (
            <>
              <RealSignIn />
              <p className="text-sm text-zinc-500">
                {t("login.noAccount")}{" "}
                <Suspense fallback={<span className="font-medium text-zinc-900">{t("login.signUp")}</span>}>
                  <SignUpLink />
                </Suspense>
              </p>
            </>
          ) : (
            <p className="text-sm text-zinc-500">{t("login.unavailable")}</p>
          )}
        </div>
      </div>
    </div>
  )
}

// A new account goes back where the login was asked from, a public form say.
function SignUpLink() {
  const { t } = useI18n()
  const returnTo = returnFrom(useSearchParams().toString())
  return (
    <Link href={signUpHref("creator", returnTo)} className="font-medium text-zinc-900 underline">
      {t("login.signUp")}
    </Link>
  )
}
