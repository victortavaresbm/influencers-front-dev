"use client"
import { usePathname } from "next/navigation"
import { isRealUser } from "@/components/auth/clerk-bridge"
import { useAuthStore } from "@/lib/stores/auth"
import { useMarcaStore } from "@/lib/api/marca"
import { useOnboardingStore } from "@/lib/stores/onboarding"

// Creator Search is the only feature a standalone ("avulsa") brand gets before
// its full plan is provisioned; everything else is locked behind a demo request.
export const CREATOR_SEARCH_HREF = "/discovery"

// The brand panel's feature routes (the sidebar). Account/profile/settings are
// intentionally not here: an avulsa brand still manages its own account.
export const BRAND_FEATURE_HREFS = [
  "/dashboard",
  "/reports",
  "/discovery",
  "/campaigns",
  "/coupons",
  "/seeding",
  "/calendar",
  "/crm",
  "/community",
  "/forms",
  "/monitoring",
  "/benchmark",
  "/journeys",
  "/sales",
  "/financial",
]

// A standalone brand: it signed up on its own and onboarded as a brand, with no
// real Marca yet, so no Modules are enabled — only Creator Search is open. Once
// a real Marca is provisioned, X-Platform-Modules drives access instead.
export function useIsAvulsaBrand() {
  const user = useAuthStore((s) => s.user)
  const marcaId = useMarcaStore((s) => s.marcaId)
  const onboardedBrand = useOnboardingStore((s) => (user ? s.records[user.id]?.accountType === "brand" : false))
  return Boolean(user && user.role === "brand" && isRealUser(user) && !marcaId && onboardedBrand)
}

export function isBrandFeatureLocked(href: string, avulsa: boolean) {
  return avulsa && href !== CREATOR_SEARCH_HREF
}

// True when the current path is a locked brand feature — used by the layout to
// bounce a deep link back to Creator Search.
export function useLockedBrandRoute() {
  const avulsa = useIsAvulsaBrand()
  const pathname = usePathname()
  if (!avulsa) return false
  return BRAND_FEATURE_HREFS.some(
    (href) => href !== CREATOR_SEARCH_HREF && (pathname === href || pathname.startsWith(href + "/"))
  )
}
