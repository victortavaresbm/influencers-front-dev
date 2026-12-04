"use client"
import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuthStore } from "@/lib/stores/auth"
import { BrandSidebar } from "@/components/layout/brand-sidebar"
import { isRealUser } from "@/components/auth/clerk-bridge"
import { MarcaGate } from "@/components/marca/marca-gate"
import { useMarcaStore } from "@/lib/api/marca"
import { useOnboardingStore } from "@/lib/stores/onboarding"
import { useLockedBrandRoute } from "@/lib/brand-access"

export default function BrandLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const user = useAuthStore((s) => s.user)
  const marcaId = useMarcaStore((s) => s.marcaId)
  // An account that just onboarded as a brand has no real Marca yet; it previews
  // the panel with demo data instead of the no-Marca gate.
  const onboardedBrand = useOnboardingStore((s) => (user ? s.records[user.id]?.accountType === "brand" : false))
  // An avulsa brand reaching a locked feature by URL is sent to Creator Search.
  const lockedRoute = useLockedBrandRoute()
  const allowed = user?.role === "brand"

  useEffect(() => {
    // Keeps the path and query (e.g. a store's ?status=ok) for after the login.
    if (!user) router.replace("/login?return=" + encodeURIComponent(window.location.pathname + window.location.search))
    else if (user.role !== "brand") router.replace("/creator/dashboard")
    else if (lockedRoute) router.replace("/discovery")
  }, [user, lockedRoute, router])

  // A real account acts only inside one of its Marcas; demo logins and a just-
  // onboarded brand skip this.
  if (allowed && isRealUser(user) && !marcaId && !onboardedBrand) return <MarcaGate />

  // Always render `{children}` so Cache Components can validate instant navigation.
  // Returning null here drops page segments and triggers instant-unrendered-segment.
  return (
    <div
      className="flex min-h-screen bg-zinc-50"
      style={allowed ? undefined : { visibility: "hidden" }}
      aria-hidden={!allowed}
    >
      <BrandSidebar />
      <main className="ml-14 flex min-h-screen min-w-0 flex-1 flex-col">{children}</main>
    </div>
  )
}
