"use client"
import { Suspense, useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useAuthStore } from "@/lib/stores/auth"
import { CreatorSidebar } from "@/components/layout/creator-sidebar"
import { CreatorSaleTicker } from "@/components/creator/sale-ticker"
import { OptInBanner } from "@/components/creator/opt-in-banner"
import { TermsAcceptance } from "@/components/creator/terms-acceptance"
import { useSignedOut } from "@/components/auth/use-signed-out"
import { creatorShellRedirect, isRegisterPath } from "@/lib/auth/creator-routing"

// The pathname is known only in the browser; the shell renders nothing
// before the signed-in user anyway.
export default function CreatorLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <CreatorShell>{children}</CreatorShell>
    </Suspense>
  )
}

function CreatorShell({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const user = useAuthStore((s) => s.user)
  const registration = useAuthStore((s) => s.creatorRegistration)
  // The registration has no app chrome and takes any signed-in account, a
  // Member of a Brand included. The proxy already demands the session, so
  // these pages wait for ClerkBridge instead of sending it to the login.
  const registering = isRegisterPath(pathname)
  const active = registration?.status === "active"

  const signedOut = useSignedOut()

  useEffect(() => {
    if (registering) return
    const to = creatorShellRedirect({ hasUser: Boolean(user), role: user?.role, signedOut, registration })
    if (to) router.replace(to)
  }, [registering, user, registration, signedOut, router])

  if (registering) return user ? children : null
  if (!user || user.role !== "creator" || !active) return null

  return (
    <div className="flex min-h-screen bg-zinc-50">
      <CreatorSidebar />
      <CreatorSaleTicker />
      <main className="ml-14 flex min-h-screen min-w-0 flex-1 flex-col">
        <OptInBanner />
        {children}
      </main>
      <TermsAcceptance />
    </div>
  )
}
