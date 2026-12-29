"use client"
import { startTransition, useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { CalendarCheck, CheckCircle2, Lock, Search, Sparkles } from "lucide-react"
import { SuspendedGate } from "@/components/brand/suspended-access"
import { TopBar } from "@/components/layout/top-bar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { refreshMemberships, useActiveBrand, useBrandAccess, useMarcaLead, useMarcaStore } from "@/lib/api/marca"
import { useApi } from "@/lib/api/use-api"
import { DEMO_REQUEST_HREF, SEEN_LEAD_STATUS_KEY, demoCall, releaseNoticeDue, routeLocked } from "@/lib/brand-access"
import { DISCOVERY_HREF } from "@/lib/discovery/routes"
import { useI18n } from "@/lib/i18n"
import { balanceLabel, fetchFreeQuota, type Balance } from "@/lib/meta-discovery/api"

// The demo request button while the lead can still ask, "request sent" once
// it did, nothing for a turned-down or released Marca.
export function DemoCall({ size }: { size?: React.ComponentProps<typeof Button>["size"] }) {
  const { t } = useI18n()
  const call = demoCall(useMarcaLead())
  if (call === "request") {
    return (
      <Button size={size} render={<Link href={DEMO_REQUEST_HREF} />}>
        <CalendarCheck className="size-4" /> {t("lead.demo.request")}
      </Button>
    )
  }
  if (call === "sent") {
    return (
      <p className="flex items-center gap-2 text-sm text-emerald-700">
        <CheckCircle2 className="size-4" /> {t("lead.demo.sent")}
      </p>
    )
  }
  return null
}

// Shown instead of a screen outside the lead's Módulos, and as the home of a
// Marca awaiting the release (which has no demo to ask for).
export function ModuleLock() {
  const { t } = useI18n()
  const text = useBrandAccess().awaiting ? "lead.awaiting" : "lead.lock"
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <Card className="flex max-w-md flex-col items-center gap-3 p-8 text-center">
        <div className="flex size-10 items-center justify-center rounded-full bg-zinc-100">
          <Lock className="size-5 text-zinc-700" />
        </div>
        <h1 className="text-lg font-semibold text-zinc-900">{t(`${text}.title`)}</h1>
        <p className="text-sm text-zinc-600">{t(`${text}.description`)}</p>
        <DemoCall />
      </Card>
    </div>
  )
}

// The screen, or the lock when the route is outside the lead's Módulos or the
// Marca is suspended.
export function LeadRouteGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const access = useBrandAccess()
  if (access.suspended) return <SuspendedGate access={access}>{children}</SuspendedGate>
  return routeLocked(pathname, access) ? <ModuleLock /> : children
}

// The lead's home: the Creators Search, the free quota left and the demo.
export function LeadHome() {
  const { t } = useI18n()
  const { request } = useApi()
  const brand = useActiveBrand()
  const [balance, setBalance] = useState<Balance | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchFreeQuota(request).then(
      (quota) => !cancelled && setBalance(quota),
      (err) => console.error("[lead] could not load the free quota", err)
    )
    return () => {
      cancelled = true
    }
  }, [request])

  return (
    <>
      <TopBar title={t("lead.home.title", { brand: brand?.name ?? "" })} subtitle={t("lead.home.subtitle")} />
      <div className="grid gap-4 p-6 md:grid-cols-2">
        <Card className="flex flex-col gap-3 p-6">
          <h2 className="flex items-center gap-2 font-semibold text-zinc-900">
            <Search className="size-4" /> {t("lead.home.searchTitle")}
          </h2>
          <p className="text-sm text-zinc-600">
            {balance?.kind === "quota" ? t("lead.home.quota", { balance: balanceLabel(balance) }) : t("lead.home.quotaLoading")}
          </p>
          <Button className="self-start" variant="outline" render={<Link href={DISCOVERY_HREF} />}>
            {t("lead.home.search")}
          </Button>
        </Card>
        <Card className="flex flex-col gap-3 p-6">
          <h2 className="font-semibold text-zinc-900">{t("lead.demo.title")}</h2>
          <p className="text-sm text-zinc-600">{t("lead.lock.description")}</p>
          <div className="self-start">
            <DemoCall />
          </div>
        </Card>
      </div>
    </>
  )
}

// Shown once when the Marca enters released after being a lead or awaiting. The Marcas
// reload with it, so the sidebar and home use the Módulos of the new Plano.
export function ReleaseNotice() {
  const { t } = useI18n()
  const { getToken } = useApi()
  const brand = useActiveBrand()
  const marcaId = useMarcaStore((state) => state.marcaId)
  const status = useMarcaLead()?.status
  const [open, setOpen] = useState(false)
  // A Marca the Admin created never had the free quota.
  const [waited, setWaited] = useState(false)

  useEffect(() => {
    if (!marcaId || !status) return
    let due = false
    let awaited = false
    try {
      awaited = window.localStorage.getItem(`${SEEN_LEAD_STATUS_KEY}:${marcaId}`) === "awaiting_release"
      due = releaseNoticeDue(window.localStorage, marcaId, status)
    } catch {
      // Storage blocked: no way to show it only once, so it stays hidden.
      return
    }
    if (!due) return
    startTransition(() => {
      setWaited(awaited)
      setOpen(true)
    })
    void refreshMemberships(getToken)
  }, [marcaId, status, getToken])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4" /> {t("lead.released.title")}
          </DialogTitle>
          <DialogDescription>{t("lead.released.description", { brand: brand?.name ?? "" })}</DialogDescription>
          {!waited && <p className="text-sm text-muted-foreground">{t("lead.released.coins")}</p>}
        </DialogHeader>
        <DialogFooter>
          <Button onClick={() => setOpen(false)}>{t("lead.released.start")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
