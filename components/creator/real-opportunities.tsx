"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { listMyEntries } from "@/lib/api/brand-entry"
import { listOpportunities, opportunityHref, type OpportunityItem } from "@/lib/api/creator-campaigns"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { formatDateRangeBR } from "@/lib/dates"
import { useI18n } from "@/lib/i18n"

type Load =
  | { status: "loading" }
  | { status: "ready"; items: OpportunityItem[]; failed: string[]; showcaseFailed: boolean }
  | { status: "failed"; error: unknown }

// Opportunities from the services: Public Campaigns of every Marca and, for
// each Marca the Creator is linked to, its Private ones (architecture#65).
export function RealOpportunities({ search }: { search: string }) {
  const { t } = useI18n()
  const { request, requestIn } = useApi()
  const [load, setLoad] = useState<Load>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    listMyEntries(request)
      .then((entries) => {
        const linked = entries.filter((entry) => entry.onboardingStatus === "linked")
        return listOpportunities(requestIn, linked)
      })
      .then(
        (result) => !cancelled && setLoad({ status: "ready", ...result }),
        (error: unknown) => !cancelled && setLoad({ status: "failed", error }),
      )
    return () => {
      cancelled = true
    }
  }, [request, requestIn, attempt])

  if (load.status === "loading") return <div className="py-16 text-center text-sm text-zinc-400">…</div>
  if (load.status === "failed") {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center text-sm text-zinc-500">
        {apiErrorMessage(t, load.error)}
        <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
          {t("marca.retry")}
        </Button>
      </div>
    )
  }

  const query = search.trim().toLowerCase()
  const items = load.items.filter(
    (c) => !query || c.name.toLowerCase().includes(query) || c.brand.name.toLowerCase().includes(query),
  )
  return (
    <div className="space-y-3">
      {load.showcaseFailed ? <p className="text-xs text-amber-700">{t("creatorCampaigns.showcaseFailed")}</p> : null}
      {load.failed.length > 0 ? (
        <p className="text-xs text-amber-700">{t("creatorCampaigns.brandsFailed", { names: load.failed.join(", ") })}</p>
      ) : null}
      {items.length === 0 ? (
        <div className="py-16 text-center text-sm text-zinc-400">Nenhuma campanha aberta no momento.</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((c) => (
            <Card key={c.id} className="overflow-hidden transition-shadow hover:shadow-sm">
              <div className="flex h-24 items-center justify-center bg-zinc-900 bg-cover bg-center" style={c.coverUrl ? { backgroundImage: `url(${c.coverUrl})` } : undefined}>
                {c.coverUrl ? null : <span className="text-3xl font-bold text-zinc-700">{c.brand.name.slice(0, 2).toUpperCase()}</span>}
              </div>
              <div className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <Link href={opportunityHref(c)} className="line-clamp-2 text-sm font-semibold text-zinc-900">
                    {c.name}
                  </Link>
                  {c.visibility === "PRIVATE" ? <Badge variant="secondary">Comunidade</Badge> : null}
                </div>
                <p className="text-xs text-zinc-500">{c.brand.name}</p>
                <p className="text-xs text-zinc-400">{formatDateRangeBR(c.startDate, c.endDate)}</p>
                <Link href={opportunityHref(c)}>
                  <Button size="sm" className="w-full text-xs">{t("forms.seeDetails")}</Button>
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
