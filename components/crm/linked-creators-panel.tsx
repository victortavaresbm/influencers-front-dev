"use client"

import { useEffect, useState } from "react"
import { CreatorCommissionRate, CommissionTermsError, useCommissionTerms } from "@/components/crm/creator-commission-rate"
import { CreatorLegalData } from "@/components/crm/creator-legal-data"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { creatorHandle, creatorLabel, linkedCreators, listBrandCreators, type BrandCreator } from "@/lib/api/brand-creators"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"

type Load =
  | { status: "loading" }
  | { status: "ready"; creators: BrandCreator[]; complete: boolean }
  | { status: "failed"; error: unknown }

// The Creators with an active Vínculo with the Brand, as identity names them.
// Followers, engagement and history have no service behind them yet, so the
// real roster does not show them.
export function LinkedCreatorsPanel() {
  const { t } = useI18n()
  const { marcaId, request } = useApi()
  const [load, setLoad] = useState<Load>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)
  const [open, setOpen] = useState<BrandCreator | null>(null)
  const commission = useCommissionTerms()

  useEffect(() => {
    if (!marcaId) return
    let cancelled = false
    listBrandCreators(request).then(
      (page) => !cancelled && setLoad({ status: "ready", creators: linkedCreators(page.creators), complete: page.complete }),
      (error: unknown) => !cancelled && setLoad({ status: "failed", error }),
    )
    return () => {
      cancelled = true
    }
  }, [marcaId, request, attempt])

  if (load.status === "loading") return <p className="text-sm text-zinc-500">{t("crm.linked.loading")}</p>
  if (load.status === "failed") {
    return (
      <div className="grid justify-items-start gap-2">
        <p role="alert" className="text-sm text-red-600">{apiErrorMessage(t, load.error)}</p>
        <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>{t("marca.retry")}</Button>
      </div>
    )
  }
  return (
    <div className="grid gap-3">
      {!load.complete && <p role="status" className="text-sm text-amber-700">{t("crm.linked.incomplete")}</p>}
      <CommissionTermsError commission={commission} />
      {load.creators.length === 0 ? (
        <p className="text-sm text-zinc-500">{t("crm.linked.empty")}</p>
      ) : (
        <ul className="divide-y rounded-md border bg-white">
          {load.creators.map((creator) => {
            const name = creatorLabel(creator)
            const handle = creatorHandle(creator)
            return (
              <li key={creator.id} className="flex flex-wrap items-center justify-end">
                <button type="button" onClick={() => setOpen(creator)} className="flex min-w-0 flex-1 items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/50 focus-visible:bg-muted">
                  <span className="grid min-w-0 gap-0.5">
                    <span className="truncate text-sm font-medium text-zinc-900">{name}</span>
                    {handle && handle !== name && <span className="truncate text-xs text-zinc-500">{handle}</span>}
                  </span>
                  <span className="text-sm font-medium text-zinc-700">{t("crm.linked.open")}</span>
                </button>
                {commission.terms && (
                  <div className="px-4 py-2">
                    <CreatorCommissionRate creatorId={creator.id} creatorName={name} terms={commission.terms} onTerms={commission.setTerms} />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <Sheet open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
        <SheetContent className="w-full gap-0 overflow-y-auto p-0">
          {open && (
            <>
              <SheetHeader className="border-b px-5 py-5 pr-14">
                <SheetTitle className="text-xl">{creatorLabel(open)}</SheetTitle>
              </SheetHeader>
              <div className="grid gap-5 px-5 py-4">
                {Object.keys(open.handles ?? {}).length > 0 && (
                  <dl className="grid gap-1 text-sm">
                    {Object.entries(open.handles).map(([network, handle]) => (
                      <div key={network} className="flex justify-between gap-3">
                        <dt className="text-zinc-500 capitalize">{network}</dt>
                        <dd className="text-right font-medium text-zinc-900">{handle}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <CreatorLegalData key={open.id} creatorId={open.id} />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
