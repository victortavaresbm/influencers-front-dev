"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Lock, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { listCharges, type ChargeSummary } from "@/lib/api/billing"
import { useActiveBrand } from "@/lib/api/marca"
import { useApi } from "@/lib/api/use-api"
import { BILLING_HREF, routeLocked, suspendedRedirect, suspensionReason, type BrandAccess } from "@/lib/brand-access"
import { useI18n } from "@/lib/i18n"

// Why the Marca is suspended and what the Member can do about it. Empty until
// the charges are read, so it never asks for a payment there is no need of.
function useSuspensionAdvice() {
  const { t } = useI18n()
  const { request } = useApi()
  const owner = useActiveBrand()?.role === "owner"
  const [charges, setCharges] = useState<ChargeSummary[] | null>(null)

  useEffect(() => {
    let current = true
    listCharges(request).then(
      (list) => current && setCharges(list),
      (err) => console.error("[suspension] could not load the charges", err)
    )
    return () => {
      current = false
    }
  }, [request])

  const reason = suspensionReason(charges)
  if (reason === "unknown") return null
  if (reason === "noOverdue") return t("brand.suspended.noOverdue")
  return t(owner ? "brand.suspended.overdueOwner" : "brand.suspended.overdueManager")
}

// Keyed by the Marca at the call site: nothing of one stays on the next.
function SuspendedNotice({ locked }: { locked: boolean }) {
  const { t } = useI18n()
  const advice = useSuspensionAdvice()

  if (!locked) {
    return (
      <div role="alert" className="flex gap-3 border-b border-red-200 bg-red-50 px-6 py-3 text-sm text-red-800">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
        <div>
          <p className="font-semibold">{t("brand.suspended.title")}</p>
          <p>{t("brand.suspended.description")}</p>
          {advice && <p>{advice}</p>}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <Card className="flex max-w-md flex-col items-center gap-3 p-8 text-center">
        <div className="flex size-10 items-center justify-center rounded-full bg-zinc-100">
          <Lock className="size-5 text-zinc-700" />
        </div>
        <h1 className="text-lg font-semibold text-zinc-900">{t("brand.suspended.lockTitle")}</h1>
        <p className="text-sm text-zinc-600">{t("brand.suspended.description")}</p>
        {advice && <p className="text-sm text-zinc-600">{advice}</p>}
        <Button nativeButton={false} render={<Link href={BILLING_HREF} />}>{t("brand.suspended.toBilling")}</Button>
      </Card>
    </div>
  )
}

// The panel of a suspended Marca: the billing area under the notice, and the
// notice alone anywhere else, so no screen calls what the gateway refuses.
export function SuspendedGate({ access, children }: { access: BrandAccess; children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const marcaId = useActiveBrand()?.id
  const redirect = suspendedRedirect(pathname, access)

  useEffect(() => {
    if (redirect) router.replace(redirect)
  }, [redirect, router])

  if (redirect) return null
  const locked = routeLocked(pathname, access)
  return (
    <>
      <SuspendedNotice key={marcaId} locked={locked} />
      {locked ? null : children}
    </>
  )
}
